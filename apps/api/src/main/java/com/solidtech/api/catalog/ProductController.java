package com.solidtech.api.catalog;

import com.solidtech.api.generated.api.ProductsApi;
import com.solidtech.api.generated.model.AdminVariantSearchItem;
import com.solidtech.api.generated.model.AdminVariantSearchPage;
import com.solidtech.api.generated.model.CreateProductRequest;
import com.solidtech.api.generated.model.ProductDetail;
import com.solidtech.api.generated.model.ProductOption;
import com.solidtech.api.generated.model.ProductOptionInput;
import com.solidtech.api.generated.model.ProductOptionValue;
import com.solidtech.api.generated.model.ProductPage;
import com.solidtech.api.generated.model.ProductSummary;
import com.solidtech.api.generated.model.ProductVariantInput;
import com.solidtech.api.generated.model.ProductVariantSummary;
import com.solidtech.api.generated.model.PublicCategoryRef;
import com.solidtech.api.generated.model.PublicProductDetail;
import com.solidtech.api.generated.model.PublicProductVariant;
import com.solidtech.api.generated.model.UpdateProductRequest;
import com.solidtech.api.generated.model.VariantOptionSelection;
import com.solidtech.api.generated.model.VariantSearchItem;
import com.solidtech.api.generated.model.VariantSearchPage;
import com.solidtech.api.platform.security.CurrentStaff;
import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Storefront customers read active products via /api/v1/public/products/{slug}; every staff member
 * reads staff product endpoints; only an admin creates or edits products (business-flow, Catalog).
 */
@RestController
class ProductController implements ProductsApi {

    private final ProductService service;
    private final CurrentStaff currentStaff;

    ProductController(ProductService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    public ResponseEntity<PublicProductDetail> getPublicProduct(String slug) {
        return ResponseEntity.ok(toPublicDetailModel(service.getPublicBySlug(slug)));
    }

    @Override
    public ResponseEntity<ProductPage> listStaffProducts(
            Integer page, Integer size, String sort, String status) {
        int pageNumber = page != null ? page : 0;
        int pageSize = size != null ? size : 20;
        Sort resolvedSort = parseSort(sort);
        boolean activeOnly = parseStatus(status);
        if (!activeOnly && !currentStaff.isAdmin()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Only admins can list archived products");
        }
        ProductService.ProductPageView result =
                service.list(activeOnly, PageRequest.of(pageNumber, pageSize, resolvedSort));
        return ResponseEntity.ok(toPageModel(result));
    }

    @Override
    public ResponseEntity<VariantSearchPage> searchStaffVariants(
            String q, Integer page, Integer size) {
        int pageNumber = page != null ? page : 0;
        int pageSize = size != null ? size : 20;
        ProductService.VariantSearchPageView result =
                service.searchActiveVariants(q, PageRequest.of(pageNumber, pageSize));
        return ResponseEntity.ok(toVariantSearchPageModel(result));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<AdminVariantSearchPage> searchAdminVariants(
            String q, Integer page, Integer size) {
        int pageNumber = page != null ? page : 0;
        int pageSize = size != null ? size : 20;
        ProductService.AdminVariantSearchPageView result =
                service.searchVariantsForAdmin(q, PageRequest.of(pageNumber, pageSize));
        return ResponseEntity.ok(toAdminVariantSearchPageModel(result));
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
                        toOptionInputs(request.getOptions()),
                        toVariantInputs(request.getVariants()));
        return ResponseEntity.status(HttpStatus.CREATED).body(toDetailModel(created));
    }

    @Override
    public ResponseEntity<ProductDetail> getStaffProduct(Long id) {
        return ResponseEntity.ok(
                toDetailModel(service.getByIdForStaff(id, currentStaff.isAdmin())));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductDetail> updateProduct(Long id, UpdateProductRequest request) {
        ProductService.ProductDetailView updated =
                service.update(
                        id,
                        request.getName(),
                        request.getCategoryId(),
                        request.getDescription(),
                        request.getWarrantyDays(),
                        request.getFlatDeliveryFee(),
                        toOptionInputs(request.getOptions()),
                        toVariantInputs(request.getVariants()));
        return ResponseEntity.ok(toDetailModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductDetail> archiveProduct(Long id) {
        return ResponseEntity.ok(toDetailModel(service.archive(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductDetail> unarchiveProduct(Long id) {
        return ResponseEntity.ok(toDetailModel(service.unarchive(id)));
    }

    private static boolean parseStatus(String status) {
        String value = status == null ? "active" : status;
        return switch (value) {
            case "active" -> true;
            case "archived" -> false;
            default ->
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "VALIDATION_FAILED",
                            "Unsupported status value: " + value);
        };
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

    private static List<ProductService.OptionInput> toOptionInputs(
            List<ProductOptionInput> options) {
        if (options == null) {
            return null;
        }
        return options.stream()
                .map(option ->
                        option == null
                                ? null
                                : new ProductService.OptionInput(
                                        option.getName(),
                                        option.getValues(),
                                        option.getExistingStockValue()))
                .toList();
    }

    private static List<ProductService.VariantInput> toVariantInputs(
            List<ProductVariantInput> variants) {
        if (variants == null) {
            return null;
        }
        return variants.stream()
                .map(variant ->
                        variant == null
                                ? null
                                : new ProductService.VariantInput(
                                        variant.getOptionValues() == null
                                                ? null
                                                : variant.getOptionValues().stream()
                                                        .map(sel ->
                                                                sel == null
                                                                        ? null
                                                                        : new ProductService
                                                                                .VariantOptionSelectionInput(
                                                                                sel.getOptionName(),
                                                                                sel.getValue()))
                                                        .toList(),
                                        parseMoney(variant.getPrice()),
                                        variant.getArchived()))
                .toList();
    }

    private static String formatCost(BigDecimal value) {
        if (value == null) {
            return null;
        }
        return value.setScale(2, RoundingMode.HALF_UP).toPlainString();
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
                        view.pricesDiffer(),
                        view.totalStockOnHand())
                .flatDeliveryFee(formatMoney(view.flatDeliveryFee()))
                .thumbnailUrl(view.thumbnailUrl());
    }

    private static VariantSearchPage toVariantSearchPageModel(
            ProductService.VariantSearchPageView view) {
        return new VariantSearchPage(
                view.items().stream().map(ProductController::toVariantSearchItemModel).toList(),
                view.page(),
                view.size(),
                view.totalItems(),
                view.totalPages());
    }

    private static VariantSearchItem toVariantSearchItemModel(
            ProductService.VariantSearchItemView view) {
        return new VariantSearchItem(
                        view.variantId(),
                        view.productId(),
                        view.productName(),
                        formatMoney(view.price()),
                        view.availableStock())
                .variantLabel(view.variantLabel());
    }

    private static AdminVariantSearchPage toAdminVariantSearchPageModel(
            ProductService.AdminVariantSearchPageView view) {
        return new AdminVariantSearchPage(
                view.items().stream()
                        .map(ProductController::toAdminVariantSearchItemModel)
                        .toList(),
                view.page(),
                view.size(),
                view.totalItems(),
                view.totalPages());
    }

    private static AdminVariantSearchItem toAdminVariantSearchItemModel(
            ProductService.AdminVariantSearchItemView view) {
        return new AdminVariantSearchItem(
                        view.variantId(),
                        view.productId(),
                        view.productName(),
                        formatMoney(view.price()),
                        formatCost(view.avgCost()),
                        view.availableStock(),
                        view.isActive())
                .variantLabel(view.variantLabel());
    }

    private static PublicProductDetail toPublicDetailModel(
            ProductService.PublicProductDetailView view) {
        return new PublicProductDetail(
                        view.id(),
                        view.name(),
                        view.slug(),
                        view.warrantyDays(),
                        new PublicCategoryRef(
                                view.category().id(),
                                view.category().name(),
                                view.category().slug()),
                        view.options().stream().map(ProductController::toOptionModel).toList(),
                        view.variants().stream()
                                .map(variant ->
                                        new PublicProductVariant(
                                                variant.id(),
                                                formatMoney(variant.price()),
                                                variant.availableStock(),
                                                variant.optionValues().stream()
                                                        .map(ProductController::toSelectionModel)
                                                        .toList()))
                                .toList(),
                        view.photos().stream().map(ProductPhotoController::toModel).toList())
                .description(view.description())
                .flatDeliveryFee(formatMoney(view.flatDeliveryFee()))
                .thumbnailPhotoId(view.thumbnailPhotoId());
    }

    private static ProductOption toOptionModel(ProductService.ProductOptionView option) {
        return new ProductOption(
                option.id(),
                option.name(),
                option.position(),
                option.values().stream()
                        .map(value ->
                                new ProductOptionValue(value.id(), value.value(), value.position()))
                        .toList());
    }

    private static VariantOptionSelection toSelectionModel(
            ProductService.VariantOptionSelectionView sel) {
        return new VariantOptionSelection(
                sel.optionId(), sel.optionName(), sel.optionValueId(), sel.value());
    }

    private static ProductVariantSummary toVariantSummaryModel(
            ProductService.ProductVariantView variant) {
        return new ProductVariantSummary(
                variant.id(),
                formatMoney(variant.price()),
                variant.stockOnHand(),
                variant.isActive(),
                variant.optionValues().stream().map(ProductController::toSelectionModel).toList(),
                variant.photoIds());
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
                        view.options().stream().map(ProductController::toOptionModel).toList(),
                        view.variants().stream()
                                .map(ProductController::toVariantSummaryModel)
                                .toList(),
                        view.archivedVariants().stream()
                                .map(ProductController::toVariantSummaryModel)
                                .toList(),
                        view.photos().stream().map(ProductPhotoController::toModel).toList())
                .description(view.description())
                .flatDeliveryFee(formatMoney(view.flatDeliveryFee()))
                .thumbnailPhotoId(view.thumbnailPhotoId());
    }
}
