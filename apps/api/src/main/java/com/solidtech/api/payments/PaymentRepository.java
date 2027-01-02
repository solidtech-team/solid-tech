package com.solidtech.api.payments;

import java.util.List;
import org.springframework.data.repository.Repository;

/** Not a {@code JpaRepository} on purpose: a payment is never changed or deleted. */
interface PaymentRepository extends Repository<Payment, Long> {

    List<Payment> findByOrderIdOrderByPaidAtAscIdAsc(Long orderId);
}
