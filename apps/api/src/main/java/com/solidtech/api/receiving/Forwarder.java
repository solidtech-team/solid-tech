package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * Forwarder that combines China orders into batches and ships them to Phnom Penh (e.g. LODA by
 * weight, CTT by volume). Archived, never deleted.
 */
@Entity
@Table(name = "forwarders")
class Forwarder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "name", nullable = false, length = 50)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "fee_basis", nullable = false, length = 30)
    private FeeBasis feeBasis;

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "note")
    private String note;

    protected Forwarder() {}

    Forwarder(String name, FeeBasis feeBasis, String note) {
        this.name = name;
        this.feeBasis = feeBasis;
        this.isActive = true;
        this.note = note;
    }

    Long getId() {
        return id;
    }

    String getName() {
        return name;
    }

    FeeBasis getFeeBasis() {
        return feeBasis;
    }

    boolean isActive() {
        return isActive;
    }

    String getNote() {
        return note;
    }

    void update(String name, FeeBasis feeBasis, String note) {
        this.name = name;
        this.feeBasis = feeBasis;
        this.note = note;
    }

    void setActive(boolean active) {
        this.isActive = active;
    }
}
