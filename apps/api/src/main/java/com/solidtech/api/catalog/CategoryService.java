package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import jakarta.validation.constraints.NotBlank;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.validation.annotation.Validated;

/** Public service for the catalog's categories; other modules talk through this service only. */
@Service
@Validated
public class CategoryService {

    public record CategoryView(
            Long id,
            Long parentId,
            String name,
            String slug,
            boolean isActive,
            int activeProductCount) {}

    public record PublicCategoryChildView(Long id, String name, String slug) {}

    public record PublicCategoryRefView(Long id, String name, String slug) {}

    public record PublicCategoryView(
            Long id, String name, String slug, List<PublicCategoryChildView> children) {}

    private static final int MAX_SLUG_ATTEMPTS = 10;

    private final CategoryRepository repository;
    private final TransactionTemplate requiresNewTransaction;

    CategoryService(CategoryRepository repository, PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.requiresNewTransaction = new TransactionTemplate(transactionManager);
        this.requiresNewTransaction.setPropagationBehavior(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Transactional(readOnly = true)
    public List<CategoryView> listAll() {
        List<Category> categories = repository.findAllByOrderByNameAscIdAsc();
        Map<Long, Integer> activeCounts = activeProductCounts();
        return categories.stream()
                .map(c -> toView(c, activeCounts.getOrDefault(c.getId(), 0)))
                .toList();
    }

    /**
     * Storefront category tree: only active categories with at least one product on sale (directly
     * or in a visible sub-category) appear (business-flow, Catalog → Categories).
     */
    @Transactional(readOnly = true)
    public List<PublicCategoryView> listPublicTree() {
        List<Category> categories = repository.findAllByOrderByNameAscIdAsc();
        Map<Long, Integer> activeCounts = activeProductCounts();
        Map<Long, List<PublicCategoryChildView>> childrenByParent = new HashMap<>();
        List<Category> activeMains = new ArrayList<>();
        for (Category category : categories) {
            if (!category.isActive()) {
                continue;
            }
            if (category.getParentId() == null) {
                activeMains.add(category);
            } else if (activeCounts.getOrDefault(category.getId(), 0) > 0) {
                childrenByParent
                        .computeIfAbsent(category.getParentId(), ignored -> new ArrayList<>())
                        .add(
                                new PublicCategoryChildView(
                                        category.getId(), category.getName(), category.getSlug()));
            }
        }
        return activeMains.stream()
                .filter(main ->
                        activeCounts.getOrDefault(main.getId(), 0) > 0
                                || !childrenByParent
                                        .getOrDefault(main.getId(), List.of())
                                        .isEmpty())
                .map(main ->
                        new PublicCategoryView(
                                main.getId(),
                                main.getName(),
                                main.getSlug(),
                                List.copyOf(
                                        childrenByParent.getOrDefault(main.getId(), List.of()))))
                .toList();
    }

    public CategoryView create(@NotBlank String name, Long parentId) {
        String trimmedName = name.trim();
        for (int attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
            String[] attemptedSlug = new String[1];
            try {
                Category saved =
                        requiresNewTransaction.execute(status -> {
                            if (parentId != null) {
                                validateParent(parentId);
                            }
                            String slug =
                                    SlugGenerator.uniqueSlug(trimmedName, repository::existsBySlug);
                            attemptedSlug[0] = slug;
                            return repository.saveAndFlush(
                                    new Category(trimmedName, slug, parentId));
                        });
                return toView(saved, 0);
            } catch (DataIntegrityViolationException ex) {
                if (!isSlugConflict(attemptedSlug[0])) {
                    throw ex;
                }
            }
        }
        throw new ApiException(
                HttpStatus.CONFLICT,
                "CATEGORY_SLUG_CONFLICT",
                "Could not allocate a unique slug for category " + trimmedName);
    }

    private boolean isSlugConflict(String slug) {
        if (slug == null) {
            return false;
        }
        return Boolean.TRUE.equals(
                requiresNewTransaction.execute(status -> repository.existsBySlug(slug)));
    }

    @Transactional
    public CategoryView update(Long id, @NotBlank String name, Long parentId) {
        Category category =
                repository
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Category " + id + " not found"));
        String trimmedName = name.trim();
        if (parentId != null) {
            if (parentId.equals(id)) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "CATEGORY_NESTING_TOO_DEEP",
                        "Category cannot be its own parent");
            }
            if (repository.existsByParentId(id)) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "CATEGORY_HAS_CHILDREN",
                        "Category with sub-categories must stay a main category");
            }
            validateParent(parentId);
        }
        category.setName(trimmedName);
        category.setParentId(parentId);
        Category saved = repository.save(category);
        int activeProducts =
                Math.toIntExact(repository.countActiveProductsInCategories(List.of(saved.getId())));
        return toView(saved, activeProducts);
    }

    @Transactional
    public CategoryView archive(Long id) {
        Category category =
                repository
                        .findByIdForUpdate(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Category " + id + " not found"));
        List<Category> children = repository.findByParentIdForUpdate(id);
        List<Long> branchIds = new ArrayList<>();
        branchIds.add(id);
        for (Category child : children) {
            branchIds.add(child.getId());
        }
        if (repository.countActiveProductsInCategories(branchIds) > 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CATEGORY_IN_USE",
                    "Category " + id + " still has active products");
        }
        for (Category child : children) {
            if (child.isActive()) {
                child.setActive(false);
            }
        }
        if (!children.isEmpty()) {
            repository.saveAll(children);
        }
        category.setActive(false);
        Category saved = repository.save(category);
        return toView(saved, 0);
    }

    @Transactional
    public CategoryView unarchive(Long id) {
        Category category =
                repository
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Category " + id + " not found"));
        if (category.getParentId() != null) {
            Category parent =
                    repository
                            .findById(category.getParentId())
                            .orElseThrow(() ->
                                    new ApiException(
                                            HttpStatus.CONFLICT,
                                            "CATEGORY_PARENT_ARCHIVED",
                                            "Parent category is not available"));
            if (!parent.isActive()) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "CATEGORY_PARENT_ARCHIVED",
                        "Parent category " + parent.getId() + " is archived");
            }
        }
        category.setActive(true);
        Category saved = repository.save(category);
        int activeProducts =
                Math.toIntExact(repository.countActiveProductsInCategories(List.of(saved.getId())));
        return toView(saved, activeProducts);
    }

    /**
     * Locks and checks that a category exists and is active before a product is added to or moved
     * into it, so a concurrent archive waits and sees the new product (business-flow, Catalog →
     * Categories).
     */
    @Transactional
    public CategoryView requireActiveCategory(Long id) {
        Category category =
                repository
                        .findByIdForUpdate(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "CATEGORY_NOT_FOUND",
                                        "Category " + id + " not found"));
        if (!category.isActive()) {
            throw new ApiException(
                    HttpStatus.CONFLICT, "CATEGORY_ARCHIVED", "Category " + id + " is archived");
        }
        return toView(category, 0);
    }

    /** Batch-loads category names for a set of ids (used by product listings without N+1). */
    @Transactional(readOnly = true)
    public Map<Long, String> namesById(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> names = new HashMap<>();
        for (Category category : repository.findAllById(ids)) {
            names.put(category.getId(), category.getName());
        }
        return Map.copyOf(names);
    }

    /**
     * Returns an active category reference for public storefront endpoints, or empty if archived.
     */
    @Transactional(readOnly = true)
    public Optional<PublicCategoryRefView> findActiveRefById(Long id) {
        return repository
                .findById(id)
                .filter(Category::isActive)
                .map(c -> new PublicCategoryRefView(c.getId(), c.getName(), c.getSlug()));
    }

    private void validateParent(Long parentId) {
        Category parent =
                repository
                        .findById(parentId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "CATEGORY_PARENT_NOT_FOUND",
                                        "Parent category " + parentId + " not found"));
        if (parent.getParentId() != null) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CATEGORY_NESTING_TOO_DEEP",
                    "Parent category must be a main category");
        }
        if (!parent.isActive()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CATEGORY_PARENT_ARCHIVED",
                    "Parent category " + parentId + " is archived");
        }
    }

    private Map<Long, Integer> activeProductCounts() {
        Map<Long, Integer> counts = new HashMap<>();
        for (CategoryRepository.CategoryProductCount row :
                repository.countActiveProductsByCategory()) {
            counts.put(row.getCategoryId(), Math.toIntExact(row.getActiveCount()));
        }
        return counts;
    }

    private CategoryView toView(Category category, int activeProductCount) {
        return new CategoryView(
                category.getId(),
                category.getParentId(),
                category.getName(),
                category.getSlug(),
                category.isActive(),
                activeProductCount);
    }
}
