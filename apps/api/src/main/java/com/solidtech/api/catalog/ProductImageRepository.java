package com.solidtech.api.catalog;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

interface ProductImageRepository extends JpaRepository<ProductImage, Long> {

    /** Ids only go up, so this is oldest first. */
    List<ProductImage> findByProductIdOrderByIdAsc(Long productId);

    Optional<ProductImage> findByIdAndProductId(Long id, Long productId);

    long countByProductId(Long productId);
}
