package com.solidtech.api.receiving;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ProductLinkRepository extends JpaRepository<ProductLink, Long> {

    List<ProductLink> findAllByProductIdOrderByIsCurrentDescCreatedAtDescIdDesc(Long productId);

    Optional<ProductLink> findByIdAndProductId(Long id, Long productId);

    Optional<ProductLink> findFirstByProductIdAndUrl(Long productId, String url);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            update ProductLink l
            set l.isCurrent = false, l.replacedAt = instant,
                l.replacedBy = :staffId, l.replacedReason = :reason
            where l.id = :id and l.isCurrent = true
            """)
    int markNotCurrent(
            @Param("id") Long id, @Param("staffId") Long staffId, @Param("reason") String reason);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            update ProductLink l
            set l.isCurrent = true, l.replacedAt = null,
                l.replacedBy = null, l.replacedReason = null
            where l.id = :id and l.isCurrent = false
            """)
    int makeCurrent(@Param("id") Long id);
}
