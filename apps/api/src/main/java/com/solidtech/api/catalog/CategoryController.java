package com.solidtech.api.catalog;

import com.solidtech.api.generated.api.CatalogApi;
import com.solidtech.api.generated.model.Category;
import com.solidtech.api.generated.model.CreateCategoryRequest;
import com.solidtech.api.generated.model.PublicCategory;
import com.solidtech.api.generated.model.PublicCategoryChild;
import com.solidtech.api.generated.model.UpdateCategoryRequest;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Every staff member reads categories; only an admin changes them (business-flow, Catalog). */
@RestController
class CategoryController implements CatalogApi {

    private final CategoryService service;

    CategoryController(CategoryService service) {
        this.service = service;
    }

    @Override
    public ResponseEntity<List<PublicCategory>> listPublicCategories() {
        List<PublicCategory> body =
                service.listPublicTree().stream()
                        .map(view ->
                                new PublicCategory(
                                        view.id(),
                                        view.name(),
                                        view.slug(),
                                        view.children().stream()
                                                .map(child ->
                                                        new PublicCategoryChild(
                                                                child.id(),
                                                                child.name(),
                                                                child.slug()))
                                                .toList()))
                        .toList();
        return ResponseEntity.ok(body);
    }

    @Override
    public ResponseEntity<List<Category>> listStaffCategories() {
        List<Category> body = service.listAll().stream().map(CategoryController::toModel).toList();
        return ResponseEntity.ok(body);
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Category> createCategory(CreateCategoryRequest request) {
        CategoryService.CategoryView created =
                service.create(request.getName(), request.getParentId());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Category> updateCategory(Long id, UpdateCategoryRequest request) {
        CategoryService.CategoryView updated =
                service.update(id, request.getName(), request.getParentId());
        return ResponseEntity.ok(toModel(updated));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Category> archiveCategory(Long id) {
        return ResponseEntity.ok(toModel(service.archive(id)));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Category> unarchiveCategory(Long id) {
        return ResponseEntity.ok(toModel(service.unarchive(id)));
    }

    private static Category toModel(CategoryService.CategoryView view) {
        return new Category(
                        view.id(),
                        view.name(),
                        view.slug(),
                        view.isActive(),
                        view.activeProductCount())
                .parentId(view.parentId());
    }
}
