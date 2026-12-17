package com.solidtech.api.catalog;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface ProductVariantRepository extends JpaRepository<ProductVariant, Long> {

    List<ProductVariant> findByProductIdOrderByIdAsc(Long productId);

    List<ProductVariant> findByProductIdInOrderByProductIdAscIdAsc(Collection<Long> productIds);
}
