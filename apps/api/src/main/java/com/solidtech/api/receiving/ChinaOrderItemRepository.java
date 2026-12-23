package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ChinaOrderItemRepository extends JpaRepository<ChinaOrderItem, Long> {

    interface OrderItemTotals {
        Long getChinaOrderId();

        long getItemCount();

        long getTotalQuantity();

        BigDecimal getSubtotalCny();
    }

    List<ChinaOrderItem> findAllByChinaOrderIdOrderByIdAsc(Long chinaOrderId);

    @Query(
            """
            select i.chinaOrderId as chinaOrderId,
                   count(i.id) as itemCount,
                   coalesce(sum(i.quantity), 0) as totalQuantity,
                   coalesce(sum(i.unitPriceCny * i.quantity), 0) as subtotalCny
            from ChinaOrderItem i
            where i.chinaOrderId in :orderIds
            group by i.chinaOrderId
            """)
    List<OrderItemTotals> summarizeByOrderIds(@Param("orderIds") Collection<Long> orderIds);
}
