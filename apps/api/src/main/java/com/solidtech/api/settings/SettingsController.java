package com.solidtech.api.settings;

import com.solidtech.api.generated.api.SettingsApi;
import com.solidtech.api.generated.model.StoreSetting;
import com.solidtech.api.generated.model.UpdateStoreSettingRequest;
import com.solidtech.api.platform.security.CurrentStaff;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Only admins view and change store settings (docs/business-flow.md, "Staff, roles and settings").
 */
@RestController
class SettingsController implements SettingsApi {

    private final SettingsService service;
    private final CurrentStaff currentStaff;

    SettingsController(SettingsService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<StoreSetting>> getStoreSettings() {
        List<StoreSetting> body =
                service.listAll().stream().map(SettingsController::toModel).toList();
        return ResponseEntity.ok(body);
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StoreSetting> updateStoreSetting(
            com.solidtech.api.generated.model.SettingKey key, UpdateStoreSettingRequest request) {
        SettingsService.SettingView updated =
                service.update(
                        SettingKey.valueOf(key.getValue()), request.getValue(), currentStaff.id());
        return ResponseEntity.ok(toModel(updated));
    }

    private static StoreSetting toModel(SettingsService.SettingView view) {
        return new StoreSetting(
                        com.solidtech.api.generated.model.SettingKey.fromValue(view.key().name()),
                        view.value(),
                        OffsetDateTime.ofInstant(view.updatedAt(), ZoneOffset.UTC))
                .updatedBy(view.updatedBy())
                .updatedByName(view.updatedByName());
    }
}
