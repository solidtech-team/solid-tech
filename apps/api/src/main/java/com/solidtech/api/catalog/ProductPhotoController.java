package com.solidtech.api.catalog;

import com.solidtech.api.generated.api.ProductPhotosApi;
import com.solidtech.api.generated.model.ProductPhoto;
import com.solidtech.api.generated.model.SetProductThumbnailRequest;
import com.solidtech.api.generated.model.SetProductVariantPhotosRequest;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Only an admin changes a product's photos (business-flow, Catalog: Photos). */
@RestController
class ProductPhotoController implements ProductPhotosApi {

    private final ProductPhotoService service;

    ProductPhotoController(ProductPhotoService service) {
        this.service = service;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProductPhoto> addProductPhoto(
            Long id, MultipartFile large, MultipartFile small) {
        ProductPhotoService.PhotoView added = service.add(id, contentOf(large), contentOf(small));
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(added));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> removeProductPhoto(Long id, Long photoId) {
        service.remove(id, photoId);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> setProductThumbnail(Long id, SetProductThumbnailRequest request) {
        service.setThumbnail(id, request.getPhotoId());
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> setProductVariantPhotos(
            Long id, SetProductVariantPhotosRequest request) {
        List<ProductPhotoService.VariantPhotoLinks> links =
                request.getVariants().stream()
                        .map(item ->
                                item == null
                                        ? null
                                        : new ProductPhotoService.VariantPhotoLinks(
                                                item.getVariantId(), item.getPhotoIds()))
                        .toList();
        service.setVariantPhotos(id, links);
        return ResponseEntity.noContent().build();
    }

    static ProductPhoto toModel(ProductPhotoService.PhotoView view) {
        return new ProductPhoto(view.id(), view.url(), view.smallUrl());
    }

    private static byte[] contentOf(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not read the uploaded file", ex);
        }
    }
}
