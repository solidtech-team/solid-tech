package com.solidtech.api.receiving;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ChinaOrderItemRepository extends JpaRepository<ChinaOrderItem, Long> {

    List<ChinaOrderItem> findAllByChinaOrderIdOrderByIdAsc(Long chinaOrderId);

    List<ChinaOrderItem> findAllByChinaOrderIdInOrderByChinaOrderIdAscIdAsc(
            Collection<Long> chinaOrderIds);

    @Query("select distinct i.chinaOrderId from ChinaOrderItem i where i.variantId in :variantIds")
    List<Long> findOrderIdsByVariantIds(@Param("variantIds") Collection<Long> variantIds);
}
