package com.solidtech.api.staff;

import com.solidtech.api.generated.api.StaffApi;
import com.solidtech.api.generated.model.CreateStaffAccountRequest;
import com.solidtech.api.generated.model.ResetStaffPasswordRequest;
import com.solidtech.api.generated.model.StaffAccount;
import com.solidtech.api.generated.model.UpdateStaffAccountRequest;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Only admins manage staff accounts (docs/business-flow.md, "Staff, roles and settings"). */
@RestController
class StaffController implements StaffApi {

    private final StaffService service;

    StaffController(StaffService service) {
        this.service = service;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<StaffAccount>> listStaffAccounts() {
        List<StaffAccount> body = service.listAll().stream().map(StaffController::toModel).toList();
        return ResponseEntity.ok(body);
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StaffAccount> createStaffAccount(CreateStaffAccountRequest request) {
        StaffService.StaffView created =
                service.create(
                        request.getFullName(),
                        request.getUsername(),
                        request.getPassword(),
                        toDomainRole(request.getRole()));
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StaffAccount> updateStaffAccount(
            Long id, UpdateStaffAccountRequest request) {
        StaffService.StaffView updated =
                service.update(
                        id,
                        request.getFullName(),
                        request.getUsername(),
                        toDomainRole(request.getRole()));
        return ResponseEntity.ok(toModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StaffAccount> resetStaffPassword(
            Long id, ResetStaffPasswordRequest request) {
        StaffService.StaffView updated = service.resetPassword(id, request.getTemporaryPassword());
        return ResponseEntity.ok(toModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StaffAccount> deactivateStaffAccount(Long id) {
        return ResponseEntity.ok(toModel(service.deactivate(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StaffAccount> reactivateStaffAccount(Long id) {
        return ResponseEntity.ok(toModel(service.reactivate(id)));
    }

    private static StaffRole toDomainRole(com.solidtech.api.generated.model.StaffRole role) {
        return StaffRole.valueOf(role.getValue());
    }

    private static StaffAccount toModel(StaffService.StaffView view) {
        return new StaffAccount(
                view.id(),
                view.fullName(),
                view.username(),
                com.solidtech.api.generated.model.StaffRole.fromValue(view.role().name()),
                view.isActive(),
                view.mustChangePassword(),
                view.createdAt().atOffset(ZoneOffset.UTC));
    }
}
