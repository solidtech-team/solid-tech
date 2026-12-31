package com.solidtech.api.receiving;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BatchParcelRepository extends JpaRepository<BatchParcel, Long> {

    interface BatchParcelCount {
        Long getBatchId();

        long getParcelCount();
    }

    List<BatchParcel> findAllByBatchIdOrderByIdAsc(Long batchId);

    Optional<BatchParcel> findByIdAndBatchId(Long id, Long batchId);

    boolean existsByBatchIdAndChinaOrderId(Long batchId, Long chinaOrderId);

    boolean existsByChinaOrderId(Long chinaOrderId);

    long countByBatchId(Long batchId);

    @Query(
            """
            select p.batchId as batchId, count(p.id) as parcelCount
            from BatchParcel p
            where p.batchId in :batchIds
            group by p.batchId
            """)
    List<BatchParcelCount> countByBatchIdIn(@Param("batchIds") Collection<Long> batchIds);

    @Query(
            """
            select count(p.id) > 0
            from BatchParcel p
            join Batch b on b.id = p.batchId
            where p.chinaOrderId = :chinaOrderId
              and b.status = :status
            """)
    boolean existsByChinaOrderIdAndBatchStatus(
            @Param("chinaOrderId") Long chinaOrderId, @Param("status") BatchStatus status);
}
