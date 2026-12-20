package com.solidtech.api.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** A selectable value under a product option, such as Black or 1m (business-flow, Catalog). */
@Entity
@Table(name = "option_values")
class OptionValue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "option_id", nullable = false)
    private Long optionId;

    @Column(name = "value", nullable = false, length = 50)
    private String value;

    @Column(name = "position", nullable = false)
    private int position;

    protected OptionValue() {}

    OptionValue(Long optionId, String value, int position) {
        this.optionId = optionId;
        this.value = value;
        this.position = position;
    }

    Long getId() {
        return id;
    }

    Long getOptionId() {
        return optionId;
    }

    String getValue() {
        return value;
    }

    void setValue(String value) {
        this.value = value;
    }

    int getPosition() {
        return position;
    }

    void setPosition(int position) {
        this.position = position;
    }
}
