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

/**
 * The units one line of a website order holds. They count as held only while the row is {@code
 * active} and {@code expires_at} hasn't passed (business-flow, Reservations and overselling).
 */
@Entity
@Table(name = "stock_reservations")
class StockReservation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Column(name = "order_item_id", nullable = false)
    private Long orderItemId;

    @Column(name = "variant_id", nullable = false)
    private Long variantId;

    @Column(name = "quantity", nullable = false)
    private int quantity;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private ReservationStatus status;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    protected StockReservation() {}

    StockReservation(
            Long orderId, Long orderItemId, Long variantId, int quantity, Instant expiresAt) {
        this.orderId = orderId;
        this.orderItemId = orderItemId;
        this.variantId = variantId;
        this.quantity = quantity;
        this.status = ReservationStatus.active;
        this.expiresAt = expiresAt;
    }

    Long getId() {
        return id;
    }

    Long getVariantId() {
        return variantId;
    }

    int getQuantity() {
        return quantity;
    }

    ReservationStatus getStatus() {
        return status;
    }

    Instant getExpiresAt() {
        return expiresAt;
    }
}
