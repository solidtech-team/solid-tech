package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

/**
 * A sellable catalog product. Archived, never deleted, so past orders keep their history.
 *
 * <p>{@code @DynamicUpdate} writes only the columns that changed: an admin can save the details
 * while photos are still uploading, and one must not put back the other's old values.
 */
@Entity
@DynamicUpdate
@Table(name = "products")
class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "category_id", nullable = false)
    private Long categoryId;

    @Column(name = "name", nullable = false, length = 150)
    private String name;

    @Column(name = "slug", nullable = false, length = 170, unique = true)
    private String slug;

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "description")
    private String description;

    @Column(name = "warranty_days", nullable = false)
    private int warrantyDays;

    @Column(name = "flat_delivery_fee", precision = 10, scale = 2)
    private BigDecimal flatDeliveryFee;

    @Column(name = "thumbnail_image_id")
    private Long thumbnailImageId;

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp(source = SourceType.DB)
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Product() {}

    Product(
            Long categoryId,
            String name,
            String slug,
            String description,
            int warrantyDays,
            BigDecimal flatDeliveryFee) {
        this.categoryId = categoryId;
        this.name = name;
        this.slug = slug;
        this.description = description;
        this.warrantyDays = warrantyDays;
        this.flatDeliveryFee = flatDeliveryFee;
        this.isActive = true;
    }

    Long getId() {
        return id;
    }

    Long getCategoryId() {
        return categoryId;
    }

    void setCategoryId(Long categoryId) {
        this.categoryId = categoryId;
    }

    String getName() {
        return name;
    }

    void setName(String name) {
        this.name = name;
    }

    String getSlug() {
        return slug;
    }

    String getDescription() {
        return description;
    }

    void setDescription(String description) {
        this.description = description;
    }

    int getWarrantyDays() {
        return warrantyDays;
    }

    void setWarrantyDays(int warrantyDays) {
        this.warrantyDays = warrantyDays;
    }

    BigDecimal getFlatDeliveryFee() {
        return flatDeliveryFee;
    }

    void setFlatDeliveryFee(BigDecimal flatDeliveryFee) {
        this.flatDeliveryFee = flatDeliveryFee;
    }

    Long getThumbnailImageId() {
        return thumbnailImageId;
    }

    void setThumbnailImageId(Long thumbnailImageId) {
        this.thumbnailImageId = thumbnailImageId;
    }

    boolean isActive() {
        return isActive;
    }

    void setActive(boolean active) {
        this.isActive = active;
    }
}
