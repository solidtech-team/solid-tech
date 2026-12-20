package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** One photo in a product's photo pool. The files are in ImageStorage, under the key. */
@Entity
@Table(name = "product_images")
class ProductImage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "product_id", nullable = false)
    private Long productId;

    @Column(name = "storage_key", nullable = false, length = 500)
    private String storageKey;

    protected ProductImage() {}

    ProductImage(Long productId, String storageKey) {
        this.productId = productId;
        this.storageKey = storageKey;
    }

    Long getId() {
        return id;
    }

    Long getProductId() {
        return productId;
    }

    String getStorageKey() {
        return storageKey;
    }
}
