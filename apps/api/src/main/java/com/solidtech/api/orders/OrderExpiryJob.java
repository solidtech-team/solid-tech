package com.solidtech.api.orders;

import com.solidtech.api.inventory.ReservationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Expires the orders whose hold has ended. Their stock is free the moment the hold ends, whatever
 * this job does; the order shows it at the next run.
 */
@Component
class OrderExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(OrderExpiryJob.class);

    private final ReservationService reservationService;
    private final OrderService orderService;

    OrderExpiryJob(ReservationService reservationService, OrderService orderService) {
        this.reservationService = reservationService;
        this.orderService = orderService;
    }

    @Scheduled(cron = "${solidtech.orders.expiry-cron}")
    void expireOrders() {
        for (Long orderId : reservationService.orderIdsWithEndedHolds()) {
            try {
                orderService.expire(orderId);
            } catch (RuntimeException ex) {
                // One bad order must not keep the others from expiring. The next run tries it
                // again.
                log.error("Order {} could not be expired", orderId, ex);
            }
        }
    }
}
