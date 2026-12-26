package com.solidtech.api.catalog;

import java.io.Serializable;
import java.util.Objects;

/** Composite primary key for {@link VariantImage}. */
final class VariantImageId implements Serializable {

    private Long variantId;
    private Long imageId;

    VariantImageId() {}

    VariantImageId(Long variantId, Long imageId) {
        this.variantId = variantId;
        this.imageId = imageId;
    }

    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof VariantImageId that)) {
            return false;
        }
        return Objects.equals(variantId, that.variantId) && Objects.equals(imageId, that.imageId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(variantId, imageId);
    }
}
