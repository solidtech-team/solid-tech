package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.StockFilter;
import com.solidtech.api.catalog.ProductService.VariantStockPageView;
import com.solidtech.api.catalog.ProductService.VariantStockView;
import com.solidtech.api.platform.web.ApiException;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for stock; other modules talk through this service only. */
@Service
public class StockService {

    private final ProductService productService;

    StockService(ProductService productService) {
        this.productService = productService;
    }

    /** Lists variants with their stock. Only an admin sees archived ones (business-flow, Stock). */
    @Transactional(readOnly = true)
    public VariantStockPageView list(
            String query, StockFilter filter, boolean isAdmin, Pageable pageable) {
        return productService.searchStock(query, filter, isAdmin, pageable);
    }

    /** One variant's stock. To an employee an archived variant doesn't exist, as in the list. */
    @Transactional(readOnly = true)
    public VariantStockView get(Long variantId, boolean isAdmin) {
        return productService.stockByIds(List.of(variantId)).stream()
                .filter(variant -> isAdmin || variant.isActive())
                .findFirst()
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Variant " + variantId + " not found"));
    }
}
