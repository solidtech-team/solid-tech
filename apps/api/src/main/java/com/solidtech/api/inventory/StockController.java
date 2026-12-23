package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.generated.api.StockApi;
import com.solidtech.api.generated.model.CorrectStockCountRequest;
import com.solidtech.api.generated.model.ManualStockChange;
import com.solidtech.api.generated.model.ManualStockChangePage;
import com.solidtech.api.generated.model.RecordStockRemovalRequest;
import com.solidtech.api.generated.model.StockFilter;
import com.solidtech.api.generated.model.StockItem;
import com.solidtech.api.generated.model.StockMovement;
import com.solidtech.api.generated.model.StockMovementPage;
import com.solidtech.api.generated.model.StockMovementReason;
import com.solidtech.api.generated.model.StockPage;
import com.solidtech.api.platform.security.CurrentStaff;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Every staff member reads stock and corrects counts; only an admin sees archived variants, records
 * damage or gifts, and lists the manual changes (business-flow, Stock ledger).
 */
@RestController
class StockController implements StockApi {

    private final StockService service;
    private final CurrentStaff currentStaff;

    StockController(StockService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    public ResponseEntity<StockPage> listStock(
            String q, StockFilter show, Integer page, Integer size) {
        StockService.StockItemPageView result =
                service.list(q, toFilter(show), currentStaff.isAdmin(), PageRequest.of(page, size));
        return ResponseEntity.ok(toPageModel(result));
    }

    @Override
    public ResponseEntity<StockItem> getVariantStock(Long variantId) {
        return ResponseEntity.ok(toItemModel(service.get(variantId, currentStaff.isAdmin())));
    }

    @Override
    public ResponseEntity<StockMovementPage> listStockMovements(
            Long variantId, Integer page, Integer size) {
        StockService.StockMovementPageView result =
                service.listMovements(
                        variantId, currentStaff.isAdmin(), PageRequest.of(page, size));
        return ResponseEntity.ok(
                new StockMovementPage(
                        result.items().stream().map(StockController::toMovementModel).toList(),
                        result.page(),
                        result.size(),
                        result.totalItems(),
                        result.totalPages()));
    }

    @Override
    public ResponseEntity<StockMovement> correctStockCount(
            Long variantId, CorrectStockCountRequest request) {
        StockService.StockMovementView movement =
                service.correctCount(
                        variantId,
                        request.getCountedQuantity(),
                        request.getOnHandSeen(),
                        request.getNote(),
                        currentStaff.id(),
                        currentStaff.isAdmin());
        return ResponseEntity.status(HttpStatus.CREATED).body(toMovementModel(movement));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StockMovement> recordStockRemoval(
            Long variantId, RecordStockRemovalRequest request) {
        StockService.StockMovementView movement =
                service.recordRemoval(
                        variantId,
                        MovementReason.valueOf(request.getReason().getValue()),
                        request.getQuantity(),
                        request.getOnHandSeen(),
                        request.getNote(),
                        currentStaff.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(toMovementModel(movement));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ManualStockChangePage> listManualStockChanges(
            Integer page, Integer size) {
        StockService.ManualChangePageView result =
                service.listManualChanges(PageRequest.of(page, size));
        return ResponseEntity.ok(
                new ManualStockChangePage(
                        result.items().stream().map(StockController::toManualChangeModel).toList(),
                        result.page(),
                        result.size(),
                        result.totalItems(),
                        result.totalPages(),
                        result.recentCount()));
    }

    private static ManualStockChange toManualChangeModel(StockService.ManualChangeView view) {
        ProductService.VariantStockView variant = view.variant();
        return new ManualStockChange(
                        variant.variantId(),
                        variant.productName(),
                        variant.isActive(),
                        toMovementModel(view.movement()))
                .variantLabel(variant.variantLabel())
                .thumbnailUrl(variant.thumbnailUrl());
    }

    private static ProductService.StockFilter toFilter(StockFilter show) {
        return show == null
                ? ProductService.StockFilter.all
                : ProductService.StockFilter.valueOf(show.getValue());
    }

    private static StockPage toPageModel(StockService.StockItemPageView view) {
        return new StockPage(
                view.items().stream().map(StockController::toItemModel).toList(),
                view.page(),
                view.size(),
                view.totalItems(),
                view.totalPages());
    }

    private static StockItem toItemModel(StockService.StockItemView view) {
        ProductService.VariantStockView stock = view.stock();
        return new StockItem(
                        stock.variantId(),
                        stock.productId(),
                        stock.productName(),
                        stock.onHand(),
                        stock.reserved(),
                        stock.available(),
                        stock.isActive())
                .variantLabel(stock.variantLabel())
                .thumbnailUrl(stock.thumbnailUrl())
                .lastChange(view.lastChange() == null ? null : toMovementModel(view.lastChange()));
    }

    private static StockMovement toMovementModel(StockService.StockMovementView view) {
        return new StockMovement(
                        view.id(),
                        view.quantityChange(),
                        view.stockAfter(),
                        StockMovementReason.fromValue(view.reason().name()),
                        OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC))
                .note(view.note())
                .createdByName(view.createdByName());
    }
}
