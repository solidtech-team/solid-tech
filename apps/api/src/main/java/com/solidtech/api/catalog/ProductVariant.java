package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import org.hibernate.annotations.DynamicUpdate;

/**
 * A concrete sellable variant of a product. Products with no options still get one default variant.
 * Stock is never mutated here: only inventory stock movements change {@code stock_on_hand}.
 */
@Entity
@DynamicUpdate // a price edit must never write stock_on_hand or avg_cost back
@Table(name = "product_variants")
class ProductVariant {

    private static final BigDecimal ZERO_COST =
            BigDecimal.ZERO.setScale(4, RoundingMode.UNNECESSARY);

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "product_id", nullable = false)
    private Long productId;

    @Column(name = "price", nullable = false, precision = 10, scale = 2)
    private BigDecimal price;

    @Column(name = "avg_cost", nullable = false, precision = 12, scale = 4)
    private BigDecimal avgCost = ZERO_COST;

    @Column(name = "stock_on_hand", nullable = false)
    private int stockOnHand = 0;

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected ProductVariant() {}

    ProductVariant(Long productId, BigDecimal price) {
        this.productId = productId;
        this.price = price;
        this.avgCost = ZERO_COST;
        this.stockOnHand = 0;
        this.isActive = true;
    }

    Long getId() {
        return id;
    }

    Long getProductId() {
        return productId;
    }

    BigDecimal getPrice() {
        return price;
    }

    void setPrice(BigDecimal price) {
        this.price = price;
    }

    BigDecimal getAvgCost() {
        return avgCost;
    }

    int getStockOnHand() {
        return stockOnHand;
    }

    boolean isActive() {
        return isActive;
    }

    void setActive(boolean active) {
        this.isActive = active;
    }
}
