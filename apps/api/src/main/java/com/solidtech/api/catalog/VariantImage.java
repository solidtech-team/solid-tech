package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/** Links one product photo to one variant in display order. */
@Entity
@Table(name = "variant_images")
@IdClass(VariantImageId.class)
class VariantImage {

    @Id
    @Column(name = "variant_id", nullable = false)
    private Long variantId;

    @Id
    @Column(name = "image_id", nullable = false)
    private Long imageId;

    @Column(name = "position", nullable = false)
    private int position;

    protected VariantImage() {}

    VariantImage(Long variantId, Long imageId, int position) {
        this.variantId = variantId;
        this.imageId = imageId;
        this.position = position;
    }

    Long getVariantId() {
        return variantId;
    }

    Long getImageId() {
        return imageId;
    }

    int getPosition() {
        return position;
    }
}
