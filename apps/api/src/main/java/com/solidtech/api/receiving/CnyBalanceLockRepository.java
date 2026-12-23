package com.solidtech.api.receiving;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CnyBalanceLockRepository extends JpaRepository<CnyBalanceLock, Integer> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select l from CnyBalanceLock l where l.id = :id")
    Optional<CnyBalanceLock> findByIdForUpdate(@Param("id") Integer id);
}
