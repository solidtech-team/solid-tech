package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** A product-specific option dimension such as Color or Length (business-flow, Catalog). */
@Entity
@Table(name = "product_options")
class ProductOption {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "product_id", nullable = false)
    private Long productId;

    @Column(name = "name", nullable = false, length = 50)
    private String name;

    @Column(name = "position", nullable = false)
    private int position;

    protected ProductOption() {}

    ProductOption(Long productId, String name, int position) {
        this.productId = productId;
        this.name = name;
        this.position = position;
    }

    Long getId() {
        return id;
    }

    Long getProductId() {
        return productId;
    }

    String getName() {
        return name;
    }

    void setName(String name) {
        this.name = name;
    }

    int getPosition() {
        return position;
    }

    void setPosition(int position) {
        this.position = position;
    }
}
