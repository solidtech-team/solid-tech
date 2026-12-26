package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/**
 * Unit tests for {@link CnyTopupService} edit-lock behaviour once a China order has been saved
 * after a top-up (RCV-4 #126, AC5).
 */
class CnyTopupServiceTest {

    @Test
    void editIsRefusedWith409OnceAChinaOrderIsSavedAfterTheTopup() throws Exception {
        Instant topupAt = Instant.parse("2026-12-20T08:00:00Z");
        Instant orderAt = Instant.parse("2026-12-20T09:00:00Z");
        CnyTopup topup = topupWithMeta(1L, topupAt);
        AtomicBoolean lockedBalance = new AtomicBoolean(false);

        CnyTopupService service = buildService(List.of(topup), Optional.of(orderAt), lockedBalance);

        assertThatThrownBy(() ->
                        service.update(
                                1L,
                                LocalDate.of(2026, 12, 20),
                                new BigDecimal("550.00"),
                                new BigDecimal("3600.00"),
                                "Corrected"))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("CNY_TOPUP_LOCKED");
                });
        assertThat(lockedBalance.get()).isTrue();
    }

    @Test
    void topupSavedAfterLatestChinaOrderRemainsEditableWhileOlderTopupIsLocked() throws Exception {
        Instant olderTopupAt = Instant.parse("2026-12-20T08:00:00Z");
        Instant orderAt = Instant.parse("2026-12-20T09:00:00Z");
        Instant newerTopupAt = Instant.parse("2026-12-21T08:00:00Z");
        CnyTopup older = topupWithMeta(1L, olderTopupAt);
        CnyTopup newer = topupWithMeta(2L, newerTopupAt);
        AtomicBoolean lockedBalance = new AtomicBoolean(false);

        CnyTopupService service =
                buildService(List.of(newer, older), Optional.of(orderAt), lockedBalance);

        CnyTopupService.CnyTopupSummaryView summary = service.listWithBalance();
        assertThat(summary.items())
                .extracting(
                        CnyTopupService.CnyTopupView::id, CnyTopupService.CnyTopupView::editable)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(2L, true),
                        org.assertj.core.groups.Tuple.tuple(1L, false));

        CnyTopupService.CnyTopupView updated =
                service.update(
                        2L,
                        LocalDate.of(2026, 12, 21),
                        new BigDecimal("400.00"),
                        new BigDecimal("2760.00"),
                        "Updated amount");
        assertThat(updated.usdAmount()).isEqualTo(new BigDecimal("400.00"));
        assertThat(updated.cnyAmount()).isEqualTo(new BigDecimal("2760.00"));
        assertThat(updated.rate()).isEqualTo(new BigDecimal("6.900000"));
        assertThat(updated.editable()).isTrue();
        assertThat(lockedBalance.get()).isTrue();
    }

    private static CnyTopupService buildService(
            List<CnyTopup> topups, Optional<Instant> latestOrderAt, AtomicBoolean lockedBalance) {
        CnyTopupRepository topupRepo =
                (CnyTopupRepository)
                        Proxy.newProxyInstance(
                                CnyTopupRepository.class.getClassLoader(),
                                new Class<?>[] {CnyTopupRepository.class},
                                (proxy, method, args) ->
                                        switch (method.getName()) {
                                            case "findAllByOrderByToppedUpOnDescCreatedAtDescIdDesc" ->
                                                    topups;
                                            case "findById" ->
                                                    topups.stream()
                                                            .filter(t -> t.getId().equals(args[0]))
                                                            .findFirst();
                                            case "saveAndFlush" -> args[0];
                                            case "sumTotals" ->
                                                    new CnyTopupRepository.TopupTotals() {
                                                        @Override
                                                        public BigDecimal getTotalCny() {
                                                            return topups.stream()
                                                                    .map(CnyTopup::getCnyAmount)
                                                                    .reduce(
                                                                            BigDecimal.ZERO,
                                                                            BigDecimal::add);
                                                        }

                                                        @Override
                                                        public BigDecimal getTotalUsd() {
                                                            return topups.stream()
                                                                    .map(CnyTopup::getUsdAmount)
                                                                    .reduce(
                                                                            BigDecimal.ZERO,
                                                                            BigDecimal::add);
                                                        }
                                                    };
                                            default ->
                                                    throw new UnsupportedOperationException(
                                                            method.getName());
                                        });

        CnyOrderSpendLookup spendLookup =
                new CnyOrderSpendLookup() {
                    @Override
                    public OrderSpend totalNonCancelledSpend() {
                        return new OrderSpend(new BigDecimal("0.00"), new BigDecimal("0.00"));
                    }

                    @Override
                    public Optional<Instant> latestOrderCreatedAt() {
                        return latestOrderAt;
                    }
                };

        CnyBalanceLockRepository lockRepo =
                (CnyBalanceLockRepository)
                        Proxy.newProxyInstance(
                                CnyBalanceLockRepository.class.getClassLoader(),
                                new Class<?>[] {CnyBalanceLockRepository.class},
                                (proxy, method, args) -> {
                                    if ("findByIdForUpdate".equals(method.getName())) {
                                        lockedBalance.set(true);
                                        return Optional.of(new CnyBalanceLock());
                                    }
                                    throw new UnsupportedOperationException(method.getName());
                                });

        CnyBalanceService balanceService = new CnyBalanceService(topupRepo, lockRepo, spendLookup);

        StaffService staffService = mock(StaffService.class);
        when(staffService.namesById(anyCollection())).thenReturn(Map.of(1L, "Chanthy Admin"));

        return new CnyTopupService(topupRepo, balanceService, spendLookup, staffService, null);
    }

    private static CnyTopup topupWithMeta(Long id, Instant createdAt) throws Exception {
        CnyTopup topup =
                new CnyTopup(
                        LocalDate.of(2026, 12, 20),
                        new BigDecimal("500.00"),
                        new BigDecimal("3280.00"),
                        null,
                        1L);
        Field idField = CnyTopup.class.getDeclaredField("id");
        idField.setAccessible(true);
        idField.set(topup, id);
        Field createdAtField = CnyTopup.class.getDeclaredField("createdAt");
        createdAtField.setAccessible(true);
        createdAtField.set(topup, createdAt);
        return topup;
    }
}
