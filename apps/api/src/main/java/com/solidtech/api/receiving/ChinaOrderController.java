package com.solidtech.api.receiving;

import com.solidtech.api.generated.api.ChinaOrdersApi;
import com.solidtech.api.generated.model.AddChinaTrackingNumberRequest;
import com.solidtech.api.generated.model.ChinaOrderDetail;
import com.solidtech.api.generated.model.ChinaOrderLine;
import com.solidtech.api.generated.model.ChinaOrderPageResponse;
import com.solidtech.api.generated.model.ChinaOrderPreviewResponse;
import com.solidtech.api.generated.model.ChinaOrderSummary;
import com.solidtech.api.generated.model.ChinaOrderSummaryItem;
import com.solidtech.api.generated.model.ChinaOrderTrackingNumber;
import com.solidtech.api.generated.model.ChinaOrderTrackingSummary;
import com.solidtech.api.generated.model.CnyBalance;
import com.solidtech.api.generated.model.CreateChinaOrderRequest;
import com.solidtech.api.generated.model.PreviewChinaOrderRequest;
import com.solidtech.api.generated.model.UpdateChinaOrderRequest;
import com.solidtech.api.platform.security.CurrentStaff;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * China orders are admin-only (docs/business-flow.md, "Receiving and costing", step 3). Employees
 * receive 403 FORBIDDEN on every endpoint.
 */
@RestController
class ChinaOrderController implements ChinaOrdersApi {

    private final ChinaOrderService service;
    private final CurrentStaff currentStaff;

    ChinaOrderController(ChinaOrderService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderPageResponse> listChinaOrders(
            String q,
            com.solidtech.api.generated.model.ChinaOrderStatus status,
            com.solidtech.api.generated.model.ChinaPlatform platform,
            Integer page,
            Integer size) {
        ChinaOrderService.ChinaOrderPageView result =
                service.list(
                        q,
                        status != null ? toStatus(status) : null,
                        platform != null ? toPlatform(platform) : null,
                        PageRequest.of(page, size));
        List<ChinaOrderSummary> items =
                result.items().stream().map(ChinaOrderController::toSummaryModel).toList();
        return ResponseEntity.ok(
                new ChinaOrderPageResponse(
                        toBalanceModel(result.balance()),
                        items,
                        result.page(),
                        result.size(),
                        result.totalItems(),
                        result.totalPages()));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderPreviewResponse> previewChinaOrder(
            PreviewChinaOrderRequest request) {
        List<ChinaOrderService.PreviewLineInput> items =
                request.getItems().stream()
                        .map(item ->
                                item == null
                                        ? null
                                        : new ChinaOrderService.PreviewLineInput(
                                                item.getQuantity(),
                                                parseMoney(item.getUnitPriceCny())))
                        .toList();
        ChinaOrderService.ChinaOrderPreviewView preview =
                service.preview(
                        request.getOrderId(),
                        parseNullableMoney(request.getChinaShippingCny()),
                        items);
        return ResponseEntity.ok(
                new ChinaOrderPreviewResponse(
                        formatMoney(preview.subtotalCny()),
                        formatMoney(preview.chinaShippingCny()),
                        formatMoney(preview.totalCny()),
                        preview.rate() != null ? formatRate(preview.rate()) : null,
                        preview.totalUsd() != null ? formatMoney(preview.totalUsd()) : null,
                        formatMoney(preview.currentCnyBalance()),
                        formatMoney(preview.remainingCnyBalance()),
                        preview.shortfallCny() != null ? formatMoney(preview.shortfallCny()) : null,
                        preview.hasEnoughBalance(),
                        preview.totalIncreaseLocked()));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderDetail> createChinaOrder(CreateChinaOrderRequest request) {
        List<ChinaOrderService.ChinaOrderLineInput> items =
                request.getItems().stream()
                        .map(item ->
                                item == null
                                        ? null
                                        : new ChinaOrderService.ChinaOrderLineInput(
                                                item.getVariantId(),
                                                item.getProductLinkId(),
                                                item.getQuantity(),
                                                parseMoney(item.getUnitPriceCny())))
                        .toList();
        ChinaOrderService.ChinaOrderDetailView created =
                service.create(
                        toPlatform(request.getPlatform()),
                        request.getPlatformOrderNo(),
                        request.getOrderedOn(),
                        parseNullableMoney(request.getChinaShippingCny()),
                        request.getNote(),
                        items,
                        currentStaff.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(toDetailModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderDetail> getChinaOrder(Long id) {
        return ResponseEntity.ok(toDetailModel(service.getById(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderDetail> updateChinaOrder(
            Long id, UpdateChinaOrderRequest request) {
        List<ChinaOrderService.ChinaOrderLineInput> items =
                request.getItems().stream()
                        .map(item ->
                                item == null
                                        ? null
                                        : new ChinaOrderService.ChinaOrderLineInput(
                                                item.getVariantId(),
                                                item.getProductLinkId(),
                                                item.getQuantity(),
                                                parseMoney(item.getUnitPriceCny())))
                        .toList();
        ChinaOrderService.ChinaOrderDetailView updated =
                service.update(
                        id,
                        request.getPlatformOrderNo(),
                        request.getOrderedOn(),
                        parseNullableMoney(request.getChinaShippingCny()),
                        request.getNote(),
                        items);
        return ResponseEntity.ok(toDetailModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderTrackingNumber> addChinaTrackingNumber(
            Long id, AddChinaTrackingNumberRequest request) {
        ChinaOrderService.ChinaOrderTrackingView created =
                service.addTrackingNumber(id, request.getCarrier(), request.getTrackingNo());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(
                        new ChinaOrderTrackingNumber(
                                created.id(),
                                created.carrier(),
                                created.trackingNo(),
                                OffsetDateTime.ofInstant(created.createdAt(), ZoneOffset.UTC)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> removeChinaTrackingNumber(Long id, Long trackingId) {
        service.removeTrackingNumber(id, trackingId);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ChinaOrderDetail> cancelChinaOrder(Long id) {
        return ResponseEntity.ok(toDetailModel(service.cancel(id)));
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

    private static ChinaOrderStatus toStatus(
            com.solidtech.api.generated.model.ChinaOrderStatus status) {
        return switch (status) {
            case ORDERED -> ChinaOrderStatus.ordered;
            case ARRIVED -> ChinaOrderStatus.arrived;
            case CANCELLED -> ChinaOrderStatus.cancelled;
        };
    }

    private static com.solidtech.api.generated.model.ChinaOrderStatus toModelStatus(
            ChinaOrderStatus status) {
        return switch (status) {
            case ordered -> com.solidtech.api.generated.model.ChinaOrderStatus.ORDERED;
            case arrived -> com.solidtech.api.generated.model.ChinaOrderStatus.ARRIVED;
            case cancelled -> com.solidtech.api.generated.model.ChinaOrderStatus.CANCELLED;
        };
    }

    private static BigDecimal parseMoney(String raw) {
        return new BigDecimal(raw)
                .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
    }

    private static BigDecimal parseNullableMoney(String raw) {
        return raw == null ? null : parseMoney(raw);
    }

    private static String formatMoney(BigDecimal value) {
        return value.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY)
                .toPlainString();
    }

    private static String formatRate(BigDecimal value) {
        return value.setScale(CnyBalanceService.RATE_SCALE, RoundingMode.UNNECESSARY)
                .toPlainString();
    }

    private static CnyBalance toBalanceModel(CnyBalanceService.CnyBalanceView view) {
        return new CnyBalance(
                formatMoney(view.cnyBalance()),
                formatMoney(view.usdValue()),
                view.averageRate() != null ? formatRate(view.averageRate()) : null);
    }

    private static ChinaOrderSummary toSummaryModel(ChinaOrderService.ChinaOrderSummaryView view) {
        List<ChinaOrderSummaryItem> summaryItems =
                view.items().stream()
                        .map(item ->
                                new ChinaOrderSummaryItem(
                                        item.productName(), item.variantLabel(), item.quantity()))
                        .toList();
        List<ChinaOrderTrackingSummary> summaryTrackings =
                view.trackingNumbers().stream()
                        .map(t -> new ChinaOrderTrackingSummary(t.carrier(), t.trackingNo()))
                        .toList();
        return new ChinaOrderSummary(
                view.id(),
                toModelPlatform(view.platform()),
                view.platformOrderNo(),
                toModelStatus(view.status()),
                view.orderedOn(),
                formatRate(view.cnyPerUsd()),
                formatMoney(view.subtotalCny()),
                view.chinaShippingCny() != null ? formatMoney(view.chinaShippingCny()) : null,
                formatMoney(view.totalCny()),
                formatMoney(view.totalUsd()),
                view.itemCount(),
                view.totalQuantity(),
                view.trackingCount(),
                summaryItems,
                summaryTrackings,
                view.createdBy(),
                view.createdByName(),
                OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC));
    }

    private static ChinaOrderDetail toDetailModel(ChinaOrderService.ChinaOrderDetailView view) {
        List<ChinaOrderLine> lines =
                view.items().stream()
                        .map(line ->
                                new ChinaOrderLine(
                                        line.id(),
                                        line.variantId(),
                                        line.productId(),
                                        line.productName(),
                                        line.variantLabel(),
                                        line.productLinkId(),
                                        line.productLinkUrl(),
                                        line.quantity(),
                                        formatMoney(line.unitPriceCny()),
                                        formatMoney(line.lineTotalCny())))
                        .toList();
        List<ChinaOrderTrackingNumber> trackings =
                view.trackingNumbers().stream()
                        .map(t ->
                                new ChinaOrderTrackingNumber(
                                        t.id(),
                                        t.carrier(),
                                        t.trackingNo(),
                                        OffsetDateTime.ofInstant(t.createdAt(), ZoneOffset.UTC)))
                        .toList();
        return new ChinaOrderDetail(
                view.id(),
                toModelPlatform(view.platform()),
                view.platformOrderNo(),
                toModelStatus(view.status()),
                view.orderedOn(),
                formatRate(view.cnyPerUsd()),
                formatMoney(view.subtotalCny()),
                view.chinaShippingCny() != null ? formatMoney(view.chinaShippingCny()) : null,
                formatMoney(view.totalCny()),
                formatMoney(view.totalUsd()),
                view.note(),
                view.editable(),
                view.cancellable(),
                view.totalIncreaseLocked(),
                lines,
                trackings,
                view.createdBy(),
                view.createdByName(),
                OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC));
    }
}
