package com.solidtech.api.inventory;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Generated;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * One line of the stock ledger. A movement is never edited or deleted: it has no setters, and a
 * mistake is fixed with a new movement. The links to an order line, box line or return arrive with
 * the stories that write them.
 */
@Entity
@Immutable
@Table(name = "stock_movements")
class StockMovement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "variant_id", nullable = false)
    private Long variantId;

    @Column(name = "quantity_change", nullable = false)
    private int quantityChange;

    @Column(name = "stock_after", nullable = false)
    private int stockAfter;

    @Enumerated(EnumType.STRING)
    @Column(name = "reason", nullable = false, length = 30)
    private MovementReason reason;

    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name = "note")
    private String note;

    /** Null when the system made the change (a website order). */
    @Column(name = "created_by")
    private Long createdBy;

    @Generated // set by the database and read back after the insert
    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    protected StockMovement() {}

    StockMovement(
            Long variantId,
            int quantityChange,
            int stockAfter,
            MovementReason reason,
            String note,
            Long createdBy) {
        this.variantId = variantId;
        this.quantityChange = quantityChange;
        this.stockAfter = stockAfter;
        this.reason = reason;
        this.note = note;
        this.createdBy = createdBy;
    }

    Long getId() {
        return id;
    }

    Long getVariantId() {
        return variantId;
    }

    int getQuantityChange() {
        return quantityChange;
    }

    int getStockAfter() {
        return stockAfter;
    }

    MovementReason getReason() {
        return reason;
    }

    String getNote() {
        return note;
    }

    Long getCreatedBy() {
        return createdBy;
    }

    Instant getCreatedAt() {
        return createdAt;
    }
}
