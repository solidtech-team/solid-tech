package com.solidtech.api.catalog;

import com.solidtech.api.generated.api.ProductsApi;
import com.solidtech.api.generated.model.CreateProductRequest;
import com.solidtech.api.generated.model.ProductDetail;
import com.solidtech.api.generated.model.ProductPage;
import com.solidtech.api.generated.model.ProductSummary;
import com.solidtech.api.generated.model.ProductVariantSummary;
import com.solidtech.api.generated.model.UpdateProductRequest;
import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Every staff member reads products; only an admin creates or edits them (business-flow, Catalog).
 */
@RestController
class ProductController implements ProductsApi {

    private final ProductService service;

    ProductController(ProductService service) {
        this.service = service;
    }

    @Override
    public ResponseEntity<ProductPage> listStaffProducts(Integer page, Integer size, String sort) {
        int pageNumber = page != null ? page : 0;
        int pageSize = size != null ? size : 20;
        Sort resolvedSort = parseSort(sort);
        ProductService.ProductPageView result =
                service.list(PageRequest.of(pageNumber, pageSize, resolvedSort));
        return ResponseEntity.ok(toPageModel(result));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductDetail> createProduct(CreateProductRequest request) {
        ProductService.ProductDetailView created =
                service.create(
                        request.getName(),
                        request.getCategoryId(),
                        request.getDescription(),
                        request.getWarrantyDays(),
                        parseMoney(request.getFlatDeliveryFee()),
                        parseMoney(request.getPrice()));
        return ResponseEntity.status(HttpStatus.CREATED).body(toDetailModel(created));
    }

    @Override
    public ResponseEntity<ProductDetail> getStaffProduct(Long id) {
        return ResponseEntity.ok(toDetailModel(service.getById(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductDetail> updateProduct(Long id, UpdateProductRequest request) {
        String rawDescription = request.getDescription();
        boolean clearDescription = rawDescription != null && rawDescription.trim().isEmpty();
        String rawFee = request.getFlatDeliveryFee();
        boolean clearFee = rawFee != null && rawFee.isEmpty();
        ProductService.ProductDetailView updated =
                service.update(
                        id,
                        request.getName(),
                        request.getCategoryId(),
                        clearDescription ? null : rawDescription,
                        clearDescription,
                        request.getWarrantyDays(),
                        rawFee == null || clearFee ? null : parseMoney(rawFee),
                        clearFee,
                        parseMoney(request.getPrice()));
        return ResponseEntity.ok(toDetailModel(updated));
    }

    private static Sort parseSort(String sort) {
        String value = sort == null ? "name,asc" : sort;
        return switch (value) {
            case "name,asc" -> Sort.by(Sort.Order.asc("name"), Sort.Order.asc("id"));
            case "name,desc" -> Sort.by(Sort.Order.desc("name"), Sort.Order.asc("id"));
            case "createdAt,desc" -> Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
            case "createdAt,asc" -> Sort.by(Sort.Order.asc("createdAt"), Sort.Order.asc("id"));
            default ->
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "VALIDATION_FAILED",
                            "Unsupported sort value: " + value);
        };
    }

    private static BigDecimal parseMoney(String value) {
        if (value == null) {
            return null;
        }
        return new BigDecimal(value).setScale(2, RoundingMode.UNNECESSARY);
    }

    private static String formatMoney(BigDecimal value) {
        if (value == null) {
            return null;
        }
        return value.setScale(2, RoundingMode.UNNECESSARY).toPlainString();
    }

    private static ProductPage toPageModel(ProductService.ProductPageView view) {
        return new ProductPage(
                view.items().stream().map(ProductController::toSummaryModel).toList(),
                view.page(),
                view.size(),
                view.totalItems(),
                view.totalPages());
    }

    private static ProductSummary toSummaryModel(ProductService.ProductSummaryView view) {
        return new ProductSummary(
                        view.id(),
                        view.categoryId(),
                        view.categoryName(),
                        view.name(),
                        view.slug(),
                        view.warrantyDays(),
                        view.isActive(),
                        view.variantCount(),
                        formatMoney(view.defaultPrice()),
                        view.totalStockOnHand())
                .flatDeliveryFee(formatMoney(view.flatDeliveryFee()))
                .thumbnailUrl(view.thumbnailUrl());
    }

    private static ProductDetail toDetailModel(ProductService.ProductDetailView view) {
        return new ProductDetail(
                        view.id(),
                        view.categoryId(),
                        view.categoryName(),
                        view.name(),
                        view.slug(),
                        view.warrantyDays(),
                        view.isActive(),
                        view.variants().stream()
                                .map(variant ->
                                        new ProductVariantSummary(
                                                variant.id(),
                                                formatMoney(variant.price()),
                                                variant.stockOnHand(),
                                                variant.isActive()))
                                .toList(),
                        view.photos().stream().map(ProductPhotoController::toModel).toList())
                .description(view.description())
                .flatDeliveryFee(formatMoney(view.flatDeliveryFee()))
                .thumbnailPhotoId(view.thumbnailPhotoId());
    }
}
