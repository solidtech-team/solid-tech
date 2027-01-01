package com.solidtech.api.receiving;

import com.solidtech.api.generated.api.BatchesApi;
import com.solidtech.api.generated.model.AddBatchParcelRequest;
import com.solidtech.api.generated.model.BatchDetail;
import com.solidtech.api.generated.model.BatchPageResponse;
import com.solidtech.api.generated.model.BatchParcel;
import com.solidtech.api.generated.model.BatchSummary;
import com.solidtech.api.generated.model.ChinaOrderSummaryItem;
import com.solidtech.api.generated.model.ChinaOrderTrackingSummary;
import com.solidtech.api.generated.model.CreateBatchRequest;
import com.solidtech.api.generated.model.SendBatchRequest;
import com.solidtech.api.generated.model.UpdateBatchParcelRequest;
import com.solidtech.api.generated.model.UpdateBatchRequest;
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
 * Forwarder batches and parcels are admin-only (docs/business-flow.md, "Receiving and costing",
 * step 4). Employees receive 403 FORBIDDEN on every endpoint; staff see batches only in box
 * receiving (RCV-2 #79).
 */
@RestController
class BatchController implements BatchesApi {

    private final BatchService service;
    private final CurrentStaff currentStaff;

    BatchController(BatchService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchPageResponse> listBatches(
            String q,
            com.solidtech.api.generated.model.BatchStatus status,
            Long forwarderId,
            Integer page,
            Integer size) {
        BatchService.BatchPageView result =
                service.list(
                        q,
                        status != null ? toStatus(status) : null,
                        forwarderId,
                        PageRequest.of(page, size));
        List<BatchSummary> items =
                result.items().stream().map(BatchController::toSummaryModel).toList();
        return ResponseEntity.ok(
                new BatchPageResponse(
                        items,
                        result.page(),
                        result.size(),
                        result.totalItems(),
                        result.totalPages()));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchDetail> createBatch(CreateBatchRequest request) {
        BatchService.BatchDetailView created =
                service.create(
                        request.getForwarderId(),
                        request.getFeeBasis() != null
                                ? ForwarderController.toFeeBasis(request.getFeeBasis())
                                : null,
                        request.getForwarderTracking(),
                        parseNullableWeight(request.getTotalWeightKg()),
                        request.getNote(),
                        currentStaff.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(toDetailModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchDetail> getBatch(Long id) {
        return ResponseEntity.ok(toDetailModel(service.getById(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchDetail> updateBatch(Long id, UpdateBatchRequest request) {
        BatchService.BatchDetailView updated =
                service.update(
                        id,
                        ForwarderController.toFeeBasis(request.getFeeBasis()),
                        request.getForwarderTracking(),
                        parseNullableWeight(request.getTotalWeightKg()),
                        request.getSentOn(),
                        request.getNote());
        return ResponseEntity.ok(toDetailModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchDetail> sendBatch(Long id, SendBatchRequest request) {
        return ResponseEntity.ok(toDetailModel(service.send(id, request.getSentOn())));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchParcel> addBatchParcel(Long id, AddBatchParcelRequest request) {
        BatchService.BatchParcelView created =
                service.addParcel(
                        id, request.getChinaOrderId(), parseNullableWeight(request.getWeightKg()));
        return ResponseEntity.status(HttpStatus.CREATED).body(toParcelModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BatchParcel> updateBatchParcel(
            Long id, Long parcelId, UpdateBatchParcelRequest request) {
        BatchService.BatchParcelView updated =
                service.updateParcel(id, parcelId, parseNullableWeight(request.getWeightKg()));
        return ResponseEntity.ok(toParcelModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> removeBatchParcel(Long id, Long parcelId) {
        service.removeParcel(id, parcelId);
        return ResponseEntity.noContent().build();
    }

    private static BatchStatus toStatus(com.solidtech.api.generated.model.BatchStatus status) {
        return switch (status) {
            case COLLECTING -> BatchStatus.collecting;
            case SENT -> BatchStatus.sent;
            case RECEIVING -> BatchStatus.receiving;
            case COSTED -> BatchStatus.costed;
        };
    }

    private static com.solidtech.api.generated.model.BatchStatus toModelStatus(BatchStatus status) {
        return switch (status) {
            case collecting -> com.solidtech.api.generated.model.BatchStatus.COLLECTING;
            case sent -> com.solidtech.api.generated.model.BatchStatus.SENT;
            case receiving -> com.solidtech.api.generated.model.BatchStatus.RECEIVING;
            case costed -> com.solidtech.api.generated.model.BatchStatus.COSTED;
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

    private static com.solidtech.api.generated.model.ChinaOrderStatus toModelOrderStatus(
            ChinaOrderStatus status) {
        return switch (status) {
            case ordered -> com.solidtech.api.generated.model.ChinaOrderStatus.ORDERED;
            case arrived -> com.solidtech.api.generated.model.ChinaOrderStatus.ARRIVED;
            case cancelled -> com.solidtech.api.generated.model.ChinaOrderStatus.CANCELLED;
        };
    }

    private static BigDecimal parseNullableWeight(String raw) {
        if (raw == null) {
            return null;
        }
        return new BigDecimal(raw).setScale(BatchService.WEIGHT_SCALE, RoundingMode.UNNECESSARY);
    }

    private static String formatMoney(BigDecimal value) {
        return value.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY)
                .toPlainString();
    }

    private static String formatNullableMoney(BigDecimal value) {
        return value == null ? null : formatMoney(value);
    }

    private static String formatNullableWeight(BigDecimal value) {
        return value == null
                ? null
                : value.setScale(BatchService.WEIGHT_SCALE, RoundingMode.UNNECESSARY)
                        .toPlainString();
    }

    private static BatchSummary toSummaryModel(BatchService.BatchSummaryView view) {
        BatchSummary model =
                new BatchSummary(
                        view.id(),
                        view.batchCode(),
                        view.forwarderId(),
                        view.forwarderName(),
                        ForwarderController.toModelFeeBasis(view.feeBasis()),
                        toModelStatus(view.status()),
                        view.parcelCount(),
                        view.createdBy(),
                        view.createdByName(),
                        OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC));
        model.setForwarderTracking(view.forwarderTracking());
        model.setFeeUsd(formatNullableMoney(view.feeUsd()));
        model.setTotalWeightKg(formatNullableWeight(view.totalWeightKg()));
        model.setSentOn(view.sentOn());
        model.setArrivedOn(view.arrivedOn());
        return model;
    }

    private static BatchParcel toParcelModel(BatchService.BatchParcelView view) {
        List<ChinaOrderSummaryItem> summaryItems =
                view.itemsSummary().stream()
                        .map(item ->
                                new ChinaOrderSummaryItem(
                                        item.productName(), item.variantLabel(), item.quantity()))
                        .toList();
        List<ChinaOrderTrackingSummary> trackings =
                view.trackingNumbers().stream()
                        .map(t -> new ChinaOrderTrackingSummary(t.carrier(), t.trackingNo()))
                        .toList();
        BatchParcel model =
                new BatchParcel(
                        view.id(),
                        view.batchId(),
                        view.chinaOrderId(),
                        toModelPlatform(view.platform()),
                        view.platformOrderNo(),
                        view.orderedOn(),
                        toModelOrderStatus(view.chinaOrderStatus()),
                        view.itemCount(),
                        view.totalQuantity(),
                        formatMoney(view.totalCny()),
                        formatMoney(view.totalUsd()),
                        summaryItems,
                        trackings);
        model.setWeightKg(formatNullableWeight(view.weightKg()));
        model.setFeeShareUsd(formatNullableMoney(view.feeShareUsd()));
        return model;
    }

    private static BatchDetail toDetailModel(BatchService.BatchDetailView view) {
        List<BatchParcel> parcels =
                view.parcels().stream().map(BatchController::toParcelModel).toList();
        BatchDetail model =
                new BatchDetail(
                        view.id(),
                        view.batchCode(),
                        view.forwarderId(),
                        view.forwarderName(),
                        ForwarderController.toModelFeeBasis(view.feeBasis()),
                        toModelStatus(view.status()),
                        view.editable(),
                        parcels,
                        view.createdBy(),
                        view.createdByName(),
                        OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC));
        model.setForwarderTracking(view.forwarderTracking());
        model.setFeeUsd(formatNullableMoney(view.feeUsd()));
        model.setTotalWeightKg(formatNullableWeight(view.totalWeightKg()));
        model.setSentOn(view.sentOn());
        model.setArrivedOn(view.arrivedOn());
        model.setCostedBy(view.costedBy());
        model.setCostedByName(view.costedByName());
        model.setCostedAt(
                view.costedAt() != null
                        ? OffsetDateTime.ofInstant(view.costedAt(), ZoneOffset.UTC)
                        : null);
        model.setNote(view.note());
        return model;
    }
}
