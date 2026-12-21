package com.solidtech.api.catalog;

import com.solidtech.api.platform.storage.ImageStorage;
import com.solidtech.api.platform.storage.ImageType;
import com.solidtech.api.platform.web.ApiException;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Public service for a product's photo pool (business-flow, Catalog: Photos). */
@Service
public class ProductPhotoService {

    public record PhotoView(Long id, String url, String smallUrl) {}

    private static final Logger log = LoggerFactory.getLogger(ProductPhotoService.class);

    private static final int MAX_PHOTOS_PER_PRODUCT = 10;
    // The same limit as spring.servlet.multipart.max-file-size, which stops a bigger upload
    // before it is read.
    private static final int MAX_FILE_BYTES = 5 * 1024 * 1024;
    private static final String SMALL_SUFFIX = "-640";

    private final ProductImageRepository imageRepository;
    private final ProductRepository productRepository;
    private final ImageStorage storage;
    private final TransactionTemplate transaction;

    ProductPhotoService(
            ProductImageRepository imageRepository,
            ProductRepository productRepository,
            ImageStorage storage,
            PlatformTransactionManager transactionManager) {
        this.imageRepository = imageRepository;
        this.productRepository = productRepository;
        this.storage = storage;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    /** A product's photos, oldest first. */
    @Transactional(readOnly = true)
    public List<PhotoView> listByProduct(Long productId) {
        return imageRepository.findByProductIdOrderByIdAsc(productId).stream()
                .map(this::toView)
                .toList();
    }

    /** Where to load the small size of each photo, by photo id. */
    @Transactional(readOnly = true)
    public Map<Long, String> smallUrlsById(Collection<Long> photoIds) {
        return imageRepository.findAllById(photoIds).stream()
                .collect(
                        Collectors.toMap(
                                ProductImage::getId,
                                image -> storage.urlOf(smallKey(image.getStorageKey()))));
    }

    /**
     * Adds one photo, given in two sizes, to a product with fewer than 10. The files are named at
     * random and their type comes from their content, never from the upload's name. A product's
     * first photo becomes its thumbnail.
     */
    public PhotoView add(Long productId, byte[] large, byte[] small) {
        ImageType type = requireSupportedType(large);
        if (requireSupportedType(small) != type) {
            throw typeNotSupported("Both sizes of a photo must be the same file type");
        }
        String key = newKey(productId, type);

        // Files are written outside the transaction, which stays short; if it fails, they go.
        try {
            storage.save(key, large);
            storage.save(smallKey(key), small);
            return transaction.execute(status -> toView(addToPool(productId, key)));
        } catch (RuntimeException ex) {
            deleteFiles(key);
            throw ex;
        }
    }

    /** Makes one of the product's own photos the one lists and cards show. */
    @Transactional
    public void setThumbnail(Long productId, Long photoId) {
        Product product = lockProduct(productId);
        product.setThumbnailImageId(findPhoto(productId, photoId).getId());
    }

    /**
     * Removes a photo and its files for good. When it was the thumbnail, the oldest photo left
     * takes over.
     */
    public void remove(Long productId, Long photoId) {
        String key = transaction.execute(status -> removeFromPool(productId, photoId));
        // After the commit: a photo is never listed without its files.
        try {
            deleteFiles(key);
        } catch (RuntimeException ex) {
            log.error("Photo {} is removed, but its files {} are still stored", photoId, key, ex);
        }
    }

    private ProductImage addToPool(Long productId, String key) {
        Product product = lockProduct(productId);
        if (imageRepository.countByProductId(productId) >= MAX_PHOTOS_PER_PRODUCT) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PHOTO_LIMIT_REACHED",
                    "Product " + productId + " already has " + MAX_PHOTOS_PER_PRODUCT + " photos");
        }
        ProductImage added = imageRepository.save(new ProductImage(productId, key));
        if (product.getThumbnailImageId() == null) {
            product.setThumbnailImageId(added.getId());
        }
        return added;
    }

    private String removeFromPool(Long productId, Long photoId) {
        Product product = lockProduct(productId);
        ProductImage photo = findPhoto(productId, photoId);
        if (photoId.equals(product.getThumbnailImageId())) {
            product.setThumbnailImageId(oldestPhotoIdExcept(productId, photoId));
        }
        imageRepository.delete(photo);
        return photo.getStorageKey();
    }

    private Long oldestPhotoIdExcept(Long productId, Long photoId) {
        return imageRepository.findByProductIdOrderByIdAsc(productId).stream()
                .map(ProductImage::getId)
                .filter(id -> !id.equals(photoId))
                .findFirst()
                .orElse(null);
    }

    private ProductImage findPhoto(Long productId, Long photoId) {
        return imageRepository
                .findByIdAndProductId(photoId, productId)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Product " + productId + " has no photo " + photoId));
    }

    private Product lockProduct(Long productId) {
        return productRepository
                .findByIdForUpdate(productId)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Product " + productId + " not found"));
    }

    private void deleteFiles(String key) {
        storage.delete(key);
        storage.delete(smallKey(key));
    }

    private static ImageType requireSupportedType(byte[] content) {
        if (content.length > MAX_FILE_BYTES) {
            throw new ApiException(
                    HttpStatus.CONTENT_TOO_LARGE, "PHOTO_TOO_LARGE", "A photo file is over 5 MB");
        }
        return ImageType.detect(content)
                .orElseThrow(() -> typeNotSupported("The file isn't a JPEG, PNG or WebP image"));
    }

    private static ApiException typeNotSupported(String detail) {
        return new ApiException(
                HttpStatus.UNSUPPORTED_MEDIA_TYPE, "PHOTO_TYPE_NOT_SUPPORTED", detail);
    }

    private static String newKey(Long productId, ImageType type) {
        String name = UUID.randomUUID().toString().replace("-", "");
        return "products/" + productId + "/" + name + "." + type.extension();
    }

    /** The small size sits next to the large one: {@code 3f2a.webp} and {@code 3f2a-640.webp}. */
    private static String smallKey(String key) {
        int dot = key.lastIndexOf('.');
        return key.substring(0, dot) + SMALL_SUFFIX + key.substring(dot);
    }

    private PhotoView toView(ProductImage image) {
        String key = image.getStorageKey();
        return new PhotoView(image.getId(), storage.urlOf(key), storage.urlOf(smallKey(key)));
    }
}
