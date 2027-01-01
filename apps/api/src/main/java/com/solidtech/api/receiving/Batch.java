package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * One forwarder shipment combining one or more China orders (docs/business-flow.md, "Receiving and
 * costing", step 4). Identified by our daily code {@code B-YYMMDD-NN}.
 */
@Entity
@Table(name = "batches")
class Batch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "batch_code", nullable = false, length = 20)
    private String batchCode;

    @Column(name = "forwarder_id", nullable = false)
    private Long forwarderId;

    @Enumerated(EnumType.STRING)
    @Column(name = "fee_basis", nullable = false, length = 30)
    private FeeBasis feeBasis;

    @Column(name = "forwarder_tracking", length = 100)
    private String forwarderTracking;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private BatchStatus status = BatchStatus.collecting;

    @Column(name = "fee_usd", precision = 10, scale = 2)
    private BigDecimal feeUsd;

    @Column(name = "total_weight_kg", precision = 10, scale = 3)
    private BigDecimal totalWeightKg;

    @Column(name = "sent_on")
    private LocalDate sentOn;

    @Column(name = "arrived_on")
    private LocalDate arrivedOn;

    @Column(name = "costed_by")
    private Long costedBy;

    @Column(name = "costed_at")
    private Instant costedAt;

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "note")
    private String note;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected Batch() {}

    Batch(
            String batchCode,
            Long forwarderId,
            FeeBasis feeBasis,
            String forwarderTracking,
            BigDecimal totalWeightKg,
            String note,
            Long createdBy) {
        this.batchCode = batchCode;
        this.forwarderId = forwarderId;
        this.feeBasis = feeBasis;
        this.forwarderTracking = forwarderTracking;
        this.status = BatchStatus.collecting;
        this.totalWeightKg = totalWeightKg;
        this.note = note;
        this.createdBy = createdBy;
    }

    Long getId() {
        return id;
    }

    String getBatchCode() {
        return batchCode;
    }

    Long getForwarderId() {
        return forwarderId;
    }

    FeeBasis getFeeBasis() {
        return feeBasis;
    }

    String getForwarderTracking() {
        return forwarderTracking;
    }

    BatchStatus getStatus() {
        return status;
    }

    BigDecimal getFeeUsd() {
        return feeUsd;
    }

    BigDecimal getTotalWeightKg() {
        return totalWeightKg;
    }

    LocalDate getSentOn() {
        return sentOn;
    }

    LocalDate getArrivedOn() {
        return arrivedOn;
    }

    Long getCostedBy() {
        return costedBy;
    }

    Instant getCostedAt() {
        return costedAt;
    }

    String getNote() {
        return note;
    }

    Long getCreatedBy() {
        return createdBy;
    }

    Instant getCreatedAt() {
        return createdAt;
    }

    void updateDetails(
            FeeBasis feeBasis, String forwarderTracking, BigDecimal totalWeightKg, String note) {
        this.feeBasis = feeBasis;
        this.forwarderTracking = forwarderTracking;
        this.totalWeightKg = totalWeightKg;
        this.note = note;
    }

    void markSent(LocalDate sentOn) {
        this.status = BatchStatus.sent;
        this.sentOn = sentOn;
    }

    void updateSentOn(LocalDate sentOn) {
        this.sentOn = sentOn;
    }
}
