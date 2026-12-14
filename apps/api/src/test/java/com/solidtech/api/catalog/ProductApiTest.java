package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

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

    @AfterEach
    void cleanUp() {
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
                                  "price": "25.5"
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
                                  "price": "25.00"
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
                            return productService.create(
                                    "Ugreen USB-C",
                                    categoryId,
                                    null,
                                    30,
                                    null,
                                    new BigDecimal("6.50"));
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
                                          "price": "10.00"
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
                                          "price": "10.00"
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
                                          "price": "-5.00"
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
        productService.create(
                "Single Gas Arm",
                categoryId,
                "Holds up to 9kg.",
                365,
                new BigDecimal("2.00"),
                new BigDecimal("29.00"));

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
                                          "price": "15.00"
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
                productService
                        .create("Laptop Stand", categoryId, null, 90, null, new BigDecimal("18.00"))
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
                productService
                        .create(
                                "Smallwolf Mouse",
                                miceId,
                                "Initial note",
                                90,
                                new BigDecimal("2.00"),
                                new BigDecimal("25.00"))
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

        // Omitting flatDeliveryFee is rejected so PATCH never clears it by accident.
        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/products/{id}", productId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Smallwolf Mouse Pro",
                                          "categoryId": %d,
                                          "warrantyDays": 180
                                        }
                                        """
                                                .formatted(keyboardsId)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Moving the product to Keyboards preserves its slug, clears flatDeliveryFee, and unblocks
        // archiving Mice.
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
                                  "flatDeliveryFee": null,
                                  "price": "32.50"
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
    @WithMockUser(roles = "EMPLOYEE")
    void employeeCanReadOneProductWithoutCostButCannotEdit() throws Exception {
        long categoryId = categoryService.create("Desk Mats", null).id();
        long productId =
                productService
                        .create(
                                "Large Desk Mat",
                                categoryId,
                                null,
                                30,
                                null,
                                new BigDecimal("12.00"))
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
}
