package com.solidtech.api.catalog;

import java.io.Serializable;
import java.util.Objects;

/** Composite primary key for {@link VariantOptionValue}. */
final class VariantOptionValueId implements Serializable {

    private Long variantId;
    private Long optionValueId;

    VariantOptionValueId() {}

    VariantOptionValueId(Long variantId, Long optionValueId) {
        this.variantId = variantId;
        this.optionValueId = optionValueId;
    }

    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof VariantOptionValueId that)) {
            return false;
        }
        return Objects.equals(variantId, that.variantId)
                && Objects.equals(optionValueId, that.optionValueId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(variantId, optionValueId);
    }
}
