package com.solidtech.api.orders;

/** Where an order is in its life (business-flow, Order lifecycle). */
public enum OrderStatus {
    pending,
    acknowledged,
    confirmed,
    completed,
    cancelled,
    expired;

    /** An expired order takes one again once it is reactivated. */
    public boolean takesPayments() {
        return this == pending || this == acknowledged || this == confirmed;
    }
}
