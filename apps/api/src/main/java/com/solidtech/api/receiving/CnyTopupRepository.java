package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CnyTopupRepository extends JpaRepository<CnyTopup, Long> {

    interface TopupTotals {
        BigDecimal getTotalCny();

        BigDecimal getTotalUsd();
    }

    List<CnyTopup> findAllByOrderByToppedUpOnDescCreatedAtDescIdDesc();

    Optional<CnyTopup> findFirstByOrderByCreatedAtDescIdDesc();

    boolean existsByCreatedAtAfter(Instant createdAt);

    @Query(
            """
            select coalesce(sum(t.cnyAmount), 0) as totalCny,
                   coalesce(sum(t.usdAmount), 0) as totalUsd
            from CnyTopup t
            """)
    TopupTotals sumTotals();
}
