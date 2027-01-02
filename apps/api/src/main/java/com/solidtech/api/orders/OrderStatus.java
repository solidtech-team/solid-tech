package com.solidtech.api.orders;

/** Where an order is in its life (business-flow, Order lifecycle). */
public enum OrderStatus {
    pending,
    acknowledged,
    confirmed,
    completed,
    cancelled,
    expired
}
