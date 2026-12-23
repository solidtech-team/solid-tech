package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import org.springframework.data.domain.Persistable;

/** Links one product photo to one variant in display order. */
@Entity
@Table(name = "variant_images")
@IdClass(VariantImageId.class)
class VariantImage implements Persistable<VariantImageId> {

    @Id
    @Column(name = "variant_id", nullable = false)
    private Long variantId;

    @Id
    @Column(name = "image_id", nullable = false)
    private Long imageId;

    @Column(name = "position", nullable = false)
    private int position;

    @Transient private boolean isNew = true;

    protected VariantImage() {}

    VariantImage(Long variantId, Long imageId, int position) {
        this.variantId = variantId;
        this.imageId = imageId;
        this.position = position;
    }

    @Override
    public VariantImageId getId() {
        return new VariantImageId(variantId, imageId);
    }

    @Override
    public boolean isNew() {
        return isNew;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        isNew = false;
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
