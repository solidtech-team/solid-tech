package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

/** Seam inside {@code receiving} for non-cancelled China order spend and edit-lock checks. */
interface CnyOrderSpendLookup {

    record OrderSpend(BigDecimal cnySpent, BigDecimal usdSpent) {
        static final OrderSpend ZERO =
                new OrderSpend(new BigDecimal("0.00"), new BigDecimal("0.00"));
    }

    /** Total CNY and rounded USD spent across all non-cancelled China orders. */
    OrderSpend totalNonCancelledSpend();

    /**
     * Timestamp of the most recently saved non-cancelled China order, or empty when none exist.
     * Cancelled orders are skipped so they do not lock earlier top-ups. One query lets top-up
     * listing check editability for every row without an N+1 loop.
     */
    Optional<Instant> latestOrderCreatedAt();
}
