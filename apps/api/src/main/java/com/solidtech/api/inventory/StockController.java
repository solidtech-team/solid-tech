package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.generated.api.StockApi;
import com.solidtech.api.generated.model.StockFilter;
import com.solidtech.api.generated.model.StockItem;
import com.solidtech.api.generated.model.StockPage;
import com.solidtech.api.platform.security.CurrentStaff;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

/** Every staff member reads stock; only an admin sees archived variants (business-flow, Stock). */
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
        ProductService.VariantStockPageView result =
                service.list(q, toFilter(show), currentStaff.isAdmin(), PageRequest.of(page, size));
        return ResponseEntity.ok(toPageModel(result));
    }

    @Override
    public ResponseEntity<StockItem> getVariantStock(Long variantId) {
        return ResponseEntity.ok(toItemModel(service.get(variantId, currentStaff.isAdmin())));
    }

    private static ProductService.StockFilter toFilter(StockFilter show) {
        return show == null
                ? ProductService.StockFilter.all
                : ProductService.StockFilter.valueOf(show.getValue());
    }

    private static StockPage toPageModel(ProductService.VariantStockPageView view) {
        return new StockPage(
                view.items().stream().map(StockController::toItemModel).toList(),
                view.page(),
                view.size(),
                view.totalItems(),
                view.totalPages());
    }

    private static StockItem toItemModel(ProductService.VariantStockView view) {
        return new StockItem(
                        view.variantId(),
                        view.productId(),
                        view.productName(),
                        view.onHand(),
                        view.reserved(),
                        view.available(),
                        view.isActive())
                .variantLabel(view.variantLabel())
                .thumbnailUrl(view.thumbnailUrl());
    }
}
