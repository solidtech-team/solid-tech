package com.solidtech.api.catalog;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ProductVariantRepository extends JpaRepository<ProductVariant, Long> {

    List<ProductVariant> findByProductIdOrderByIdAsc(Long productId);

    List<ProductVariant> findByProductIdInOrderByProductIdAscIdAsc(Collection<Long> productIds);

    /** Locks the variant until the transaction ends, so changes to its stock happen in turn. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select v from ProductVariant v where v.id = :id")
    Optional<ProductVariant> findByIdForUpdate(@Param("id") Long id);

    /** Changes nothing and returns 0 when the stock would go below zero. */
    @Modifying
    @Query(
            """
            update ProductVariant v
            set v.stockOnHand = v.stockOnHand + :change
            where v.id = :id and v.stockOnHand + :change >= 0
            """)
    int changeStockOnHand(@Param("id") Long id, @Param("change") int change);

    /** The number in the database, not the one an already loaded entity still holds. */
    @Query("select v.stockOnHand from ProductVariant v where v.id = :id")
    int findStockOnHand(@Param("id") Long id);
}
