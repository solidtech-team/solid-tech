package com.solidtech.api.receiving;

import java.time.Instant;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** Default {@link CnyOrderSpendLookup} until RCV-5 (#127) introduces {@code china_orders}. */
@Component
class NoOpCnyOrderSpendLookup implements CnyOrderSpendLookup {

    @Override
    public OrderSpend totalNonCancelledSpend() {
        return OrderSpend.ZERO;
    }

    @Override
    public Optional<Instant> latestOrderCreatedAt() {
        return Optional.empty();
    }
}
