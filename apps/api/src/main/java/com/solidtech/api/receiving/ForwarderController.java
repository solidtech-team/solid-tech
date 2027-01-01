package com.solidtech.api.receiving;

import com.solidtech.api.generated.api.ForwardersApi;
import com.solidtech.api.generated.model.CreateForwarderRequest;
import com.solidtech.api.generated.model.Forwarder;
import com.solidtech.api.generated.model.UpdateForwarderRequest;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Forwarders are admin-only (docs/business-flow.md, "Receiving and costing", step 4). Employees
 * receive 403 FORBIDDEN on every endpoint.
 */
@RestController
class ForwarderController implements ForwardersApi {

    private final ForwarderService service;

    ForwarderController(ForwarderService service) {
        this.service = service;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<Forwarder>> listForwarders() {
        List<Forwarder> items =
                service.listAll().stream().map(ForwarderController::toModel).toList();
        return ResponseEntity.ok(items);
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Forwarder> createForwarder(CreateForwarderRequest request) {
        ForwarderService.ForwarderView created =
                service.create(
                        request.getName(), toFeeBasis(request.getFeeBasis()), request.getNote());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Forwarder> updateForwarder(Long id, UpdateForwarderRequest request) {
        ForwarderService.ForwarderView updated =
                service.update(
                        id,
                        request.getName(),
                        toFeeBasis(request.getFeeBasis()),
                        request.getNote());
        return ResponseEntity.ok(toModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Forwarder> archiveForwarder(Long id) {
        return ResponseEntity.ok(toModel(service.archive(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Forwarder> unarchiveForwarder(Long id) {
        return ResponseEntity.ok(toModel(service.unarchive(id)));
    }

    static FeeBasis toFeeBasis(com.solidtech.api.generated.model.FeeBasis feeBasis) {
        return switch (feeBasis) {
            case WEIGHT -> FeeBasis.weight;
            case VOLUME -> FeeBasis.volume;
        };
    }

    static com.solidtech.api.generated.model.FeeBasis toModelFeeBasis(FeeBasis feeBasis) {
        return switch (feeBasis) {
            case weight -> com.solidtech.api.generated.model.FeeBasis.WEIGHT;
            case volume -> com.solidtech.api.generated.model.FeeBasis.VOLUME;
        };
    }

    private static Forwarder toModel(ForwarderService.ForwarderView view) {
        Forwarder model =
                new Forwarder(
                        view.id(), view.name(), toModelFeeBasis(view.feeBasis()), view.isActive());
        model.setNote(view.note());
        return model;
    }
}
