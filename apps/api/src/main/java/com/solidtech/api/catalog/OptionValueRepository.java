package com.solidtech.api.catalog;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface OptionValueRepository extends JpaRepository<OptionValue, Long> {

    List<OptionValue> findByOptionIdInOrderByOptionIdAscPositionAscIdAsc(
            Collection<Long> optionIds);
}
