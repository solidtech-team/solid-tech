package com.solidtech.api.receiving;

import org.springframework.stereotype.Component;

/** Default {@link ChinaOrderBatchLookup} until RCV-6 (#128) introduces {@code batches}. */
@Component
class NoOpChinaOrderBatchLookup implements ChinaOrderBatchLookup {

    @Override
    public boolean isInAnyBatch(Long chinaOrderId) {
        return false;
    }

    @Override
    public boolean isInCostedBatch(Long chinaOrderId) {
        return false;
    }
}
