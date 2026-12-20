package com.solidtech.api.inventory;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Public service for inventory stock availability; other modules talk through this service only.
 */
@Service
public class InventoryService {

    private final StockReservationRepository reservationRepository;

    InventoryService(StockReservationRepository reservationRepository) {
        this.reservationRepository = reservationRepository;
    }

    /**
     * Returns active unexpired reserved quantities keyed by variant id (business-flow, Reservations
     * and overselling: available stock = on hand minus active unexpired reservations).
     */
    @Transactional(readOnly = true)
    public Map<Long, Integer> reservedQuantitiesByVariantIds(Collection<Long> variantIds) {
        if (variantIds == null || variantIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, Integer> reservedByVariant = new HashMap<>();
        for (StockReservationRepository.VariantReservedQuantity row :
                reservationRepository.sumActiveUnexpiredByVariantIdIn(variantIds)) {
            long total = row.getReservedQuantity() != null ? row.getReservedQuantity() : 0L;
            reservedByVariant.put(row.getVariantId(), Math.toIntExact(total));
        }
        return Map.copyOf(reservedByVariant);
    }
}
