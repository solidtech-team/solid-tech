package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * A China platform link where the store buys a product (or one variant of it). Replaced links are
 * marked not current with a reason and stay as history, never deleted. The {@code note} column
 * stays in the table for future use and is intentionally omitted here.
 */
@Entity
@Table(name = "product_links")
class ProductLink {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "product_id", nullable = false)
    private Long productId;

    @Column(name = "variant_id")
    private Long variantId;

    @Enumerated(EnumType.STRING)
    @Column(name = "platform", nullable = false, length = 30)
    private ChinaPlatform platform;

    @Column(name = "url", nullable = false, length = 1000)
    private String url;

    @Column(name = "is_current", nullable = false)
    private boolean isCurrent = true;

    @Column(name = "replaced_at")
    private Instant replacedAt;

    @Column(name = "replaced_by")
    private Long replacedBy;

    @Column(name = "replaced_reason", length = 200)
    private String replacedReason;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected ProductLink() {}

    ProductLink(
            Long productId, Long variantId, ChinaPlatform platform, String url, Long createdBy) {
        this.productId = productId;
        this.variantId = variantId;
        this.platform = platform;
        this.url = url;
        this.isCurrent = true;
        this.createdBy = createdBy;
    }

    Long getId() {
        return id;
    }

    Long getProductId() {
        return productId;
    }

    Long getVariantId() {
        return variantId;
    }

    ChinaPlatform getPlatform() {
        return platform;
    }

    String getUrl() {
        return url;
    }

    boolean isCurrent() {
        return isCurrent;
    }

    Instant getReplacedAt() {
        return replacedAt;
    }

    Long getReplacedBy() {
        return replacedBy;
    }

    String getReplacedReason() {
        return replacedReason;
    }

    Long getCreatedBy() {
        return createdBy;
    }

    Instant getCreatedAt() {
        return createdAt;
    }
}
