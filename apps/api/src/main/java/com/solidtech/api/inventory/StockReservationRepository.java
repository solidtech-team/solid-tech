package com.solidtech.api.inventory;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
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

    @Query(
            """
            select distinct r.orderId
            from StockReservation r
            where r.status = com.solidtech.api.inventory.ReservationStatus.active
              and r.expiresAt <= current_timestamp
            """)
    List<Long> findOrderIdsWithEndedHolds();

    /** Changes nothing and returns 0 when the order has no active reservation past its time. */
    @Modifying
    @Query(
            """
            update StockReservation r
            set r.status = com.solidtech.api.inventory.ReservationStatus.expired
            where r.orderId = :orderId
              and r.status = com.solidtech.api.inventory.ReservationStatus.active
              and r.expiresAt <= current_timestamp
            """)
    int expireEndedHolds(@Param("orderId") Long orderId);

    @Query(
            """
            select distinct r.variantId
            from StockReservation r
            where r.orderId = :orderId
              and r.status = com.solidtech.api.inventory.ReservationStatus.active
            order by r.variantId
            """)
    List<Long> findActiveVariantIds(@Param("orderId") Long orderId);

    /**
     * Changes nothing and returns 0 when none of the order's reservations is held at {@code now}.
     */
    @Modifying
    @Query(
            """
            update StockReservation r
            set r.expiresAt = :newEnd
            where r.orderId = :orderId
              and r.status = com.solidtech.api.inventory.ReservationStatus.active
              and r.expiresAt > :now
            """)
    int moveEndOfRunningHolds(
            @Param("orderId") Long orderId,
            @Param("now") Instant now,
            @Param("newEnd") Instant newEnd);
}
