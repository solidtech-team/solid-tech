package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.StockFilter;
import com.solidtech.api.catalog.ProductService.VariantStockPageView;
import org.springframework.data.domain.Pageable;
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
}
