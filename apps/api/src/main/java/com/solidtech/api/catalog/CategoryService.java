package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for the catalog's categories; other modules talk through this service only. */
@Service
public class CategoryService {

    public record CategoryView(
            Long id,
            Long parentId,
            String name,
            String slug,
            boolean isActive,
            int activeProductCount) {}

    public record PublicCategoryChildView(Long id, String name, String slug) {}

    public record PublicCategoryView(
            Long id, String name, String slug, List<PublicCategoryChildView> children) {}

    private final CategoryRepository repository;

    CategoryService(CategoryRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<CategoryView> listAll() {
        List<Category> categories = repository.findAllByOrderByNameAscIdAsc();
        Map<Long, Integer> activeCounts = activeProductCounts();
        return categories.stream()
                .map(c -> toView(c, activeCounts.getOrDefault(c.getId(), 0)))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<PublicCategoryView> listPublicTree() {
        List<Category> categories = repository.findAllByOrderByNameAscIdAsc();
        Map<Long, List<PublicCategoryChildView>> childrenByParent = new HashMap<>();
        List<Category> activeMains = new ArrayList<>();
        for (Category category : categories) {
            if (!category.isActive()) {
                continue;
            }
            if (category.getParentId() == null) {
                activeMains.add(category);
            } else {
                childrenByParent
                        .computeIfAbsent(category.getParentId(), ignored -> new ArrayList<>())
                        .add(
                                new PublicCategoryChildView(
                                        category.getId(), category.getName(), category.getSlug()));
            }
        }
        return activeMains.stream()
                .map(main ->
                        new PublicCategoryView(
                                main.getId(),
                                main.getName(),
                                main.getSlug(),
                                List.copyOf(
                                        childrenByParent.getOrDefault(main.getId(), List.of()))))
                .toList();
    }

    @Transactional
    public CategoryView create(String rawName, Long parentId) {
        String name = normalizeName(rawName);
        if (parentId != null) {
            validateParent(parentId);
        }
        String slug = SlugGenerator.uniqueSlug(name, repository::existsBySlug);
        Category saved = repository.save(new Category(name, slug, parentId));
        return toView(saved, 0);
    }

    @Transactional
    public CategoryView update(Long id, String rawName, Long parentId) {
        Category category =
                repository
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Category " + id + " not found"));
        String name = normalizeName(rawName);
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
        category.setName(name);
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
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Category " + id + " not found"));
        List<Long> branchIds = new ArrayList<>();
        branchIds.add(id);
        for (Category child : repository.findByParentId(id)) {
            branchIds.add(child.getId());
        }
        if (repository.countActiveProductsInCategories(branchIds) > 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CATEGORY_IN_USE",
                    "Category " + id + " still has active products");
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

    private void validateParent(Long parentId) {
        Category parent =
                repository
                        .findById(parentId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "CATEGORY_PARENT_NOT_FOUND",
                                        "Parent category " + parentId + " not found"));
        if (!parent.isActive() || parent.getParentId() != null) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CATEGORY_NESTING_TOO_DEEP",
                    "Parent category must be an active main category");
        }
    }

    private String normalizeName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Category name is required");
        }
        return rawName.trim();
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
