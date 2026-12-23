package com.solidtech.api.inventory;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** Not a {@code JpaRepository} on purpose: movements can be added and read, never deleted. */
interface StockMovementRepository extends Repository<StockMovement, Long> {

    StockMovement save(StockMovement movement);

    /**
     * Newest first. The id gives the true order: movements of one variant are written one at a
     * time, under its row lock.
     */
    Page<StockMovement> findByVariantIdOrderByIdDesc(Long variantId, Pageable pageable);

    /** Across every variant: by time, and by id within the same instant. */
    Page<StockMovement> findByReasonInOrderByCreatedAtDescIdDesc(
            Collection<MovementReason> reasons, Pageable pageable);

    long countByReasonInAndCreatedAtGreaterThanEqual(
            Collection<MovementReason> reasons, Instant since);

    /** The newest movement of each variant that has one. */
    @Query(
            """
            select m from StockMovement m
            where m.id in (
                select max(latest.id) from StockMovement latest
                where latest.variantId in :variantIds
                group by latest.variantId)
            """)
    List<StockMovement> findLastByVariantIds(@Param("variantIds") Collection<Long> variantIds);
}
