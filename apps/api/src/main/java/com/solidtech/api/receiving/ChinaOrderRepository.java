package com.solidtech.api.receiving;

import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ChinaOrderRepository extends JpaRepository<ChinaOrder, Long> {

    interface OrderSpendRow {
        BigDecimal getCnyPerUsd();

        BigDecimal getChinaShippingCny();

        BigDecimal getItemsTotalCny();
    }

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from ChinaOrder o where o.id = :id")
    Optional<ChinaOrder> findByIdForUpdate(@Param("id") Long id);

    boolean existsByPlatformAndPlatformOrderNoAndStatusNot(
            ChinaPlatform platform, String platformOrderNo, ChinaOrderStatus status);

    boolean existsByPlatformAndPlatformOrderNoAndIdNotAndStatusNot(
            ChinaPlatform platform, String platformOrderNo, Long id, ChinaOrderStatus status);

    @Query(
            """
            select o from ChinaOrder o
            where (:status is null or o.status = :status)
              and (:platform is null or o.platform = :platform)
              and (:filterByIds = false or o.id in :ids)
            order by o.orderedOn desc, o.createdAt desc, o.id desc
            """)
    Page<ChinaOrder> findFiltered(
            @Param("status") ChinaOrderStatus status,
            @Param("platform") ChinaPlatform platform,
            @Param("filterByIds") boolean filterByIds,
            @Param("ids") Collection<Long> ids,
            Pageable pageable);

    @Query(
            """
            select o.id
            from ChinaOrder o
            where lower(o.platformOrderNo) like :pattern escape '\\'
               or exists (
                   select 1 from ChinaTrackingNumber t
                   where t.chinaOrderId = o.id
                     and (lower(t.trackingNo) like :pattern escape '\\'
                          or lower(coalesce(t.carrier, '')) like :pattern escape '\\')
               )
            """)
    List<Long> findIdsMatchingText(@Param("pattern") String pattern);

    Optional<ChinaOrder> findFirstByStatusNotOrderByCreatedAtDescIdDesc(ChinaOrderStatus status);

    @Query("select max(o.createdAt) from ChinaOrder o where o.status <> :cancelled")
    Optional<Instant> findLatestCreatedAtByStatusNot(
            @Param("cancelled") ChinaOrderStatus cancelled);

    @Query(
            """
            select o.cnyPerUsd as cnyPerUsd,
                   coalesce(o.chinaShippingCny, 0) as chinaShippingCny,
                   coalesce(sum(i.unitPriceCny * i.quantity), 0) as itemsTotalCny
            from ChinaOrder o
            left join ChinaOrderItem i on i.chinaOrderId = o.id
            where o.status <> :cancelled
            group by o.id, o.cnyPerUsd, o.chinaShippingCny
            """)
    List<OrderSpendRow> findNonCancelledOrderSpend(@Param("cancelled") ChinaOrderStatus cancelled);
}
