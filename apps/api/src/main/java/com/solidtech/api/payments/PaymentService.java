package com.solidtech.api.payments;

import com.solidtech.api.orders.OrderService;
import com.solidtech.api.orders.OrderService.OrderForPayments;
import com.solidtech.api.staff.StaffService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for payments; other modules talk through this service only. */
@Service
public class PaymentService {

    public record PaymentView(
            Long id,
            PaymentMethod method,
            PaymentCurrency currency,
            BigDecimal amount,
            BigDecimal exchangeRate,
            BigDecimal amountUsd,
            String receivedByName,
            Instant paidAt) {}

    /** An order with its payments, oldest first, and what is left to pay in both currencies. */
    public record OrderPaymentsView(
            OrderForPayments order,
            BigDecimal paid,
            BigDecimal leftToPay,
            BigDecimal leftToPayKhr,
            List<PaymentView> items) {}

    private static final BigDecimal KHR_STEP = BigDecimal.valueOf(100);

    private final PaymentRepository repository;
    private final OrderService orderService;
    private final StaffService staffService;

    PaymentService(
            PaymentRepository repository, OrderService orderService, StaffService staffService) {
        this.repository = repository;
        this.orderService = orderService;
        this.staffService = staffService;
    }

    /**
     * What is paid and what is left. Riel use the rate saved on the order, never the setting
     * (business-flow, Payments and currency).
     */
    @Transactional(readOnly = true)
    public OrderPaymentsView getForOrder(Long orderId) {
        OrderForPayments order = orderService.findForPayments(orderId);
        List<Payment> payments = repository.findByOrderIdOrderByPaidAtAscIdAsc(orderId);
        BigDecimal paid =
                payments.stream()
                        .map(Payment::getAmountUsd)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
        // Riel rounded up can pay a few cents more than the total.
        BigDecimal leftToPay = order.total().subtract(paid).max(BigDecimal.ZERO);
        return new OrderPaymentsView(
                order,
                paid,
                leftToPay,
                suggestedKhr(leftToPay, order.exchangeRate()),
                toViews(payments));
    }

    /** Rounded up to the next 100 riel: $15.05 at 4100 is 61,705 riel, so 61,800. */
    private static BigDecimal suggestedKhr(BigDecimal usd, BigDecimal exchangeRate) {
        return usd.multiply(exchangeRate)
                .divide(KHR_STEP, 0, RoundingMode.CEILING)
                .multiply(KHR_STEP);
    }

    private List<PaymentView> toViews(List<Payment> payments) {
        Map<Long, String> names =
                staffService.namesById(
                        payments.stream()
                                .map(Payment::getReceivedBy)
                                .filter(Objects::nonNull)
                                .distinct()
                                .toList());
        return payments.stream()
                .map(payment ->
                        new PaymentView(
                                payment.getId(),
                                payment.getMethod(),
                                payment.getCurrency(),
                                payment.getAmount(),
                                payment.getExchangeRate(),
                                payment.getAmountUsd(),
                                payment.getReceivedBy() == null
                                        ? null
                                        : names.get(payment.getReceivedBy()),
                                payment.getPaidAt()))
                .toList();
    }
}
