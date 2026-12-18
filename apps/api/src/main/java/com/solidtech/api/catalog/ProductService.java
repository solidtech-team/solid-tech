package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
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
            List<VariantOptionSelectionView> optionValues) {}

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
            int totalStockOnHand) {}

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
            List<ProductVariantView> variants) {}

    public record ProductPageView(
            List<ProductSummaryView> items, int page, int size, long totalItems, int totalPages) {}

    public record OptionInput(String name, List<String> values) {}

    public record VariantOptionSelectionInput(String optionName, String value) {}

    public record VariantInput(List<VariantOptionSelectionInput> optionValues, BigDecimal price) {}

    private static final int MAX_SLUG_LENGTH = 170;
    private static final int MAX_SLUG_ATTEMPTS = 10;
    private static final BigDecimal ZERO_PRICE =
            BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);

    private final ProductRepository productRepository;
    private final ProductVariantRepository variantRepository;
    private final ProductOptionRepository optionRepository;
    private final OptionValueRepository optionValueRepository;
    private final VariantOptionValueRepository variantOptionValueRepository;
    private final CategoryService categoryService;
    private final TransactionTemplate requiresNewTransaction;

    ProductService(
            ProductRepository productRepository,
            ProductVariantRepository variantRepository,
            ProductOptionRepository optionRepository,
            OptionValueRepository optionValueRepository,
            VariantOptionValueRepository variantOptionValueRepository,
            CategoryService categoryService,
            PlatformTransactionManager transactionManager) {
        this.productRepository = productRepository;
        this.variantRepository = variantRepository;
        this.optionRepository = optionRepository;
        this.optionValueRepository = optionValueRepository;
        this.variantOptionValueRepository = variantOptionValueRepository;
        this.categoryService = categoryService;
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

        List<ProductSummaryView> items =
                products.stream()
                        .map(product ->
                                toSummaryView(
                                        product,
                                        categoryNames.getOrDefault(product.getCategoryId(), ""),
                                        variantsByProduct.getOrDefault(product.getId(), List.of())))
                        .toList();

        return new ProductPageView(
                items,
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    /**
     * Creates a product with a unique slug in an active category and one default variant
     * (business-flow, Catalog).
     */
    public ProductDetailView create(
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            BigDecimal flatDeliveryFee,
            @NotNull BigDecimal price) {
        return create(
                name, categoryId, description, warrantyDays, flatDeliveryFee, price, null, null);
    }

    /**
     * Creates a product with a unique slug in an active category, either with one default variant
     * (when {@code options} is omitted or empty) or with the full option matrix and per-variant
     * prices (business-flow, Catalog). Stock always starts at 0 and is never accepted from callers.
     */
    public ProductDetailView create(
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            BigDecimal flatDeliveryFee,
            BigDecimal price,
            List<OptionInput> options,
            List<VariantInput> variants) {
        String trimmedName = name.trim();
        String normalizedDescription = normalizeDescription(description);
        BigDecimal scaledFee = normalizeMoney(flatDeliveryFee);

        boolean hasOptions = options != null && !options.isEmpty();
        ProductVariantRules.NormalizedVariantPlan variantPlan = null;
        BigDecimal scaledDefaultPrice = null;

        if (hasOptions) {
            variantPlan = ProductVariantRules.validateAndNormalize(options, variants);
        } else {
            if (variants != null && !variants.isEmpty()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Variants require at least one option");
            }
            if (price == null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_PRICE_REQUIRED",
                        "A default price is required when no options are provided");
            }
            scaledDefaultPrice = normalizeMoney(price);
        }

        ProductVariantRules.NormalizedVariantPlan finalPlan = variantPlan;
        BigDecimal finalDefaultPrice = scaledDefaultPrice;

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
                    if (finalPlan == null) {
                        ProductVariant defaultVariant =
                                variantRepository.saveAndFlush(
                                        new ProductVariant(saved.getId(), finalDefaultPrice));
                        return toDetailView(
                                saved,
                                category.name(),
                                List.of(),
                                List.of(toVariantView(defaultVariant, List.of())));
                    }
                    return createOptionsAndVariants(saved, category.name(), finalPlan);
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
        Product product = findProduct(id);
        String categoryName =
                categoryService
                        .namesById(List.of(product.getCategoryId()))
                        .getOrDefault(product.getCategoryId(), "");
        return loadDetailView(product, categoryName);
    }

    /**
     * Updates a product's details or moves it to another active category without changing its slug
     * (business-flow, Catalog). Missing or {@code null} optional fields keep their existing values;
     * {@code ""} clears {@code description} or {@code flatDeliveryFee} to {@code null}. Keeping the
     * same category is allowed even when archived (so an archived product can still be edited).
     */
    @Transactional
    public ProductDetailView update(
            Long id,
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            String flatDeliveryFee,
            BigDecimal price) {
        return update(
                id,
                name,
                categoryId,
                description,
                warrantyDays,
                flatDeliveryFee,
                price,
                null,
                null);
    }

    /**
     * Updates a product's details, category, options and per-variant prices without changing its
     * slug (business-flow, Catalog). When {@code options} is {@code null}, existing options and
     * variants stay unchanged (except updating the default variant price if provided). When {@code
     * options} is empty, optioned variants are archived and one default variant is
     * activated/created at {@code price}. When {@code options} is non-empty, matching variants are
     * kept/reactivated with updated prices (preserving stock and cost) and removed variants are
     * archived, never deleted.
     */
    @Transactional
    public ProductDetailView update(
            Long id,
            @NotBlank String name,
            @NotNull Long categoryId,
            String description,
            @Min(0) int warrantyDays,
            String flatDeliveryFee,
            BigDecimal price,
            List<OptionInput> options,
            List<VariantInput> variants) {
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

        // Validate option/variant payload before mutating the product row.
        ProductVariantRules.NormalizedVariantPlan variantPlan = null;
        BigDecimal scaledPrice = normalizeMoney(price);
        if (options == null) {
            if (variants != null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Variants require options to be provided");
            }
        } else if (options.isEmpty()) {
            if (variants != null && !variants.isEmpty()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Variants require at least one option");
            }
            if (scaledPrice == null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_PRICE_REQUIRED",
                        "A default price is required when removing all options");
            }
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

        if (options == null) {
            updateDefaultVariantPriceIfSingle(id, scaledPrice);
        } else if (options.isEmpty()) {
            revertToDefaultVariant(id, scaledPrice);
        } else {
            reconcileOptionsAndVariants(id, variantPlan);
        }
        return loadDetailView(saved, categoryName);
    }

    private void updateDefaultVariantPriceIfSingle(Long productId, BigDecimal price) {
        if (price == null) {
            return;
        }
        List<ProductVariant> activeVariants =
                variantRepository.findByProductIdOrderByIdAsc(productId).stream()
                        .filter(ProductVariant::isActive)
                        .toList();
        if (activeVariants.size() != 1) {
            return;
        }
        ProductVariant candidate = activeVariants.getFirst();
        if (!variantOptionValueRepository.findByVariantIdIn(List.of(candidate.getId())).isEmpty()) {
            return;
        }
        candidate.setPrice(price);
        variantRepository.saveAndFlush(candidate);
    }

    private void revertToDefaultVariant(Long productId, BigDecimal price) {
        List<ProductVariant> allVariants = variantRepository.findByProductIdOrderByIdAsc(productId);
        List<Long> allVariantIds = allVariants.stream().map(ProductVariant::getId).toList();
        Set<Long> optionedVariantIds =
                allVariantIds.isEmpty()
                        ? Set.of()
                        : variantOptionValueRepository.findByVariantIdIn(allVariantIds).stream()
                                .map(VariantOptionValue::getVariantId)
                                .collect(Collectors.toSet());

        ProductVariant defaultVariant = null;
        for (ProductVariant variant : allVariants) {
            if (!optionedVariantIds.contains(variant.getId())) {
                if (defaultVariant == null) {
                    defaultVariant = variant;
                } else if (variant.isActive()) {
                    variant.setActive(false);
                    variantRepository.save(variant);
                }
            } else if (variant.isActive()) {
                variant.setActive(false);
                variantRepository.save(variant);
            }
        }

        if (defaultVariant != null) {
            defaultVariant.setActive(true);
            defaultVariant.setPrice(price);
            variantRepository.save(defaultVariant);
        } else {
            variantRepository.save(new ProductVariant(productId, price));
        }
        variantRepository.flush();
    }

    private void reconcileOptionsAndVariants(
            Long productId, ProductVariantRules.NormalizedVariantPlan plan) {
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

        List<ProductOption> savedOptions = new ArrayList<>(plan.options().size());
        List<Map<String, OptionValue>> valuesByOptionIndex = new ArrayList<>(plan.options().size());

        for (int optIdx = 0; optIdx < plan.options().size(); optIdx++) {
            ProductVariantRules.NormalizedOption normalizedOption = plan.options().get(optIdx);
            ProductOption option =
                    existingOptionByKey.get(ProductVariantRules.key(normalizedOption.name()));
            if (option != null) {
                option.setName(normalizedOption.name());
                option.setPosition(optIdx);
                option = optionRepository.saveAndFlush(option);
            } else {
                option =
                        optionRepository.saveAndFlush(
                                new ProductOption(productId, normalizedOption.name(), optIdx));
            }
            savedOptions.add(option);

            Map<String, OptionValue> existingValues =
                    existingValuesByOptionId.getOrDefault(option.getId(), Map.of());
            Map<String, OptionValue> valueMap = new HashMap<>();
            for (int valIdx = 0; valIdx < normalizedOption.values().size(); valIdx++) {
                String valueText = normalizedOption.values().get(valIdx);
                OptionValue value = existingValues.get(ProductVariantRules.key(valueText));
                if (value != null) {
                    value.setValue(valueText);
                    value.setPosition(valIdx);
                    value = optionValueRepository.saveAndFlush(value);
                } else {
                    value =
                            optionValueRepository.saveAndFlush(
                                    new OptionValue(option.getId(), valueText, valIdx));
                }
                valueMap.put(valueText, value);
            }
            valuesByOptionIndex.add(valueMap);
        }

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

        // Prefer active variants when matching an existing combination, then fall back to archived
        // variants so re-adding a removed value restores its original variant and stock history.
        Map<Map<Long, Long>, ProductVariant> existingBySignature = new HashMap<>();
        for (ProductVariant variant : existingVariants) {
            if (!variant.isActive()) {
                continue;
            }
            Map<Long, Long> signature = linksByVariantId.get(variant.getId());
            if (signature != null && !signature.isEmpty()) {
                existingBySignature.putIfAbsent(signature, variant);
            }
        }
        for (ProductVariant variant : existingVariants) {
            if (variant.isActive()) {
                continue;
            }
            Map<Long, Long> signature = linksByVariantId.get(variant.getId());
            if (signature != null && !signature.isEmpty()) {
                existingBySignature.putIfAbsent(signature, variant);
            }
        }

        Set<Long> keptVariantIds = new HashSet<>();
        List<VariantOptionValue> linksToSave = new ArrayList<>();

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

            ProductVariant matched = existingBySignature.get(targetSignature);
            if (matched != null) {
                matched.setActive(true);
                matched.setPrice(normalizedVariant.price());
                variantRepository.save(matched);
                keptVariantIds.add(matched.getId());
            } else {
                ProductVariant created =
                        variantRepository.saveAndFlush(
                                new ProductVariant(productId, normalizedVariant.price()));
                keptVariantIds.add(created.getId());
                for (int optIdx = 0; optIdx < savedOptions.size(); optIdx++) {
                    ProductOption option = savedOptions.get(optIdx);
                    OptionValue value =
                            valuesByOptionIndex
                                    .get(optIdx)
                                    .get(normalizedVariant.orderedValues().get(optIdx));
                    linksToSave.add(
                            new VariantOptionValue(created.getId(), option.getId(), value.getId()));
                }
            }
        }

        if (!linksToSave.isEmpty()) {
            variantOptionValueRepository.saveAllAndFlush(linksToSave);
        }

        for (ProductVariant existing : existingVariants) {
            if (existing.isActive() && !keptVariantIds.contains(existing.getId())) {
                existing.setActive(false);
                variantRepository.save(existing);
            }
        }
        variantRepository.flush();
    }

    private ProductDetailView createOptionsAndVariants(
            Product product, String categoryName, ProductVariantRules.NormalizedVariantPlan plan) {
        List<ProductOption> savedOptions = new ArrayList<>(plan.options().size());
        List<Map<String, OptionValue>> valuesByOptionIndex = new ArrayList<>(plan.options().size());
        List<ProductOptionView> optionViews = new ArrayList<>(plan.options().size());

        for (int optIdx = 0; optIdx < plan.options().size(); optIdx++) {
            ProductVariantRules.NormalizedOption normalizedOption = plan.options().get(optIdx);
            ProductOption savedOption =
                    optionRepository.saveAndFlush(
                            new ProductOption(product.getId(), normalizedOption.name(), optIdx));
            savedOptions.add(savedOption);

            Map<String, OptionValue> valueMap = new HashMap<>();
            List<ProductOptionValueView> valueViews =
                    new ArrayList<>(normalizedOption.values().size());
            for (int valIdx = 0; valIdx < normalizedOption.values().size(); valIdx++) {
                String valueText = normalizedOption.values().get(valIdx);
                OptionValue savedValue =
                        optionValueRepository.saveAndFlush(
                                new OptionValue(savedOption.getId(), valueText, valIdx));
                valueMap.put(valueText, savedValue);
                valueViews.add(
                        new ProductOptionValueView(
                                savedValue.getId(),
                                savedValue.getValue(),
                                savedValue.getPosition()));
            }
            valuesByOptionIndex.add(valueMap);
            optionViews.add(
                    new ProductOptionView(
                            savedOption.getId(),
                            savedOption.getName(),
                            savedOption.getPosition(),
                            List.copyOf(valueViews)));
        }

        List<ProductVariantView> variantViews = new ArrayList<>(plan.variants().size());
        List<VariantOptionValue> linksToSave =
                new ArrayList<>(plan.variants().size() * savedOptions.size());

        for (ProductVariantRules.NormalizedVariant normalizedVariant : plan.variants()) {
            ProductVariant savedVariant =
                    variantRepository.saveAndFlush(
                            new ProductVariant(product.getId(), normalizedVariant.price()));
            List<VariantOptionSelectionView> selections = new ArrayList<>(savedOptions.size());
            for (int optIdx = 0; optIdx < savedOptions.size(); optIdx++) {
                ProductOption option = savedOptions.get(optIdx);
                OptionValue value =
                        valuesByOptionIndex
                                .get(optIdx)
                                .get(normalizedVariant.orderedValues().get(optIdx));
                linksToSave.add(
                        new VariantOptionValue(
                                savedVariant.getId(), option.getId(), value.getId()));
                selections.add(
                        new VariantOptionSelectionView(
                                option.getId(), option.getName(), value.getId(), value.getValue()));
            }
            variantViews.add(toVariantView(savedVariant, List.copyOf(selections)));
        }
        variantOptionValueRepository.saveAllAndFlush(linksToSave);

        return toDetailView(
                product, categoryName, List.copyOf(optionViews), List.copyOf(variantViews));
    }

    private ProductDetailView loadDetailView(Product product, String categoryName) {
        List<ProductVariant> allVariants =
                variantRepository.findByProductIdOrderByIdAsc(product.getId());
        List<ProductVariant> activeVariants =
                allVariants.stream().filter(ProductVariant::isActive).toList();
        if (activeVariants.isEmpty()) {
            return toDetailView(product, categoryName, List.of(), List.of());
        }

        List<Long> activeVariantIds = activeVariants.stream().map(ProductVariant::getId).toList();
        List<VariantOptionValue> links =
                variantOptionValueRepository.findByVariantIdIn(activeVariantIds);
        if (links.isEmpty()) {
            List<ProductVariantView> views =
                    activeVariants.stream()
                            .map(variant -> toVariantView(variant, List.of()))
                            .toList();
            return toDetailView(product, categoryName, List.of(), views);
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
                optionRepository.findByProductIdOrderByPositionAscIdAsc(product.getId()).stream()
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
                            toVariantView(variant, List.copyOf(selections)), orderedValues));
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
        return toDetailView(product, categoryName, optionViews, variantViews);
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

    private static ProductSummaryView toSummaryView(
            Product product, String categoryName, List<ProductVariant> variants) {
        List<ProductVariant> activeVariants =
                variants.stream().filter(ProductVariant::isActive).toList();
        List<ProductVariant> counted = activeVariants.isEmpty() ? variants : activeVariants;
        BigDecimal defaultPrice =
                counted.stream()
                        .map(ProductVariant::getPrice)
                        .min(BigDecimal::compareTo)
                        .orElse(ZERO_PRICE);
        int totalStock = counted.stream().mapToInt(ProductVariant::getStockOnHand).sum();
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
                totalStock);
    }

    private static ProductVariantView toVariantView(
            ProductVariant variant, List<VariantOptionSelectionView> optionValues) {
        return new ProductVariantView(
                variant.getId(),
                variant.getPrice(),
                variant.getStockOnHand(),
                variant.isActive(),
                optionValues);
    }

    private static ProductDetailView toDetailView(
            Product product,
            String categoryName,
            List<ProductOptionView> options,
            List<ProductVariantView> variants) {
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
                variants);
    }
}
