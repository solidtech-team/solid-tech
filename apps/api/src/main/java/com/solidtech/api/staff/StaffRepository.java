package com.solidtech.api.staff;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface StaffRepository extends JpaRepository<Staff, Long> {

    Optional<Staff> findByUsername(String username);

    boolean existsByUsername(String username);

    boolean existsByUsernameAndIdNot(String username, Long id);

    boolean existsByRole(StaffRole role);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Staff s where s.role = :role and s.isActive = true order by s.id asc")
    List<Staff> findActiveByRoleForUpdate(@Param("role") StaffRole role);

    List<Staff> findAllByOrderByIsActiveDescFullNameAscIdAsc();
}
