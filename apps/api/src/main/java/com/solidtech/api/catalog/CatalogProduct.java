package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Minimal read-only view of {@code products} for active-product counts on categories until the
 * product CRUD story (CAT-2) introduces the full entity in this same {@code catalog} module.
 */
@Entity
@Table(name = "products")
class CatalogProduct {

    @Id private Long id;

    @Column(name = "category_id", nullable = false)
    private Long categoryId;

    @Column(name = "is_active", nullable = false)
    private boolean isActive;

    protected CatalogProduct() {}

    Long getId() {
        return id;
    }

    Long getCategoryId() {
        return categoryId;
    }

    boolean isActive() {
        return isActive;
    }
}
