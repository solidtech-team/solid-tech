package com.solidtech.api.inventory;

/** Lifecycle state of a stock reservation row (business-flow, Reservations and overselling). */
enum ReservationStatus {
    active,
    converted,
    released,
    expired
}
