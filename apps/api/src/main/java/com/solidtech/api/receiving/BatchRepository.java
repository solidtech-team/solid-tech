package com.solidtech.api.receiving;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BatchRepository extends JpaRepository<Batch, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from Batch b where b.id = :id")
    Optional<Batch> findByIdForUpdate(@Param("id") Long id);

    boolean existsByBatchCode(String batchCode);

    @Query("select b.batchCode from Batch b where b.batchCode like :prefixPattern")
    List<String> findBatchCodesByPrefix(@Param("prefixPattern") String prefixPattern);

    @Query(
            """
            select b from Batch b
            join Forwarder f on f.id = b.forwarderId
            where (:status is null or b.status = :status)
              and (:forwarderId is null or b.forwarderId = :forwarderId)
              and (:hasSearch = false
                   or lower(b.batchCode) like :pattern escape '\\'
                   or lower(coalesce(b.forwarderTracking, '')) like :pattern escape '\\'
                   or lower(f.name) like :pattern escape '\\')
            order by b.createdAt desc, b.id desc
            """)
    Page<Batch> findFiltered(
            @Param("status") BatchStatus status,
            @Param("forwarderId") Long forwarderId,
            @Param("hasSearch") boolean hasSearch,
            @Param("pattern") String pattern,
            Pageable pageable);
}
