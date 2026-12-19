package com.solidtech.api.receiving;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

interface ProductLinkRepository extends JpaRepository<ProductLink, Long> {

    List<ProductLink> findAllByProductIdOrderByIsCurrentDescCreatedAtDescIdDesc(Long productId);

    Optional<ProductLink> findByIdAndProductId(Long id, Long productId);
}
