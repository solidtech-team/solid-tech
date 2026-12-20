package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ReservedStock;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Supplies active unexpired reservation counts to {@code catalog} without a cyclic dependency. */
@Component
class ReservationLookup implements ReservedStock {

    private final StockReservationRepository reservationRepository;

    ReservationLookup(StockReservationRepository reservationRepository) {
        this.reservationRepository = reservationRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, Integer> quantitiesByVariantIds(Collection<Long> variantIds) {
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
