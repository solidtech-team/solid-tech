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
