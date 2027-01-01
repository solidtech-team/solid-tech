package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

/**
 * One China order inside one forwarder batch. An order split across two batches appears as a parcel
 * in each batch; the same order cannot appear twice in the same batch.
 */
@Entity
@Table(name = "batch_parcels")
class BatchParcel {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "batch_id", nullable = false)
    private Long batchId;

    @Column(name = "china_order_id", nullable = false)
    private Long chinaOrderId;

    @Column(name = "weight_kg", precision = 10, scale = 3)
    private BigDecimal weightKg;

    @Column(name = "fee_share_usd", precision = 10, scale = 2)
    private BigDecimal feeShareUsd;

    protected BatchParcel() {}

    BatchParcel(Long batchId, Long chinaOrderId, BigDecimal weightKg) {
        this.batchId = batchId;
        this.chinaOrderId = chinaOrderId;
        this.weightKg = weightKg;
    }

    Long getId() {
        return id;
    }

    Long getBatchId() {
        return batchId;
    }

    Long getChinaOrderId() {
        return chinaOrderId;
    }

    BigDecimal getWeightKg() {
        return weightKg;
    }

    BigDecimal getFeeShareUsd() {
        return feeShareUsd;
    }

    void updateWeightKg(BigDecimal weightKg) {
        this.weightKg = weightKg;
    }
}
