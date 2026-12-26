package com.solidtech.api.receiving;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

interface ChinaTrackingNumberRepository extends JpaRepository<ChinaTrackingNumber, Long> {

    List<ChinaTrackingNumber> findAllByChinaOrderIdOrderByCreatedAtAscIdAsc(Long chinaOrderId);

    List<ChinaTrackingNumber> findAllByChinaOrderIdInOrderByChinaOrderIdAscCreatedAtAscIdAsc(
            Collection<Long> chinaOrderIds);

    boolean existsByChinaOrderIdAndTrackingNo(Long chinaOrderId, String trackingNo);

    Optional<ChinaTrackingNumber> findByIdAndChinaOrderId(Long id, Long chinaOrderId);
}
