package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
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
 * A USD-to-CNY top-up into Alipay (docs/business-flow.md, "Receiving and costing", step 2). Store
 * money only; editable until a China order is saved after it.
 */
@Entity
@Table(name = "cny_topups")
class CnyTopup {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "topped_up_on", nullable = false)
    private LocalDate toppedUpOn;

    @Column(name = "usd_amount", nullable = false, precision = 10, scale = 2)
    private BigDecimal usdAmount;

    @Column(name = "cny_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal cnyAmount;

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "note")
    private String note;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected CnyTopup() {}

    CnyTopup(
            LocalDate toppedUpOn,
            BigDecimal usdAmount,
            BigDecimal cnyAmount,
            String note,
            Long createdBy) {
        this.toppedUpOn = toppedUpOn;
        this.usdAmount = usdAmount;
        this.cnyAmount = cnyAmount;
        this.note = note;
        this.createdBy = createdBy;
    }

    Long getId() {
        return id;
    }

    LocalDate getToppedUpOn() {
        return toppedUpOn;
    }

    BigDecimal getUsdAmount() {
        return usdAmount;
    }

    BigDecimal getCnyAmount() {
        return cnyAmount;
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

    void update(LocalDate toppedUpOn, BigDecimal usdAmount, BigDecimal cnyAmount, String note) {
        this.toppedUpOn = toppedUpOn;
        this.usdAmount = usdAmount;
        this.cnyAmount = cnyAmount;
        this.note = note;
    }
}
