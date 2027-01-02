package com.solidtech.api.orders;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.inventory.ReservationService;
import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Public service for orders; other modules talk through this service only. */
@Service
public class OrderService {

    /** What the payments module needs to know about an order. */
    public record OrderForPayments(
            Long id,
            String orderCode,
            OrderStatus status,
            BigDecimal total,
            BigDecimal exchangeRate) {}

    /** A saved payment as the order's history shows it. */
    public record RecordedPayment(
            String method,
            String currency,
            BigDecimal amount,
            BigDecimal exchangeRate,
            BigDecimal amountUsd) {}

    /** An older order is reactivated only while the prices of its items are still the same. */
    private static final Duration PRICES_KEPT_FOR = Duration.ofDays(2);

    private final OrderRepository repository;
    private final OrderItemRepository itemRepository;
    private final OrderEventRepository eventRepository;
    private final ReservationService reservationService;
    private final ProductService productService;
    private final Clock clock;

    OrderService(
            OrderRepository repository,
            OrderItemRepository itemRepository,
            OrderEventRepository eventRepository,
            ReservationService reservationService,
            ProductService productService,
            Clock clock) {
        this.repository = repository;
        this.itemRepository = itemRepository;
        this.eventRepository = eventRepository;
        this.reservationService = reservationService;
        this.productService = productService;
        this.clock = clock;
    }

    /**
     * Expires an order nobody confirmed before its hold ended, together with its reservations
     * (business-flow, Reservations and overselling). Does nothing when the hold was extended or
     * used in the meantime.
     */
    @Transactional
    public void expire(Long orderId) {
        // The order is locked before its reservations, as every change to both must do.
        Order order = repository.findByIdForUpdate(orderId).orElseThrow();
        if (reservationService.expireEndedHolds(orderId) == 0) {
            return;
        }
        OrderStatus before = order.getStatus();
        if (before != OrderStatus.pending && before != OrderStatus.acknowledged) {
            return;
        }
        changeStatus(order, OrderStatus.expired, "expired", null);
    }

    /**
     * Makes an expired order pending again and holds all its items, or refuses and changes nothing
     * (business-flow, Reservations and overselling). The order keeps its prices, bundle discounts
     * and delivery fee.
     */
    @Transactional
    public void reactivate(Long orderId, Long staffId) {
        Order order = repository.findByIdForUpdate(orderId).orElseThrow(() -> notFound(orderId));
        if (order.getStatus() != OrderStatus.expired) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ORDER_NOT_EXPIRED",
                    "Order " + orderId + " is " + order.getStatus() + ", not expired");
        }
        List<OrderItem> items = itemRepository.findByOrderId(orderId);
        reservationService.hold(
                orderId,
                items.stream()
                        .map(item ->
                                new ReservationService.HoldLine(
                                        item.getId(), item.getVariantId(), item.getQuantity()))
                        .toList());
        // After the hold, which locks the variants: their prices can't change any more.
        requireUnchangedPrices(order, items);
        changeStatus(order, OrderStatus.pending, "reactivated", staffId);
    }

    @Transactional(readOnly = true)
    public OrderForPayments findForPayments(Long orderId) {
        return toOrderForPayments(
                repository.findById(orderId).orElseThrow(() -> notFound(orderId)));
    }

    /**
     * Locks an order that is about to get a payment, so its payments are saved in turn, and keeps
     * its items held from now on. Refuses when its status takes no payment or its hold has ended
     * (business-flow, Payments and currency, Reservations and overselling).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public OrderForPayments lockForPayment(Long orderId) {
        Order order = repository.findByIdForUpdate(orderId).orElseThrow(() -> notFound(orderId));
        if (order.getStatus() == OrderStatus.expired) {
            throw new ApiException(
                    HttpStatus.CONFLICT, "ORDER_HOLD_ENDED", "Order " + orderId + " is expired");
        }
        if (!order.getStatus().takesPayments()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ORDER_NOT_PAYABLE",
                    "Order " + orderId + " is " + order.getStatus());
        }
        // A confirmed order has taken its stock, so it holds nothing any more.
        if (order.getStatus() != OrderStatus.confirmed) {
            reservationService.keepUntilHandled(orderId);
        }
        return toOrderForPayments(order);
    }

    /**
     * Saves how much of the order is paid now and writes the payment to its history. The order's
     * own status stays: confirming is a separate step. The caller got the order from {@link
     * #lockForPayment} in the same transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void paymentRecorded(
            Long orderId, RecordedPayment payment, PaymentStatus after, Long staffId) {
        Order order = repository.findById(orderId).orElseThrow(() -> notFound(orderId));
        PaymentStatus before = order.getPaymentStatus();
        order.setPaymentStatus(after);
        eventRepository.save(
                new OrderEvent(
                        orderId,
                        staffId,
                        "payment_recorded",
                        Map.of(
                                "payment",
                                Map.of(
                                        "method", payment.method(),
                                        "currency", payment.currency(),
                                        "amount", payment.amount().toPlainString(),
                                        "exchangeRate", payment.exchangeRate().intValueExact(),
                                        "amountUsd", payment.amountUsd().toPlainString()),
                                "paymentStatus",
                                Map.of("before", before, "after", after))));
    }

    private static ApiException notFound(Long orderId) {
        return new ApiException(
                HttpStatus.NOT_FOUND, "NOT_FOUND", "Order " + orderId + " not found");
    }

    private void requireUnchangedPrices(Order order, List<OrderItem> items) {
        Duration age = Duration.between(order.getCreatedAt(), clock.instant());
        if (age.compareTo(PRICES_KEPT_FOR) <= 0) {
            return;
        }
        Map<Long, BigDecimal> pricesNow =
                productService.pricesByIds(items.stream().map(OrderItem::getVariantId).toList());
        boolean changed =
                items.stream()
                        .anyMatch(item ->
                                item.getUnitPrice().compareTo(pricesNow.get(item.getVariantId()))
                                        != 0);
        if (changed) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ORDER_PRICES_CHANGED",
                    "Order "
                            + order.getId()
                            + " is more than 2 days old and a price has changed since");
        }
    }

    /** Every status change is written to the order's history; a null staff id is the system. */
    private void changeStatus(Order order, OrderStatus after, String eventType, Long staffId) {
        OrderStatus before = order.getStatus();
        order.setStatus(after);
        eventRepository.save(
                new OrderEvent(
                        order.getId(),
                        staffId,
                        eventType,
                        Map.of("status", Map.of("before", before, "after", after))));
    }

    private static OrderForPayments toOrderForPayments(Order order) {
        return new OrderForPayments(
                order.getId(),
                order.getOrderCode(),
                order.getStatus(),
                order.getTotal(),
                order.getExchangeRate());
    }
}
