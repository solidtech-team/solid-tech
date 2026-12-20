package com.solidtech.api.catalog;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface VariantOptionValueRepository
        extends JpaRepository<VariantOptionValue, VariantOptionValueId> {

    List<VariantOptionValue> findByVariantIdIn(Collection<Long> variantIds);
}
