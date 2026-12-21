package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

/**
 * Seam inside {@code receiving} for non-cancelled China order spend and edit-lock checks. Returns
 * zero spend and no orders until RCV-5 (#127) adds the {@code china_orders} table.
 */
interface CnyOrderSpendLookup {

    record OrderSpend(BigDecimal cnySpent, BigDecimal usdSpent) {
        static final OrderSpend ZERO =
                new OrderSpend(new BigDecimal("0.00"), new BigDecimal("0.00"));
    }

    /** Total CNY and rounded USD spent across all non-cancelled China orders. */
    OrderSpend totalNonCancelledSpend();

    /**
     * Timestamp of the most recently saved China order, or empty when no China orders exist. One
     * query lets top-up listing check editability for every row without an N+1 loop.
     */
    Optional<Instant> latestOrderCreatedAt();
}
