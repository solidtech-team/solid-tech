package com.solidtech.api.receiving;

/**
 * Lifecycle status of a China order (docs/business-flow.md, "Receiving and costing", step 3). The
 * constants match the database CHECK constraint ({@code china_orders_status_check}).
 */
public enum ChinaOrderStatus {
    ordered,
    arrived,
    cancelled
}
