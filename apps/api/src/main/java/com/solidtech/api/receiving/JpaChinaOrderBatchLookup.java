package com.solidtech.api.receiving;

import org.springframework.stereotype.Component;

/**
 * Real database-backed {@link ChinaOrderBatchLookup} using {@code batch_parcels} and {@code
 * batches} so RCV-5's {@code CHINA_ORDER_IN_BATCH} and {@code CHINA_ORDER_IN_COSTED_BATCH} guards
 * enforce batch membership.
 */
@Component
class JpaChinaOrderBatchLookup implements ChinaOrderBatchLookup {

    private final BatchParcelRepository parcelRepository;

    JpaChinaOrderBatchLookup(BatchParcelRepository parcelRepository) {
        this.parcelRepository = parcelRepository;
    }

    @Override
    public boolean isInAnyBatch(Long chinaOrderId) {
        return parcelRepository.existsByChinaOrderId(chinaOrderId);
    }

    @Override
    public boolean isInCostedBatch(Long chinaOrderId) {
        return parcelRepository.existsByChinaOrderIdAndBatchStatus(
                chinaOrderId, BatchStatus.costed);
    }
}
