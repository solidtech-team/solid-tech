package com.solidtech.api.catalog;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface ProductOptionRepository extends JpaRepository<ProductOption, Long> {

    List<ProductOption> findByProductIdOrderByPositionAscIdAsc(Long productId);
}
