package com.solidtech.api.receiving;

import com.solidtech.api.generated.api.ReceivingApi;
import com.solidtech.api.generated.model.CreateSupplierRequest;
import com.solidtech.api.generated.model.Supplier;
import com.solidtech.api.generated.model.UpdateSupplierRequest;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SupplierController implements ReceivingApi {

    private final SupplierService service;

    SupplierController(SupplierService service) {
        this.service = service;
    }

    @Override
    public ResponseEntity<List<Supplier>> listSuppliers(String q) {
        List<Supplier> body = service.list(q).stream().map(SupplierController::toModel).toList();
        return ResponseEntity.ok(body);
    }

    @Override
    public ResponseEntity<Supplier> createSupplier(CreateSupplierRequest request) {
        SupplierService.SupplierView created =
                service.create(
                        request.getName(),
                        request.getPhone(),
                        request.getTelegram(),
                        request.getNote());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    @Override
    public ResponseEntity<Supplier> updateSupplier(Long id, UpdateSupplierRequest request) {
        SupplierService.SupplierView updated =
                service.update(
                        id,
                        request.getName(),
                        request.getPhone(),
                        request.getTelegram(),
                        request.getNote());
        return ResponseEntity.ok(toModel(updated));
    }

    private static Supplier toModel(SupplierService.SupplierView view) {
        return new Supplier(view.id(), view.name(), view.defaultProductCount(), view.arrivalCount())
                .phone(view.phone())
                .telegram(view.telegram())
                .note(view.note())
                .lastArrivalAt(
                        view.lastArrivalAt() == null
                                ? null
                                : view.lastArrivalAt().atOffset(ZoneOffset.UTC));
    }
}
