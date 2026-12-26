package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * A China domestic courier tracking number for a China order (docs/business-flow.md, "Receiving and
 * costing", step 3). An order usually has one, or occasionally two when shipped as separate
 * packages.
 */
@Entity
@Table(name = "china_tracking_numbers")
class ChinaTrackingNumber {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "china_order_id", nullable = false)
    private Long chinaOrderId;

    @Column(name = "carrier", length = 50)
    private String carrier;

    @Column(name = "tracking_no", nullable = false, length = 64)
    private String trackingNo;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected ChinaTrackingNumber() {}

    ChinaTrackingNumber(Long chinaOrderId, String carrier, String trackingNo) {
        this.chinaOrderId = chinaOrderId;
        this.carrier = carrier;
        this.trackingNo = trackingNo;
    }

    Long getId() {
        return id;
    }

    Long getChinaOrderId() {
        return chinaOrderId;
    }

    String getCarrier() {
        return carrier;
    }

    String getTrackingNo() {
        return trackingNo;
    }

    Instant getCreatedAt() {
        return createdAt;
    }
}
