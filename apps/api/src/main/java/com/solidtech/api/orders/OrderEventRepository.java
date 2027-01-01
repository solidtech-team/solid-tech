package com.solidtech.api.orders;

import org.springframework.data.repository.Repository;

/** Not a {@code JpaRepository} on purpose: an order's history is only added to, never deleted. */
interface OrderEventRepository extends Repository<OrderEvent, Long> {

    OrderEvent save(OrderEvent event);
}
