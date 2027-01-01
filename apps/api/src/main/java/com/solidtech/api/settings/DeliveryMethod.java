package com.solidtech.api.settings;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

/** One row in {@code delivery_methods} (docs/business-flow.md, "Delivery"). */
@Entity
@Table(name = "delivery_methods")
class DeliveryMethod {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "code", nullable = false, unique = true, length = 20)
    private String code;

    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "zone", nullable = false, length = 30)
    private DeliveryZone zone;

    @Column(name = "default_fee", nullable = false, precision = 10, scale = 2)
    private BigDecimal defaultFee;

    @Column(name = "default_cost", nullable = false, precision = 10, scale = 2)
    private BigDecimal defaultCost;

    @Enumerated(EnumType.STRING)
    @Column(name = "cost_paid_by", nullable = false, length = 30)
    private CostPayer costPaidBy;

    @Column(name = "allows_pay_on_delivery", nullable = false)
    private boolean allowsPayOnDelivery;

    @Column(name = "transit_days")
    private Integer transitDays;

    @Column(name = "same_day_cutoff", length = 5)
    private String sameDayCutoff;

    @Column(name = "is_active", nullable = false)
    private boolean isActive;

    protected DeliveryMethod() {}

    Long getId() {
        return id;
    }

    String getCode() {
        return code;
    }

    String getName() {
        return name;
    }

    DeliveryZone getZone() {
        return zone;
    }

    BigDecimal getDefaultFee() {
        return defaultFee;
    }

    BigDecimal getDefaultCost() {
        return defaultCost;
    }

    CostPayer getCostPaidBy() {
        return costPaidBy;
    }

    boolean isAllowsPayOnDelivery() {
        return allowsPayOnDelivery;
    }

    Integer getTransitDays() {
        return transitDays;
    }

    String getSameDayCutoff() {
        return sameDayCutoff;
    }

    boolean isActive() {
        return isActive;
    }

    void update(
            String name,
            DeliveryZone zone,
            BigDecimal defaultFee,
            BigDecimal defaultCost,
            CostPayer costPaidBy,
            boolean allowsPayOnDelivery,
            Integer transitDays,
            String sameDayCutoff,
            boolean isActive) {
        this.name = name;
        this.zone = zone;
        this.defaultFee = defaultFee;
        this.defaultCost = defaultCost;
        this.costPaidBy = costPaidBy;
        this.allowsPayOnDelivery = allowsPayOnDelivery;
        this.transitDays = transitDays;
        this.sameDayCutoff = sameDayCutoff;
        this.isActive = isActive;
    }
}
