package com.solidtech.api.catalog;

import com.solidtech.api.platform.storage.ImageStorage;
import com.solidtech.api.platform.storage.ImageType;
import com.solidtech.api.platform.web.ApiException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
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

    public record VariantPhotoLinks(Long variantId, List<Long> photoIds) {}

    private static final Logger log = LoggerFactory.getLogger(ProductPhotoService.class);

    private static final int MAX_PHOTOS_PER_PRODUCT = 10;
    // The same limit as spring.servlet.multipart.max-file-size, which stops a bigger upload
    // before it is read.
    private static final int MAX_FILE_BYTES = 5 * 1024 * 1024;
    private static final String SMALL_SUFFIX = "-640";

    private final ProductImageRepository imageRepository;
    private final ProductRepository productRepository;
    private final ProductVariantRepository variantRepository;
    private final VariantImageRepository variantImageRepository;
    private final ImageStorage storage;
    private final TransactionTemplate transaction;

    ProductPhotoService(
            ProductImageRepository imageRepository,
            ProductRepository productRepository,
            ProductVariantRepository variantRepository,
            VariantImageRepository variantImageRepository,
            ImageStorage storage,
            PlatformTransactionManager transactionManager) {
        this.imageRepository = imageRepository;
        this.productRepository = productRepository;
        this.variantRepository = variantRepository;
        this.variantImageRepository = variantImageRepository;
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

    /** Ordered photo ids linked to each variant, by variant id. */
    @Transactional(readOnly = true)
    public Map<Long, List<Long>> photoIdsByVariant(Collection<Long> variantIds) {
        if (variantIds == null || variantIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, List<Long>> result = new HashMap<>();
        for (VariantImage link :
                variantImageRepository.findByVariantIdInOrderByVariantIdAscPositionAscImageIdAsc(
                        variantIds)) {
            result.computeIfAbsent(link.getVariantId(), ignored -> new ArrayList<>())
                    .add(link.getImageId());
        }
        Map<Long, List<Long>> immutable = new HashMap<>(result.size());
        for (Map.Entry<Long, List<Long>> entry : result.entrySet()) {
            immutable.put(entry.getKey(), List.copyOf(entry.getValue()));
        }
        return immutable;
    }

    /**
     * Replaces which photos belong to each variant in {@code links} and in what order
     * (business-flow, Catalog: Photos). Every variant and photo must belong to the product;
     * variants left out of {@code links} keep their existing photo links, and sending an empty
     * {@code photoIds} list clears a variant's links.
     */
    @Transactional
    public void setVariantPhotos(Long productId, List<VariantPhotoLinks> links) {
        lockProduct(productId);
        List<Long> productVariantIds =
                variantRepository.findByProductIdOrderByIdAsc(productId).stream()
                        .map(ProductVariant::getId)
                        .toList();
        Set<Long> allowedVariantIds = new HashSet<>(productVariantIds);
        Set<Long> allowedPhotoIds =
                imageRepository.findByProductIdOrderByIdAsc(productId).stream()
                        .map(ProductImage::getId)
                        .collect(Collectors.toSet());

        List<VariantPhotoLinks> requested = links == null ? List.of() : links;
        Set<Long> seenVariantIds = new HashSet<>(requested.size());
        List<VariantImage> rowsToSave = new ArrayList<>();

        for (VariantPhotoLinks entry : requested) {
            if (entry == null || entry.variantId() == null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "VALIDATION_FAILED",
                        "Each variant photo link entry needs a variantId");
            }
            Long variantId = entry.variantId();
            if (!seenVariantIds.add(variantId)) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "VALIDATION_FAILED",
                        "Duplicate variantId " + variantId);
            }
            if (!allowedVariantIds.contains(variantId)) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "VARIANT_NOT_IN_PRODUCT",
                        "Variant " + variantId + " does not belong to product " + productId);
            }
            List<Long> photoIds = entry.photoIds() == null ? List.of() : entry.photoIds();
            if (photoIds.size() > MAX_PHOTOS_PER_PRODUCT) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "VALIDATION_FAILED",
                        "A variant can link at most " + MAX_PHOTOS_PER_PRODUCT + " photos");
            }
            Set<Long> seenPhotoIds = new HashSet<>(photoIds.size());
            for (int position = 0; position < photoIds.size(); position++) {
                Long photoId = photoIds.get(position);
                if (photoId == null) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Photo id cannot be null");
                }
                if (!seenPhotoIds.add(photoId)) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "VALIDATION_FAILED",
                            "Duplicate photoId " + photoId + " for variant " + variantId);
                }
                if (!allowedPhotoIds.contains(photoId)) {
                    throw new ApiException(
                            HttpStatus.NOT_FOUND,
                            "NOT_FOUND",
                            "Product " + productId + " has no photo " + photoId);
                }
                rowsToSave.add(new VariantImage(variantId, photoId, position));
            }
        }

        if (!seenVariantIds.isEmpty()) {
            variantImageRepository.deleteByVariantIdIn(seenVariantIds);
        }
        if (!rowsToSave.isEmpty()) {
            variantImageRepository.saveAll(rowsToSave);
        }
    }

    /**
     * Copies ordered photo links from each source variant to newly created sibling variants (used
     * when adding a new option promotes existing variants in place).
     */
    void copyVariantPhotos(Map<Long, List<Long>> targetVariantIdsBySourceVariantId) {
        if (targetVariantIdsBySourceVariantId.isEmpty()) {
            return;
        }
        List<VariantImage> sourceLinks =
                variantImageRepository.findByVariantIdInOrderByVariantIdAscPositionAscImageIdAsc(
                        targetVariantIdsBySourceVariantId.keySet());
        if (sourceLinks.isEmpty()) {
            return;
        }
        List<VariantImage> copies = new ArrayList<>();
        for (VariantImage link : sourceLinks) {
            List<Long> targets =
                    targetVariantIdsBySourceVariantId.getOrDefault(link.getVariantId(), List.of());
            for (Long targetVariantId : targets) {
                copies.add(
                        new VariantImage(targetVariantId, link.getImageId(), link.getPosition()));
            }
        }
        if (!copies.isEmpty()) {
            variantImageRepository.saveAll(copies);
        }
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
        variantImageRepository.deleteByImageId(photoId);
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
