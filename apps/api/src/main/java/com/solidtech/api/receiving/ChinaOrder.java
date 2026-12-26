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
 * One order placed on Pinduoduo, Taobao or 1688 (docs/business-flow.md, "Receiving and costing",
 * step 3). Captures {@code cny_per_usd} from the Alipay balance at creation time and never
 * recalculates it.
 */
@Entity
@Table(name = "china_orders")
class ChinaOrder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "platform", nullable = false, length = 30)
    private ChinaPlatform platform;

    @Column(name = "platform_order_no", nullable = false, length = 64)
    private String platformOrderNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private ChinaOrderStatus status = ChinaOrderStatus.ordered;

    @Column(name = "ordered_on", nullable = false)
    private LocalDate orderedOn;

    @Column(name = "cny_per_usd", nullable = false, precision = 12, scale = 6)
    private BigDecimal cnyPerUsd;

    @Column(name = "china_shipping_cny", precision = 10, scale = 2)
    private BigDecimal chinaShippingCny;

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "note")
    private String note;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected ChinaOrder() {}

    ChinaOrder(
            ChinaPlatform platform,
            String platformOrderNo,
            LocalDate orderedOn,
            BigDecimal cnyPerUsd,
            BigDecimal chinaShippingCny,
            String note,
            Long createdBy) {
        this.platform = platform;
        this.platformOrderNo = platformOrderNo;
        this.status = ChinaOrderStatus.ordered;
        this.orderedOn = orderedOn;
        this.cnyPerUsd = cnyPerUsd;
        this.chinaShippingCny = chinaShippingCny;
        this.note = note;
        this.createdBy = createdBy;
    }

    Long getId() {
        return id;
    }

    ChinaPlatform getPlatform() {
        return platform;
    }

    String getPlatformOrderNo() {
        return platformOrderNo;
    }

    ChinaOrderStatus getStatus() {
        return status;
    }

    LocalDate getOrderedOn() {
        return orderedOn;
    }

    BigDecimal getCnyPerUsd() {
        return cnyPerUsd;
    }

    BigDecimal getChinaShippingCny() {
        return chinaShippingCny;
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
            String platformOrderNo, LocalDate orderedOn, BigDecimal chinaShippingCny, String note) {
        this.platformOrderNo = platformOrderNo;
        this.orderedOn = orderedOn;
        this.chinaShippingCny = chinaShippingCny;
        this.note = note;
    }

    void markCancelled() {
        this.status = ChinaOrderStatus.cancelled;
    }
}
