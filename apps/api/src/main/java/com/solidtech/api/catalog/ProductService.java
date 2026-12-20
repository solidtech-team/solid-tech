package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.validation.annotation.Validated;

/** Public service for catalog products; other modules talk through this service only. */
@Service
@Validated
public class ProductService {

    public record ProductVariantView(
            Long id, BigDecimal price, int stockOnHand, boolean isActive) {}

    public record ProductSummaryView(
            Long id,
            Long categoryId,
            String categoryName,
            String name,
            String slug,
            int warrantyDays,
            BigDecimal flatDeliveryFee,
            boolean isActive,
            int variantCount,
            BigDecimal defaultPrice,
            int totalStockOnHand,
            String thumbnailUrl) {}

    public record ProductDetailView(
            Long id,
            Long categoryId,
            String categoryName,
            String name,
            String slug,
            String description,
            int warrantyDays,
            BigDecimal flatDeliveryFee,
            boolean isActive,
            List<ProductVariantView> variants,
            List<ProductPhotoService.PhotoView> photos,
            Long thumbnailPhotoId) {}

    public record ProductPageView(
            List<ProductSummaryView> items, int page, int size, long totalItems, int totalPages) {}

    private static final int MAX_SLUG_LENGTH = 170;
    private static final int MAX_SLUG_ATTEMPTS = 10;
    private static final BigDecimal ZERO_PRICE =
            BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);

    private final ProductRepository productRepository;
    private final ProductVariantRepository variantRepository;
    private final CategoryService categoryService;
    private final ProductPhotoService photoService;
    private final TransactionTemplate requiresNewTransaction;

    ProductService(
            ProductRepository productRepository,
            ProductVariantRepository variantRepository,
            CategoryService categoryService,
            ProductPhotoService photoService,
            PlatformTransactionManager transactionManager) {
        this.productRepository = productRepository;
        this.variantRepository = variantRepository;
        this.categoryService = categoryService;
        this.photoService = photoService;
        this.requiresNewTransaction = new TransactionTemplate(transactionManager);
        this.requiresNewTransaction.setPropagationBehavior(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Lists products for staff with paging; never exposes cost or profit fields. */
    @Transactional(readOnly = true)
    public ProductPageView list(Pageable pageable) {
        Page<Product> page = productRepository.findAll(pageable);
        List<Product> products = page.getContent();
        if (products.isEmpty()) {
            return new ProductPageView(
                    List.of(),
                    page.getNumber(),
                    page.getSize(),
                    page.getTotalElements(),
                    page.getTotalPages());
        }

        Set<Long> categoryIds =
                products.stream().map(Product::getCategoryId).collect(Collectors.toSet());
        Map<Long, String> categoryNames = categoryService.namesById(categoryIds);

        List<Long> productIds = products.stream().map(Product::getId).toList();
        Map<Long, List<ProductVariant>> variantsByProduct = new HashMap<>();
        for (ProductVariant variant :
                variantRepository.findByProductIdInOrderByProductIdAscIdAsc(productIds)) {
            variantsByProduct
                    .computeIfAbsent(variant.getProductId(), ignored -> new ArrayList<>())
                    .add(variant);
        }

        List<Long> thumbnailIds =
                products.stream()
                        .map(Product::getThumbnailImageId)
                        .filter(Objects::nonNull)
                        .toList();
        Map<Long, String> thumbnailUrls = photoService.smallUrlsById(thumbnailIds);

        List<ProductSummaryView> items =
                products.stream()
                        .map(product ->
                                toSummaryView(
                                        product,
                                        categoryNames.getOrDefault(product.getCategoryId(), ""),
                                        variantsByProduct.getOrDefault(product.getId(), List.of()),
                                        thumbnailUrls.get(product.getThumbnailImageId())))
                        .toList();

        return new ProductPageView(
                items,
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    /**
     * Creates a product with a unique slug in an active category and automatically creates its one
     * default variant (business-flow, Catalog).
     */
    public ProductDetailView create(
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            BigDecimal flatDeliveryFee,
            @NotNull BigDecimal price) {
        String trimmedName = name.trim();
        String normalizedDescription = normalizeDescription(description);
        BigDecimal scaledFee = normalizeMoney(flatDeliveryFee);
        BigDecimal scaledPrice = normalizeMoney(price);

        for (int attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
            String[] attemptedSlug = new String[1];
            try {
                return requiresNewTransaction.execute(status -> {
                    CategoryService.CategoryView category =
                            categoryService.requireActiveCategory(categoryId);
                    String slug =
                            SlugGenerator.uniqueSlug(
                                    trimmedName,
                                    MAX_SLUG_LENGTH,
                                    "product",
                                    productRepository::existsBySlug);
                    attemptedSlug[0] = slug;
                    Product saved =
                            productRepository.saveAndFlush(
                                    new Product(
                                            category.id(),
                                            trimmedName,
                                            slug,
                                            normalizedDescription,
                                            warrantyDays,
                                            scaledFee));
                    ProductVariant defaultVariant =
                            variantRepository.saveAndFlush(
                                    new ProductVariant(saved.getId(), scaledPrice));
                    return toDetailView(saved, category.name(), List.of(defaultVariant));
                });
            } catch (DataIntegrityViolationException ex) {
                if (!isSlugConflict(attemptedSlug[0])) {
                    throw ex;
                }
            }
        }
        throw new ApiException(
                HttpStatus.CONFLICT,
                "PRODUCT_SLUG_CONFLICT",
                "Could not allocate a unique slug for product " + trimmedName);
    }

    /** Loads one product with its variants for staff (never exposes cost or profit). */
    @Transactional(readOnly = true)
    public ProductDetailView getById(Long id) {
        Product product = findProduct(id);
        String categoryName =
                categoryService
                        .namesById(List.of(product.getCategoryId()))
                        .getOrDefault(product.getCategoryId(), "");
        List<ProductVariant> variants = variantRepository.findByProductIdOrderByIdAsc(id);
        return toDetailView(product, categoryName, variants);
    }

    /**
     * Updates a product's details or moves it to another active category without changing its slug
     * (business-flow, Catalog). Missing/null optional fields keep their existing values; setting
     * {@code clearDescription} or {@code clearFlatDeliveryFee} clears them to {@code null}. Keeping
     * the same category is allowed even when archived (so an archived product can still be edited).
     */
    @Transactional
    public ProductDetailView update(
            Long id,
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            boolean clearDescription,
            @Min(0) int warrantyDays,
            BigDecimal flatDeliveryFee,
            boolean clearFlatDeliveryFee,
            BigDecimal price) {
        Product product = findProduct(id);
        String categoryName;
        if (!categoryId.equals(product.getCategoryId())) {
            CategoryService.CategoryView category =
                    categoryService.requireActiveCategory(categoryId);
            product.setCategoryId(category.id());
            categoryName = category.name();
        } else {
            categoryName =
                    categoryService
                            .namesById(List.of(product.getCategoryId()))
                            .getOrDefault(product.getCategoryId(), "");
        }

        product.setName(name.trim());
        if (clearDescription) {
            product.setDescription(null);
        } else if (description != null) {
            product.setDescription(normalizeDescription(description));
        }
        product.setWarrantyDays(warrantyDays);
        if (clearFlatDeliveryFee) {
            product.setFlatDeliveryFee(null);
        } else if (flatDeliveryFee != null) {
            product.setFlatDeliveryFee(normalizeMoney(flatDeliveryFee));
        }
        Product saved = productRepository.save(product);

        List<ProductVariant> variants = variantRepository.findByProductIdOrderByIdAsc(id);
        if (price != null && variants.size() == 1) {
            ProductVariant defaultVariant = variants.getFirst();
            defaultVariant.setPrice(normalizeMoney(price));
            variantRepository.save(defaultVariant);
        }
        return toDetailView(saved, categoryName, variants);
    }

    private Product findProduct(Long id) {
        return productRepository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND, "NOT_FOUND", "Product " + id + " not found"));
    }

    private boolean isSlugConflict(String slug) {
        if (slug == null) {
            return false;
        }
        return Boolean.TRUE.equals(
                requiresNewTransaction.execute(status -> productRepository.existsBySlug(slug)));
    }

    private static String normalizeDescription(String description) {
        if (description == null) {
            return null;
        }
        String trimmed = description.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static BigDecimal normalizeMoney(BigDecimal amount) {
        if (amount == null) {
            return null;
        }
        return amount.setScale(2, RoundingMode.UNNECESSARY);
    }

    private static ProductSummaryView toSummaryView(
            Product product,
            String categoryName,
            List<ProductVariant> variants,
            String thumbnailUrl) {
        BigDecimal defaultPrice =
                variants.stream()
                        .filter(ProductVariant::isActive)
                        .map(ProductVariant::getPrice)
                        .min(BigDecimal::compareTo)
                        .orElseGet(() ->
                                variants.isEmpty() ? ZERO_PRICE : variants.getFirst().getPrice());
        int totalStock = variants.stream().mapToInt(ProductVariant::getStockOnHand).sum();
        return new ProductSummaryView(
                product.getId(),
                product.getCategoryId(),
                categoryName,
                product.getName(),
                product.getSlug(),
                product.getWarrantyDays(),
                product.getFlatDeliveryFee(),
                product.isActive(),
                variants.size(),
                defaultPrice,
                totalStock,
                thumbnailUrl);
    }

    private ProductDetailView toDetailView(
            Product product, String categoryName, List<ProductVariant> variants) {
        List<ProductVariantView> variantViews =
                variants.stream()
                        .map(variant ->
                                new ProductVariantView(
                                        variant.getId(),
                                        variant.getPrice(),
                                        variant.getStockOnHand(),
                                        variant.isActive()))
                        .toList();
        return new ProductDetailView(
                product.getId(),
                product.getCategoryId(),
                categoryName,
                product.getName(),
                product.getSlug(),
                product.getDescription(),
                product.getWarrantyDays(),
                product.getFlatDeliveryFee(),
                product.isActive(),
                variantViews,
                photoService.listByProduct(product.getId()),
                product.getThumbnailImageId());
    }
}
