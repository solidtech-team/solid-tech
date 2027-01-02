package com.solidtech.api.payments;

import com.solidtech.api.orders.OrderService;
import com.solidtech.api.orders.OrderService.OrderForPayments;
import com.solidtech.api.orders.PaymentStatus;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

/** Public service for payments; other modules talk through this service only. */
@Service
@Validated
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
            PaymentStatus paymentStatus,
            BigDecimal paid,
            BigDecimal leftToPay,
            BigDecimal leftToPayKhr,
            boolean acceptsPayments,
            List<PaymentView> items) {}

    private static final BigDecimal KHR_STEP = BigDecimal.valueOf(100);

    private final PaymentRepository repository;
    private final OrderService orderService;
    private final StaffService staffService;
    private final Clock clock;

    PaymentService(
            PaymentRepository repository,
            OrderService orderService,
            StaffService staffService,
            Clock clock) {
        this.repository = repository;
        this.orderService = orderService;
        this.staffService = staffService;
        this.clock = clock;
    }

    /**
     * What is paid and what is left. Riel use the rate saved on the order, never the setting
     * (business-flow, Payments and currency).
     */
    @Transactional(readOnly = true)
    public OrderPaymentsView getForOrder(Long orderId) {
        return toView(orderService.findForPayments(orderId));
    }

    /**
     * Saves money a customer paid, in dollars or riel, at the order's own rate (business-flow,
     * Payments and currency). {@code leftToPaySeen} is what the staff member saw as left to pay:
     * the same payment sent again no longer matches, so it is never saved twice.
     */
    @Transactional
    public OrderPaymentsView record(
            Long orderId,
            PaymentMethod method,
            PaymentCurrency currency,
            @Positive BigDecimal amount,
            BigDecimal leftToPaySeen,
            Long staffId) {
        OrderForPayments order = orderService.lockForPayment(orderId);
        // Read after the lock, so a payment saved while this one waited is counted.
        BigDecimal leftToPay = leftToPay(order, sumUsd(findPayments(orderId)));
        if (leftToPay.compareTo(leftToPaySeen) != 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PAYMENTS_CHANGED",
                    "Order "
                            + orderId
                            + " has "
                            + leftToPay
                            + " left to pay, not "
                            + leftToPaySeen);
        }
        BigDecimal amountPaid = toCurrencyScale(amount, currency);
        BigDecimal amountUsd = toUsd(amountPaid, currency, order.exchangeRate());
        requireNotAboveLeftToPay(order, amountPaid, currency, leftToPay);

        repository.save(
                new Payment(
                        orderId,
                        method,
                        currency,
                        amountPaid,
                        order.exchangeRate(),
                        amountUsd,
                        staffId,
                        clock.instant()));
        OrderPaymentsView view = toView(order);
        orderService.paymentRecorded(
                orderId,
                new OrderService.RecordedPayment(
                        method.name(),
                        currency.name(),
                        amountPaid,
                        order.exchangeRate(),
                        amountUsd),
                view.paymentStatus(),
                staffId);
        return view;
    }

    private List<Payment> findPayments(Long orderId) {
        return repository.findByOrderIdOrderByPaidAtAscIdAsc(orderId);
    }

    private static BigDecimal sumUsd(List<Payment> payments) {
        return payments.stream()
                .map(Payment::getAmountUsd)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Never below 0: riel rounded up can pay a few cents more than the total. */
    private static BigDecimal leftToPay(OrderForPayments order, BigDecimal paid) {
        return order.total().subtract(paid).max(BigDecimal.ZERO);
    }

    /** Cents for dollars, whole riel for riel. */
    private static BigDecimal toCurrencyScale(BigDecimal amount, PaymentCurrency currency) {
        if (currency == PaymentCurrency.USD) {
            return amount.setScale(2, RoundingMode.UNNECESSARY);
        }
        if (amount.stripTrailingZeros().scale() > 0) {
            throw amountInvalid(amount + " riel is not a whole amount");
        }
        return amount.setScale(0, RoundingMode.UNNECESSARY);
    }

    /** Riel are worth their dollars at the order's rate, rounded to the nearest cent. */
    private static BigDecimal toUsd(
            BigDecimal amount, PaymentCurrency currency, BigDecimal exchangeRate) {
        if (currency == PaymentCurrency.USD) {
            return amount;
        }
        BigDecimal amountUsd = amount.divide(exchangeRate, 2, RoundingMode.HALF_UP);
        if (amountUsd.signum() == 0) {
            throw amountInvalid(amount + " riel is worth less than a cent");
        }
        return amountUsd;
    }

    private static ApiException amountInvalid(String detail) {
        return new ApiException(HttpStatus.CONFLICT, "PAYMENT_AMOUNT_INVALID", detail);
    }

    /** Riel are compared with the suggested amount, which is rounded up, and not in dollars. */
    private static void requireNotAboveLeftToPay(
            OrderForPayments order,
            BigDecimal amount,
            PaymentCurrency currency,
            BigDecimal leftToPay) {
        BigDecimal most =
                switch (currency) {
                    case USD -> leftToPay;
                    case KHR -> suggestedKhr(leftToPay, order.exchangeRate());
                };
        if (amount.compareTo(most) > 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PAYMENT_ABOVE_LEFT_TO_PAY",
                    "Order " + order.id() + " has " + most + " " + currency + " left to pay");
        }
    }

    private static PaymentStatus statusOf(OrderForPayments order, BigDecimal paid) {
        if (paid.signum() == 0) {
            return PaymentStatus.unpaid;
        }
        return paid.compareTo(order.total()) < 0
                ? PaymentStatus.partially_paid
                : PaymentStatus.paid;
    }

    /** Rounded up to the next 100 riel: $15.05 at 4100 is 61,705 riel, so 61,800. */
    private static BigDecimal suggestedKhr(BigDecimal usd, BigDecimal exchangeRate) {
        return usd.multiply(exchangeRate)
                .divide(KHR_STEP, 0, RoundingMode.CEILING)
                .multiply(KHR_STEP);
    }

    /**
     * The payment status follows from the payments read here, not from the one saved on the order,
     * which was read a moment earlier and can miss a payment saved in between.
     */
    private OrderPaymentsView toView(OrderForPayments order) {
        List<Payment> payments = findPayments(order.id());
        BigDecimal paid = sumUsd(payments);
        BigDecimal leftToPay = leftToPay(order, paid);
        return new OrderPaymentsView(
                order,
                statusOf(order, paid),
                paid,
                leftToPay,
                suggestedKhr(leftToPay, order.exchangeRate()),
                order.status().takesPayments() && leftToPay.signum() > 0,
                toViews(payments));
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
