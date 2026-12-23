package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

/**
 * One variant line on a China order (docs/business-flow.md, "Receiving and costing", step 3).
 * {@code unit_price_cny} may be {@code 0.00} for free replacement units.
 */
@Entity
@Table(name = "china_order_items")
class ChinaOrderItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "china_order_id", nullable = false)
    private Long chinaOrderId;

    @Column(name = "variant_id", nullable = false)
    private Long variantId;

    @Column(name = "product_link_id")
    private Long productLinkId;

    @Column(name = "quantity", nullable = false)
    private int quantity;

    @Column(name = "unit_price_cny", nullable = false, precision = 10, scale = 2)
    private BigDecimal unitPriceCny;

    protected ChinaOrderItem() {}

    ChinaOrderItem(
            Long chinaOrderId,
            Long variantId,
            Long productLinkId,
            int quantity,
            BigDecimal unitPriceCny) {
        this.chinaOrderId = chinaOrderId;
        this.variantId = variantId;
        this.productLinkId = productLinkId;
        this.quantity = quantity;
        this.unitPriceCny = unitPriceCny;
    }

    Long getId() {
        return id;
    }

    Long getChinaOrderId() {
        return chinaOrderId;
    }

    Long getVariantId() {
        return variantId;
    }

    Long getProductLinkId() {
        return productLinkId;
    }

    int getQuantity() {
        return quantity;
    }

    BigDecimal getUnitPriceCny() {
        return unitPriceCny;
    }

    void update(Long productLinkId, int quantity, BigDecimal unitPriceCny) {
        this.productLinkId = productLinkId;
        this.quantity = quantity;
        this.unitPriceCny = unitPriceCny;
    }
}
