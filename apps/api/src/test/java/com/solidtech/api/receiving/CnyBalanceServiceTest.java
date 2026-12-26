package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * Pure unit tests for {@link CnyBalanceService} formulas (docs/business-flow.md, "Receiving and
 * costing", step 2).
 */
class CnyBalanceServiceTest {

    @Test
    void workedExampleFromBusinessFlowProducesExactAverageRate() {
        // Top-up $500 -> ¥3,280 (rate 6.56), orders spend ¥3,000 (= $457.32 at 6.56),
        // then top-up $300 -> ¥2,070.
        // Remaining balance: ¥2,350.00 worth $342.68 -> average rate 6.857710.
        BigDecimal orderUsd =
                new BigDecimal("3000.00")
                        .divide(new BigDecimal("6.560000"), 2, RoundingMode.HALF_UP);
        assertThat(orderUsd).isEqualByComparingTo("457.32");

        CnyTopupRepository topupRepo =
                stubTotals(new BigDecimal("5350.00"), new BigDecimal("800.00"));
        CnyOrderSpendLookup spendLookup =
                new CnyOrderSpendLookup() {
                    @Override
                    public OrderSpend totalNonCancelledSpend() {
                        return new OrderSpend(new BigDecimal("3000.00"), orderUsd);
                    }

                    @Override
                    public Optional<Instant> latestOrderCreatedAt() {
                        return Optional.empty();
                    }
                };

        CnyBalanceService service = new CnyBalanceService(topupRepo, null, spendLookup);

        CnyBalanceService.CnyBalanceView balance = service.currentBalance();

        assertThat(balance.cnyBalance()).isEqualTo(new BigDecimal("2350.00"));
        assertThat(balance.usdValue()).isEqualTo(new BigDecimal("342.68"));
        assertThat(balance.averageRate()).isEqualTo(new BigDecimal("6.857710"));
        BigDecimal nextOrderUsd =
                new BigDecimal("1000.00").divide(balance.averageRate(), 2, RoundingMode.HALF_UP);
        assertThat(nextOrderUsd).isEqualTo(new BigDecimal("145.82"));
    }

    @Test
    void emptyBalanceHasZeroAmountsAndNullAverageRate() {
        CnyTopupRepository topupRepo = stubTotals(BigDecimal.ZERO, BigDecimal.ZERO);
        CnyOrderSpendLookup emptySpend =
                new CnyOrderSpendLookup() {
                    @Override
                    public OrderSpend totalNonCancelledSpend() {
                        return new OrderSpend(new BigDecimal("0.00"), new BigDecimal("0.00"));
                    }

                    @Override
                    public Optional<Instant> latestOrderCreatedAt() {
                        return Optional.empty();
                    }
                };
        CnyBalanceService service = new CnyBalanceService(topupRepo, null, emptySpend);

        CnyBalanceService.CnyBalanceView balance = service.currentBalance();

        assertThat(balance.cnyBalance()).isEqualTo(new BigDecimal("0.00"));
        assertThat(balance.usdValue()).isEqualTo(new BigDecimal("0.00"));
        assertThat(balance.averageRate()).isNull();
    }

    private static CnyTopupRepository stubTotals(BigDecimal totalCny, BigDecimal totalUsd) {
        CnyTopupRepository.TopupTotals totals =
                new CnyTopupRepository.TopupTotals() {
                    @Override
                    public BigDecimal getTotalCny() {
                        return totalCny;
                    }

                    @Override
                    public BigDecimal getTotalUsd() {
                        return totalUsd;
                    }
                };
        return (CnyTopupRepository)
                Proxy.newProxyInstance(
                        CnyTopupRepository.class.getClassLoader(),
                        new Class<?>[] {CnyTopupRepository.class},
                        (proxy, method, args) -> {
                            if ("sumTotals".equals(method.getName())) {
                                return totals;
                            }
                            throw new UnsupportedOperationException(method.getName());
                        });
    }
}
