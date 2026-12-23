package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ChinaOrderRepository extends JpaRepository<ChinaOrder, Long> {

    interface OrderSpendRow {
        BigDecimal getCnyPerUsd();

        BigDecimal getChinaShippingCny();

        BigDecimal getItemsTotalCny();
    }

    boolean existsByPlatformAndPlatformOrderNo(ChinaPlatform platform, String platformOrderNo);

    boolean existsByPlatformAndPlatformOrderNoAndIdNot(
            ChinaPlatform platform, String platformOrderNo, Long id);

    Page<ChinaOrder> findAllByOrderByOrderedOnDescCreatedAtDescIdDesc(Pageable pageable);

    Page<ChinaOrder> findByStatusOrderByOrderedOnDescCreatedAtDescIdDesc(
            ChinaOrderStatus status, Pageable pageable);

    Page<ChinaOrder> findByPlatformOrderByOrderedOnDescCreatedAtDescIdDesc(
            ChinaPlatform platform, Pageable pageable);

    Page<ChinaOrder> findByStatusAndPlatformOrderByOrderedOnDescCreatedAtDescIdDesc(
            ChinaOrderStatus status, ChinaPlatform platform, Pageable pageable);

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
