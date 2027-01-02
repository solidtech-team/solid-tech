package com.solidtech.api.payments;

/**
 * How a customer paid (business-flow, Payments and currency). The constants match the database
 * CHECK constraint ({@code payments_method_check}).
 */
public enum PaymentMethod {
    cash,
    aba,
    exchange_credit
}
