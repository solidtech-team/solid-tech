package com.solidtech.api.inventory;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface StockReservationRepository extends JpaRepository<StockReservation, Long> {

    interface VariantReservedQuantity {
        Long getVariantId();

        Long getReservedQuantity();
    }

    @Query(
            """
            select r.variantId as variantId, sum(r.quantity) as reservedQuantity
            from StockReservation r
            where r.variantId in :variantIds
              and r.status = com.solidtech.api.inventory.ReservationStatus.active
              and r.expiresAt > current_timestamp
            group by r.variantId
            """)
    List<VariantReservedQuantity> sumActiveUnexpiredByVariantIdIn(
            @Param("variantIds") Collection<Long> variantIds);

    @Query(
            """
            select r.variantId as variantId, sum(r.quantity) as reservedQuantity
            from StockReservation r
            where r.status = com.solidtech.api.inventory.ReservationStatus.active
              and r.expiresAt > current_timestamp
            group by r.variantId
            """)
    List<VariantReservedQuantity> sumActiveUnexpired();
}
