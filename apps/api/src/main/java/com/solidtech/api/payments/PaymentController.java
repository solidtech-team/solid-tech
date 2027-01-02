package com.solidtech.api.payments;

import com.solidtech.api.generated.api.PaymentsApi;
import com.solidtech.api.generated.model.Currency;
import com.solidtech.api.generated.model.OrderPayments;
import com.solidtech.api.generated.model.OrderStatus;
import com.solidtech.api.generated.model.Payment;
import com.solidtech.api.generated.model.PaymentMethod;
import com.solidtech.api.generated.model.PaymentStatus;
import com.solidtech.api.generated.model.RecordPaymentRequest;
import com.solidtech.api.orders.OrderService.OrderForPayments;
import com.solidtech.api.platform.security.CurrentStaff;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

/**
 * Every staff member reads and records an order's payments (business-flow, Payments and currency).
 */
@RestController
class PaymentController implements PaymentsApi {

    private final PaymentService service;
    private final CurrentStaff currentStaff;

    PaymentController(PaymentService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    public ResponseEntity<OrderPayments> getOrderPayments(Long orderId) {
        return ResponseEntity.ok(toModel(service.getForOrder(orderId)));
    }

    @Override
    public ResponseEntity<OrderPayments> recordPayment(Long orderId, RecordPaymentRequest request) {
        PaymentService.OrderPaymentsView view =
                service.record(
                        orderId,
                        com.solidtech.api.payments.PaymentMethod.valueOf(
                                request.getMethod().getValue()),
                        PaymentCurrency.valueOf(request.getCurrency().getValue()),
                        new BigDecimal(request.getAmount()),
                        new BigDecimal(request.getLeftToPaySeen()),
                        currentStaff.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(view));
    }

    private static OrderPayments toModel(PaymentService.OrderPaymentsView view) {
        OrderForPayments order = view.order();
        return new OrderPayments(
                order.id(),
                order.orderCode(),
                OrderStatus.fromValue(order.status().name()),
                PaymentStatus.fromValue(view.paymentStatus().name()),
                formatUsd(order.total()),
                formatUsd(view.paid()),
                formatUsd(view.leftToPay()),
                formatKhr(view.leftToPayKhr()),
                order.exchangeRate().intValueExact(),
                view.acceptsPayments(),
                view.items().stream().map(PaymentController::toPaymentModel).toList());
    }

    private static Payment toPaymentModel(PaymentService.PaymentView view) {
        return new Payment(
                view.id(),
                PaymentMethod.fromValue(view.method().name()),
                Currency.fromValue(view.currency().name()),
                switch (view.currency()) {
                    case USD -> formatUsd(view.amount());
                    case KHR -> formatKhr(view.amount());
                },
                view.exchangeRate().intValueExact(),
                formatUsd(view.amountUsd()),
                view.receivedByName(),
                OffsetDateTime.ofInstant(view.paidAt(), ZoneOffset.UTC));
    }

    private static String formatUsd(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.UNNECESSARY).toPlainString();
    }

    private static String formatKhr(BigDecimal amount) {
        return amount.setScale(0, RoundingMode.UNNECESSARY).toPlainString();
    }
}
