package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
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

    public record ProductOptionValueView(Long id, String value, int position) {}

    public record ProductOptionView(
            Long id, String name, int position, List<ProductOptionValueView> values) {}

    public record VariantOptionSelectionView(
            Long optionId, String optionName, Long optionValueId, String value) {}

    public record ProductVariantView(
            Long id,
            BigDecimal price,
            int stockOnHand,
            boolean isActive,
            List<VariantOptionSelectionView> optionValues,
            List<Long> photoIds) {}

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
            boolean pricesDiffer,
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
            List<ProductOptionView> options,
            List<ProductVariantView> variants,
            List<ProductVariantView> archivedVariants,
            List<ProductPhotoService.PhotoView> photos,
            Long thumbnailPhotoId) {}

    public record PublicProductVariantView(
            Long id,
            BigDecimal price,
            int availableStock,
            List<VariantOptionSelectionView> optionValues) {}

    public record PublicProductDetailView(
            Long id,
            String name,
            String slug,
            String description,
            int warrantyDays,
            BigDecimal flatDeliveryFee,
            CategoryService.PublicCategoryRefView category,
            List<ProductOptionView> options,
            List<PublicProductVariantView> variants,
            List<ProductPhotoService.PhotoView> photos,
            Long thumbnailPhotoId) {}

    public record ProductPageView(
            List<ProductSummaryView> items, int page, int size, long totalItems, int totalPages) {}

    public record OptionInput(String name, List<String> values, String existingStockValue) {
        public OptionInput(String name, List<String> values) {
            this(name, values, null);
        }
    }

    public record VariantOptionSelectionInput(String optionName, String value) {}

    public record VariantInput(
            List<VariantOptionSelectionInput> optionValues, BigDecimal price, Boolean archived) {
        public VariantInput(List<VariantOptionSelectionInput> optionValues, BigDecimal price) {
            this(optionValues, price, null);
        }
    }

    public record VariantSearchItemView(
            Long variantId,
            Long productId,
            String productName,
            String variantLabel,
            BigDecimal price,
            int availableStock) {}

    public record VariantSearchPageView(
            List<VariantSearchItemView> items,
            int page,
            int size,
            long totalItems,
            int totalPages) {}

    public record AdminVariantSearchItemView(
            Long variantId,
            Long productId,
            String productName,
            String variantLabel,
            BigDecimal price,
            BigDecimal avgCost,
            int availableStock,
            boolean isActive) {}

    public record AdminVariantSearchPageView(
            List<AdminVariantSearchItemView> items,
            int page,
            int size,
            long totalItems,
            int totalPages) {}

    /** Which variants a stock list shows (business-flow, Stock ledger). */
    public enum StockFilter {
        all,
        out,
        reserved
    }

    public record VariantStockView(
            Long variantId,
            Long productId,
            String productName,
            String variantLabel,
            String thumbnailUrl,
            int onHand,
            int reserved,
            int available,
            boolean isActive) {}

    public record VariantStockPageView(
            List<VariantStockView> items, int page, int size, long totalItems, int totalPages) {}

    private record ResolvedVariantRow(
            ProductVariant variant,
            String productName,
            String variantLabel,
            Long thumbnailImageId,
            int reserved,
            int availableStock,
            boolean isActive) {}

    private record ResolvedVariantPage(
            List<ResolvedVariantRow> rows, int page, int size, long totalItems, int totalPages) {}

    private record ActiveOptionsAndVariants(
            List<ProductOptionView> options, List<ProductVariantView> variants) {}

    private record StaffOptionsAndVariants(
            List<ProductOptionView> options,
            List<ProductVariantView> variants,
            List<ProductVariantView> archivedVariants) {}

    private static final int MAX_SLUG_LENGTH = 170;
    private static final int MAX_SLUG_ATTEMPTS = 10;
    private static final BigDecimal ZERO_PRICE =
            BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);

    private final ProductRepository productRepository;
    private final ProductVariantRepository variantRepository;
    private final ProductOptionRepository optionRepository;
    private final OptionValueRepository optionValueRepository;
    private final VariantOptionValueRepository variantOptionValueRepository;
    private final VariantSearchQuery variantSearchQuery;
    private final CategoryService categoryService;
    private final ProductPhotoService photoService;
    private final ReservedStock reservedStock;
    private final TransactionTemplate requiresNewTransaction;

    ProductService(
            ProductRepository productRepository,
            ProductVariantRepository variantRepository,
            ProductOptionRepository optionRepository,
            OptionValueRepository optionValueRepository,
            VariantOptionValueRepository variantOptionValueRepository,
            VariantSearchQuery variantSearchQuery,
            CategoryService categoryService,
            ProductPhotoService photoService,
            ReservedStock reservedStock,
            PlatformTransactionManager transactionManager) {
        this.productRepository = productRepository;
        this.variantRepository = variantRepository;
        this.optionRepository = optionRepository;
        this.optionValueRepository = optionValueRepository;
        this.variantOptionValueRepository = variantOptionValueRepository;
        this.variantSearchQuery = variantSearchQuery;
        this.categoryService = categoryService;
        this.photoService = photoService;
        this.reservedStock = reservedStock;
        this.requiresNewTransaction = new TransactionTemplate(transactionManager);
        this.requiresNewTransaction.setPropagationBehavior(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Lists active products for staff with paging; never exposes cost or profit fields. */
    @Transactional(readOnly = true)
    public ProductPageView list(Pageable pageable) {
        return list(true, pageable);
    }

    /**
     * Lists active or archived products for staff with paging (business-flow, Catalog). Never
     * exposes cost or profit fields.
     */
    @Transactional(readOnly = true)
    public ProductPageView list(boolean activeOnly, Pageable pageable) {
        Page<Product> page = productRepository.findByIsActive(activeOnly, pageable);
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
     * Creates a product with a unique slug in an active category, at least one option and
     * per-variant prices (business-flow, Catalog). Stock always starts at 0 and is never accepted
     * from callers.
     */
    public ProductDetailView create(
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            BigDecimal flatDeliveryFee,
            List<OptionInput> options,
            List<VariantInput> variants) {
        String trimmedName = name.trim();
        String normalizedDescription = normalizeDescription(description);
        BigDecimal scaledFee = normalizeMoney(flatDeliveryFee);

        if (options == null || options.isEmpty()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PRODUCT_OPTION_REQUIRED",
                    "Every product requires at least one option");
        }
        ProductVariantRules.NormalizedVariantPlan variantPlan =
                ProductVariantRules.validateAndNormalize(options, variants);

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
                    reconcileOptionsAndVariants(saved, variantPlan);
                    return loadDetailView(saved, category.name(), true);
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

    /** Loads one product with its active options and variants for staff (never exposes cost). */
    @Transactional(readOnly = true)
    public ProductDetailView getById(Long id) {
        return loadDetail(findProduct(id), true);
    }

    /**
     * Loads one product for staff (business-flow, Catalog). Employees receive 404 for archived
     * products and never see archived variants; admins see both.
     */
    @Transactional(readOnly = true)
    public ProductDetailView getByIdForStaff(Long id, boolean isAdmin) {
        Product product = findProduct(id);
        if (!isAdmin && !product.isActive()) {
            throw new ApiException(
                    HttpStatus.NOT_FOUND, "NOT_FOUND", "Product " + id + " not found");
        }
        return loadDetail(product, isAdmin);
    }

    /**
     * Archives a product without deleting it or modifying individual variants' active flags
     * (business-flow, Catalog). Idempotent when already archived.
     */
    @Transactional
    public ProductDetailView archive(Long id) {
        Product product = findProductForUpdate(id);
        if (product.isActive()) {
            product.setActive(false);
            productRepository.saveAndFlush(product);
        }
        return loadDetail(product, true);
    }

    /**
     * Brings an archived product back on sale without changing individual variants' active flags
     * (business-flow, Catalog). Refused with 409 CATEGORY_ARCHIVED while its category is archived.
     * Idempotent when already active.
     */
    @Transactional
    public ProductDetailView unarchive(Long id) {
        Product product = findProductForUpdate(id);
        if (!product.isActive()) {
            categoryService.requireActiveCategory(product.getCategoryId());
            product.setActive(true);
            productRepository.saveAndFlush(product);
        }
        return loadDetail(product, true);
    }

    /**
     * Loads one active product by slug for the storefront with its active variants, live available
     * stock (on hand minus active unexpired reservations, clamped at 0) and photos (business-flow,
     * Catalog and Reservations). Never exposes cost, profit or stock on hand.
     */
    @Transactional(readOnly = true)
    public PublicProductDetailView getPublicBySlug(String slug) {
        String normalizedSlug = slug == null ? "" : slug.trim();
        Product product =
                productRepository
                        .findBySlugAndIsActiveTrue(normalizedSlug)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Product " + normalizedSlug + " not found"));
        CategoryService.PublicCategoryRefView category =
                categoryService
                        .findActiveRefById(product.getCategoryId())
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Product " + normalizedSlug + " not found"));

        ActiveOptionsAndVariants active = loadActiveOptionsAndVariants(product.getId());
        List<Long> variantIds = active.variants().stream().map(ProductVariantView::id).toList();
        Map<Long, Integer> reservedByVariantId =
                variantIds.isEmpty() ? Map.of() : reservedStock.quantitiesByVariantIds(variantIds);

        List<PublicProductVariantView> publicVariants =
                active.variants().stream()
                        .map(variant -> {
                            int reserved = reservedByVariantId.getOrDefault(variant.id(), 0);
                            int available = Math.max(0, variant.stockOnHand() - reserved);
                            return new PublicProductVariantView(
                                    variant.id(),
                                    variant.price(),
                                    available,
                                    variant.optionValues());
                        })
                        .toList();

        return new PublicProductDetailView(
                product.getId(),
                product.getName(),
                product.getSlug(),
                product.getDescription(),
                product.getWarrantyDays(),
                product.getFlatDeliveryFee(),
                category,
                active.options(),
                publicVariants,
                photoService.listByProduct(product.getId()),
                product.getThumbnailImageId());
    }

    /**
     * Locks a product row for update and returns its detail with variants (404 NOT_FOUND if
     * missing). Used by other modules that serialize concurrent writes under a product.
     */
    @Transactional
    public ProductDetailView getByIdForUpdate(Long id) {
        Product product =
                productRepository
                        .findByIdForUpdate(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Product " + id + " not found"));
        return loadDetail(product, true);
    }

    private ProductDetailView loadDetail(Product product, boolean includeArchivedVariants) {
        String categoryName =
                categoryService
                        .namesById(List.of(product.getCategoryId()))
                        .getOrDefault(product.getCategoryId(), "");
        return loadDetailView(product, categoryName, includeArchivedVariants);
    }

    /**
     * Updates a product's details, category, options and per-variant prices without changing its
     * slug (business-flow, Catalog). When {@code options} is {@code null}, existing options and
     * variants stay unchanged. When {@code options} is non-empty, matching or promoted variants
     * keep their id, stock and average cost; removed zero-stock variants are archived, never
     * deleted; removing the last option or any variant with stock is refused.
     */
    @Transactional
    public ProductDetailView update(
            Long id,
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            String flatDeliveryFee,
            List<OptionInput> options,
            List<VariantInput> variants) {
        Product product = findProductForUpdate(id);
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

        // Validate option/variant payload before mutating the product row.
        ProductVariantRules.NormalizedVariantPlan variantPlan = null;
        if (options == null) {
            if (variants != null) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Variants require options to be provided");
            }
        } else if (options.isEmpty()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PRODUCT_OPTION_REQUIRED",
                    "A product's last option cannot be removed");
        } else {
            variantPlan = ProductVariantRules.validateAndNormalize(options, variants);
        }

        product.setName(name.trim());
        if (description != null) {
            product.setDescription(normalizeDescription(description));
        }
        product.setWarrantyDays(warrantyDays);
        if (flatDeliveryFee != null) {
            product.setFlatDeliveryFee(parseOptionalMoney(flatDeliveryFee));
        }
        Product saved = productRepository.save(product);

        if (variantPlan != null) {
            reconcileOptionsAndVariants(saved, variantPlan);
        }
        return loadDetailView(saved, categoryName, true);
    }

    private void reconcileOptionsAndVariants(
            Product product, ProductVariantRules.NormalizedVariantPlan plan) {
        Long productId = product.getId();
        List<ProductOption> existingOptions =
                optionRepository.findByProductIdOrderByPositionAscIdAsc(productId);
        Map<String, ProductOption> existingOptionByKey = new HashMap<>();
        for (ProductOption existing : existingOptions) {
            existingOptionByKey.putIfAbsent(ProductVariantRules.key(existing.getName()), existing);
        }

        List<Long> existingOptionIds = existingOptions.stream().map(ProductOption::getId).toList();
        Map<Long, Map<String, OptionValue>> existingValuesByOptionId = new HashMap<>();
        if (!existingOptionIds.isEmpty()) {
            for (OptionValue value :
                    optionValueRepository.findByOptionIdInOrderByOptionIdAscPositionAscIdAsc(
                            existingOptionIds)) {
                existingValuesByOptionId
                        .computeIfAbsent(value.getOptionId(), ignored -> new HashMap<>())
                        .putIfAbsent(ProductVariantRules.key(value.getValue()), value);
            }
        }

        // 1. Batch save options (reusing existing rows by case-insensitive name).
        List<ProductOption> optionsToSave = new ArrayList<>(plan.options().size());
        for (int optIdx = 0; optIdx < plan.options().size(); optIdx++) {
            ProductVariantRules.NormalizedOption normalizedOption = plan.options().get(optIdx);
            ProductOption option =
                    existingOptionByKey.get(ProductVariantRules.key(normalizedOption.name()));
            if (option != null) {
                option.setName(normalizedOption.name());
                option.setPosition(optIdx);
            } else {
                option = new ProductOption(productId, normalizedOption.name(), optIdx);
            }
            optionsToSave.add(option);
        }
        List<ProductOption> savedOptions = optionRepository.saveAllAndFlush(optionsToSave);

        // 2. Batch save option values for every active option.
        List<OptionValue> valuesToSave = new ArrayList<>();
        List<Integer> valueOptionIndices = new ArrayList<>();
        List<String> valueTexts = new ArrayList<>();
        for (int optIdx = 0; optIdx < plan.options().size(); optIdx++) {
            ProductOption option = savedOptions.get(optIdx);
            ProductVariantRules.NormalizedOption normalizedOption = plan.options().get(optIdx);
            Map<String, OptionValue> existingValues =
                    existingValuesByOptionId.getOrDefault(option.getId(), Map.of());
            for (int valIdx = 0; valIdx < normalizedOption.values().size(); valIdx++) {
                String valueText = normalizedOption.values().get(valIdx);
                OptionValue value = existingValues.get(ProductVariantRules.key(valueText));
                if (value != null) {
                    value.setValue(valueText);
                    value.setPosition(valIdx);
                } else {
                    value = new OptionValue(option.getId(), valueText, valIdx);
                }
                valuesToSave.add(value);
                valueOptionIndices.add(optIdx);
                valueTexts.add(valueText);
            }
        }
        List<OptionValue> savedValues = optionValueRepository.saveAllAndFlush(valuesToSave);

        List<Map<String, OptionValue>> valuesByOptionIndex = new ArrayList<>(savedOptions.size());
        for (int i = 0; i < savedOptions.size(); i++) {
            valuesByOptionIndex.add(new HashMap<>());
        }
        for (int i = 0; i < savedValues.size(); i++) {
            valuesByOptionIndex
                    .get(valueOptionIndices.get(i))
                    .put(valueTexts.get(i), savedValues.get(i));
        }

        // 3. Match existing variants (active first, then in-place option promotion, then archived).
        List<ProductVariant> existingVariants =
                variantRepository.findByProductIdOrderByIdAsc(productId);
        List<Long> existingVariantIds =
                existingVariants.stream().map(ProductVariant::getId).toList();
        Map<Long, Map<Long, Long>> linksByVariantId = new HashMap<>();
        if (!existingVariantIds.isEmpty()) {
            for (VariantOptionValue link :
                    variantOptionValueRepository.findByVariantIdIn(existingVariantIds)) {
                linksByVariantId
                        .computeIfAbsent(link.getVariantId(), ignored -> new HashMap<>())
                        .put(link.getOptionId(), link.getOptionValueId());
            }
        }

        List<ProductVariant> activeExistingVariants =
                existingVariants.stream().filter(ProductVariant::isActive).toList();
        Set<Long> activeOptionIds = new HashSet<>();
        Set<Long> activeValueIds = new HashSet<>();
        boolean hasExistingStock = false;
        for (ProductVariant variant : activeExistingVariants) {
            if (variant.getStockOnHand() > 0) {
                hasExistingStock = true;
            }
            Map<Long, Long> links = linksByVariantId.getOrDefault(variant.getId(), Map.of());
            activeOptionIds.addAll(links.keySet());
            activeValueIds.addAll(links.values());
        }

        // Variants whose option set matches the active options (or all variants when every variant
        // of the product is archived) are preserved as archived when the caller omits `archived`.
        Set<Long> existingMatrixOptionIds = new HashSet<>(activeOptionIds);
        if (existingMatrixOptionIds.isEmpty()) {
            for (ProductVariant variant : existingVariants) {
                existingMatrixOptionIds.addAll(
                        linksByVariantId.getOrDefault(variant.getId(), Map.of()).keySet());
            }
        }

        Set<Long> newOptionIds = new HashSet<>();
        Map<Long, Long> newOptionExistingValueId = new HashMap<>();
        if (!existingVariants.isEmpty()) {
            for (int optIdx = 0; optIdx < savedOptions.size(); optIdx++) {
                ProductOption option = savedOptions.get(optIdx);
                if (existingMatrixOptionIds.contains(option.getId())) {
                    continue;
                }
                newOptionIds.add(option.getId());
                ProductVariantRules.NormalizedOption normalizedOption = plan.options().get(optIdx);
                String targetValueName = normalizedOption.existingStockValue();
                if (targetValueName == null && normalizedOption.values().size() == 1) {
                    targetValueName = normalizedOption.values().getFirst();
                }
                if (targetValueName != null) {
                    OptionValue targetValue = valuesByOptionIndex.get(optIdx).get(targetValueName);
                    newOptionExistingValueId.put(option.getId(), targetValue.getId());
                } else if (hasExistingStock) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "PRODUCT_STOCK_VALUE_REQUIRED",
                            "Pick which value of option "
                                    + option.getName()
                                    + " holds the existing stock");
                }
            }
        }

        Map<Map<Long, Long>, ProductVariant> activeBySignature = new HashMap<>();
        for (ProductVariant variant : activeExistingVariants) {
            Map<Long, Long> signature = linksByVariantId.getOrDefault(variant.getId(), Map.of());
            activeBySignature.putIfAbsent(signature, variant);
        }

        Map<Map<Long, Long>, ProductVariant> promotedByTargetSignature = new HashMap<>();
        if (!newOptionIds.isEmpty() && newOptionExistingValueId.size() == newOptionIds.size()) {
            for (ProductVariant variant : activeExistingVariants) {
                Map<Long, Long> extended =
                        new HashMap<>(linksByVariantId.getOrDefault(variant.getId(), Map.of()));
                extended.putAll(newOptionExistingValueId);
                promotedByTargetSignature.putIfAbsent(extended, variant);
            }
        }

        // Track archived variants by exact signature and, when a new option is added, by base
        // signature so an individually archived variant stays archived across option additions.
        Map<Map<Long, Long>, ProductVariant> archivedBySignature = new HashMap<>();
        Map<Map<Long, Long>, ProductVariant> promotedArchivedByTargetSignature = new HashMap<>();
        Map<Map<Long, Long>, ProductVariant> archivedByBaseSignature = new HashMap<>();
        Set<Long> individuallyArchivedIds = new HashSet<>();
        boolean allExistingArchived = activeExistingVariants.isEmpty();
        for (ProductVariant variant : existingVariants) {
            if (variant.isActive()) {
                continue;
            }
            Map<Long, Long> signature = linksByVariantId.get(variant.getId());
            if (signature == null || signature.isEmpty()) {
                continue;
            }
            archivedBySignature.putIfAbsent(signature, variant);
            boolean withinActiveMatrix =
                    !allExistingArchived
                            && signature.keySet().equals(activeOptionIds)
                            && activeValueIds.containsAll(signature.values());
            if (allExistingArchived || withinActiveMatrix) {
                individuallyArchivedIds.add(variant.getId());
            }
            if (!newOptionIds.isEmpty() && signature.keySet().equals(existingMatrixOptionIds)) {
                archivedByBaseSignature.putIfAbsent(signature, variant);
                if (newOptionExistingValueId.size() == newOptionIds.size()) {
                    Map<Long, Long> extended = new HashMap<>(signature);
                    extended.putAll(newOptionExistingValueId);
                    promotedArchivedByTargetSignature.putIfAbsent(extended, variant);
                }
            }
        }

        record PendingVariantLinks(
                ProductVariant variant,
                ProductVariantRules.NormalizedVariant planVariant,
                Long sourceVariantId) {}

        Set<Long> keptVariantIds = new HashSet<>();
        List<ProductVariant> variantsToSave = new ArrayList<>();
        List<PendingVariantLinks> newVariants = new ArrayList<>();
        List<VariantOptionValue> promotedLinksToSave = new ArrayList<>();

        for (ProductVariantRules.NormalizedVariant normalizedVariant : plan.variants()) {
            Map<Long, Long> targetSignature = new HashMap<>();
            for (int optIdx = 0; optIdx < savedOptions.size(); optIdx++) {
                ProductOption option = savedOptions.get(optIdx);
                OptionValue value =
                        valuesByOptionIndex
                                .get(optIdx)
                                .get(normalizedVariant.orderedValues().get(optIdx));
                targetSignature.put(option.getId(), value.getId());
            }

            ProductVariant sourceVariant = null;
            ProductVariant archivedBase = null;
            if (!newOptionIds.isEmpty()) {
                Map<Long, Long> baseSignature = new HashMap<>();
                for (Map.Entry<Long, Long> entry : targetSignature.entrySet()) {
                    if (!newOptionIds.contains(entry.getKey())) {
                        baseSignature.put(entry.getKey(), entry.getValue());
                    }
                }
                sourceVariant = activeBySignature.get(baseSignature);
                if (sourceVariant == null) {
                    archivedBase = archivedByBaseSignature.get(baseSignature);
                }
            }

            ProductVariant activeMatch = activeBySignature.get(targetSignature);
            ProductVariant promotedMatch =
                    activeMatch == null ? promotedByTargetSignature.get(targetSignature) : null;
            ProductVariant promotedArchivedMatch =
                    activeMatch == null && promotedMatch == null
                            ? promotedArchivedByTargetSignature.get(targetSignature)
                            : null;
            ProductVariant archivedMatch =
                    activeMatch == null && promotedMatch == null && promotedArchivedMatch == null
                            ? archivedBySignature.get(targetSignature)
                            : null;

            Boolean requestedArchived = normalizedVariant.archived();
            if (activeMatch != null) {
                boolean nextActive = !Boolean.TRUE.equals(requestedArchived);
                activeMatch.setActive(nextActive);
                activeMatch.setPrice(normalizedVariant.price());
                variantsToSave.add(activeMatch);
                keptVariantIds.add(activeMatch.getId());
            } else if (promotedMatch != null) {
                boolean nextActive = !Boolean.TRUE.equals(requestedArchived);
                promotedMatch.setActive(nextActive);
                promotedMatch.setPrice(normalizedVariant.price());
                variantsToSave.add(promotedMatch);
                keptVariantIds.add(promotedMatch.getId());
                Map<Long, Long> existingLinks =
                        linksByVariantId.getOrDefault(promotedMatch.getId(), Map.of());
                for (Map.Entry<Long, Long> added : newOptionExistingValueId.entrySet()) {
                    if (!existingLinks.containsKey(added.getKey())) {
                        promotedLinksToSave.add(
                                new VariantOptionValue(
                                        promotedMatch.getId(), added.getKey(), added.getValue()));
                    }
                }
            } else if (promotedArchivedMatch != null) {
                boolean nextActive = Boolean.FALSE.equals(requestedArchived);
                if (nextActive && !product.isActive()) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "PRODUCT_ARCHIVED",
                            "Cannot unarchive a variant while product "
                                    + productId
                                    + " is archived");
                }
                promotedArchivedMatch.setActive(nextActive);
                promotedArchivedMatch.setPrice(normalizedVariant.price());
                variantsToSave.add(promotedArchivedMatch);
                keptVariantIds.add(promotedArchivedMatch.getId());
                Map<Long, Long> existingLinks =
                        linksByVariantId.getOrDefault(promotedArchivedMatch.getId(), Map.of());
                for (Map.Entry<Long, Long> added : newOptionExistingValueId.entrySet()) {
                    if (!existingLinks.containsKey(added.getKey())) {
                        promotedLinksToSave.add(
                                new VariantOptionValue(
                                        promotedArchivedMatch.getId(),
                                        added.getKey(),
                                        added.getValue()));
                    }
                }
            } else if (archivedMatch != null) {
                boolean nextActive;
                if (requestedArchived != null) {
                    nextActive = !requestedArchived;
                } else {
                    nextActive = !individuallyArchivedIds.contains(archivedMatch.getId());
                }
                if (nextActive && !product.isActive()) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "PRODUCT_ARCHIVED",
                            "Cannot unarchive a variant while product "
                                    + productId
                                    + " is archived");
                }
                archivedMatch.setActive(nextActive);
                archivedMatch.setPrice(normalizedVariant.price());
                if (sourceVariant != null) {
                    archivedMatch.inheritAvgCostWhenEmpty(sourceVariant.getAvgCost());
                }
                variantsToSave.add(archivedMatch);
                keptVariantIds.add(archivedMatch.getId());
            } else {
                BigDecimal inheritedCost =
                        sourceVariant != null
                                ? sourceVariant.getAvgCost()
                                : archivedBase != null ? archivedBase.getAvgCost() : null;
                boolean nextActive;
                if (requestedArchived != null) {
                    nextActive = !requestedArchived;
                } else {
                    nextActive = archivedBase == null;
                }
                ProductVariant created =
                        new ProductVariant(productId, normalizedVariant.price(), inheritedCost);
                created.setActive(nextActive);
                variantsToSave.add(created);
                Long sourceVariantId =
                        sourceVariant != null
                                ? sourceVariant.getId()
                                : archivedBase != null ? archivedBase.getId() : null;
                newVariants.add(
                        new PendingVariantLinks(created, normalizedVariant, sourceVariantId));
            }
        }

        for (ProductVariant existing : activeExistingVariants) {
            if (!keptVariantIds.contains(existing.getId())) {
                if (existing.getStockOnHand() > 0) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "PRODUCT_VARIANT_HAS_STOCK",
                            "Cannot remove an option or value whose variant still has stock on hand");
                }
                existing.setActive(false);
                variantsToSave.add(existing);
            }
        }
        variantRepository.saveAll(variantsToSave);

        // 4. Batch save variant_option_values links for promoted and newly created variants.
        if (!promotedLinksToSave.isEmpty() || !newVariants.isEmpty()) {
            List<VariantOptionValue> linksToSave =
                    new ArrayList<>(
                            promotedLinksToSave.size() + newVariants.size() * savedOptions.size());
            linksToSave.addAll(promotedLinksToSave);
            Map<Long, List<Long>> copiedPhotoTargetsBySource = new HashMap<>();
            for (PendingVariantLinks pending : newVariants) {
                Long variantId = pending.variant().getId();
                for (int optIdx = 0; optIdx < savedOptions.size(); optIdx++) {
                    ProductOption option = savedOptions.get(optIdx);
                    OptionValue value =
                            valuesByOptionIndex
                                    .get(optIdx)
                                    .get(pending.planVariant().orderedValues().get(optIdx));
                    linksToSave.add(
                            new VariantOptionValue(variantId, option.getId(), value.getId()));
                }
                if (pending.sourceVariantId() != null) {
                    copiedPhotoTargetsBySource
                            .computeIfAbsent(
                                    pending.sourceVariantId(), ignored -> new ArrayList<>())
                            .add(variantId);
                }
            }
            variantOptionValueRepository.saveAll(linksToSave);
            photoService.copyVariantPhotos(copiedPhotoTargetsBySource);
        }
        variantRepository.flush();
    }

    private ProductDetailView loadDetailView(
            Product product, String categoryName, boolean includeArchivedVariants) {
        StaffOptionsAndVariants loaded =
                loadStaffOptionsAndVariants(product.getId(), includeArchivedVariants);
        return toDetailView(
                product,
                categoryName,
                loaded.options(),
                loaded.variants(),
                loaded.archivedVariants());
    }

    private StaffOptionsAndVariants loadStaffOptionsAndVariants(
            Long productId, boolean includeArchivedVariants) {
        List<ProductVariant> allVariants = variantRepository.findByProductIdOrderByIdAsc(productId);
        List<ProductVariant> activeVariants =
                allVariants.stream().filter(ProductVariant::isActive).toList();
        List<ProductVariant> archivedVariants =
                includeArchivedVariants
                        ? allVariants.stream().filter(v -> !v.isActive()).toList()
                        : List.of();

        if (activeVariants.isEmpty() && archivedVariants.isEmpty()) {
            return new StaffOptionsAndVariants(List.of(), List.of(), List.of());
        }

        List<ProductVariant> variantsToLoad =
                includeArchivedVariants ? allVariants : activeVariants;
        List<Long> variantIds = variantsToLoad.stream().map(ProductVariant::getId).toList();
        List<VariantOptionValue> allLinks =
                variantOptionValueRepository.findByVariantIdIn(variantIds);
        Map<Long, List<VariantOptionValue>> linksByVariant = new HashMap<>();
        for (VariantOptionValue link : allLinks) {
            linksByVariant
                    .computeIfAbsent(link.getVariantId(), ignored -> new ArrayList<>())
                    .add(link);
        }

        List<ProductOption> allProductOptions =
                optionRepository.findByProductIdOrderByPositionAscIdAsc(productId);
        List<Long> allOptionIds = allProductOptions.stream().map(ProductOption::getId).toList();
        List<OptionValue> allOptionValues =
                allOptionIds.isEmpty()
                        ? List.of()
                        : optionValueRepository.findByOptionIdInOrderByOptionIdAscPositionAscIdAsc(
                                allOptionIds);

        // Derive the product's displayed options from active variants; if all variants are
        // archived (for an admin), fall back to the options linked on the archived variants so the
        // product form can still show and edit them.
        List<ProductVariant> optionSourceVariants =
                !activeVariants.isEmpty() ? activeVariants : archivedVariants;
        Set<Long> usedOptionIds = new HashSet<>();
        Set<Long> usedValueIds = new HashSet<>();
        for (ProductVariant variant : optionSourceVariants) {
            for (VariantOptionValue link :
                    linksByVariant.getOrDefault(variant.getId(), List.of())) {
                usedOptionIds.add(link.getOptionId());
                usedValueIds.add(link.getOptionValueId());
            }
        }

        Map<Long, ProductOption> optionById = new HashMap<>();
        Map<Long, Integer> optionOrderById = new HashMap<>();
        for (int i = 0; i < allProductOptions.size(); i++) {
            ProductOption option = allProductOptions.get(i);
            optionById.put(option.getId(), option);
            optionOrderById.put(option.getId(), i);
        }

        Map<Long, OptionValue> valueById = new HashMap<>();
        Map<Long, List<ProductOptionValueView>> valueViewsByOption = new HashMap<>();
        for (OptionValue value : allOptionValues) {
            valueById.put(value.getId(), value);
            if (usedValueIds.contains(value.getId())) {
                valueViewsByOption
                        .computeIfAbsent(value.getOptionId(), ignored -> new ArrayList<>())
                        .add(
                                new ProductOptionValueView(
                                        value.getId(), value.getValue(), value.getPosition()));
            }
        }

        List<ProductOptionView> optionViews =
                allProductOptions.stream()
                        .filter(option -> usedOptionIds.contains(option.getId()))
                        .map(option ->
                                new ProductOptionView(
                                        option.getId(),
                                        option.getName(),
                                        option.getPosition(),
                                        List.copyOf(
                                                valueViewsByOption.getOrDefault(
                                                        option.getId(), List.of()))))
                        .toList();

        Map<Long, List<Long>> photoIdsByVariant = photoService.photoIdsByVariant(variantIds);
        List<ProductVariantView> activeViews =
                buildSortedVariantViews(
                        activeVariants,
                        linksByVariant,
                        photoIdsByVariant,
                        optionById,
                        optionOrderById,
                        valueById);
        List<ProductVariantView> archivedViews =
                buildSortedVariantViews(
                        archivedVariants,
                        linksByVariant,
                        photoIdsByVariant,
                        optionById,
                        optionOrderById,
                        valueById);

        return new StaffOptionsAndVariants(optionViews, activeViews, archivedViews);
    }

    private List<ProductVariantView> buildSortedVariantViews(
            List<ProductVariant> variants,
            Map<Long, List<VariantOptionValue>> linksByVariant,
            Map<Long, List<Long>> photoIdsByVariant,
            Map<Long, ProductOption> optionById,
            Map<Long, Integer> optionOrderById,
            Map<Long, OptionValue> valueById) {
        if (variants.isEmpty()) {
            return List.of();
        }
        Comparator<VariantOptionValue> linkOrder =
                Comparator.comparingInt(link ->
                        optionOrderById.getOrDefault(link.getOptionId(), Integer.MAX_VALUE));

        record SortableVariant(ProductVariantView view, List<OptionValue> orderedValues) {}

        List<SortableVariant> sortable = new ArrayList<>(variants.size());
        for (ProductVariant variant : variants) {
            List<VariantOptionValue> variantLinks =
                    new ArrayList<>(linksByVariant.getOrDefault(variant.getId(), List.of()));
            variantLinks.sort(linkOrder);

            List<VariantOptionSelectionView> selections = new ArrayList<>(variantLinks.size());
            List<OptionValue> orderedValues = new ArrayList<>(variantLinks.size());
            for (VariantOptionValue link : variantLinks) {
                ProductOption option = optionById.get(link.getOptionId());
                OptionValue value = valueById.get(link.getOptionValueId());
                if (option != null && value != null) {
                    orderedValues.add(value);
                    selections.add(
                            new VariantOptionSelectionView(
                                    option.getId(),
                                    option.getName(),
                                    value.getId(),
                                    value.getValue()));
                }
            }
            sortable.add(
                    new SortableVariant(
                            toVariantView(
                                    variant,
                                    List.copyOf(selections),
                                    photoIdsByVariant.getOrDefault(variant.getId(), List.of())),
                            orderedValues));
        }

        sortable.sort((a, b) -> {
            int min = Math.min(a.orderedValues().size(), b.orderedValues().size());
            for (int i = 0; i < min; i++) {
                OptionValue va = a.orderedValues().get(i);
                OptionValue vb = b.orderedValues().get(i);
                int cmp = Integer.compare(va.getPosition(), vb.getPosition());
                if (cmp != 0) {
                    return cmp;
                }
                cmp = Long.compare(va.getId(), vb.getId());
                if (cmp != 0) {
                    return cmp;
                }
            }
            return Long.compare(a.view().id(), b.view().id());
        });

        return sortable.stream().map(SortableVariant::view).toList();
    }

    private ActiveOptionsAndVariants loadActiveOptionsAndVariants(Long productId) {
        List<ProductVariant> allVariants = variantRepository.findByProductIdOrderByIdAsc(productId);
        List<ProductVariant> activeVariants =
                allVariants.stream().filter(ProductVariant::isActive).toList();
        if (activeVariants.isEmpty()) {
            return new ActiveOptionsAndVariants(List.of(), List.of());
        }

        List<Long> activeVariantIds = activeVariants.stream().map(ProductVariant::getId).toList();
        List<VariantOptionValue> links =
                variantOptionValueRepository.findByVariantIdIn(activeVariantIds);
        if (links.isEmpty()) {
            List<ProductVariantView> views =
                    activeVariants.stream()
                            .map(variant -> toVariantView(variant, List.of(), List.of()))
                            .toList();
            return new ActiveOptionsAndVariants(List.of(), views);
        }

        Set<Long> usedOptionIds = new HashSet<>();
        Set<Long> usedValueIds = new HashSet<>();
        Map<Long, List<VariantOptionValue>> linksByVariant = new HashMap<>();
        for (VariantOptionValue link : links) {
            usedOptionIds.add(link.getOptionId());
            usedValueIds.add(link.getOptionValueId());
            linksByVariant
                    .computeIfAbsent(link.getVariantId(), ignored -> new ArrayList<>())
                    .add(link);
        }

        List<ProductOption> productOptions =
                optionRepository.findByProductIdOrderByPositionAscIdAsc(productId).stream()
                        .filter(option -> usedOptionIds.contains(option.getId()))
                        .toList();
        List<Long> activeOptionIds = productOptions.stream().map(ProductOption::getId).toList();
        List<OptionValue> optionValues =
                activeOptionIds.isEmpty()
                        ? List.of()
                        : optionValueRepository
                                .findByOptionIdInOrderByOptionIdAscPositionAscIdAsc(activeOptionIds)
                                .stream()
                                .filter(value -> usedValueIds.contains(value.getId()))
                                .toList();

        Map<Long, ProductOption> optionById = new HashMap<>();
        Map<Long, Integer> optionOrderById = new HashMap<>();
        for (int i = 0; i < productOptions.size(); i++) {
            ProductOption option = productOptions.get(i);
            optionById.put(option.getId(), option);
            optionOrderById.put(option.getId(), i);
        }

        Map<Long, OptionValue> valueById = new HashMap<>();
        Map<Long, List<ProductOptionValueView>> valueViewsByOption = new HashMap<>();
        for (OptionValue value : optionValues) {
            valueById.put(value.getId(), value);
            valueViewsByOption
                    .computeIfAbsent(value.getOptionId(), ignored -> new ArrayList<>())
                    .add(
                            new ProductOptionValueView(
                                    value.getId(), value.getValue(), value.getPosition()));
        }

        List<ProductOptionView> optionViews =
                productOptions.stream()
                        .map(option ->
                                new ProductOptionView(
                                        option.getId(),
                                        option.getName(),
                                        option.getPosition(),
                                        List.copyOf(
                                                valueViewsByOption.getOrDefault(
                                                        option.getId(), List.of()))))
                        .toList();

        Comparator<VariantOptionValue> linkOrder =
                Comparator.comparingInt(link ->
                        optionOrderById.getOrDefault(link.getOptionId(), Integer.MAX_VALUE));

        record SortableVariant(ProductVariantView view, List<OptionValue> orderedValues) {}

        List<SortableVariant> sortable = new ArrayList<>(activeVariants.size());
        for (ProductVariant variant : activeVariants) {
            List<VariantOptionValue> variantLinks =
                    new ArrayList<>(linksByVariant.getOrDefault(variant.getId(), List.of()));
            variantLinks.sort(linkOrder);

            List<VariantOptionSelectionView> selections = new ArrayList<>(variantLinks.size());
            List<OptionValue> orderedValues = new ArrayList<>(variantLinks.size());
            for (VariantOptionValue link : variantLinks) {
                ProductOption option = optionById.get(link.getOptionId());
                OptionValue value = valueById.get(link.getOptionValueId());
                if (option != null && value != null) {
                    orderedValues.add(value);
                    selections.add(
                            new VariantOptionSelectionView(
                                    option.getId(),
                                    option.getName(),
                                    value.getId(),
                                    value.getValue()));
                }
            }
            sortable.add(
                    new SortableVariant(
                            toVariantView(variant, List.copyOf(selections), List.of()),
                            orderedValues));
        }

        sortable.sort((a, b) -> {
            int min = Math.min(a.orderedValues().size(), b.orderedValues().size());
            for (int i = 0; i < min; i++) {
                OptionValue va = a.orderedValues().get(i);
                OptionValue vb = b.orderedValues().get(i);
                int cmp = Integer.compare(va.getPosition(), vb.getPosition());
                if (cmp != 0) {
                    return cmp;
                }
                cmp = Long.compare(va.getId(), vb.getId());
                if (cmp != 0) {
                    return cmp;
                }
            }
            return Long.compare(a.view().id(), b.view().id());
        });

        List<ProductVariantView> variantViews =
                sortable.stream().map(SortableVariant::view).toList();
        return new ActiveOptionsAndVariants(optionViews, variantViews);
    }

    /**
     * Searches active variants of active products by product name and option values for staff
     * (business-flow, Catalog and Reservations). Never exposes cost or profit fields.
     */
    @Transactional(readOnly = true)
    public VariantSearchPageView searchActiveVariants(String query, Pageable pageable) {
        ResolvedVariantPage resolved =
                resolveVariantSearch(query, false, VariantSearchQuery.VariantFilter.NONE, pageable);
        List<VariantSearchItemView> items =
                resolved.rows().stream()
                        .map(row ->
                                new VariantSearchItemView(
                                        row.variant().getId(),
                                        row.variant().getProductId(),
                                        row.productName(),
                                        row.variantLabel(),
                                        row.variant().getPrice(),
                                        row.availableStock()))
                        .toList();
        return new VariantSearchPageView(
                items,
                resolved.page(),
                resolved.size(),
                resolved.totalItems(),
                resolved.totalPages());
    }

    /**
     * Searches active and archived variants (active first) with each variant's weighted average
     * cost for admin screens only (business-flow, Catalog).
     */
    @Transactional(readOnly = true)
    public AdminVariantSearchPageView searchVariantsForAdmin(String query, Pageable pageable) {
        ResolvedVariantPage resolved =
                resolveVariantSearch(query, true, VariantSearchQuery.VariantFilter.NONE, pageable);
        List<AdminVariantSearchItemView> items =
                resolved.rows().stream()
                        .map(row ->
                                new AdminVariantSearchItemView(
                                        row.variant().getId(),
                                        row.variant().getProductId(),
                                        row.productName(),
                                        row.variantLabel(),
                                        row.variant().getPrice(),
                                        row.variant().getAvgCost(),
                                        row.availableStock(),
                                        row.isActive()))
                        .toList();
        return new AdminVariantSearchPageView(
                items,
                resolved.page(),
                resolved.size(),
                resolved.totalItems(),
                resolved.totalPages());
    }

    /**
     * Returns every variant id (active and archived) whose product name or option values match the
     * search text, without a page cap.
     */
    @Transactional(readOnly = true)
    public List<Long> matchingVariantIds(String query) {
        return variantSearchQuery.findMatchingIds(query, true);
    }

    /**
     * Searches variants with their stock on hand, reserved and available (business-flow, Stock
     * ledger). Archived variants come last, and only when asked for. Never exposes cost or price.
     */
    @Transactional(readOnly = true)
    public VariantStockPageView searchStock(
            String query, StockFilter filter, boolean includeArchived, Pageable pageable) {
        VariantSearchQuery.VariantFilter variantFilter =
                switch (filter) {
                    case all -> VariantSearchQuery.VariantFilter.NONE;
                    case out ->
                            VariantSearchQuery.VariantFilter.out(reservedStock.activeQuantities());
                    case reserved ->
                            VariantSearchQuery.VariantFilter.reserved(
                                    reservedStock.activeQuantities());
                };
        ResolvedVariantPage resolved =
                resolveVariantSearch(query, includeArchived, variantFilter, pageable);
        return new VariantStockPageView(
                toStockViews(resolved.rows()),
                resolved.page(),
                resolved.size(),
                resolved.totalItems(),
                resolved.totalPages());
    }

    /** The stock of these variants, archived ones included; ids that don't exist are left out. */
    @Transactional(readOnly = true)
    public List<VariantStockView> stockByIds(Collection<Long> variantIds) {
        if (variantIds.isEmpty()) {
            return List.of();
        }
        return toStockViews(
                resolveVariantSearch(
                                null,
                                true,
                                (cb, variant) -> variant.get("id").in(variantIds),
                                PageRequest.of(0, variantIds.size()))
                        .rows());
    }

    /** The price of each of these variants now, by variant id, archived ones included. */
    @Transactional(readOnly = true)
    public Map<Long, BigDecimal> pricesByIds(Collection<Long> variantIds) {
        return variantRepository.findAllById(variantIds).stream()
                .collect(Collectors.toMap(ProductVariant::getId, ProductVariant::getPrice));
    }

    private List<VariantStockView> toStockViews(List<ResolvedVariantRow> rows) {
        List<Long> thumbnailIds =
                rows.stream()
                        .map(ResolvedVariantRow::thumbnailImageId)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList();
        Map<Long, String> thumbnailUrls = photoService.smallUrlsById(thumbnailIds);
        return rows.stream()
                .map(row -> toStockView(row, thumbnailUrls.get(row.thumbnailImageId())))
                .toList();
    }

    private ResolvedVariantPage resolveVariantSearch(
            String query,
            boolean includeArchived,
            VariantSearchQuery.VariantFilter filter,
            Pageable pageable) {
        Page<VariantSearchQuery.MatchedVariantRow> page =
                variantSearchQuery.search(query, includeArchived, filter, pageable);
        List<VariantSearchQuery.MatchedVariantRow> matchedRows = page.getContent();
        if (matchedRows.isEmpty()) {
            return new ResolvedVariantPage(
                    List.of(),
                    page.getNumber(),
                    page.getSize(),
                    page.getTotalElements(),
                    page.getTotalPages());
        }

        List<Long> variantIds = matchedRows.stream().map(row -> row.variant().getId()).toList();
        Map<Long, String> labelsByVariantId = loadVariantLabels(variantIds);
        Map<Long, Integer> reservedByVariantId = reservedStock.quantitiesByVariantIds(variantIds);

        List<ResolvedVariantRow> rows =
                matchedRows.stream()
                        .map(row -> {
                            ProductVariant variant = row.variant();
                            int reserved = reservedByVariantId.getOrDefault(variant.getId(), 0);
                            int available = Math.max(0, variant.getStockOnHand() - reserved);
                            boolean active = row.productActive() && variant.isActive();
                            return new ResolvedVariantRow(
                                    variant,
                                    row.productName(),
                                    labelsByVariantId.get(variant.getId()),
                                    row.thumbnailImageId(),
                                    reserved,
                                    available,
                                    active);
                        })
                        .toList();

        return new ResolvedVariantPage(
                rows,
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    private Map<Long, String> loadVariantLabels(List<Long> variantIds) {
        List<VariantOptionValue> links = variantOptionValueRepository.findByVariantIdIn(variantIds);
        if (links.isEmpty()) {
            return Map.of();
        }

        Set<Long> optionIds =
                links.stream().map(VariantOptionValue::getOptionId).collect(Collectors.toSet());
        Set<Long> optionValueIds =
                links.stream()
                        .map(VariantOptionValue::getOptionValueId)
                        .collect(Collectors.toSet());

        Map<Long, ProductOption> optionsById =
                optionRepository.findAllById(optionIds).stream()
                        .collect(Collectors.toMap(ProductOption::getId, Function.identity()));
        Map<Long, OptionValue> valuesById =
                optionValueRepository.findAllById(optionValueIds).stream()
                        .collect(Collectors.toMap(OptionValue::getId, Function.identity()));

        Map<Long, List<VariantOptionValue>> linksByVariant = new HashMap<>();
        for (VariantOptionValue link : links) {
            linksByVariant
                    .computeIfAbsent(link.getVariantId(), ignored -> new ArrayList<>())
                    .add(link);
        }

        Comparator<VariantOptionValue> byOptionPosition =
                Comparator.comparingInt(
                                (VariantOptionValue link) -> {
                                    ProductOption option = optionsById.get(link.getOptionId());
                                    return option != null
                                            ? option.getPosition()
                                            : Integer.MAX_VALUE;
                                })
                        .thenComparingLong(VariantOptionValue::getOptionId);

        Map<Long, String> labels = new HashMap<>(linksByVariant.size());
        for (Map.Entry<Long, List<VariantOptionValue>> entry : linksByVariant.entrySet()) {
            List<VariantOptionValue> sorted = new ArrayList<>(entry.getValue());
            sorted.sort(byOptionPosition);
            String label =
                    sorted.stream()
                            .map(link -> valuesById.get(link.getOptionValueId()))
                            .filter(value -> value != null)
                            .map(OptionValue::getValue)
                            .collect(Collectors.joining(", "));
            if (!label.isEmpty()) {
                labels.put(entry.getKey(), label);
            }
        }
        return labels;
    }

    private Product findProduct(Long id) {
        return productRepository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND, "NOT_FOUND", "Product " + id + " not found"));
    }

    private Product findProductForUpdate(Long id) {
        return productRepository
                .findByIdForUpdate(id)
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
        if (amount.signum() < 0) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "USD amount cannot be negative");
        }
        return amount.setScale(2, RoundingMode.UNNECESSARY);
    }

    private static BigDecimal parseOptionalMoney(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        try {
            return normalizeMoney(new BigDecimal(trimmed));
        } catch (NumberFormatException | ArithmeticException ex) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Invalid USD amount: " + raw);
        }
    }

    private static VariantStockView toStockView(ResolvedVariantRow row, String thumbnailUrl) {
        return new VariantStockView(
                row.variant().getId(),
                row.variant().getProductId(),
                row.productName(),
                row.variantLabel(),
                thumbnailUrl,
                row.variant().getStockOnHand(),
                row.reserved(),
                row.availableStock(),
                row.isActive());
    }

    private static ProductSummaryView toSummaryView(
            Product product,
            String categoryName,
            List<ProductVariant> variants,
            String thumbnailUrl) {
        List<ProductVariant> activeVariants =
                variants.stream().filter(ProductVariant::isActive).toList();
        List<ProductVariant> priced = activeVariants.isEmpty() ? variants : activeVariants;
        BigDecimal defaultPrice =
                priced.stream()
                        .map(ProductVariant::getPrice)
                        .min(BigDecimal::compareTo)
                        .orElse(ZERO_PRICE);
        // compareTo, not equals: 29.0 and 29.00 are the same price.
        boolean pricesDiffer =
                priced.stream()
                        .anyMatch(variant -> variant.getPrice().compareTo(defaultPrice) != 0);
        List<ProductVariant> stocked = product.isActive() ? activeVariants : variants;
        int totalStock = stocked.stream().mapToInt(ProductVariant::getStockOnHand).sum();
        return new ProductSummaryView(
                product.getId(),
                product.getCategoryId(),
                categoryName,
                product.getName(),
                product.getSlug(),
                product.getWarrantyDays(),
                product.getFlatDeliveryFee(),
                product.isActive(),
                activeVariants.size(),
                defaultPrice,
                pricesDiffer,
                totalStock,
                thumbnailUrl);
    }

    private static ProductVariantView toVariantView(
            ProductVariant variant,
            List<VariantOptionSelectionView> optionValues,
            List<Long> photoIds) {
        return new ProductVariantView(
                variant.getId(),
                variant.getPrice(),
                variant.getStockOnHand(),
                variant.isActive(),
                optionValues,
                photoIds);
    }

    private ProductDetailView toDetailView(
            Product product,
            String categoryName,
            List<ProductOptionView> options,
            List<ProductVariantView> variants,
            List<ProductVariantView> archivedVariants) {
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
                options,
                variants,
                archivedVariants,
                photoService.listByProduct(product.getId()),
                product.getThumbnailImageId());
    }
}
