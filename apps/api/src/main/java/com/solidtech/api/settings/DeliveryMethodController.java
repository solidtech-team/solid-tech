package com.solidtech.api.settings;

import com.solidtech.api.generated.api.DeliveryMethodsApi;
import com.solidtech.api.generated.model.CostPayer;
import com.solidtech.api.generated.model.DeliveryMethod;
import com.solidtech.api.generated.model.DeliveryZone;
import com.solidtech.api.generated.model.UpdateDeliveryMethodRequest;
import java.math.RoundingMode;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
class DeliveryMethodController implements DeliveryMethodsApi {

    private final DeliveryMethodService service;

    DeliveryMethodController(DeliveryMethodService service) {
        this.service = service;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<DeliveryMethod>> listDeliveryMethods() {
        return ResponseEntity.ok(
                service.listAll().stream().map(DeliveryMethodController::toModel).toList());
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<DeliveryMethod> updateDeliveryMethod(
            Long id, UpdateDeliveryMethodRequest request) {
        DeliveryMethodService.DeliveryMethodView updated =
                service.update(
                        id,
                        request.getName(),
                        com.solidtech.api.settings.DeliveryZone.valueOf(
                                request.getZone().getValue()),
                        request.getDefaultFee(),
                        request.getDefaultCost(),
                        com.solidtech.api.settings.CostPayer.valueOf(
                                request.getCostPaidBy().getValue()),
                        Boolean.TRUE.equals(request.getAllowsPayOnDelivery()),
                        request.getTransitDays(),
                        request.getSameDayCutoff(),
                        Boolean.TRUE.equals(request.getIsActive()));
        return ResponseEntity.ok(toModel(updated));
    }

    private static DeliveryMethod toModel(DeliveryMethodService.DeliveryMethodView view) {
        return new DeliveryMethod(
                view.id(),
                view.code(),
                view.name(),
                DeliveryZone.fromValue(view.zone().name()),
                view.defaultFee().setScale(2, RoundingMode.UNNECESSARY).toPlainString(),
                view.defaultCost().setScale(2, RoundingMode.UNNECESSARY).toPlainString(),
                CostPayer.fromValue(view.costPaidBy().name()),
                view.allowsPayOnDelivery(),
                view.transitDays(),
                view.sameDayCutoff(),
                view.isActive());
    }
}
