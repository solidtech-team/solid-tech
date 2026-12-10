package com.solidtech.api.receiving;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface SupplierRepository extends JpaRepository<Supplier, Long> {

    List<Supplier> findAllByOrderByNameAscIdAsc();

    @Query(
            """
            select s
            from Supplier s
            where lower(s.name) like :pattern escape '\\'
               or (s.phone is not null and lower(s.phone) like :pattern escape '\\')
               or (s.telegram is not null and lower(s.telegram) like :pattern escape '\\')
            order by s.name asc, s.id asc
            """)
    List<Supplier> search(@Param("pattern") String pattern);

    @Query(
            """
            select s
            from Supplier s
            where lower(s.name) like :pattern escape '\\'
               or (s.phone is not null and lower(s.phone) like :pattern escape '\\')
               or (s.phone is not null and s.phone like :phonePattern escape '\\')
               or (s.telegram is not null and lower(s.telegram) like :pattern escape '\\')
            order by s.name asc, s.id asc
            """)
    List<Supplier> searchWithPhone(
            @Param("pattern") String pattern, @Param("phonePattern") String phonePattern);

    @Query(
            """
            select i.supplierId as supplierId,
                   count(distinct i.receiptId) as arrivalCount,
                   max(r.receivedAt) as lastArrivalAt
            from SupplierReceiptItem i
            join SupplierReceipt r on r.id = i.receiptId
            where i.supplierId is not null
            group by i.supplierId
            """)
    List<SupplierArrivalStats> findArrivalStats();

    @Query(
            """
            select i.supplierId as supplierId,
                   count(distinct i.receiptId) as arrivalCount,
                   max(r.receivedAt) as lastArrivalAt
            from SupplierReceiptItem i
            join SupplierReceipt r on r.id = i.receiptId
            where i.supplierId = :supplierId
            group by i.supplierId
            """)
    SupplierArrivalStats findArrivalStatsForSupplier(@Param("supplierId") Long supplierId);

    interface SupplierArrivalStats {
        Long getSupplierId();

        long getArrivalCount();

        Instant getLastArrivalAt();
    }
}
