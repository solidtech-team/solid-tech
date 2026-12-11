package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Minimal read-only view of {@code stock_receipt_items} for supplier arrival stats until RCV-2. */
@Entity
@Table(name = "stock_receipt_items")
class SupplierReceiptItem {

    @Id private Long id;

    @Column(name = "receipt_id", nullable = false)
    private Long receiptId;

    @Column(name = "supplier_id")
    private Long supplierId;

    protected SupplierReceiptItem() {}

    Long getId() {
        return id;
    }

    Long getReceiptId() {
        return receiptId;
    }

    Long getSupplierId() {
        return supplierId;
    }
}
