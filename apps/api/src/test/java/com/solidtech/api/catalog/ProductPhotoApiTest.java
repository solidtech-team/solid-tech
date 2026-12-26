package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.jayway.jsonpath.JsonPath;
import com.solidtech.api.TestDatabase;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.FileSystemUtils;

/** CAT-4 (#44): a product's photos, from the upload to the file a browser loads. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class ProductPhotoApiTest {

    private static final byte[] WEBP = "RIFF....WEBPVP8 large".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] SMALL_WEBP =
            "RIFF....WEBPVP8 small".getBytes(StandardCharsets.US_ASCII);

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired ProductService productService;
    @Autowired CategoryService categoryService;
    @Autowired ProductPhotoService photoService;
    @Autowired PlatformTransactionManager transactionManager;

    @Value("${solidtech.media.directory}")
    Path mediaDirectory;

    private long categoryId;
    private long productId;

    @BeforeEach
    void createProduct() {
        categoryId = categoryService.create("Mice", null).id();
        productId = createProduct("Smallwolf Mouse");
    }

    @AfterEach
    void cleanUp() throws IOException {
        jdbc.sql("update products set thumbnail_image_id = null").update();
        jdbc.sql("delete from variant_images").update();
        jdbc.sql("delete from product_images").update();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
        FileSystemUtils.deleteRecursively(mediaDirectory);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void anUploadedPhotoIsRenamedAndOnlyItsKeyIsStored() throws Exception {
        MvcTestResult answer = upload(productId, WEBP, SMALL_WEBP);

        assertThat(answer).hasStatus(HttpStatus.CREATED);
        String key =
                jdbc.sql("select storage_key from product_images").query(String.class).single();
        assertThat(key).matches("products/" + productId + "/[0-9a-f]{32}\\.webp");
        assertThat(urlIn(answer)).isEqualTo("/media/" + key);
        assertThat(smallUrlIn(answer)).isEqualTo("/media/" + key.replace(".webp", "-640.webp"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void aProductListsItsPhotosOldestFirst() throws Exception {
        String first = urlIn(upload(productId, WEBP, SMALL_WEBP));
        String second = urlIn(upload(productId, WEBP, SMALL_WEBP));

        assertThat(mvc.get().uri("/api/v1/staff/products/{id}", productId))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.photos[*].url")
                .asArray()
                .containsExactly(first, second);
    }

    @Test
    void aStoredPhotoLoadsWithoutASessionAndIsCachedForAYear() throws Exception {
        MvcTestResult uploaded =
                mvc.post()
                        .uri("/api/v1/staff/products/{id}/photos", productId)
                        .multipart()
                        .file("large", WEBP)
                        .file("small", SMALL_WEBP)
                        .with(user("admin").roles("ADMIN"))
                        .with(csrf())
                        .exchange();

        assertThat(mvc.get().uri(urlIn(uploaded)))
                .hasStatusOk()
                .hasContentType("image/webp")
                .hasHeader(HttpHeaders.CACHE_CONTROL, "max-age=31536000, public, immutable")
                .hasHeader("X-Content-Type-Options", "nosniff")
                .body()
                .isEqualTo(WEBP);
        assertThat(mvc.get().uri(smallUrlIn(uploaded))).hasStatusOk().body().isEqualTo(SMALL_WEBP);
        assertThat(mvc.head().uri(urlIn(uploaded)))
                .hasStatusOk()
                .hasHeader(HttpHeaders.CACHE_CONTROL, "max-age=31536000, public, immutable");
    }

    @Test
    void aStoredPhotoSetsNoCookieSoASharedCacheCanKeepIt() throws Exception {
        MvcTestResult uploaded =
                mvc.post()
                        .uri("/api/v1/staff/products/{id}/photos", productId)
                        .multipart()
                        .file("large", WEBP)
                        .file("small", SMALL_WEBP)
                        .with(user("admin").roles("ADMIN"))
                        .with(csrf())
                        .exchange();

        assertThat(mvc.get().uri(urlIn(uploaded)))
                .hasStatusOk()
                .doesNotContainHeader(HttpHeaders.SET_COOKIE);
        assertProblem(
                mvc.delete().uri(urlIn(uploaded)).exchange(),
                HttpStatus.UNAUTHORIZED,
                "UNAUTHENTICATED");
        assertThat(mvc.get().uri("/api/v1/staff/session")).containsHeader(HttpHeaders.SET_COOKIE);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void aFileThatIsNotAnAcceptedImageIsRefusedWhateverItsNameSays() throws Exception {
        byte[] script = "<svg onload='alert(1)'/>".getBytes(StandardCharsets.US_ASCII);

        assertProblem(
                upload(productId, script, SMALL_WEBP),
                HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "PHOTO_TYPE_NOT_SUPPORTED");
        assertProblem(
                upload(productId, WEBP, script),
                HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "PHOTO_TYPE_NOT_SUPPORTED");
        assertThat(storedFiles()).isEmpty();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void aFileOverFiveMegabytesIsRefused() throws Exception {
        byte[] tooLarge = Arrays.copyOf(WEBP, 5 * 1024 * 1024 + 1);

        assertProblem(
                upload(productId, tooLarge, SMALL_WEBP),
                HttpStatus.CONTENT_TOO_LARGE,
                "PHOTO_TOO_LARGE");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void aPhotoForAnUnknownProductIsRefusedAndLeavesNoFiles() throws Exception {
        assertProblem(upload(-1, WEBP, SMALL_WEBP), HttpStatus.NOT_FOUND, "NOT_FOUND");
        assertThat(storedFiles()).isEmpty();
    }

    @Test
    void uploadsAtTheSameTimeCannotPassTenPhotos() throws Exception {
        List<Callable<Integer>> uploads = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            uploads.add(() ->
                    mvc.post()
                            .uri("/api/v1/staff/products/{id}/photos", productId)
                            .multipart()
                            .file("large", WEBP)
                            .file("small", SMALL_WEBP)
                            .with(user("admin").roles("ADMIN"))
                            .with(csrf())
                            .exchange()
                            .getResponse()
                            .getStatus());
        }

        List<Integer> statuses = new ArrayList<>();
        try (ExecutorService executor = Executors.newFixedThreadPool(4)) {
            for (Future<Integer> answer : executor.invokeAll(uploads)) {
                statuses.add(answer.get());
            }
        }

        assertThat(statuses).filteredOn(status -> status == 201).hasSize(10);
        assertThat(statuses).filteredOn(status -> status == 409).hasSize(2);
        assertThat(storedFiles()).hasSize(20);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void theEleventhPhotoIsRefused() throws Exception {
        for (int i = 0; i < 10; i++) {
            assertThat(upload(productId, WEBP, SMALL_WEBP)).hasStatus(HttpStatus.CREATED);
        }

        assertProblem(
                upload(productId, WEBP, SMALL_WEBP), HttpStatus.CONFLICT, "PHOTO_LIMIT_REACHED");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void anEmployeeCannotAddPhotos() throws Exception {
        assertProblem(upload(productId, WEBP, SMALL_WEBP), HttpStatus.FORBIDDEN, "FORBIDDEN");
        assertThat(storedFiles()).isEmpty();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void theFirstPhotoIsTheThumbnailUntilAnAdminPicksAnother() throws Exception {
        long first = idIn(upload(productId, WEBP, SMALL_WEBP));
        long second = idIn(upload(productId, WEBP, SMALL_WEBP));
        assertThat(thumbnailPhotoId()).isEqualTo(first);

        assertThat(setThumbnail(productId, second)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(thumbnailPhotoId()).isEqualTo(second);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void theProductListShowsEachThumbnailInTheSmallSize() throws Exception {
        String smallUrl = smallUrlIn(upload(productId, WEBP, SMALL_WEBP));
        createProduct("Wrist rest");

        assertThat(mvc.get().uri("/api/v1/staff/products?sort=name,asc"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[*].thumbnailUrl")
                .asArray()
                .containsExactly(smallUrl, null);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void anotherProductsPhotoCannotBeTheThumbnail() throws Exception {
        long own = idIn(upload(productId, WEBP, SMALL_WEBP));
        long foreign = idIn(upload(createProduct("Wrist rest"), WEBP, SMALL_WEBP));

        assertProblem(setThumbnail(productId, foreign), HttpStatus.NOT_FOUND, "NOT_FOUND");

        assertThat(thumbnailPhotoId()).isEqualTo(own);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void savingTheDetailsDoesNotUndoAThumbnailSetMeanwhile() throws Exception {
        upload(productId, WEBP, SMALL_WEBP);
        long second = idIn(upload(productId, WEBP, SMALL_WEBP));
        TransactionTemplate edit = new TransactionTemplate(transactionManager);
        TransactionTemplate meanwhile = new TransactionTemplate(transactionManager);
        meanwhile.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        edit.executeWithoutResult(status -> {
            productService.getById(productId);
            meanwhile.executeWithoutResult(other -> photoService.setThumbnail(productId, second));
            productService.update(productId, "New name", categoryId, null, 0, null, null, null);
        });

        assertThat(productService.getById(productId).name()).isEqualTo("New name");
        assertThat(thumbnailPhotoId()).isEqualTo(second);
    }

    @Test
    void anEmployeeCannotPickTheThumbnail() {
        assertProblem(
                mvc.put()
                        .uri("/api/v1/staff/products/{id}/thumbnail", productId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"photoId\": 1}")
                        .with(user("employee").roles("EMPLOYEE"))
                        .with(csrf())
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "FORBIDDEN");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void aRemovedPhotoAndBothItsFilesAreGone() throws Exception {
        long removed = idIn(upload(productId, WEBP, SMALL_WEBP));
        long kept = idIn(upload(productId, WEBP, SMALL_WEBP));

        assertThat(remove(productId, removed)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(productService.getById(productId).photos())
                .extracting(ProductPhotoService.PhotoView::id)
                .containsExactly(kept);
        assertThat(storedFiles()).hasSize(2);
        assertProblem(remove(productId, removed), HttpStatus.NOT_FOUND, "NOT_FOUND");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void removingTheThumbnailHandsItToTheOldestPhotoLeft() throws Exception {
        long oldest = idIn(upload(productId, WEBP, SMALL_WEBP));
        long middle = idIn(upload(productId, WEBP, SMALL_WEBP));
        long newest = idIn(upload(productId, WEBP, SMALL_WEBP));
        setThumbnail(productId, newest);

        remove(productId, middle);
        assertThat(thumbnailPhotoId()).isEqualTo(newest);
        remove(productId, newest);
        assertThat(thumbnailPhotoId()).isEqualTo(oldest);
        remove(productId, oldest);
        assertThat(thumbnailPhotoId()).isNull();
        assertThat(storedFiles()).isEmpty();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void aPhotoCannotBeRemovedThroughAnotherProduct() throws Exception {
        long photo = idIn(upload(productId, WEBP, SMALL_WEBP));

        assertProblem(
                remove(createProduct("Wrist rest"), photo), HttpStatus.NOT_FOUND, "NOT_FOUND");

        assertThat(storedFiles()).hasSize(2);
    }

    @Test
    void anEmployeeCannotRemovePhotos() {
        assertProblem(
                mvc.delete()
                        .uri("/api/v1/staff/products/{id}/photos/{photoId}", productId, 1)
                        .with(user("employee").roles("EMPLOYEE"))
                        .with(csrf())
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "FORBIDDEN");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void linkingPhotosToVariantsReturnsThemInOrderPerVariant() throws Exception {
        ProductService.ProductDetailView cable = createColorLengthProduct();
        long black1m = variantIdFor(cable, "Black", "1m");
        long black2m = variantIdFor(cable, "Black", "2m");
        long white1m = variantIdFor(cable, "White", "1m");
        long white2m = variantIdFor(cable, "White", "2m");

        long whitePhotoA = idIn(upload(cable.id(), WEBP, SMALL_WEBP));
        long whitePhotoB = idIn(upload(cable.id(), WEBP, SMALL_WEBP));
        long blackPhoto = idIn(upload(cable.id(), WEBP, SMALL_WEBP));

        assertThat(
                        setVariantPhotos(
                                cable.id(),
                                """
                                {
                                  "variants": [
                                    { "variantId": %d, "photoIds": [%d] },
                                    { "variantId": %d, "photoIds": [%d] },
                                    { "variantId": %d, "photoIds": [%d, %d] },
                                    { "variantId": %d, "photoIds": [%d, %d] }
                                  ]
                                }
                                """
                                        .formatted(
                                                black1m,
                                                blackPhoto,
                                                black2m,
                                                blackPhoto,
                                                white1m,
                                                whitePhotoB,
                                                whitePhotoA,
                                                white2m,
                                                whitePhotoB,
                                                whitePhotoA)))
                .hasStatus(HttpStatus.NO_CONTENT);

        MvcTestResult response =
                mvc.get().uri("/api/v1/staff/products/{id}", cable.id()).exchange();
        assertThat(response).hasStatusOk();
        String body = response.getResponse().getContentAsString();
        assertThat(photoIdsInDetail(body, black1m)).containsExactly(blackPhoto);
        assertThat(photoIdsInDetail(body, black2m)).containsExactly(blackPhoto);
        assertThat(photoIdsInDetail(body, white1m)).containsExactly(whitePhotoB, whitePhotoA);
        assertThat(photoIdsInDetail(body, white2m)).containsExactly(whitePhotoB, whitePhotoA);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void savingVariantPhotosReplacesSentVariantsAndKeepsOmittedVariants() throws Exception {
        ProductService.ProductDetailView cable = createColorLengthProduct();
        long black1m = variantIdFor(cable, "Black", "1m");
        long white1m = variantIdFor(cable, "White", "1m");
        long white2m = variantIdFor(cable, "White", "2m");
        long photoA = idIn(upload(cable.id(), WEBP, SMALL_WEBP));
        long photoB = idIn(upload(cable.id(), WEBP, SMALL_WEBP));

        assertThat(
                        setVariantPhotos(
                                cable.id(),
                                """
                                {
                                  "variants": [
                                    { "variantId": %d, "photoIds": [%d] },
                                    { "variantId": %d, "photoIds": [%d] },
                                    { "variantId": %d, "photoIds": [%d] }
                                  ]
                                }
                                """
                                        .formatted(
                                                black1m, photoA, white1m, photoB, white2m, photoB)))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(
                        setVariantPhotos(
                                cable.id(),
                                """
                                {
                                  "variants": [
                                    { "variantId": %d, "photoIds": [%d, %d] },
                                    { "variantId": %d, "photoIds": [] }
                                  ]
                                }
                                """
                                        .formatted(black1m, photoB, photoA, white1m)))
                .hasStatus(HttpStatus.NO_CONTENT);

        ProductService.ProductDetailView reloaded = productService.getById(cable.id());
        assertThat(variantById(reloaded, black1m).photoIds()).containsExactly(photoB, photoA);
        assertThat(variantById(reloaded, white1m).photoIds()).isEmpty();
        assertThat(variantById(reloaded, white2m).photoIds()).containsExactly(photoB);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void linkingVariantPhotosRejectsForeignVariantsForeignPhotosAndDuplicates() throws Exception {
        long ownVariant = productService.getById(productId).variants().getFirst().id();
        long ownPhoto = idIn(upload(productId, WEBP, SMALL_WEBP));

        long otherProduct = createProduct("Other Mouse");
        long otherVariant = productService.getById(otherProduct).variants().getFirst().id();
        long otherPhoto = idIn(upload(otherProduct, WEBP, SMALL_WEBP));

        assertProblem(
                setVariantPhotos(
                        productId,
                        """
                        { "variants": [{ "variantId": %d, "photoIds": [%d] }] }
                        """
                                .formatted(otherVariant, ownPhoto)),
                HttpStatus.BAD_REQUEST,
                "VARIANT_NOT_IN_PRODUCT");

        assertProblem(
                setVariantPhotos(
                        productId,
                        """
                        { "variants": [{ "variantId": %d, "photoIds": [%d] }] }
                        """
                                .formatted(ownVariant, otherPhoto)),
                HttpStatus.NOT_FOUND,
                "NOT_FOUND");

        assertProblem(
                setVariantPhotos(
                        productId,
                        """
                        { "variants": [{ "variantId": %d, "photoIds": [%d, %d] }] }
                        """
                                .formatted(ownVariant, ownPhoto, ownPhoto)),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");

        assertProblem(
                setVariantPhotos(
                        productId,
                        """
                        {
                          "variants": [
                            { "variantId": %d, "photoIds": [%d] },
                            { "variantId": %d, "photoIds": [] }
                          ]
                        }
                        """
                                .formatted(ownVariant, ownPhoto, ownVariant)),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");

        assertProblem(
                setVariantPhotos(productId, "{ \"variants\": [null] }"),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");

        assertProblem(
                setVariantPhotos(
                        productId,
                        """
                        { "variants": [{ "variantId": %d, "photoIds": [null] }] }
                        """
                                .formatted(ownVariant)),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");
    }

    @Test
    void anEmployeeCannotSetVariantPhotos() {
        long variantId = productService.getById(productId).variants().getFirst().id();
        assertProblem(
                mvc.put()
                        .uri("/api/v1/staff/products/{id}/variant-photos", productId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "variants": [{ "variantId": %d, "photoIds": [] }] }
                                """
                                        .formatted(variantId))
                        .with(user("employee").roles("EMPLOYEE"))
                        .with(csrf())
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "FORBIDDEN");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void removingALinkedPhotoDeletesItsVariantLinksAndPreservesRemainingOrder() throws Exception {
        ProductService.ProductDetailView cable = createColorLengthProduct();
        long black1m = variantIdFor(cable, "Black", "1m");
        long black2m = variantIdFor(cable, "Black", "2m");

        long p1 = idIn(upload(cable.id(), WEBP, SMALL_WEBP));
        long p2 = idIn(upload(cable.id(), WEBP, SMALL_WEBP));
        long p3 = idIn(upload(cable.id(), WEBP, SMALL_WEBP));
        setThumbnail(cable.id(), p2);

        assertThat(
                        setVariantPhotos(
                                cable.id(),
                                """
                                {
                                  "variants": [
                                    { "variantId": %d, "photoIds": [%d, %d, %d] },
                                    { "variantId": %d, "photoIds": [%d, %d, %d] }
                                  ]
                                }
                                """
                                        .formatted(black1m, p3, p2, p1, black2m, p3, p2, p1)))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(remove(cable.id(), p2)).hasStatus(HttpStatus.NO_CONTENT);

        ProductService.ProductDetailView reloaded = productService.getById(cable.id());
        assertThat(reloaded.thumbnailPhotoId()).isEqualTo(p1);
        assertThat(variantById(reloaded, black1m).photoIds()).containsExactly(p3, p1);
        assertThat(variantById(reloaded, black2m).photoIds()).containsExactly(p3, p1);
        assertThat(
                        jdbc.sql("select count(*) from variant_images where image_id = :id")
                                .param("id", p2)
                                .query(Long.class)
                                .single())
                .isZero();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void removingAPhotoLinkedToAnArchivedVariantAlsoSucceeds() throws Exception {
        ProductService.ProductDetailView cable = createColorLengthProduct();
        long white2m = variantIdFor(cable, "White", "2m");
        long photo = idIn(upload(cable.id(), WEBP, SMALL_WEBP));

        assertThat(
                        setVariantPhotos(
                                cable.id(),
                                """
                                { "variants": [{ "variantId": %d, "photoIds": [%d] }] }
                                """
                                        .formatted(white2m, photo)))
                .hasStatus(HttpStatus.NO_CONTENT);

        jdbc.sql("update product_variants set is_active = false where id = :id")
                .param("id", white2m)
                .update();

        assertThat(remove(cable.id(), photo)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(
                        jdbc.sql("select count(*) from variant_images where image_id = :id")
                                .param("id", photo)
                                .query(Long.class)
                                .single())
                .isZero();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void reorderingTheSameVariantPhotosUpdatesPositionsCleanly() throws Exception {
        long variantId = productService.getById(productId).variants().getFirst().id();
        long p1 = idIn(upload(productId, WEBP, SMALL_WEBP));
        long p2 = idIn(upload(productId, WEBP, SMALL_WEBP));
        long p3 = idIn(upload(productId, WEBP, SMALL_WEBP));

        assertThat(
                        setVariantPhotos(
                                productId,
                                """
                                { "variants": [{ "variantId": %d, "photoIds": [%d, %d, %d] }] }
                                """
                                        .formatted(variantId, p1, p2, p3)))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(
                        setVariantPhotos(
                                productId,
                                """
                                { "variants": [{ "variantId": %d, "photoIds": [%d, %d, %d] }] }
                                """
                                        .formatted(variantId, p3, p1, p2)))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(productService.getById(productId).variants().getFirst().photoIds())
                .containsExactly(p3, p1, p2);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void addingANewOptionCopiesLinkedPhotosToNewSiblingVariants() throws Exception {
        long blackVariant = productService.getById(productId).variants().getFirst().id();
        long photoA = idIn(upload(productId, WEBP, SMALL_WEBP));
        long photoB = idIn(upload(productId, WEBP, SMALL_WEBP));

        assertThat(
                        setVariantPhotos(
                                productId,
                                """
                                { "variants": [{ "variantId": %d, "photoIds": [%d, %d] }] }
                                """
                                        .formatted(blackVariant, photoB, photoA)))
                .hasStatus(HttpStatus.NO_CONTENT);

        ProductService.ProductDetailView updated =
                productService.update(
                        productId,
                        "Smallwolf Mouse",
                        categoryId,
                        null,
                        0,
                        null,
                        List.of(
                                new ProductService.OptionInput("Color", List.of("Black")),
                                new ProductService.OptionInput(
                                        "Length", List.of("1m", "2m"), "1m")),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "1m")),
                                        new BigDecimal("25.00")),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "2m")),
                                        new BigDecimal("29.00"))));

        assertThat(updated.variants())
                .hasSize(2)
                .allSatisfy(
                        variant -> assertThat(variant.photoIds()).containsExactly(photoB, photoA));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void addingANewOptionCopiesLinkedPhotosFromAnArchivedVariantToNewArchivedSiblings()
            throws Exception {
        long blackVariant = productService.getById(productId).variants().getFirst().id();
        long photoA = idIn(upload(productId, WEBP, SMALL_WEBP));
        long photoB = idIn(upload(productId, WEBP, SMALL_WEBP));

        assertThat(
                        setVariantPhotos(
                                productId,
                                """
                                { "variants": [{ "variantId": %d, "photoIds": [%d, %d] }] }
                                """
                                        .formatted(blackVariant, photoB, photoA)))
                .hasStatus(HttpStatus.NO_CONTENT);

        // Archive the Black variant before adding the new Length option.
        productService.update(
                productId,
                "Smallwolf Mouse",
                categoryId,
                null,
                0,
                null,
                List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                List.of(
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "Black")),
                                new BigDecimal("25.00"),
                                true)));

        ProductService.ProductDetailView updated =
                productService.update(
                        productId,
                        "Smallwolf Mouse",
                        categoryId,
                        null,
                        0,
                        null,
                        List.of(
                                new ProductService.OptionInput("Color", List.of("Black")),
                                new ProductService.OptionInput("Length", List.of("1m", "2m"))),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "1m")),
                                        new BigDecimal("25.00"),
                                        true),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "2m")),
                                        new BigDecimal("29.00"),
                                        true)));

        List<ProductService.ProductVariantView> newArchivedSiblings =
                updated.archivedVariants().stream()
                        .filter(variant -> variant.optionValues().size() == 2)
                        .toList();
        assertThat(newArchivedSiblings)
                .hasSize(2)
                .allSatisfy(
                        variant -> assertThat(variant.photoIds()).containsExactly(photoB, photoA));
    }

    private ProductService.ProductDetailView createColorLengthProduct() {
        return productService.create(
                "USB-C Cable",
                categoryId,
                null,
                90,
                null,
                List.of(
                        new ProductService.OptionInput("Color", List.of("Black", "White")),
                        new ProductService.OptionInput("Length", List.of("1m", "2m"))),
                List.of(
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "Black"),
                                        new ProductService.VariantOptionSelectionInput(
                                                "Length", "1m")),
                                new BigDecimal("5.00")),
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "Black"),
                                        new ProductService.VariantOptionSelectionInput(
                                                "Length", "2m")),
                                new BigDecimal("7.00")),
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "White"),
                                        new ProductService.VariantOptionSelectionInput(
                                                "Length", "1m")),
                                new BigDecimal("5.00")),
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "White"),
                                        new ProductService.VariantOptionSelectionInput(
                                                "Length", "2m")),
                                new BigDecimal("7.00"))));
    }

    private static long variantIdFor(
            ProductService.ProductDetailView detail, String color, String length) {
        return detail.variants().stream()
                .filter(variant ->
                        variant.optionValues().stream()
                                .map(ProductService.VariantOptionSelectionView::value)
                                .toList()
                                .equals(List.of(color, length)))
                .findFirst()
                .orElseThrow()
                .id();
    }

    private static ProductService.ProductVariantView variantById(
            ProductService.ProductDetailView detail, long variantId) {
        return detail.variants().stream()
                .filter(variant -> variant.id().equals(variantId))
                .findFirst()
                .orElseThrow();
    }

    private static List<Long> photoIdsInDetail(String json, long variantId) {
        List<Number> numbers =
                JsonPath.read(json, "$.variants[?(@.id == " + variantId + ")].photoIds[*]");
        return numbers.stream().map(Number::longValue).toList();
    }

    private MvcTestResult setVariantPhotos(long product, String jsonBody) {
        return mvc.put()
                .uri("/api/v1/staff/products/{id}/variant-photos", product)
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonBody)
                .with(csrf())
                .exchange();
    }

    private long createProduct(String name) {
        return productService
                .create(
                        name,
                        categoryId,
                        null,
                        0,
                        null,
                        List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black")),
                                        new BigDecimal("25.00"))))
                .id();
    }

    private Long thumbnailPhotoId() {
        return productService.getById(productId).thumbnailPhotoId();
    }

    private MvcTestResult setThumbnail(long product, long photo) {
        return mvc.put()
                .uri("/api/v1/staff/products/{id}/thumbnail", product)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"photoId\": " + photo + "}")
                .with(csrf())
                .exchange();
    }

    private MvcTestResult remove(long product, long photo) {
        return mvc.delete()
                .uri("/api/v1/staff/products/{id}/photos/{photoId}", product, photo)
                .with(csrf())
                .exchange();
    }

    private static long idIn(MvcTestResult answer) throws Exception {
        Number id = JsonPath.read(answer.getResponse().getContentAsString(), "$.id");
        return id.longValue();
    }

    private MvcTestResult upload(long product, byte[] large, byte[] small) {
        return mvc.post()
                .uri("/api/v1/staff/products/{id}/photos", product)
                .multipart()
                .file("large", large)
                .file("small", small)
                .with(csrf())
                .exchange();
    }

    private static void assertProblem(MvcTestResult answer, HttpStatus status, String code) {
        assertThat(answer)
                .hasStatus(status)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo(code);
    }

    private static String urlIn(MvcTestResult answer) throws Exception {
        return JsonPath.read(answer.getResponse().getContentAsString(), "$.url");
    }

    private static String smallUrlIn(MvcTestResult answer) throws Exception {
        return JsonPath.read(answer.getResponse().getContentAsString(), "$.smallUrl");
    }

    private List<Path> storedFiles() throws IOException {
        if (!Files.exists(mediaDirectory)) {
            return List.of();
        }
        try (Stream<Path> files = Files.walk(mediaDirectory)) {
            return files.filter(Files::isRegularFile).toList();
        }
    }
}
