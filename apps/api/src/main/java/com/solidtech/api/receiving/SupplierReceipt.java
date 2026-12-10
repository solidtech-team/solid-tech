package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** Minimal read-only view of {@code stock_receipts} for supplier arrival stats until RCV-2. */
@Entity
@Table(name = "stock_receipts")
class SupplierReceipt {

    @Id private Long id;

    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;

    protected SupplierReceipt() {}

    Long getId() {
        return id;
    }

    Instant getReceivedAt() {
        return receivedAt;
    }
}
