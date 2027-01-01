package com.solidtech.api.settings;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface DeliveryMethodRepository extends JpaRepository<DeliveryMethod, Long> {

    List<DeliveryMethod> findAllByOrderByIdAsc();
}
