package com.solidtech.api.receiving;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface ForwarderRepository extends JpaRepository<Forwarder, Long> {

    List<Forwarder> findAllByOrderByIsActiveDescNameAscIdAsc();

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
