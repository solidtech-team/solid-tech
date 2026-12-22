package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class CategoryApiTest {

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("update categories set parent_id = null").update();
        jdbc.sql("delete from categories").update();
    }

    @Test
    void staffEndpointsRequireAuthentication() {
        assertThat(mvc.get().uri("/api/v1/staff/categories"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createAndListCategoriesGeneratesUniqueSlugs() {
        var first =
                mvc.post()
                        .uri("/api/v1/staff/categories")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "name": "Keyboards" }
                                """);
        assertThat(first)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Keyboards",
                          "slug": "keyboards",
                          "parentId": null,
                          "isActive": true,
                          "activeProductCount": 0
                        }
                        """);

        var duplicate =
                mvc.post()
                        .uri("/api/v1/staff/categories")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "name": "Keyboards" }
                                """);
        assertThat(duplicate)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.slug")
                .isEqualTo("keyboards-2");

        assertThat(mvc.get().uri("/api/v1/staff/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(2);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createRejectsInvalidNameAndMissingParent() {
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "" }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "   " }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "code": "VALIDATION_FAILED",
                          "errors": [{ "field": "name", "message": "Enter a name." }]
                        }
                        """);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Gaming mice", "parentId": 999999 }
                                        """))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_PARENT_NOT_FOUND");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void subCategoryNestsInsideParentOnPublicEndpointAndRejectsTwoLevels() {
        long miceId = createCategoryId("Mice", null);
        long gamingMiceId = createCategoryId("Gaming mice", miceId);
        createTestProduct("Smallwolf Pro", gamingMiceId, 180, new BigDecimal("29.00"));

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Wireless gaming mice", "parentId": %d }
                                        """
                                                .formatted(gamingMiceId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_NESTING_TOO_DEEP");

        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        [
                          {
                            "name": "Mice",
                            "slug": "mice",
                            "children": [
                              {
                                "name": "Gaming mice",
                                "slug": "gaming-mice"
                              }
                            ]
                          }
                        ]
                        """);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void renameKeepsSlugFixedAndReparentEnforcesDepth() {
        long audioId = createCategoryId("Audio", null);
        long headphonesId = createCategoryId("Headphones", audioId);
        long accessoriesId = createCategoryId("Accessories", null);

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/categories/{id}", headphonesId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Gaming headsets", "parentId": %d }
                                        """
                                                .formatted(accessoriesId)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Gaming headsets",
                          "slug": "headphones",
                          "parentId": %d,
                          "isActive": true
                        }
                        """
                                .formatted(accessoriesId));

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/categories/{id}", accessoriesId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Accessories", "parentId": %d }
                                        """
                                                .formatted(audioId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_HAS_CHILDREN");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void updateRequiresParentIdFieldAndAllowsExplicitNull() {
        long miceId = createCategoryId("Mice", null);
        long wirelessId = createCategoryId("Wireless", miceId);

        // Omitting parentId must be rejected instead of promoting the sub-category to top level.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/categories/{id}", wirelessId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Wireless mice" }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "code": "VALIDATION_FAILED",
                          "errors": [{ "field": "parentId", "message": "Enter a parent id." }]
                        }
                        """);

        Long unchangedParentId =
                jdbc.sql("select parent_id from categories where id = :id")
                        .param("id", wirelessId)
                        .query(Long.class)
                        .single();
        assertThat(unchangedParentId).isEqualTo(miceId);

        // Explicitly sending parentId: null intentionally turns a sub-category into a main one.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/categories/{id}", wirelessId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Wireless mice", "parentId": null }
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Wireless mice",
                          "slug": "wireless",
                          "parentId": null
                        }
                        """);
    }

    @Test
    void concurrentCreatesWithSameNameProduceUniqueSlugsWithoutServerError() throws Exception {
        int threads = 6;
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<CategoryService.CategoryView>> futures = new ArrayList<>();

        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            for (int i = 0; i < threads; i++) {
                Callable<CategoryService.CategoryView> task =
                        () -> {
                            ready.countDown();
                            assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                            return categoryService.create("Keyboards", null);
                        };
                futures.add(pool.submit(task));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            Set<String> slugs = new HashSet<>();
            for (Future<CategoryService.CategoryView> future : futures) {
                slugs.add(future.get(30, TimeUnit.SECONDS).slug());
            }
            assertThat(slugs).hasSize(threads);
            assertThat(slugs).contains("keyboards");
        }
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void archiveHidesFromStorefrontKeepsProductHistoryAndBlocksWhileActiveProductsExist() {
        long cablesId = createCategoryId("Cables", null);
        long usbCId = createCategoryId("USB-C", cablesId);

        jdbc.sql(
                        """
                        insert into products (category_id, name, slug, is_active)
                        values (:categoryId, :name, :slug, :isActive)
                        """)
                .param("categoryId", usbCId)
                .param("name", "Ugreen 2m USB-C")
                .param("slug", "ugreen-2m-usb-c")
                .param("isActive", true)
                .update();

        // Both child and parent refuse archiving while an active product sits in the sub-category.
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/archive", usbCId).with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_IN_USE");
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/archive", cablesId).with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_IN_USE");

        // Once the product is archived, archiving the parent also archives its active sub-category
        // so sub-categories are never left active under an archived parent.
        jdbc.sql("update products set is_active = false where slug = 'ugreen-2m-usb-c'").update();

        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/archive", cablesId).with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isActive")
                .isEqualTo(false);

        Boolean childActive =
                jdbc.sql("select is_active from categories where id = :id")
                        .param("id", usbCId)
                        .query(Boolean.class)
                        .single();
        assertThat(childActive).isFalse();

        // Adding a new sub-category under an archived parent returns CATEGORY_PARENT_ARCHIVED.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Lightning", "parentId": %d }
                                        """
                                                .formatted(cablesId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_PARENT_ARCHIVED");

        // Archived categories disappear from the storefront tree.
        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(0);

        // The product row still points to its category for order/sales history.
        Long productCategoryId =
                jdbc.sql("select category_id from products where slug = 'ugreen-2m-usb-c'")
                        .query(Long.class)
                        .single();
        assertThat(productCategoryId).isEqualTo(usbCId);

        // Unarchiving a child while its parent is still archived is refused.
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/unarchive", usbCId).with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_PARENT_ARCHIVED");

        // Unarchiving parent then child brings both back, and once a product is on sale in the
        // sub-category they appear on the storefront again.
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/unarchive", cablesId).with(csrf()))
                .hasStatusOk();
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/unarchive", usbCId).with(csrf()))
                .hasStatusOk();
        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(0);

        jdbc.sql("update products set is_active = true where slug = 'ugreen-2m-usb-c'").update();
        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[0].children[0].slug")
                .isEqualTo("usb-c");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void publicTreeHidesEmptyCategoriesAndKeepsZeroStockActiveProductsVisible() {
        long emptyMainId = createCategoryId("Speakers", null);
        long miceId = createCategoryId("Mice", null);
        long wirelessMiceId = createCategoryId("Wireless mice", miceId);
        createCategoryId("Gaming mice", miceId);

        // With no active products yet, public tree is empty while staff still sees all 4.
        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(0);
        assertThat(mvc.get().uri("/api/v1/staff/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(4);

        // Creating a product (variant starts with stock_on_hand = 0) in Wireless mice shows Mice
        // with only Wireless mice; Speakers and Gaming mice stay hidden.
        long productId =
                createTestProduct("Smallwolf Air", wirelessMiceId, 180, new BigDecimal("25.00"))
                        .id();

        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .isStrictlyEqualTo(
                        """
                        [
                          {
                            "id": %d,
                            "name": "Mice",
                            "slug": "mice",
                            "children": [
                              {
                                "id": %d,
                                "name": "Wireless mice",
                                "slug": "wireless-mice"
                              }
                            ]
                          }
                        ]
                        """
                                .formatted(miceId, wirelessMiceId));

        // Archiving the last product hides Wireless mice and Mice from the storefront.
        jdbc.sql("update products set is_active = false where id = :id")
                .param("id", productId)
                .update();
        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(0);

        // A direct active product on Speakers shows Speakers with an empty children list.
        createTestProduct("Desk Speaker", emptyMainId, 90, new BigDecimal("40.00"));
        assertThat(mvc.get().uri("/api/v1/public/categories"))
                .hasStatusOk()
                .bodyJson()
                .isStrictlyEqualTo(
                        """
                        [
                          {
                            "id": %d,
                            "name": "Speakers",
                            "slug": "speakers",
                            "children": []
                          }
                        ]
                        """
                                .formatted(emptyMainId));
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeCanReadCategoriesButGetsForbiddenOnEveryCategoryWrite() {
        long activeId = categoryService.create("Mice", null).id();
        long archivedId = categoryService.create("Legacy", null).id();
        categoryService.archive(archivedId);

        assertThat(mvc.get().uri("/api/v1/staff/categories"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(2);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Cables" }
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/categories/{id}", activeId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Gaming mice", "parentId": null }
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/archive", activeId).with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/categories/{id}/unarchive", archivedId)
                                .with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    private ProductService.ProductDetailView createTestProduct(
            String name, long categoryId, int warrantyDays, BigDecimal price) {
        return productService.create(
                name,
                categoryId,
                null,
                warrantyDays,
                null,
                List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                List.of(
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "Black")),
                                price)));
    }

    private long createCategoryId(String name, Long parentId) {
        String body =
                parentId == null
                        ? """
                        { "name": "%s" }
                        """
                                .formatted(name)
                        : """
                        { "name": "%s", "parentId": %d }
                        """
                                .formatted(name, parentId);
        var result =
                mvc.post()
                        .uri("/api/v1/staff/categories")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body);
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jdbc.sql("select id from categories where name = :name order by id desc")
                .param("name", name)
                .query(Long.class)
                .list()
                .getFirst();
    }
}
