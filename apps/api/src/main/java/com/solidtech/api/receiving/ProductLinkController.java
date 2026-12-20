package com.solidtech.api.receiving;

import com.solidtech.api.generated.api.ReceivingApi;
import com.solidtech.api.generated.model.CreateProductLinkRequest;
import com.solidtech.api.generated.model.MarkProductLinkNotCurrentRequest;
import com.solidtech.api.generated.model.ProductLink;
import com.solidtech.api.generated.model.ProductLinkList;
import com.solidtech.api.platform.security.CurrentStaff;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * China sourcing links are admin-only (docs/business-flow.md, "Receiving and costing", step 1).
 * Employees get 403 FORBIDDEN on every endpoint.
 */
@RestController
class ProductLinkController implements ReceivingApi {

    private final ProductLinkService service;
    private final CurrentStaff currentStaff;

    ProductLinkController(ProductLinkService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductLinkList> listProductLinks(Long productId) {
        List<ProductLink> items =
                service.listByProduct(productId).stream()
                        .map(ProductLinkController::toModel)
                        .toList();
        return ResponseEntity.ok(new ProductLinkList(items));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductLink> createProductLink(
            Long productId, CreateProductLinkRequest request) {
        ProductLinkService.ProductLinkView created =
                service.create(
                        productId,
                        request.getVariantId(),
                        toPlatform(request.getPlatform()),
                        request.getUrl(),
                        currentStaff.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductLink> markProductLinkNotCurrent(
            Long productId, Long linkId, MarkProductLinkNotCurrentRequest request) {
        return ResponseEntity.ok(
                toModel(
                        service.markNotCurrent(
                                productId, linkId, request.getReason(), currentStaff.id())));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductLink> makeProductLinkCurrent(Long productId, Long linkId) {
        return ResponseEntity.ok(toModel(service.makeCurrent(productId, linkId)));
    }

    private static ChinaPlatform toPlatform(
            com.solidtech.api.generated.model.ChinaPlatform platform) {
        return switch (platform) {
            case PINDUODUO -> ChinaPlatform.pinduoduo;
            case TAOBAO -> ChinaPlatform.taobao;
            case ALIBABA_1688 -> ChinaPlatform.alibaba_1688;
        };
    }

    private static com.solidtech.api.generated.model.ChinaPlatform toModelPlatform(
            ChinaPlatform platform) {
        return switch (platform) {
            case pinduoduo -> com.solidtech.api.generated.model.ChinaPlatform.PINDUODUO;
            case taobao -> com.solidtech.api.generated.model.ChinaPlatform.TAOBAO;
            case alibaba_1688 -> com.solidtech.api.generated.model.ChinaPlatform.ALIBABA_1688;
        };
    }

    private static ProductLink toModel(ProductLinkService.ProductLinkView view) {
        ProductLink model =
                new ProductLink(
                        view.id(),
                        view.productId(),
                        toModelPlatform(view.platform()),
                        view.url(),
                        view.isCurrent(),
                        view.createdBy(),
                        view.createdByName(),
                        OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC));
        model.setVariantId(view.variantId());
        model.setReplacedAt(
                view.replacedAt() != null
                        ? OffsetDateTime.ofInstant(view.replacedAt(), ZoneOffset.UTC)
                        : null);
        model.setReplacedBy(view.replacedBy());
        model.setReplacedByName(view.replacedByName());
        model.setReplacedReason(view.replacedReason());
        return model;
    }
}
