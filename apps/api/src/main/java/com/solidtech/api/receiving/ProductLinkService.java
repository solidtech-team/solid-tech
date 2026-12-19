package com.solidtech.api.receiving;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.platform.web.ApiException;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Public service for China sourcing links on products (docs/business-flow.md, "Receiving and
 * costing", step 1). Links are admin-only and stay as history when marked not current.
 */
@Service
public class ProductLinkService {

    public record ProductLinkView(
            Long id,
            Long productId,
            Long variantId,
            ChinaPlatform platform,
            String url,
            boolean isCurrent,
            String note,
            Long createdBy,
            Instant createdAt) {}

    private final ProductLinkRepository repository;
    private final ProductService productService;
    private final EntityManager entityManager;

    ProductLinkService(
            ProductLinkRepository repository,
            ProductService productService,
            EntityManager entityManager) {
        this.repository = repository;
        this.productService = productService;
        this.entityManager = entityManager;
    }

    /** Lists every link for a product, with current links first and newest first within each. */
    @Transactional(readOnly = true)
    public List<ProductLinkView> listByProduct(Long productId) {
        productService.getById(productId);
        return repository
                .findAllByProductIdOrderByIsCurrentDescCreatedAtDescIdDesc(productId)
                .stream()
                .map(ProductLinkService::toView)
                .toList();
    }

    /**
     * Adds a current China sourcing link to a product, optionally narrowed to one of its variants.
     * Refuses with 400 VARIANT_NOT_IN_PRODUCT when the variant belongs to another product.
     */
    @Transactional
    public ProductLinkView create(
            Long productId,
            Long variantId,
            ChinaPlatform platform,
            String url,
            String note,
            Long createdBy) {
        ProductService.ProductDetailView product = productService.getById(productId);
        if (variantId != null && !hasVariant(product, variantId)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "VARIANT_NOT_IN_PRODUCT",
                    "Variant " + variantId + " does not belong to product " + productId);
        }
        String cleanNote = cleanOptionalNote(note);
        ProductLink created =
                repository.saveAndFlush(
                        new ProductLink(
                                productId, variantId, platform, url.strip(), cleanNote, createdBy));
        entityManager.refresh(created);
        return toView(created);
    }

    /**
     * Marks a link as not current while keeping it in the product's history (links are never
     * deleted). Idempotent when the link is already not current.
     */
    @Transactional
    public ProductLinkView markNotCurrent(Long productId, Long linkId) {
        productService.getById(productId);
        ProductLink link =
                repository
                        .findByIdAndProductId(linkId, productId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Product link "
                                                + linkId
                                                + " not found for product "
                                                + productId));
        if (link.isCurrent()) {
            link.setCurrent(false);
            repository.saveAndFlush(link);
        }
        return toView(link);
    }

    private static boolean hasVariant(ProductService.ProductDetailView product, Long variantId) {
        return product.variants().stream()
                .anyMatch(variant -> Objects.equals(variant.id(), variantId));
    }

    private static String cleanOptionalNote(String note) {
        if (note == null) {
            return null;
        }
        String stripped = note.strip();
        return stripped.isEmpty() ? null : stripped;
    }

    private static ProductLinkView toView(ProductLink link) {
        return new ProductLinkView(
                link.getId(),
                link.getProductId(),
                link.getVariantId(),
                link.getPlatform(),
                link.getUrl(),
                link.isCurrent(),
                link.getNote(),
                link.getCreatedBy(),
                link.getCreatedAt());
    }
}
