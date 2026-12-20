package com.solidtech.api.receiving;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.persistence.EntityManager;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

/**
 * Public service for China sourcing links on products (docs/business-flow.md, "Receiving and
 * costing", step 1). Links are admin-only and stay as history when marked not current.
 */
@Service
@Validated
public class ProductLinkService {

    public record ProductLinkView(
            Long id,
            Long productId,
            Long variantId,
            ChinaPlatform platform,
            String url,
            boolean isCurrent,
            Instant replacedAt,
            Long replacedBy,
            String replacedByName,
            String replacedReason,
            Long createdBy,
            String createdByName,
            Instant createdAt) {}

    private final ProductLinkRepository repository;
    private final ProductService productService;
    private final StaffService staffService;
    private final EntityManager entityManager;

    ProductLinkService(
            ProductLinkRepository repository,
            ProductService productService,
            StaffService staffService,
            EntityManager entityManager) {
        this.repository = repository;
        this.productService = productService;
        this.staffService = staffService;
        this.entityManager = entityManager;
    }

    /** Lists every link for a product, with current links first and newest first within each. */
    @Transactional(readOnly = true)
    public List<ProductLinkView> listByProduct(Long productId) {
        productService.getById(productId);
        List<ProductLink> links =
                repository.findAllByProductIdOrderByIsCurrentDescCreatedAtDescIdDesc(productId);
        Map<Long, String> names = loadStaffNames(links);
        return links.stream().map(link -> toView(link, names)).toList();
    }

    /**
     * Adds a current China sourcing link to a product, optionally narrowed to one of its variants.
     * Serializes concurrent adds under the product row lock so duplicate URLs are refused with 409
     * (PRODUCT_LINK_EXISTS or PRODUCT_LINK_EXISTS_NOT_CURRENT).
     */
    @Transactional
    public ProductLinkView create(
            Long productId, Long variantId, ChinaPlatform platform, String url, Long createdBy) {
        ProductService.ProductDetailView product = productService.getByIdForUpdate(productId);
        if (variantId != null && !hasVariant(product, variantId)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "VARIANT_NOT_IN_PRODUCT",
                    "Variant " + variantId + " does not belong to product " + productId);
        }
        String cleanUrl = url.strip();
        Optional<ProductLink> existing = repository.findFirstByProductIdAndUrl(productId, cleanUrl);
        if (existing.isPresent()) {
            String code =
                    existing.get().isCurrent()
                            ? "PRODUCT_LINK_EXISTS"
                            : "PRODUCT_LINK_EXISTS_NOT_CURRENT";
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    code,
                    "Product " + productId + " already has link " + cleanUrl);
        }
        ProductLink created =
                repository.saveAndFlush(
                        new ProductLink(productId, variantId, platform, cleanUrl, createdBy));
        entityManager.refresh(created);
        return toView(created, loadStaffNames(List.of(created)));
    }

    /**
     * Marks a link as not current with a required reason, recording the database clock time and
     * acting staff member. A link that is already not current keeps its original details.
     */
    @Transactional
    public ProductLinkView markNotCurrent(
            Long productId, Long linkId, @NotBlank String reason, Long staffId) {
        productService.getById(productId);
        findLink(productId, linkId);
        repository.markNotCurrent(linkId, staffId, reason.strip());
        ProductLink updated = findLink(productId, linkId);
        return toView(updated, loadStaffNames(List.of(updated)));
    }

    /**
     * Switches a replaced link back to current and clears its replaced date, staff member and
     * reason. A link that is already current stays unchanged.
     */
    @Transactional
    public ProductLinkView makeCurrent(Long productId, Long linkId) {
        productService.getById(productId);
        findLink(productId, linkId);
        repository.makeCurrent(linkId);
        ProductLink updated = findLink(productId, linkId);
        return toView(updated, loadStaffNames(List.of(updated)));
    }

    private ProductLink findLink(Long productId, Long linkId) {
        return repository
                .findByIdAndProductId(linkId, productId)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Product link " + linkId + " not found for product " + productId));
    }

    private Map<Long, String> loadStaffNames(List<ProductLink> links) {
        Set<Long> staffIds = new HashSet<>();
        for (ProductLink link : links) {
            staffIds.add(link.getCreatedBy());
            if (link.getReplacedBy() != null) {
                staffIds.add(link.getReplacedBy());
            }
        }
        return staffService.namesById(staffIds);
    }

    private static boolean hasVariant(ProductService.ProductDetailView product, Long variantId) {
        return product.variants().stream()
                .anyMatch(variant -> Objects.equals(variant.id(), variantId));
    }

    private static ProductLinkView toView(ProductLink link, Map<Long, String> staffNames) {
        Long replacedBy = link.getReplacedBy();
        return new ProductLinkView(
                link.getId(),
                link.getProductId(),
                link.getVariantId(),
                link.getPlatform(),
                link.getUrl(),
                link.isCurrent(),
                link.getReplacedAt(),
                replacedBy,
                replacedBy != null ? staffNames.getOrDefault(replacedBy, "") : null,
                link.getReplacedReason(),
                link.getCreatedBy(),
                staffNames.getOrDefault(link.getCreatedBy(), ""),
                link.getCreatedAt());
    }
}
