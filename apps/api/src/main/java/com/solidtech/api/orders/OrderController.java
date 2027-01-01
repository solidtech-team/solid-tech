package com.solidtech.api.orders;

import com.solidtech.api.generated.api.OrdersApi;
import com.solidtech.api.platform.security.CurrentStaff;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

/** Every staff member reactivates an expired order (business-flow, Reservations). */
@RestController
class OrderController implements OrdersApi {

    private final OrderService service;
    private final CurrentStaff currentStaff;

    OrderController(OrderService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    public ResponseEntity<Void> reactivateOrder(Long orderId) {
        service.reactivate(orderId, currentStaff.id());
        return ResponseEntity.noContent().build();
    }
}
