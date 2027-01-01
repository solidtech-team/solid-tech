package com.solidtech.api.inventory;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Public service for the units that website orders hold. An order's status never proves that its
 * hold is still running, because the order expires a little later than the hold: lock the order,
 * then check the hold itself. All active reservations of one order share one end time, so they are
 * extended together: the order expires as soon as one of them ends.
 */
@Service
public class ReservationService {

    private final StockReservationRepository repository;

    ReservationService(StockReservationRepository repository) {
        this.repository = repository;
    }

    /** The orders that still have an active reservation although its time has passed. */
    @Transactional(readOnly = true)
    public List<Long> orderIdsWithEndedHolds() {
        return repository.findOrderIdsWithEndedHolds();
    }

    /**
     * Expires the order's reservations whose time has passed, and returns how many there were: 0
     * when the hold was extended or used in the meantime. The caller locks the order first and
     * changes its status in the same transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public int expireEndedHolds(Long orderId) {
        return repository.expireEndedHolds(orderId);
    }
}
