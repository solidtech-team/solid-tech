package com.solidtech.api.payments;

import java.util.List;
import org.springframework.data.repository.Repository;

/** Not a {@code JpaRepository} on purpose: a payment is only added, never changed or deleted. */
interface PaymentRepository extends Repository<Payment, Long> {

    Payment save(Payment payment);

    List<Payment> findByOrderIdOrderByPaidAtAscIdAsc(Long orderId);
}
