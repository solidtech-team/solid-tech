package com.solidtech.api.payments;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/**
 * Money received for an order, in the currency it was paid in. It is never edited or deleted. The
 * type column arrives with refunds (PAY-2, #77).
 */
@Entity
@Immutable
@Table(name = "payments")
class Payment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, length = 30)
    private PaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(name = "currency", nullable = false, length = 30)
    private PaymentCurrency currency;

    /** In {@link #currency}. */
    @Column(name = "amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    /** Riel per dollar used for this payment. */
    @Column(name = "exchange_rate", nullable = false, precision = 10, scale = 2)
    private BigDecimal exchangeRate;

    @Column(name = "amount_usd", nullable = false, precision = 10, scale = 2)
    private BigDecimal amountUsd;

    /** The staff member who recorded it, when one did. */
    @Column(name = "received_by")
    private Long receivedBy;

    @Column(name = "paid_at", nullable = false)
    private Instant paidAt;

    protected Payment() {}

    Payment(
            Long orderId,
            PaymentMethod method,
            PaymentCurrency currency,
            BigDecimal amount,
            BigDecimal exchangeRate,
            BigDecimal amountUsd,
            Long receivedBy,
            Instant paidAt) {
        this.orderId = orderId;
        this.method = method;
        this.currency = currency;
        this.amount = amount;
        this.exchangeRate = exchangeRate;
        this.amountUsd = amountUsd;
        this.receivedBy = receivedBy;
        this.paidAt = paidAt;
    }

    Long getId() {
        return id;
    }

    PaymentMethod getMethod() {
        return method;
    }

    PaymentCurrency getCurrency() {
        return currency;
    }

    BigDecimal getAmount() {
        return amount;
    }

    BigDecimal getExchangeRate() {
        return exchangeRate;
    }

    BigDecimal getAmountUsd() {
        return amountUsd;
    }

    Long getReceivedBy() {
        return receivedBy;
    }

    Instant getPaidAt() {
        return paidAt;
    }
}
