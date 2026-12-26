package com.solidtech.api.receiving;

/**
 * Seam inside {@code receiving} for checking whether a China order belongs to any batch or a costed
 * batch (docs/business-flow.md, "Receiving and costing", Corrections). Returns {@code false} until
 * RCV-6 (#128) adds {@code batches} and {@code batch_parcels}.
 */
interface ChinaOrderBatchLookup {

    /** True when the China order is a parcel in any batch (prevents cancellation). */
    boolean isInAnyBatch(Long chinaOrderId);

    /**
     * True when the China order is a parcel in a costed batch (prevents editing lines/shipping).
     */
    boolean isInCostedBatch(Long chinaOrderId);
}
