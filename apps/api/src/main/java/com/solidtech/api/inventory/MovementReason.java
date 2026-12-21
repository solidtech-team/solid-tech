package com.solidtech.api.inventory;

/**
 * Why stock changed (docs/business-flow.md, "Stock ledger"). The constants match the database CHECK
 * constraint ({@code stock_movements_reason_check}).
 */
public enum MovementReason {
    received,
    sale,
    sale_cancelled,
    return_restock,
    warranty_replacement,
    damaged,
    gift,
    count_correction
}
