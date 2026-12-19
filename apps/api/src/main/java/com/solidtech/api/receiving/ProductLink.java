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
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * A China platform link where the store buys a product (or one variant of it). Replaced links are
 * marked not current and stay as history, never deleted.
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

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "note")
    private String note;

    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected ProductLink() {}

    ProductLink(
            Long productId,
            Long variantId,
            ChinaPlatform platform,
            String url,
            String note,
            Long createdBy) {
        this.productId = productId;
        this.variantId = variantId;
        this.platform = platform;
        this.url = url;
        this.isCurrent = true;
        this.note = note;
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

    void setCurrent(boolean current) {
        isCurrent = current;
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
}
