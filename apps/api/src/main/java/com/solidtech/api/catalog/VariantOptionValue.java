package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/**
 * Links a variant to its chosen option value for one option. The database enforces at most one
 * value per option per variant via {@code UNIQUE(variant_id, option_id)}.
 */
@Entity
@Table(name = "variant_option_values")
@IdClass(VariantOptionValueId.class)
class VariantOptionValue {

    @Id
    @Column(name = "variant_id", nullable = false)
    private Long variantId;

    @Column(name = "option_id", nullable = false)
    private Long optionId;

    @Id
    @Column(name = "option_value_id", nullable = false)
    private Long optionValueId;

    protected VariantOptionValue() {}

    VariantOptionValue(Long variantId, Long optionId, Long optionValueId) {
        this.variantId = variantId;
        this.optionId = optionId;
        this.optionValueId = optionValueId;
    }

    Long getVariantId() {
        return variantId;
    }

    Long getOptionId() {
        return optionId;
    }

    Long getOptionValueId() {
        return optionValueId;
    }
}
