package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.persistence.EntityManager;
import java.lang.reflect.Field;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;

/**
 * Pure unit tests for {@link ChinaOrderService} rules (RCV-5 #127): balance lock, ¥0 replacement
 * fallback rate, and batch-lock flags via {@link ChinaOrderBatchLookup}.
 */
class ChinaOrderServiceTest {

    @Test
    void zeroCostReplacementOrderUsesLatestTopupRateWhenBalanceIsZero() throws Exception {
        AtomicBoolean locked = new AtomicBoolean(false);
        ChinaOrderRepository orderRepo = mock(ChinaOrderRepository.class);
        ChinaOrderItemRepository itemRepo = mock(ChinaOrderItemRepository.class);
        ChinaTrackingNumberRepository trackingRepo = mock(ChinaTrackingNumberRepository.class);
        ProductLinkRepository linkRepo = mock(ProductLinkRepository.class);
        CnyTopupRepository topupRepo = mock(CnyTopupRepository.class);
        CnyBalanceService balanceService = mock(CnyBalanceService.class);
        ChinaOrderBatchLookup batchLookup = mock(ChinaOrderBatchLookup.class);
        ProductService productService = mock(ProductService.class);
        StaffService staffService = mock(StaffService.class);
        EntityManager entityManager = mock(EntityManager.class);

        when(balanceService.currentBalance())
                .thenReturn(
                        new CnyBalanceService.CnyBalanceView(
                                new BigDecimal("0.00"), new BigDecimal("0.00"), null));
        org.mockito.Mockito.doAnswer(
                        inv -> {
                            locked.set(true);
                            return null;
                        })
                .when(balanceService)
                .lockBalance();
        when(orderRepo.existsByPlatformAndPlatformOrderNoAndStatusNot(
                        ChinaPlatform.taobao, "REP-001", ChinaOrderStatus.cancelled))
                .thenReturn(false);
        when(orderRepo.findFirstByStatusNotOrderByCreatedAtDescIdDesc(ChinaOrderStatus.cancelled))
                .thenReturn(Optional.empty());
        CnyTopup latestTopup =
                new CnyTopup(
                        LocalDate.of(2026, 12, 20),
                        new BigDecimal("500.00"),
                        new BigDecimal("3280.00"),
                        null,
                        1L);
        setField(latestTopup, "createdAt", Instant.parse("2026-12-20T08:00:00Z"));
        when(topupRepo.findFirstByOrderByCreatedAtDescIdDesc())
                .thenReturn(Optional.of(latestTopup));

        when(productService.stockByIds(anyCollection()))
                .thenReturn(
                        List.of(
                                new ProductService.VariantStockView(
                                        10L, 1L, "Smallwolf Mouse", "Black", null, 5, 0, 5, true)));
        when(staffService.namesById(anyCollection())).thenReturn(Map.of(1L, "Chanthy Admin"));
        when(orderRepo.saveAndFlush(any(ChinaOrder.class)))
                .thenAnswer(inv -> {
                    ChinaOrder saved = inv.getArgument(0);
                    setField(saved, "id", 42L);
                    setField(saved, "createdAt", Instant.parse("2026-12-23T08:00:00Z"));
                    return saved;
                });
        when(itemRepo.saveAllAndFlush(any()))
                .thenAnswer(inv -> {
                    @SuppressWarnings("unchecked")
                    List<ChinaOrderItem> items = (List<ChinaOrderItem>) inv.getArgument(0);
                    setField(items.get(0), "id", 100L);
                    return items;
                });

        ChinaOrderService service =
                new ChinaOrderService(
                        orderRepo,
                        itemRepo,
                        trackingRepo,
                        linkRepo,
                        topupRepo,
                        balanceService,
                        batchLookup,
                        productService,
                        staffService,
                        entityManager);

        ChinaOrderService.ChinaOrderDetailView created =
                service.create(
                        ChinaPlatform.taobao,
                        "REP-001",
                        LocalDate.of(2026, 12, 23),
                        null,
                        "Free replacement",
                        List.of(
                                new ChinaOrderService.ChinaOrderLineInput(
                                        10L, null, 2, new BigDecimal("0.00"))),
                        1L);

        assertThat(locked.get()).isTrue();
        assertThat(created.cnyPerUsd()).isEqualTo(new BigDecimal("6.560000"));
        assertThat(created.totalCny()).isEqualTo(new BigDecimal("0.00"));
        assertThat(created.totalUsd()).isEqualTo(new BigDecimal("0.00"));
        assertThat(created.editable()).isTrue();
        assertThat(created.cancellable()).isTrue();
    }

    @Test
    void zeroCostReplacementOrderRefusedWhenNoTopupEverRecorded() {
        ChinaOrderRepository orderRepo = mock(ChinaOrderRepository.class);
        ChinaOrderItemRepository itemRepo = mock(ChinaOrderItemRepository.class);
        ChinaTrackingNumberRepository trackingRepo = mock(ChinaTrackingNumberRepository.class);
        ProductLinkRepository linkRepo = mock(ProductLinkRepository.class);
        CnyTopupRepository topupRepo = mock(CnyTopupRepository.class);
        CnyBalanceService balanceService = mock(CnyBalanceService.class);
        ChinaOrderBatchLookup batchLookup = mock(ChinaOrderBatchLookup.class);
        ProductService productService = mock(ProductService.class);
        StaffService staffService = mock(StaffService.class);
        EntityManager entityManager = mock(EntityManager.class);

        when(balanceService.currentBalance())
                .thenReturn(
                        new CnyBalanceService.CnyBalanceView(
                                new BigDecimal("0.00"), new BigDecimal("0.00"), null));
        when(orderRepo.existsByPlatformAndPlatformOrderNoAndStatusNot(
                        ChinaPlatform.taobao, "REP-002", ChinaOrderStatus.cancelled))
                .thenReturn(false);
        when(orderRepo.findFirstByStatusNotOrderByCreatedAtDescIdDesc(ChinaOrderStatus.cancelled))
                .thenReturn(Optional.empty());
        when(topupRepo.findFirstByOrderByCreatedAtDescIdDesc()).thenReturn(Optional.empty());
        when(productService.stockByIds(anyCollection()))
                .thenReturn(
                        List.of(
                                new ProductService.VariantStockView(
                                        10L, 1L, "Smallwolf Mouse", "Black", null, 5, 0, 5, true)));

        ChinaOrderService service =
                new ChinaOrderService(
                        orderRepo,
                        itemRepo,
                        trackingRepo,
                        linkRepo,
                        topupRepo,
                        balanceService,
                        batchLookup,
                        productService,
                        staffService,
                        entityManager);

        assertThatThrownBy(() ->
                        service.create(
                                ChinaPlatform.taobao,
                                "REP-002",
                                LocalDate.of(2026, 12, 23),
                                null,
                                null,
                                List.of(
                                        new ChinaOrderService.ChinaOrderLineInput(
                                                10L, null, 1, new BigDecimal("0.00"))),
                                1L))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("INSUFFICIENT_CNY_BALANCE");
                });
    }

    @Test
    void editIsRefusedWith409WhenOrderIsInACostedBatch() throws Exception {
        ChinaOrderRepository orderRepo = mock(ChinaOrderRepository.class);
        ChinaOrderItemRepository itemRepo = mock(ChinaOrderItemRepository.class);
        ChinaTrackingNumberRepository trackingRepo = mock(ChinaTrackingNumberRepository.class);
        ProductLinkRepository linkRepo = mock(ProductLinkRepository.class);
        CnyTopupRepository topupRepo = mock(CnyTopupRepository.class);
        CnyBalanceService balanceService = mock(CnyBalanceService.class);
        ChinaOrderBatchLookup batchLookup = mock(ChinaOrderBatchLookup.class);
        ProductService productService = mock(ProductService.class);
        StaffService staffService = mock(StaffService.class);
        EntityManager entityManager = mock(EntityManager.class);

        ChinaOrder existing =
                new ChinaOrder(
                        ChinaPlatform.taobao,
                        "TB-COSTED-1",
                        LocalDate.of(2026, 12, 20),
                        new BigDecimal("6.560000"),
                        null,
                        null,
                        1L);
        setField(existing, "id", 55L);
        when(orderRepo.findById(55L)).thenReturn(Optional.of(existing));
        when(batchLookup.isInCostedBatch(55L)).thenReturn(true);

        ChinaOrderService service =
                new ChinaOrderService(
                        orderRepo,
                        itemRepo,
                        trackingRepo,
                        linkRepo,
                        topupRepo,
                        balanceService,
                        batchLookup,
                        productService,
                        staffService,
                        entityManager);

        assertThatThrownBy(() ->
                        service.update(
                                55L,
                                "TB-COSTED-1",
                                LocalDate.of(2026, 12, 20),
                                null,
                                null,
                                List.of(
                                        new ChinaOrderService.ChinaOrderLineInput(
                                                10L, null, 2, new BigDecimal("50.00")))))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("CHINA_ORDER_IN_COSTED_BATCH");
                });
    }

    @Test
    void editIsRefusedWith409WhenOrderIsCancelled() throws Exception {
        ChinaOrderRepository orderRepo = mock(ChinaOrderRepository.class);
        ChinaOrderItemRepository itemRepo = mock(ChinaOrderItemRepository.class);
        ChinaTrackingNumberRepository trackingRepo = mock(ChinaTrackingNumberRepository.class);
        ProductLinkRepository linkRepo = mock(ProductLinkRepository.class);
        CnyTopupRepository topupRepo = mock(CnyTopupRepository.class);
        CnyBalanceService balanceService = mock(CnyBalanceService.class);
        ChinaOrderBatchLookup batchLookup = mock(ChinaOrderBatchLookup.class);
        ProductService productService = mock(ProductService.class);
        StaffService staffService = mock(StaffService.class);
        EntityManager entityManager = mock(EntityManager.class);

        ChinaOrder cancelled =
                new ChinaOrder(
                        ChinaPlatform.pinduoduo,
                        "PDD-CANCELLED-1",
                        LocalDate.of(2026, 12, 20),
                        new BigDecimal("6.560000"),
                        null,
                        null,
                        1L);
        setField(cancelled, "id", 56L);
        cancelled.markCancelled();
        when(orderRepo.findById(56L)).thenReturn(Optional.of(cancelled));

        ChinaOrderService service =
                new ChinaOrderService(
                        orderRepo,
                        itemRepo,
                        trackingRepo,
                        linkRepo,
                        topupRepo,
                        balanceService,
                        batchLookup,
                        productService,
                        staffService,
                        entityManager);

        assertThatThrownBy(() ->
                        service.update(
                                56L,
                                "PDD-CANCELLED-1",
                                LocalDate.of(2026, 12, 20),
                                null,
                                null,
                                List.of(
                                        new ChinaOrderService.ChinaOrderLineInput(
                                                10L, null, 1, new BigDecimal("50.00")))))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("CHINA_ORDER_NOT_EDITABLE");
                });
    }

    @Test
    void cancelIsRefusedWith409WhenOrderIsInABatch() throws Exception {
        AtomicBoolean locked = new AtomicBoolean(false);
        ChinaOrderRepository orderRepo = mock(ChinaOrderRepository.class);
        ChinaOrderItemRepository itemRepo = mock(ChinaOrderItemRepository.class);
        ChinaTrackingNumberRepository trackingRepo = mock(ChinaTrackingNumberRepository.class);
        ProductLinkRepository linkRepo = mock(ProductLinkRepository.class);
        CnyTopupRepository topupRepo = mock(CnyTopupRepository.class);
        CnyBalanceService balanceService = mock(CnyBalanceService.class);
        ChinaOrderBatchLookup batchLookup = mock(ChinaOrderBatchLookup.class);
        ProductService productService = mock(ProductService.class);
        StaffService staffService = mock(StaffService.class);
        EntityManager entityManager = mock(EntityManager.class);

        org.mockito.Mockito.doAnswer(
                        inv -> {
                            locked.set(true);
                            return null;
                        })
                .when(balanceService)
                .lockBalance();
        ChinaOrder inBatch =
                new ChinaOrder(
                        ChinaPlatform.taobao,
                        "TB-IN-BATCH",
                        LocalDate.of(2026, 12, 20),
                        new BigDecimal("6.560000"),
                        null,
                        null,
                        1L);
        setField(inBatch, "id", 57L);
        when(orderRepo.findById(57L)).thenReturn(Optional.of(inBatch));
        when(batchLookup.isInAnyBatch(57L)).thenReturn(true);

        ChinaOrderService service =
                new ChinaOrderService(
                        orderRepo,
                        itemRepo,
                        trackingRepo,
                        linkRepo,
                        topupRepo,
                        balanceService,
                        batchLookup,
                        productService,
                        staffService,
                        entityManager);

        assertThatThrownBy(() -> service.cancel(57L))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("CHINA_ORDER_IN_BATCH");
                });
        assertThat(locked.get()).isTrue();
    }

    // ¥686.00 at the order's rate of 6.860000 is worth exactly $100.00.
    @ParameterizedTest
    @CsvSource({"100.00, false", "100.10, false", "99.90, false", "100.11, true", "99.89, true"})
    void totalIsLockedOnlyWhenTheBalanceIsMoreThanTenCentsOffTheOrdersRate(
            BigDecimal balanceUsd, boolean locked) throws Exception {
        ChinaOrderRepository orderRepo = mock(ChinaOrderRepository.class);
        CnyBalanceService balanceService = mock(CnyBalanceService.class);
        ChinaOrder order =
                new ChinaOrder(
                        ChinaPlatform.taobao,
                        "TB-RATE-1",
                        LocalDate.of(2026, 12, 20),
                        new BigDecimal("6.860000"),
                        null,
                        null,
                        1L);
        setField(order, "id", 58L);
        when(orderRepo.findById(58L)).thenReturn(Optional.of(order));
        when(balanceService.currentBalance())
                .thenReturn(
                        new CnyBalanceService.CnyBalanceView(
                                new BigDecimal("686.00"), balanceUsd, null));
        ChinaOrderService service =
                new ChinaOrderService(
                        orderRepo,
                        mock(ChinaOrderItemRepository.class),
                        mock(ChinaTrackingNumberRepository.class),
                        mock(ProductLinkRepository.class),
                        mock(CnyTopupRepository.class),
                        balanceService,
                        mock(ChinaOrderBatchLookup.class),
                        mock(ProductService.class),
                        mock(StaffService.class),
                        mock(EntityManager.class));

        assertThat(service.preview(58L, null, List.of()).totalIncreaseLocked()).isEqualTo(locked);
    }

    private static void setField(Object target, String name, Object value) throws Exception {
        Field field = target.getClass().getDeclaredField(name);
        field.setAccessible(true);
        field.set(target, value);
    }
}
