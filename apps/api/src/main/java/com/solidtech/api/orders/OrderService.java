package com.solidtech.api.orders;

import com.solidtech.api.inventory.ReservationService;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for orders; other modules talk through this service only. */
@Service
public class OrderService {

    private final OrderRepository repository;
    private final OrderEventRepository eventRepository;
    private final ReservationService reservationService;

    OrderService(
            OrderRepository repository,
            OrderEventRepository eventRepository,
            ReservationService reservationService) {
        this.repository = repository;
        this.eventRepository = eventRepository;
        this.reservationService = reservationService;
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
        order.setStatus(OrderStatus.expired);
        eventRepository.save(
                new OrderEvent(
                        orderId,
                        null,
                        "expired",
                        Map.of("status", Map.of("before", before, "after", OrderStatus.expired))));
    }
}
