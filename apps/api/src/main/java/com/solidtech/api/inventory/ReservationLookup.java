package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ReservedStock;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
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
        return toMap(reservationRepository.sumActiveUnexpiredByVariantIdIn(variantIds));
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, Integer> activeQuantities() {
        return toMap(reservationRepository.sumActiveUnexpired());
    }

    private static Map<Long, Integer> toMap(
            List<StockReservationRepository.VariantReservedQuantity> rows) {
        Map<Long, Integer> reservedByVariant = new HashMap<>();
        for (StockReservationRepository.VariantReservedQuantity row : rows) {
            long total = row.getReservedQuantity() != null ? row.getReservedQuantity() : 0L;
            reservedByVariant.put(row.getVariantId(), Math.toIntExact(total));
        }
        return Map.copyOf(reservedByVariant);
    }
}
