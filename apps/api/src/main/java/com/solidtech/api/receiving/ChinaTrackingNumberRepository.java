package com.solidtech.api.receiving;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ChinaTrackingNumberRepository extends JpaRepository<ChinaTrackingNumber, Long> {

    interface OrderTrackingCount {
        Long getChinaOrderId();

        long getTrackingCount();
    }

    List<ChinaTrackingNumber> findAllByChinaOrderIdOrderByCreatedAtAscIdAsc(Long chinaOrderId);

    boolean existsByChinaOrderIdAndTrackingNo(Long chinaOrderId, String trackingNo);

    Optional<ChinaTrackingNumber> findByIdAndChinaOrderId(Long id, Long chinaOrderId);

    @Query(
            """
            select t.chinaOrderId as chinaOrderId,
                   count(t.id) as trackingCount
            from ChinaTrackingNumber t
            where t.chinaOrderId in :orderIds
            group by t.chinaOrderId
            """)
    List<OrderTrackingCount> countByOrderIds(@Param("orderIds") Collection<Long> orderIds);
}
