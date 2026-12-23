package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.platform.web.ApiException;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * CAT-2 (#42): creating and listing products with unique slugs, default variants, and category
 * rules.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class ProductApiTest {

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired ProductService productService;
    @Autowired CategoryService categoryService;
    @Autowired ProductRepository productRepository;
    @Autowired ProductVariantRepository variantRepository;
    @Autowired PlatformTransactionManager transactionManager;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from order_items").update();
        jdbc.sql("delete from orders").update();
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
        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createProductGeneratesUniqueSlugAndOneDefaultVariantWithoutCostFields() throws Exception {
        long categoryId = categoryService.create("Mice", null).id();

        MvcTestResult first =
                mvc.post()
                        .uri("/api/v1/staff/products")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "Smallwolf Mouse",
                                  "categoryId": %d,
                                  "description": "Lightweight wireless gaming mouse.",
                                  "warrantyDays": 180,
                                  "flatDeliveryFee": "2",
                                  "options": [{ "name": "Color", "values": ["Black"] }],
                                  "variants": [
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                      "price": "25.5"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();

        assertThat(first)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Smallwolf Mouse",
                          "slug": "smallwolf-mouse",
                          "categoryId": %d,
                          "categoryName": "Mice",
                          "description": "Lightweight wireless gaming mouse.",
                          "warrantyDays": 180,
                          "flatDeliveryFee": "2.00",
                          "isActive": true,
                          "variants": [
                            {
                              "price": "25.50",
                              "stockOnHand": 0,
                              "isActive": true
                            }
                          ]
                        }
                        """
                                .formatted(categoryId));
        assertThat(first.getResponse().getContentAsString())
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost");

        long variantCount =
                jdbc.sql("select count(*) from product_variants").query(Long.class).single();
        assertThat(variantCount).isEqualTo(1L);

        var second =
                mvc.post()
                        .uri("/api/v1/staff/products")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "Smallwolf Mouse",
                                  "categoryId": %d,
                                  "warrantyDays": 0,
                                  "options": [{ "name": "Color", "values": ["Black"] }],
                                  "variants": [
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                      "price": "25.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId));

        assertThat(second)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.slug")
                .isEqualTo("smallwolf-mouse-2");
    }

    @Test
    void concurrentProductCreatesWithSameNameProduceUniqueSlugs() throws Exception {
        long categoryId = categoryService.create("Cables", null).id();
        int threads = 6;
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<ProductService.ProductDetailView>> futures = new ArrayList<>();

        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            for (int i = 0; i < threads; i++) {
                Callable<ProductService.ProductDetailView> task =
                        () -> {
                            ready.countDown();
                            assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                            return createSingleVariantProduct(
                                    "Ugreen USB-C", categoryId, null, 30, null, "6.50");
                        };
                futures.add(pool.submit(task));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            Set<String> slugs = new HashSet<>();
            for (Future<ProductService.ProductDetailView> future : futures) {
                slugs.add(future.get(30, TimeUnit.SECONDS).slug());
            }
            assertThat(slugs).hasSize(threads);
            assertThat(slugs).contains("ugreen-usb-c");
        }
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createRejectsArchivedOrMissingCategoryAndInvalidValues() {
        long archivedId = categoryService.create("Legacy", null).id();
        categoryService.archive(archivedId);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Old Mouse",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "10.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(archivedId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_ARCHIVED");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Ghost Mouse",
                                          "categoryId": 999999,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "10.00"
                                            }
                                          ]
                                        }
                                        """))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_NOT_FOUND");

        long activeId = categoryService.create("Keyboards", null).id();
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Mechanical Keyboard",
                                          "categoryId": %d,
                                          "warrantyDays": -1,
                                          "flatDeliveryFee": "-2.00",
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "-5.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(activeId)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeCanListProductsWithoutCostButCannotCreate() throws Exception {
        long categoryId = categoryService.create("Monitor Arms", null).id();
        createSingleVariantProduct(
                "Single Gas Arm",
                categoryId,
                "Holds up to 9kg.",
                365,
                new BigDecimal("2.00"),
                "29.00");

        MvcTestResult list = mvc.get().uri("/api/v1/staff/products").exchange();
        assertThat(list)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "page": 0,
                          "size": 20,
                          "totalItems": 1,
                          "totalPages": 1,
                          "items": [
                            {
                              "name": "Single Gas Arm",
                              "slug": "single-gas-arm",
                              "categoryName": "Monitor Arms",
                              "warrantyDays": 365,
                              "flatDeliveryFee": "2.00",
                              "defaultPrice": "29.00",
                              "pricesDiffer": false,
                              "variantCount": 1,
                              "totalStockOnHand": 0,
                              "isActive": true
                            }
                          ]
                        }
                        """);
        assertThat(list.getResponse().getContentAsString())
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Employee Attempt",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "15.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    @Test
    void databaseCheckConstraintsRejectNegativeProductAndVariantValues() {
        long categoryId = categoryService.create("Stands", null).id();

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into products (category_id, name, slug, warranty_days)
                                        values (:categoryId, 'Bad Warranty', 'bad-warranty', -1)
                                        """)
                                .param("categoryId", categoryId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into products (category_id, name, slug, warranty_days, flat_delivery_fee)
                                        values (:categoryId, 'Bad Fee', 'bad-fee', 0, -0.01)
                                        """)
                                .param("categoryId", categoryId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        long productId =
                createSingleVariantProduct("Laptop Stand", categoryId, null, 90, null, "18.00")
                        .id();

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into product_variants (product_id, price)
                                        values (:productId, -1.00)
                                        """)
                                .param("productId", productId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into product_variants (product_id, price, avg_cost)
                                        values (:productId, 10.00, -0.0001)
                                        """)
                                .param("productId", productId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into product_variants (product_id, price, stock_on_hand)
                                        values (:productId, 10.00, -1)
                                        """)
                                .param("productId", productId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void editProductUpdatesDetailsKeepsSlugAndUnblocksArchivingOldCategory() throws Exception {
        long miceId = categoryService.create("Mice", null).id();
        long keyboardsId = categoryService.create("Keyboards", null).id();
        long archivedId = categoryService.create("Old Stock", null).id();
        categoryService.archive(archivedId);

        long productId =
                createSingleVariantProduct(
                                "Smallwolf Mouse",
                                miceId,
                                "Initial note",
                                90,
                                new BigDecimal("2.00"),
                                "25.00")
                        .id();

        // While the product is in Mice, Mice cannot be archived.
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/archive", miceId).with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_IN_USE");

        // Moving into an archived category is refused with CATEGORY_ARCHIVED.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse",
                                          "categoryId": %d,
                                          "description": "Initial note",
                                          "warrantyDays": 90,
                                          "flatDeliveryFee": "2.00",
                                          "price": "25.00"
                                        }
                                        """
                                                .formatted(archivedId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_ARCHIVED");

        // Moving the product to Keyboards preserves its slug, clears flatDeliveryFee with "", and
        // unblocks archiving Mice.
        MvcTestResult updated =
                mvc.patch()
                        .uri("/api/v1/staff/products/{id}", productId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "Smallwolf Mouse Pro",
                                  "categoryId": %d,
                                  "description": "Updated spec.",
                                  "warrantyDays": 365,
                                  "flatDeliveryFee": "",
                                  "options": [{ "name": "Color", "values": ["Black"] }],
                                  "variants": [
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                      "price": "32.50"
                                    }
                                  ]
                                }
                                """
                                        .formatted(keyboardsId))
                        .exchange();

        assertThat(updated)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "name": "Smallwolf Mouse Pro",
                          "slug": "smallwolf-mouse",
                          "categoryId": %d,
                          "categoryName": "Keyboards",
                          "description": "Updated spec.",
                          "warrantyDays": 365,
                          "flatDeliveryFee": null,
                          "variants": [
                            { "price": "32.50", "stockOnHand": 0, "isActive": true }
                          ]
                        }
                        """
                                .formatted(productId, keyboardsId));
        assertThat(updated.getResponse().getContentAsString())
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost");

        // Mice now has no active products, so archiving it succeeds.
        assertThat(mvc.post().uri("/api/v1/staff/categories/{id}/archive", miceId).with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isActive")
                .isEqualTo(false);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void patchKeepsOmittedOrNullOptionalFieldsClearsEmptyStringsAndReportsAllFieldErrors() {
        long categoryId = categoryService.create("Mice", null).id();
        long productId =
                createSingleVariantProduct(
                                "Smallwolf Mouse",
                                categoryId,
                                "Original description.",
                                180,
                                new BigDecimal("2.00"),
                                "25.00")
                        .id();

        // Leaving out description, flatDeliveryFee and price keeps all three unchanged.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse v2",
                                          "categoryId": %d,
                                          "warrantyDays": 180
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Smallwolf Mouse v2",
                          "description": "Original description.",
                          "flatDeliveryFee": "2.00",
                          "variants": [{ "price": "25.00" }]
                        }
                        """);

        // Explicit null also keeps description, flatDeliveryFee and price unchanged.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse v3",
                                          "categoryId": %d,
                                          "description": null,
                                          "warrantyDays": 180,
                                          "flatDeliveryFee": null,
                                          "price": null
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Smallwolf Mouse v3",
                          "description": "Original description.",
                          "flatDeliveryFee": "2.00",
                          "variants": [{ "price": "25.00" }]
                        }
                        """);

        // Sending "" clears description and flatDeliveryFee, while leaving out price keeps it.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse v4",
                                          "categoryId": %d,
                                          "description": "",
                                          "warrantyDays": 180,
                                          "flatDeliveryFee": ""
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Smallwolf Mouse v4",
                          "description": null,
                          "flatDeliveryFee": null,
                          "variants": [{ "price": "25.00" }]
                        }
                        """);

        // Two wrong fields in one PATCH return both field errors together.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "",
                                          "categoryId": %d,
                                          "warrantyDays": -1
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.code").isEqualTo("VALIDATION_FAILED");
                    assertThat(json).extractingPath("$.errors.length()").isEqualTo(2);
                });
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void archivedProductInArchivedCategoryCanBeRenamedWithoutMoving() {
        long miceId = categoryService.create("Mice", null).id();
        long otherArchivedId = categoryService.create("Old Stock", null).id();
        categoryService.archive(otherArchivedId);

        long productId =
                createSingleVariantProduct("Old Mouse", miceId, null, 30, null, "10.00").id();

        // Archive the product, then archive its category.
        jdbc.sql("update products set is_active = false where id = :id")
                .param("id", productId)
                .update();
        categoryService.archive(miceId);

        // Renaming while keeping the same archived category succeeds.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Old Mouse (Renamed)",
                                          "categoryId": %d,
                                          "warrantyDays": 30
                                        }
                                        """
                                                .formatted(miceId)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "name": "Old Mouse (Renamed)",
                          "categoryId": %d,
                          "categoryName": "Mice"
                        }
                        """
                                .formatted(productId, miceId));

        // Moving it into a different archived category is still refused.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Old Mouse (Renamed)",
                                          "categoryId": %d,
                                          "warrantyDays": 30
                                        }
                                        """
                                                .formatted(otherArchivedId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_ARCHIVED");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeCanReadOneProductWithoutCostButCannotEdit() throws Exception {
        long categoryId = categoryService.create("Desk Mats", null).id();
        long productId =
                createSingleVariantProduct("Large Desk Mat", categoryId, null, 30, null, "12.00")
                        .id();

        MvcTestResult detail = mvc.get().uri("/api/v1/staff/products/{id}", productId).exchange();
        assertThat(detail)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "name": "Large Desk Mat",
                          "slug": "large-desk-mat",
                          "categoryName": "Desk Mats",
                          "variants": [{ "price": "12.00", "stockOnHand": 0, "isActive": true }]
                        }
                        """
                                .formatted(productId));
        assertThat(detail.getResponse().getContentAsString())
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost");

        assertThat(mvc.get().uri("/api/v1/staff/products/{id}", 999999))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Renamed By Employee",
                                          "categoryId": %d,
                                          "description": null,
                                          "warrantyDays": 30,
                                          "flatDeliveryFee": null,
                                          "price": "12.00"
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    @Test
    void priceEditDoesNotOverwriteConcurrentStockChange() {
        long categoryId = categoryService.create("Mice", null).id();
        long variantId =
                createSingleVariantProduct("Smallwolf Mouse", categoryId, null, 90, null, "25.00")
                        .variants()
                        .getFirst()
                        .id();

        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.executeWithoutResult(status -> {
            ProductVariant variant = variantRepository.findById(variantId).orElseThrow();
            jdbc.sql("update product_variants set stock_on_hand = 5 where id = :id")
                    .param("id", variantId)
                    .update();
            variant.setPrice(new BigDecimal("32.50"));
        });

        int stockAfter =
                jdbc.sql("select stock_on_hand from product_variants where id = :id")
                        .param("id", variantId)
                        .query(Integer.class)
                        .single();
        BigDecimal priceAfter =
                jdbc.sql("select price from product_variants where id = :id")
                        .param("id", variantId)
                        .query(BigDecimal.class)
                        .single();

        assertThat(stockAfter).isEqualTo(5);
        assertThat(priceAfter).isEqualByComparingTo("32.50");
    }

    @Test
    void concurrentArchiveWaitsForProductInsertAndFailsWithCategoryInUse() throws Exception {
        long categoryId = categoryService.create("Cables", null).id();
        CountDownLatch categoryLocked = new CountDownLatch(1);
        CountDownLatch archiveStarted = new CountDownLatch(1);
        CountDownLatch insertCommitted = new CountDownLatch(1);

        TransactionTemplate requiresNew = new TransactionTemplate(transactionManager);
        requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<Void> adder =
                    pool.submit(() -> {
                        requiresNew.executeWithoutResult(status -> {
                            categoryService.requireActiveCategory(categoryId);
                            categoryLocked.countDown();
                            try {
                                assertThat(archiveStarted.await(10, TimeUnit.SECONDS)).isTrue();
                                // Give the archive transaction a moment to hit the
                                // row lock before inserting and committing.
                                Thread.sleep(200);
                            } catch (InterruptedException ex) {
                                Thread.currentThread().interrupt();
                                throw new RuntimeException(ex);
                            }
                            Product saved =
                                    productRepository.saveAndFlush(
                                            new Product(
                                                    categoryId,
                                                    "Ugreen Cable",
                                                    "ugreen-cable",
                                                    null,
                                                    30,
                                                    null));
                            variantRepository.saveAndFlush(
                                    new ProductVariant(saved.getId(), new BigDecimal("5.00")));
                        });
                        insertCommitted.countDown();
                        return null;
                    });

            Future<Throwable> archiver =
                    pool.submit(() -> {
                        assertThat(categoryLocked.await(10, TimeUnit.SECONDS)).isTrue();
                        archiveStarted.countDown();
                        try {
                            categoryService.archive(categoryId);
                            return null;
                        } catch (Throwable ex) {
                            assertThat(insertCommitted.await(10, TimeUnit.SECONDS)).isTrue();
                            return ex;
                        }
                    });

            adder.get(30, TimeUnit.SECONDS);
            Throwable archiveError = archiver.get(30, TimeUnit.SECONDS);
            assertThat(archiveError)
                    .isInstanceOf(ApiException.class)
                    .satisfies(err -> {
                        ApiException apiEx = (ApiException) err;
                        assertThat(apiEx.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                        assertThat(apiEx.getCode()).isEqualTo("CATEGORY_IN_USE");
                    });
        }

        Boolean stillActive =
                jdbc.sql("select is_active from categories where id = :id")
                        .param("id", categoryId)
                        .query(Boolean.class)
                        .single();
        assertThat(stillActive).isTrue();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createProductWithOptionsCreatesAllCombinationsWithIndividualPricesAndZeroStock()
            throws Exception {
        long categoryId = categoryService.create("Cables", null).id();

        var createdResult =
                mvc.post()
                        .uri("/api/v1/staff/products")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "Ugreen USB-C Cable",
                                  "categoryId": %d,
                                  "warrantyDays": 30,
                                  "options": [
                                    { "name": "Color", "values": ["Black", "White"] },
                                    { "name": "Length", "values": ["1m", "2m"] }
                                  ],
                                  "variants": [
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" },
                                        { "optionName": "Length", "value": "1m" }
                                      ],
                                      "price": "3.00"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" },
                                        { "optionName": "Length", "value": "2m" }
                                      ],
                                      "price": "4.50"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "White" },
                                        { "optionName": "Length", "value": "1m" }
                                      ],
                                      "price": "3.50"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "White" },
                                        { "optionName": "Length", "value": "2m" }
                                      ],
                                      "price": "5.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();

        assertThat(createdResult)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Ugreen USB-C Cable",
                          "slug": "ugreen-usb-c-cable",
                          "options": [
                            { "name": "Color", "position": 0, "values": [{ "value": "Black" }, { "value": "White" }] },
                            { "name": "Length", "position": 1, "values": [{ "value": "1m" }, { "value": "2m" }] }
                          ],
                          "variants": [
                            {
                              "price": "3.00",
                              "stockOnHand": 0,
                              "isActive": true,
                              "optionValues": [
                                { "optionName": "Color", "value": "Black" },
                                { "optionName": "Length", "value": "1m" }
                              ]
                            },
                            {
                              "price": "4.50",
                              "stockOnHand": 0,
                              "isActive": true,
                              "optionValues": [
                                { "optionName": "Color", "value": "Black" },
                                { "optionName": "Length", "value": "2m" }
                              ]
                            },
                            {
                              "price": "3.50",
                              "stockOnHand": 0,
                              "isActive": true,
                              "optionValues": [
                                { "optionName": "Color", "value": "White" },
                                { "optionName": "Length", "value": "1m" }
                              ]
                            },
                            {
                              "price": "5.00",
                              "stockOnHand": 0,
                              "isActive": true,
                              "optionValues": [
                                { "optionName": "Color", "value": "White" },
                                { "optionName": "Length", "value": "2m" }
                              ]
                            }
                          ]
                        }
                        """);

        String body = createdResult.getResponse().getContentAsString();
        assertThat(body).doesNotContain("avgCost").doesNotContain("avg_cost");

        long productId =
                jdbc.sql("select id from products where slug = 'ugreen-usb-c-cable'")
                        .query(Long.class)
                        .single();

        // Reloading via GET returns the exact same 2 options and 4 variants in order.
        assertThat(mvc.get().uri("/api/v1/staff/products/{id}", productId))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.options.length()").isEqualTo(2);
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(4);
                    assertThat(json).extractingPath("$.variants[0].price").isEqualTo("3.00");
                    assertThat(json).extractingPath("$.variants[1].price").isEqualTo("4.50");
                    assertThat(json).extractingPath("$.variants[2].price").isEqualTo("3.50");
                    assertThat(json).extractingPath("$.variants[3].price").isEqualTo("5.00");
                });

        // The staff product list reports 4 active variants and the lowest active price.
        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "id": %d,
                              "variantCount": 4,
                              "defaultPrice": "3.00",
                              "pricesDiffer": true,
                              "totalStockOnHand": 0
                            }
                          ]
                        }
                        """
                                .formatted(productId));

        // DB-level check: each variant has exactly 2 variant_option_values rows (1 per option).
        Integer linkCount =
                jdbc.sql(
                                """
                                select count(*) from variant_option_values vov
                                join product_variants pv on pv.id = vov.variant_id
                                where pv.product_id = :productId
                                """)
                        .param("productId", productId)
                        .query(Integer.class)
                        .single();
        assertThat(linkCount).isEqualTo(8);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void listSaysPricesDifferOnlyWhenActiveVariantsCostDifferentAmounts() {
        long categoryId = categoryService.create("Mice", null).id();
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White", "Pink"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "29.00"
                                            },
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "White" }],
                                              "price": "29"
                                            },
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Pink" }],
                                              "price": "35.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CREATED);
        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .bodyJson()
                .extractingPath("$.items[0].pricesDiffer")
                .isEqualTo(true);

        jdbc.sql("update product_variants set is_active = false where price = 35").update();

        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .bodyJson()
                .extractingPath("$.items[0].pricesDiffer")
                .isEqualTo(false);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createWithOptionsRejectsInvalidMatricesAndDbEnforcesOneValuePerOption() {
        long categoryId = categoryService.create("Cables", null).id();

        // Missing options/variants fails schema validation (400 VALIDATION_FAILED).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "No Options Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Empty options array is refused with 409 PRODUCT_OPTION_REQUIRED.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Empty Options Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [],
                                          "variants": []
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_OPTION_REQUIRED");

        assertThatThrownBy(() ->
                        productService.create(
                                "Direct Empty Options",
                                categoryId,
                                null,
                                30,
                                null,
                                List.of(),
                                List.of()))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getCode())
                .isEqualTo("PRODUCT_OPTION_REQUIRED");

        // Duplicate option name (case-insensitive).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Dup Option Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black"] },
                                            { "name": "color", "values": ["White"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "color", "value": "White" }
                                              ],
                                              "price": "3.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_OPTION_DUPLICATE");

        // Duplicate value inside an option (case-insensitive).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Dup Value Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "black"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "3.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_OPTION_DUPLICATE");

        // Variant missing one of the two options (violates AC2: one value per option).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Incomplete Variant Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black"] },
                                            { "name": "Length", "values": ["1m"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "3.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");

        // Variant repeating the same option twice (violates AC2).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Repeated Option Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Color", "value": "White" }
                                              ],
                                              "price": "3.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "3.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");

        // Incomplete Cartesian matrix (3 of 4 combinations).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Missing Combo Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "3.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "4.50"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "3.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");

        // Cartesian product over 100 variants (11 x 10 = 110).
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Too Many Variants Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["C1","C2","C3","C4","C5","C6","C7","C8","C9","C10","C11"] },
                                            { "name": "Length", "values": ["L1","L2","L3","L4","L5","L6","L7","L8","L9","L10"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "C1" },
                                                { "optionName": "Length", "value": "L1" }
                                              ],
                                              "price": "3.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_TOO_MANY_VARIANTS");

        // Verify the database UNIQUE(variant_id, option_id) constraint directly.
        ProductService.ProductDetailView created =
                productService.create(
                        "Constraint Cable",
                        categoryId,
                        null,
                        30,
                        null,
                        List.of(new ProductService.OptionInput("Color", List.of("Black", "White"))),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black")),
                                        new BigDecimal("3.00")),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "White")),
                                        new BigDecimal("3.00"))));
        long firstVariantId = created.variants().getFirst().id();
        long colorOptionId = created.options().getFirst().id();
        long whiteValueId = created.options().getFirst().values().get(1).id();

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into variant_option_values
                                        (variant_id, option_id, option_value_id)
                                        values (:variantId, :optionId, :valueId)
                                        """)
                                .param("variantId", firstVariantId)
                                .param("optionId", colorOptionId)
                                .param("valueId", whiteValueId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void patchUpdatesVariantPricesPreservesStockAndArchivesRemovedVariantsInsteadOfDeleting()
            throws Exception {
        long categoryId = categoryService.create("Cables", null).id();
        ProductService.ProductDetailView created =
                productService.create(
                        "Anker USB-C Cable",
                        categoryId,
                        null,
                        30,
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
                                        new BigDecimal("4.00")),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "2m")),
                                        new BigDecimal("6.00")),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "White"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "1m")),
                                        new BigDecimal("4.00")),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "White"),
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Length", "2m")),
                                        new BigDecimal("6.00"))));
        long productId = created.id();
        long black1mId = created.variants().get(0).id();
        long black2mId = created.variants().get(1).id();
        long white1mId = created.variants().get(2).id();
        long white2mId = created.variants().get(3).id();

        // Seed stock_on_hand and avg_cost directly to prove catalog edits never overwrite them.
        jdbc.sql(
                        """
                        update product_variants
                        set stock_on_hand = 12, avg_cost = 1.8525
                        where id = :id
                        """)
                .param("id", black1mId)
                .update();
        jdbc.sql(
                        """
                        update product_variants
                        set stock_on_hand = 5, avg_cost = 2.4000
                        where id = :id
                        """)
                .param("id", white1mId)
                .update();

        // 1a. Removing White while White / 1m has stock is refused (409 PRODUCT_VARIANT_HAS_STOCK).
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Anker USB-C Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "4.50"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "6.50"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANT_HAS_STOCK");

        // 1b. Removing option Length while variants have stock is also refused.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Anker USB-C Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "4.50"
                                            },
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "White" }],
                                              "price": "4.50"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANT_HAS_STOCK");

        // 1c. Once White has 0 stock, dropping White succeeds and archives its variants (never
        // deletes).
        jdbc.sql("update product_variants set stock_on_hand = 0 where id = :id")
                .param("id", white1mId)
                .update();

        var editedResult =
                mvc.patch()
                        .uri("/api/v1/staff/products/{id}", productId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "Anker USB-C Cable",
                                  "categoryId": %d,
                                  "warrantyDays": 30,
                                  "options": [
                                    { "name": "Color", "values": ["Black"] },
                                    { "name": "Length", "values": ["1m", "2m"] }
                                  ],
                                  "variants": [
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" },
                                        { "optionName": "Length", "value": "1m" }
                                      ],
                                      "price": "4.50"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" },
                                        { "optionName": "Length", "value": "2m" }
                                      ],
                                      "price": "6.50"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();

        assertThat(editedResult)
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(2);
                    assertThat(json).extractingPath("$.variants[0].id").isEqualTo((int) black1mId);
                    assertThat(json).extractingPath("$.variants[0].price").isEqualTo("4.50");
                    assertThat(json).extractingPath("$.variants[0].stockOnHand").isEqualTo(12);
                    assertThat(json).extractingPath("$.variants[1].id").isEqualTo((int) black2mId);
                    assertThat(json).extractingPath("$.variants[1].price").isEqualTo("6.50");
                });
        assertThat(editedResult.getResponse().getContentAsString())
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost");

        // Black / 1m kept its avg_cost; White variants were archived, never deleted.
        BigDecimal black1mCost =
                jdbc.sql("select avg_cost from product_variants where id = :id")
                        .param("id", black1mId)
                        .query(BigDecimal.class)
                        .single();
        assertThat(black1mCost).isEqualByComparingTo("1.8525");

        Integer totalVariantRows =
                jdbc.sql("select count(*) from product_variants where product_id = :id")
                        .param("id", productId)
                        .query(Integer.class)
                        .single();
        assertThat(totalVariantRows).isEqualTo(4);

        Boolean white1mActive =
                jdbc.sql("select is_active from product_variants where id = :id")
                        .param("id", white1mId)
                        .query(Boolean.class)
                        .single();
        Boolean white2mActive =
                jdbc.sql("select is_active from product_variants where id = :id")
                        .param("id", white2mId)
                        .query(Boolean.class)
                        .single();
        assertThat(white1mActive).isFalse();
        assertThat(white2mActive).isFalse();

        // 2. Re-adding White reactivates the original variants with preserved stock and IDs.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Anker USB-C Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "4.50"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "6.50"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "4.75"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "6.75"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(4);
                    assertThat(json).extractingPath("$.variants[2].id").isEqualTo((int) white1mId);
                    assertThat(json).extractingPath("$.variants[2].price").isEqualTo("4.75");
                    assertThat(json).extractingPath("$.variants[2].stockOnHand").isEqualTo(0);
                    assertThat(json).extractingPath("$.variants[3].id").isEqualTo((int) white2mId);
                });

        // Still 4 rows total (reactivated instead of duplicating).
        Integer afterReactivateCount =
                jdbc.sql("select count(*) from product_variants where product_id = :id")
                        .param("id", productId)
                        .query(Integer.class)
                        .single();
        assertThat(afterReactivateCount).isEqualTo(4);

        // 3. Omitting options keeps the existing 4-variant matrix untouched.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Anker USB-C Cable Gen 2",
                                          "categoryId": %d,
                                          "warrantyDays": 60
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.name").isEqualTo("Anker USB-C Cable Gen 2");
                    assertThat(json).extractingPath("$.options.length()").isEqualTo(2);
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(4);
                });
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void patchTransitionsBetweenDefaultVariantAndOptionMatrixWithoutDeletingHistory() {
        long categoryId = categoryService.create("Mice", null).id();
        long productId = insertLegacyOptionlessProduct(categoryId, "Smallwolf Mouse", "19.00", 7);
        long originalDefaultId =
                variantRepository.findByProductIdOrderByIdAsc(productId).getFirst().getId();

        // 1. Add Color option to an existing legacy optionless product with stock ->
        // Black keeps the default variant's id, stock, price and avg_cost; White starts at 0 stock
        // with inherited price and avg_cost.
        jdbc.sql("update product_variants set avg_cost = 9.3750 where id = :id")
                .param("id", originalDefaultId)
                .update();
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "options": [
                                            {
                                              "name": "Color",
                                              "values": ["Black", "White"],
                                              "existingStockValue": "Black"
                                            }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "19.00"
                                            },
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "White" }],
                                              "price": "21.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.options.length()").isEqualTo(1);
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(2);
                    assertThat(json)
                            .extractingPath("$.variants[0].id")
                            .isEqualTo((int) originalDefaultId);
                    assertThat(json).extractingPath("$.variants[0].price").isEqualTo("19.00");
                    assertThat(json).extractingPath("$.variants[0].stockOnHand").isEqualTo(7);
                    assertThat(json).extractingPath("$.variants[1].price").isEqualTo("21.00");
                    assertThat(json).extractingPath("$.variants[1].stockOnHand").isEqualTo(0);
                });

        List<BigDecimal> variantCosts =
                jdbc.sql("select avg_cost from product_variants where product_id = :id order by id")
                        .param("id", productId)
                        .query(BigDecimal.class)
                        .list();
        assertThat(variantCosts).hasSize(2);
        assertThat(variantCosts.get(0)).isEqualByComparingTo("9.3750");
        assertThat(variantCosts.get(1)).isEqualByComparingTo("9.3750");

        // 2. Reject removing the product's last option (even when all variants have 0 stock) and
        // reject variants without options.
        jdbc.sql("update product_variants set stock_on_hand = 0 where product_id = :id")
                .param("id", productId)
                .update();

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "options": []
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_OPTION_REQUIRED");

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "19.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void addingOptionToStockedProductKeepsVariantIdsStockPriceAndCostAndClonesCostToNewSiblings()
            throws Exception {
        long categoryId = categoryService.create("Cables", null).id();
        ProductService.ProductDetailView created =
                productService.create(
                        "USB-C Microphone",
                        categoryId,
                        null,
                        180,
                        null,
                        List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black")),
                                        new BigDecimal("25.00"))));
        long productId = created.id();
        long blackId = created.variants().getFirst().id();
        jdbc.sql("update product_variants set stock_on_hand = 5, avg_cost = 11.4325 where id = :id")
                .param("id", blackId)
                .update();

        // 1. Adding White to existing Color: Black keeps its 5 stock and cost; White starts at 0/0.
        MvcTestResult addedValue =
                mvc.patch()
                        .uri("/api/v1/staff/products/{id}", productId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "USB-C Microphone",
                                  "categoryId": %d,
                                  "warrantyDays": 180,
                                  "options": [{ "name": "Color", "values": ["Black", "White"] }],
                                  "variants": [
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                      "price": "25.00"
                                    },
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "White" }],
                                      "price": "27.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();
        assertThat(addedValue)
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.variants[0].id").isEqualTo((int) blackId);
                    assertThat(json).extractingPath("$.variants[0].stockOnHand").isEqualTo(5);
                    assertThat(json).extractingPath("$.variants[1].stockOnHand").isEqualTo(0);
                });
        long whiteId =
                productService.getById(productId).variants().stream()
                        .filter(v -> v.id() != blackId)
                        .findFirst()
                        .orElseThrow()
                        .id();
        BigDecimal whiteCostAfterAddValue =
                jdbc.sql("select avg_cost from product_variants where id = :id")
                        .param("id", whiteId)
                        .query(BigDecimal.class)
                        .single();
        assertThat(whiteCostAfterAddValue).isEqualByComparingTo("0.0000");

        // 2. Adding a new option Length (1m, 2m) without existingStockValue is refused.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "USB-C Microphone",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "25.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "25.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "27.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "27.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_STOCK_VALUE_REQUIRED");

        // 3. Invalid existingStockValue not in values is refused with PRODUCT_VARIANTS_MISMATCH.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "USB-C Microphone",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            {
                                              "name": "Length",
                                              "values": ["1m", "2m"],
                                              "existingStockValue": "3m"
                                            }
                                          ],
                                          "variants": [
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "25.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "Black" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "25.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "1m" }
                                              ],
                                              "price": "27.00"
                                            },
                                            {
                                              "optionValues": [
                                                { "optionName": "Color", "value": "White" },
                                                { "optionName": "Length", "value": "2m" }
                                              ],
                                              "price": "27.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");

        // 4. Adding Length (1m, 2m) with existingStockValue = "1m" keeps Black's id/stock/cost on
        // Black/1m and copies Black's price & avg_cost onto Black/2m (0 stock).
        MvcTestResult extended =
                mvc.patch()
                        .uri("/api/v1/staff/products/{id}", productId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "USB-C Microphone",
                                  "categoryId": %d,
                                  "warrantyDays": 180,
                                  "options": [
                                    { "name": "Color", "values": ["Black", "White"] },
                                    {
                                      "name": "Length",
                                      "values": ["1m", "2m"],
                                      "existingStockValue": "1m"
                                    }
                                  ],
                                  "variants": [
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" },
                                        { "optionName": "Length", "value": "1m" }
                                      ],
                                      "price": "25.00"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" },
                                        { "optionName": "Length", "value": "2m" }
                                      ],
                                      "price": "25.00"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "White" },
                                        { "optionName": "Length", "value": "1m" }
                                      ],
                                      "price": "27.00"
                                    },
                                    {
                                      "optionValues": [
                                        { "optionName": "Color", "value": "White" },
                                        { "optionName": "Length", "value": "2m" }
                                      ],
                                      "price": "27.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();

        assertThat(extended)
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.options.length()").isEqualTo(2);
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(4);
                    // Black / 1m keeps blackId & 5 stock
                    assertThat(json).extractingPath("$.variants[0].id").isEqualTo((int) blackId);
                    assertThat(json).extractingPath("$.variants[0].stockOnHand").isEqualTo(5);
                    assertThat(json).extractingPath("$.variants[0].price").isEqualTo("25.00");
                    // Black / 2m is new with 0 stock and inherited price
                    assertThat(json).extractingPath("$.variants[1].id").isNotEqualTo((int) blackId);
                    assertThat(json).extractingPath("$.variants[1].stockOnHand").isEqualTo(0);
                    assertThat(json).extractingPath("$.variants[1].price").isEqualTo("25.00");
                    // White / 1m keeps whiteId
                    assertThat(json).extractingPath("$.variants[2].id").isEqualTo((int) whiteId);
                    assertThat(json).extractingPath("$.variants[2].stockOnHand").isEqualTo(0);
                });

        ProductService.ProductDetailView detail = productService.getById(productId);
        long black2mId = detail.variants().get(1).id();
        BigDecimal black1mCost =
                jdbc.sql("select avg_cost from product_variants where id = :id")
                        .param("id", blackId)
                        .query(BigDecimal.class)
                        .single();
        BigDecimal black2mCost =
                jdbc.sql("select avg_cost from product_variants where id = :id")
                        .param("id", black2mId)
                        .query(BigDecimal.class)
                        .single();
        assertThat(black1mCost).isEqualByComparingTo("11.4325");
        assertThat(black2mCost).isEqualByComparingTo("11.4325");

        // Admin variant search sees the inherited average cost; staff search never exposes it.
        var adminSearch =
                mvc.get().uri("/api/v1/staff/admin/variants/search").param("q", "microphone black");
        assertThat(adminSearch)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            { "variantId": %d, "variantLabel": "Black, 1m", "avgCost": "11.43" },
                            { "variantId": %d, "variantLabel": "Black, 2m", "avgCost": "11.43" }
                          ]
                        }
                        """
                                .formatted(blackId, black2mId));

        MvcTestResult staffSearch =
                mvc.get()
                        .uri("/api/v1/staff/variants/search")
                        .param("q", "microphone black")
                        .exchange();
        assertThat(staffSearch).hasStatusOk();
        assertThat(staffSearch.getResponse().getContentAsString())
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createAllowsTenOptionsAndRejectsElevenWithValidationFailed() {
        long categoryId = categoryService.create("Cables", null).id();

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(buildSingleValueOptionsJson(categoryId, "Ten Opts", 10)))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.options.length()").isEqualTo(10);
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(1);
                    assertThat(json)
                            .extractingPath("$.variants[0].optionValues.length()")
                            .isEqualTo(10);
                });

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        buildSingleValueOptionsJson(categoryId, "Eleven Opts", 11)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    void concurrentUpdatesSerializeAndLeaveSingleActiveDefaultVariant() throws Exception {
        long categoryId = categoryService.create("Cables", null).id();
        long productId =
                productService
                        .create(
                                "Race Cable",
                                categoryId,
                                null,
                                30,
                                null,
                                List.of(
                                        new ProductService.OptionInput(
                                                "Color", List.of("Black", "White"))),
                                List.of(
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "Black")),
                                                new BigDecimal("4.00")),
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "White")),
                                                new BigDecimal("4.00"))))
                        .id();

        int threads = 4;
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<ProductService.ProductDetailView>> futures = new ArrayList<>();

        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            for (int i = 0; i < threads; i++) {
                BigDecimal nextPrice = new BigDecimal("5.00").add(BigDecimal.valueOf(i));
                Callable<ProductService.ProductDetailView> task =
                        () -> {
                            ready.countDown();
                            assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                            return productService.update(
                                    productId,
                                    "Race Cable",
                                    categoryId,
                                    null,
                                    30,
                                    null,
                                    List.of(
                                            new ProductService.OptionInput(
                                                    "Color", List.of("Black"))),
                                    List.of(
                                            new ProductService.VariantInput(
                                                    List.of(
                                                            new ProductService
                                                                    .VariantOptionSelectionInput(
                                                                    "Color", "Black")),
                                                    nextPrice)));
                        };
                futures.add(pool.submit(task));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            for (Future<ProductService.ProductDetailView> future : futures) {
                ProductService.ProductDetailView view = future.get(30, TimeUnit.SECONDS);
                assertThat(view.options()).hasSize(1);
                assertThat(view.variants()).hasSize(1);
            }
        }

        Integer activeVariants =
                jdbc.sql(
                                "select count(*) from product_variants where product_id = :id and is_active = true")
                        .param("id", productId)
                        .query(Integer.class)
                        .single();
        assertThat(activeVariants).isEqualTo(1);

        // Two concurrent edits adding the exact same new option value both succeed cleanly.
        CountDownLatch readyAdd = new CountDownLatch(2);
        CountDownLatch startAdd = new CountDownLatch(1);
        List<Future<ProductService.ProductDetailView>> addFutures = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 2; i++) {
                Callable<ProductService.ProductDetailView> task =
                        () -> {
                            readyAdd.countDown();
                            assertThat(startAdd.await(10, TimeUnit.SECONDS)).isTrue();
                            return productService.update(
                                    productId,
                                    "Race Cable",
                                    categoryId,
                                    null,
                                    30,
                                    null,
                                    List.of(
                                            new ProductService.OptionInput(
                                                    "Color", List.of("Black", "White", "Red"))),
                                    List.of(
                                            new ProductService.VariantInput(
                                                    List.of(
                                                            new ProductService
                                                                    .VariantOptionSelectionInput(
                                                                    "Color", "Black")),
                                                    new BigDecimal("4.00")),
                                            new ProductService.VariantInput(
                                                    List.of(
                                                            new ProductService
                                                                    .VariantOptionSelectionInput(
                                                                    "Color", "White")),
                                                    new BigDecimal("4.00")),
                                            new ProductService.VariantInput(
                                                    List.of(
                                                            new ProductService
                                                                    .VariantOptionSelectionInput(
                                                                    "Color", "Red")),
                                                    new BigDecimal("4.50"))));
                        };
                addFutures.add(pool.submit(task));
            }
            assertThat(readyAdd.await(10, TimeUnit.SECONDS)).isTrue();
            startAdd.countDown();

            for (Future<ProductService.ProductDetailView> future : addFutures) {
                ProductService.ProductDetailView view = future.get(30, TimeUnit.SECONDS);
                assertThat(view.variants()).hasSize(3);
            }
        }
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createRejectsNullItemsInOptionsVariantsAndOptionValuesWithMismatch() {
        long categoryId = categoryService.create("Cables", null).id();

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Null Option",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [null],
                                          "variants": []
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Null Variant",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [null]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Null Selection",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [{ "optionValues": [null], "price": "3.00" }]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_VARIANTS_MISMATCH");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void contractRejectsInvalidOptionAndVariantFieldConstraintsWithValidationFailed() {
        long categoryId = categoryService.create("Cables", null).id();
        String fiftyOneChars = "x".repeat(51);

        // 0 values on an option -> 400 VALIDATION_FAILED.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Empty Values",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": [] }],
                                          "variants": []
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // 51 values on an option -> 400 VALIDATION_FAILED.
        StringBuilder fiftyOneValues = new StringBuilder("[");
        for (int i = 1; i <= 51; i++) {
            if (i > 1) fiftyOneValues.append(',');
            fiftyOneValues.append("\"V").append(i).append("\"");
        }
        fiftyOneValues.append(']');
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Too Many Values",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": %s }],
                                          "variants": [{ "optionValues": [{ "optionName": "Color", "value": "V1" }], "price": "3.00" }]
                                        }
                                        """
                                                .formatted(categoryId, fiftyOneValues)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Option name > 50 chars -> 400 VALIDATION_FAILED.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Long Option Name",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "%s", "values": ["Black"] }],
                                          "variants": [{ "optionValues": [{ "optionName": "%s", "value": "Black" }], "price": "3.00" }]
                                        }
                                        """
                                                .formatted(
                                                        categoryId, fiftyOneChars, fiftyOneChars)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Option value > 50 chars -> 400 VALIDATION_FAILED.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Long Option Value",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["%s"] }],
                                          "variants": [{ "optionValues": [{ "optionName": "Color", "value": "%s" }], "price": "3.00" }]
                                        }
                                        """
                                                .formatted(
                                                        categoryId, fiftyOneChars, fiftyOneChars)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Invalid variant price format (negative and 3 decimal places) -> 400 VALIDATION_FAILED.
        for (String badPrice : List.of("-1.00", "12.345")) {
            assertThat(
                            mvc.post()
                                    .uri("/api/v1/staff/products")
                                    .with(csrf())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            """
                                            {
                                              "name": "Bad Price",
                                              "categoryId": %d,
                                              "warrantyDays": 30,
                                              "options": [{ "name": "Color", "values": ["Black"] }],
                                              "variants": [{ "optionValues": [{ "optionName": "Color", "value": "Black" }], "price": "%s" }]
                                            }
                                            """
                                                    .formatted(categoryId, badPrice)))
                    .hasStatus(HttpStatus.BAD_REQUEST)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("VALIDATION_FAILED");
        }

        // > 100 variants in request array -> 400 VALIDATION_FAILED.
        StringBuilder oneHundredOneVariants = new StringBuilder("[");
        for (int i = 1; i <= 101; i++) {
            if (i > 1) oneHundredOneVariants.append(',');
            oneHundredOneVariants.append(
                    """
                    {"optionValues":[{"optionName":"Color","value":"Black"}],"price":"3.00"}
                    """);
        }
        oneHundredOneVariants.append(']');
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Too Many Variant Items",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": %s
                                        }
                                        """
                                                .formatted(categoryId, oneHundredOneVariants)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createAndUpdateRejectNullCharacterInTextFieldsAndAllowMultilineDescription()
            throws Exception {
        long categoryId = categoryService.create("Cables", null).id();

        // Multi-line description succeeds on create and preserves newlines verbatim.
        var created =
                mvc.post()
                        .uri("/api/v1/staff/products")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "Braided USB-C Cable",
                                  "categoryId": %d,
                                  "description": "Line 1\\nLine 2",
                                  "warrantyDays": 30,
                                  "options": [{ "name": "Color", "values": ["Black"] }],
                                  "variants": [
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                      "price": "5.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();
        assertThat(created)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.description")
                .isEqualTo("Line 1\nLine 2");

        long productId =
                jdbc.sql("select id from products where slug = 'braided-usb-c-cable'")
                        .query(Long.class)
                        .single();

        // Multi-line description also succeeds on update.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Braided USB-C Cable",
                                          "categoryId": %d,
                                          "description": "Updated line 1\\nUpdated line 2",
                                          "warrantyDays": 30,
                                          "options": [{ "name": "Color", "values": ["Black"] }],
                                          "variants": [
                                            {
                                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                              "price": "5.00"
                                            }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.description")
                .isEqualTo("Updated line 1\nUpdated line 2");

        // U+0000 in any product/option/variant text field is rejected with 400 VALIDATION_FAILED
        // on both POST and PATCH (never reaching PostgreSQL as a 500).
        List<String> invalidPayloads =
                List.of(
                        // name
                        """
                        {
                          "name": "Bad\\u0000Name",
                          "categoryId": %d,
                          "warrantyDays": 30,
                          "options": [{ "name": "Color", "values": ["Black"] }],
                          "variants": [
                            {
                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                              "price": "5.00"
                            }
                          ]
                        }
                        """
                                .formatted(categoryId),
                        // description
                        """
                        {
                          "name": "Valid Name",
                          "categoryId": %d,
                          "description": "Line 1\\u0000Line 2",
                          "warrantyDays": 30,
                          "options": [{ "name": "Color", "values": ["Black"] }],
                          "variants": [
                            {
                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                              "price": "5.00"
                            }
                          ]
                        }
                        """
                                .formatted(categoryId),
                        // options[0].name
                        """
                        {
                          "name": "Valid Name",
                          "categoryId": %d,
                          "warrantyDays": 30,
                          "options": [{ "name": "Col\\u0000or", "values": ["Black"] }],
                          "variants": [
                            {
                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                              "price": "5.00"
                            }
                          ]
                        }
                        """
                                .formatted(categoryId),
                        // options[0].values[0]
                        """
                        {
                          "name": "Valid Name",
                          "categoryId": %d,
                          "warrantyDays": 30,
                          "options": [{ "name": "Color", "values": ["Bla\\u0000ck"] }],
                          "variants": [
                            {
                              "optionValues": [{ "optionName": "Color", "value": "Black" }],
                              "price": "5.00"
                            }
                          ]
                        }
                        """
                                .formatted(categoryId),
                        // variants[0].optionValues[0].optionName
                        """
                        {
                          "name": "Valid Name",
                          "categoryId": %d,
                          "warrantyDays": 30,
                          "options": [{ "name": "Color", "values": ["Black"] }],
                          "variants": [
                            {
                              "optionValues": [{ "optionName": "Col\\u0000or", "value": "Black" }],
                              "price": "5.00"
                            }
                          ]
                        }
                        """
                                .formatted(categoryId),
                        // variants[0].optionValues[0].value
                        """
                        {
                          "name": "Valid Name",
                          "categoryId": %d,
                          "warrantyDays": 30,
                          "options": [{ "name": "Color", "values": ["Black"] }],
                          "variants": [
                            {
                              "optionValues": [{ "optionName": "Color", "value": "Bla\\u0000ck" }],
                              "price": "5.00"
                            }
                          ]
                        }
                        """
                                .formatted(categoryId));

        for (String payload : invalidPayloads) {
            assertThat(
                            mvc.post()
                                    .uri("/api/v1/staff/products")
                                    .with(csrf())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(payload))
                    .hasStatus(HttpStatus.BAD_REQUEST)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("VALIDATION_FAILED");

            assertThat(
                            mvc.patch()
                                    .uri("/api/v1/staff/products/{id}", productId)
                                    .with(csrf())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(payload))
                    .hasStatus(HttpStatus.BAD_REQUEST)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("VALIDATION_FAILED");
        }
    }

    private ProductService.ProductDetailView createSingleVariantProduct(
            String name,
            long categoryId,
            String description,
            int warrantyDays,
            BigDecimal flatDeliveryFee,
            String price) {
        return productService.create(
                name,
                categoryId,
                description,
                warrantyDays,
                flatDeliveryFee,
                List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                List.of(
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "Black")),
                                new BigDecimal(price))));
    }

    private long insertLegacyOptionlessProduct(
            long categoryId, String name, String price, int stockOnHand) {
        String slug = name.toLowerCase().replace(' ', '-');
        jdbc.sql(
                        """
                        insert into products (category_id, name, slug, warranty_days)
                        values (:categoryId, :name, :slug, 180)
                        """)
                .param("categoryId", categoryId)
                .param("name", name)
                .param("slug", slug)
                .update();
        long productId =
                jdbc.sql("select id from products where slug = :slug")
                        .param("slug", slug)
                        .query(Long.class)
                        .single();
        jdbc.sql(
                        """
                        insert into product_variants (product_id, price, stock_on_hand)
                        values (:productId, :price, :stockOnHand)
                        """)
                .param("productId", productId)
                .param("price", new BigDecimal(price))
                .param("stockOnHand", stockOnHand)
                .update();
        return productId;
    }

    private static String buildSingleValueOptionsJson(long categoryId, String name, int count) {
        StringBuilder optionsJson = new StringBuilder("[");
        StringBuilder selectionsJson = new StringBuilder("[");
        for (int i = 1; i <= count; i++) {
            if (i > 1) {
                optionsJson.append(',');
                selectionsJson.append(',');
            }
            optionsJson.append(
                    """
                    {"name":"Option %d","values":["V1"]}
                    """
                            .formatted(i));
            selectionsJson.append(
                    """
                    {"optionName":"Option %d","value":"V1"}
                    """
                            .formatted(i));
        }
        optionsJson.append(']');
        selectionsJson.append(']');
        return """
        {
          "name": "%s",
          "categoryId": %d,
          "warrantyDays": 30,
          "options": %s,
          "variants": [
            { "optionValues": %s, "price": "9.00" }
          ]
        }
        """
                .formatted(name, categoryId, optionsJson, selectionsJson);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void archiveAndUnarchiveProductHidesFromStorefrontAndPosWhileKeepingOrderHistory()
            throws Exception {
        long categoryId = categoryService.create("Mice", null).id();
        long productId =
                createSingleVariantProduct("Smallwolf Mouse", categoryId, null, 180, null, "29.00")
                        .id();
        long variantId =
                jdbc.sql("select id from product_variants where product_id = :productId")
                        .param("productId", productId)
                        .query(Long.class)
                        .single();

        // Record a completed order line referencing this variant to verify history stays intact.
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, payment_status, business_date,
                                            subtotal, discount_total, delivery_fee, total, exchange_rate)
                        values ('ST-261222-0001', 'walk_in', 'completed', 'paid', date '2026-12-22',
                                29.00, 0, 0, 29.00, 4100.00)
                        """)
                .update();
        long orderId =
                jdbc.sql("select id from orders where order_code = 'ST-261222-0001'")
                        .query(Long.class)
                        .single();
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, discount_amount, line_total,
                                                 unit_cost, is_gift)
                        values (:orderId, :variantId, 'Smallwolf Mouse', 'Default',
                                1, 29.00, 0, 29.00, 15.00, false)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .update();

        // Storefront sees the active product before archiving.
        assertThat(mvc.get().uri("/api/v1/public/products/smallwolf-mouse"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.name")
                .isEqualTo("Smallwolf Mouse");

        // Archive the product: only products.is_active flips; variant stays active.
        assertThat(mvc.post().uri("/api/v1/staff/products/{id}/archive", productId).with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "isActive": false,
                          "variants": [{ "id": %d, "isActive": true }],
                          "archivedVariants": []
                        }
                        """
                                .formatted(productId, variantId));

        // Hidden from default active list, storefront and POS search; visible in archived list and
        // admin search.
        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.totalItems")
                .isEqualTo(0);
        assertThat(mvc.get().uri("/api/v1/staff/products?status=archived"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[0].id")
                .isEqualTo((int) productId);
        assertThat(mvc.get().uri("/api/v1/public/products/smallwolf-mouse"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
        assertThat(mvc.get().uri("/api/v1/staff/variants/search?q=Smallwolf"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.totalItems")
                .isEqualTo(0);
        assertThat(mvc.get().uri("/api/v1/staff/admin/variants/search?q=Smallwolf"))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "totalItems": 1,
                          "items": [{ "productId": %d, "variantId": %d, "isActive": false }]
                        }
                        """
                                .formatted(productId, variantId));

        // Past order line still shows product name and price untouched.
        String savedOrderItemName =
                jdbc.sql("select product_name from order_items where order_id = :orderId")
                        .param("orderId", orderId)
                        .query(String.class)
                        .single();
        assertThat(savedOrderItemName).isEqualTo("Smallwolf Mouse");

        // Invalid status query parameter returns 400 VALIDATION_FAILED.
        assertThat(mvc.get().uri("/api/v1/staff/products?status=unknown"))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Unarchiving while the product's category is archived is refused with 409
        // CATEGORY_ARCHIVED.
        categoryService.archive(categoryId);
        assertThat(mvc.post().uri("/api/v1/staff/products/{id}/unarchive", productId).with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_ARCHIVED");

        // Unarchive the category, then unarchive the product: back in active list and storefront.
        categoryService.unarchive(categoryId);
        assertThat(mvc.post().uri("/api/v1/staff/products/{id}/unarchive", productId).with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isActive")
                .isEqualTo(true);
        assertThat(mvc.get().uri("/api/v1/public/products/smallwolf-mouse")).hasStatusOk();
        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.totalItems")
                .isEqualTo(1);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeCannotArchiveUnarchiveListArchivedOrSeeArchivedProductDetails() {
        long categoryId = categoryService.create("Keyboards", null).id();
        long activeId =
                productService
                        .create(
                                "Aula F75",
                                categoryId,
                                null,
                                180,
                                null,
                                List.of(
                                        new ProductService.OptionInput(
                                                "Color", List.of("Black", "White"))),
                                List.of(
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "Black")),
                                                new BigDecimal("55.00")),
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "White")),
                                                new BigDecimal("55.00"),
                                                true)))
                        .id();
        long archivedId =
                createSingleVariantProduct("Old Board", categoryId, null, 90, null, "30.00").id();
        productService.archive(archivedId);

        assertThat(mvc.get().uri("/api/v1/staff/products?status=archived"))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
        assertThat(mvc.post().uri("/api/v1/staff/products/{id}/archive", activeId).with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
        assertThat(mvc.post().uri("/api/v1/staff/products/{id}/unarchive", archivedId).with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
        assertThat(mvc.get().uri("/api/v1/staff/products/{id}", archivedId))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
        assertThat(mvc.get().uri("/api/v1/staff/products/{id}", activeId))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "archivedVariants": []
                        }
                        """
                                .formatted(activeId));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void archiveAndUnarchiveVariantThroughSaveAndHideFromStorefront() throws Exception {
        long categoryId = categoryService.create("Cables", null).id();
        var created =
                mvc.post()
                        .uri("/api/v1/staff/products")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "USB-C Cable",
                                  "categoryId": %d,
                                  "warrantyDays": 30,
                                  "options": [
                                    { "name": "Color", "values": ["Black", "White"] },
                                    { "name": "Length", "values": ["1m", "2m"] }
                                  ],
                                  "variants": [
                                    { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "1m" }], "price": "5.00" },
                                    { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "2m" }], "price": "7.00" },
                                    { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "1m" }], "price": "5.00" },
                                    { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "2m" }], "price": "7.00" }
                                  ]
                                }
                                """
                                        .formatted(categoryId))
                        .exchange();
        assertThat(created).hasStatus(HttpStatus.CREATED);
        long productId =
                jdbc.sql("select id from products where slug = 'usb-c-cable'")
                        .query(Long.class)
                        .single();

        // Archive Black / 1m through PATCH (Save).
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "USB-C Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "1m" }], "price": "5.00", "archived": true },
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "2m" }], "price": "7.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "1m" }], "price": "5.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "2m" }], "price": "7.00", "archived": false }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(3);
                    assertThat(json).extractingPath("$.archivedVariants.length()").isEqualTo(1);
                    assertThat(json)
                            .extractingPath("$.archivedVariants[0].isActive")
                            .isEqualTo(false);
                });

        // Storefront omits the archived variant while showing the 3 active ones.
        assertThat(mvc.get().uri("/api/v1/public/products/usb-c-cable"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.variants.length()")
                .isEqualTo(3);

        // Unarchiving a variant while the product itself is archived is refused (409
        // PRODUCT_ARCHIVED).
        productService.archive(productId);
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "USB-C Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "1m" }], "price": "5.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "2m" }], "price": "7.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "1m" }], "price": "5.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "2m" }], "price": "7.00", "archived": false }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_ARCHIVED");

        // Unarchive the product, then unarchive Black / 1m through Save.
        productService.unarchive(productId);
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "USB-C Cable",
                                          "categoryId": %d,
                                          "warrantyDays": 30,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "1m" }], "price": "5.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "2m" }], "price": "7.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "1m" }], "price": "5.00", "archived": false },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "2m" }], "price": "7.00", "archived": false }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(4);
                    assertThat(json).extractingPath("$.archivedVariants.length()").isEqualTo(0);
                });

        assertThat(mvc.get().uri("/api/v1/public/products/usb-c-cable"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.variants.length()")
                .isEqualTo(4);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void archivingLastActiveVariantIsAllowedAndLeavesZeroActiveStock() {
        long categoryId = categoryService.create("Adapters", null).id();
        long productId =
                productService
                        .create(
                                "GaN Charger",
                                categoryId,
                                null,
                                180,
                                null,
                                List.of(
                                        new ProductService.OptionInput(
                                                "Color", List.of("Black", "White"))),
                                List.of(
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "Black")),
                                                new BigDecimal("25.00")),
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "White")),
                                                new BigDecimal("25.00"))))
                        .id();
        jdbc.sql("update product_variants set stock_on_hand = 10 where product_id = :id")
                .param("id", productId)
                .update();

        // Archive both variants (including the last active one): allowed.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "GaN Charger",
                                          "categoryId": %d,
                                          "warrantyDays": 180,
                                          "options": [{ "name": "Color", "values": ["Black", "White"] }],
                                          "variants": [
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }], "price": "25.00", "archived": true },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }], "price": "25.00", "archived": true }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.isActive").isEqualTo(true);
                    assertThat(json).extractingPath("$.options.length()").isEqualTo(1);
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(0);
                    assertThat(json).extractingPath("$.archivedVariants.length()").isEqualTo(2);
                });

        // Active product list reports 0 active stock (never sums archived stock into In stock).
        assertThat(mvc.get().uri("/api/v1/staff/products"))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "id": %d,
                              "isActive": true,
                              "variantCount": 0,
                              "totalStockOnHand": 0,
                              "defaultPrice": "25.00",
                              "pricesDiffer": false
                            }
                          ]
                        }
                        """
                                .formatted(productId));

        // Storefront sees 0 sellable variants.
        assertThat(mvc.get().uri("/api/v1/public/products/gan-charger"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.variants.length()")
                .isEqualTo(0);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void editingAndSavingProductKeepsIndividuallyArchivedVariantArchived() {
        long categoryId = categoryService.create("Cables", null).id();
        long productId =
                productService
                        .create(
                                "Coiled Cable",
                                categoryId,
                                null,
                                90,
                                null,
                                List.of(
                                        new ProductService.OptionInput(
                                                "Color", List.of("Black", "White")),
                                        new ProductService.OptionInput(
                                                "Length", List.of("1m", "2m"))),
                                List.of(
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "Black"),
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Length", "1m")),
                                                new BigDecimal("12.00"),
                                                true),
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "Black"),
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Length", "2m")),
                                                new BigDecimal("15.00")),
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "White"),
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Length", "1m")),
                                                new BigDecimal("12.00")),
                                        new ProductService.VariantInput(
                                                List.of(
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Color", "White"),
                                                        new ProductService
                                                                .VariantOptionSelectionInput(
                                                                "Length", "2m")),
                                                new BigDecimal("15.00"))))
                        .id();

        // Save the product without passing `archived` on any variant: Black / 1m stays archived.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Coiled Cable Pro",
                                          "categoryId": %d,
                                          "warrantyDays": 90,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"] }
                                          ],
                                          "variants": [
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "1m" }], "price": "12.00" },
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "2m" }], "price": "16.00" },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "1m" }], "price": "12.00" },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "2m" }], "price": "16.00" }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.name").isEqualTo("Coiled Cable Pro");
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(3);
                    assertThat(json).extractingPath("$.archivedVariants.length()").isEqualTo(1);
                });

        // Adding a second option (Length) to a product with an individually archived variant keeps
        // the archived variant archived when `archived` is omitted.
        ProductService.ProductDetailView singleOption =
                productService.create(
                        "USB Hub",
                        categoryId,
                        null,
                        90,
                        null,
                        List.of(new ProductService.OptionInput("Color", List.of("Black", "White"))),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black")),
                                        new BigDecimal("18.00"),
                                        true),
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "White")),
                                        new BigDecimal("18.00"))));
        long archivedBlackId = singleOption.archivedVariants().getFirst().id();
        long activeWhiteId = singleOption.variants().getFirst().id();
        jdbc.sql("update product_variants set stock_on_hand = 4 where id = :id")
                .param("id", activeWhiteId)
                .update();

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", singleOption.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "USB Hub",
                                          "categoryId": %d,
                                          "warrantyDays": 90,
                                          "options": [
                                            { "name": "Color", "values": ["Black", "White"] },
                                            { "name": "Length", "values": ["1m", "2m"], "existingStockValue": "1m" }
                                          ],
                                          "variants": [
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "1m" }], "price": "18.00" },
                                            { "optionValues": [{ "optionName": "Color", "value": "Black" }, { "optionName": "Length", "value": "2m" }], "price": "20.00" },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "1m" }], "price": "18.00" },
                                            { "optionValues": [{ "optionName": "Color", "value": "White" }, { "optionName": "Length", "value": "2m" }], "price": "20.00" }
                                          ]
                                        }
                                        """
                                                .formatted(categoryId)))
                .hasStatusOk()
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.variants.length()").isEqualTo(2);
                    assertThat(json).extractingPath("$.archivedVariants.length()").isEqualTo(2);
                    assertThat(json)
                            .extractingPath("$.archivedVariants[*].id")
                            .asArray()
                            .contains((int) archivedBlackId);
                });
    }
}
