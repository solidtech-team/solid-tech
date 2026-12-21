package com.solidtech.api.inventory;

import org.springframework.data.repository.Repository;

/** Not a {@code JpaRepository} on purpose: movements can be added and read, never deleted. */
interface StockMovementRepository extends Repository<StockMovement, Long> {

    StockMovement save(StockMovement movement);
}
