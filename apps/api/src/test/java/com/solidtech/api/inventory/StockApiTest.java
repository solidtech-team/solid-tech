package com.solidtech.api.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.catalog.CategoryService;
import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.OptionInput;
import com.solidtech.api.catalog.ProductService.VariantInput;
import com.solidtech.api.catalog.ProductService.VariantOptionSelectionInput;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
import org.springframework.test.web.servlet.assertj.MockMvcTester.MockMvcRequestBuilder;

/** INV-1 (#57): staff find a variant and see its stock on hand, reserved and available. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class StockApiTest {

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;

    private long categoryId;

    @BeforeEach
    void createCategory() {
        categoryId = categoryService.create("Accessories", null).id();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from stock_reservations").update();
        jdbc.sql("delete from order_items").update();
        jdbc.sql("delete from orders").update();
        jdbc.sql("update products set thumbnail_image_id = null").update();
        jdbc.sql("delete from product_images").update();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
    }

    @Test
    void stockRequiresSigningIn() {
        assertThat(mvc.get().uri("/api/v1/staff/stock"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void searchFindsAVariantWithItsThreeNumbersAndThumbnailButNoCostOrPrice() {
        ProductService.ProductDetailView mouse =
                productService.create(
                        "Smallwolf Mouse",
                        categoryId,
                        null,
                        180,
                        null,
                        List.of(new OptionInput("Color", List.of("Black", "White"))),
                        List.of(colorVariant("Black"), colorVariant("White")));
        long blackId = mouse.variants().getFirst().id();
        setStock(blackId, 14);
        reserve(blackId, 1, "active", inHalfAnHour());
        addThumbnail(mouse.id(), "products/1/abc.webp");

        var answer = mvc.get().uri("/api/v1/staff/stock").param("q", "smallwolf black");

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "variantId": %d,
                              "productId": %d,
                              "productName": "Smallwolf Mouse",
                              "variantLabel": "Black",
                              "thumbnailUrl": "/media/products/1/abc-640.webp",
                              "onHand": 14,
                              "reserved": 1,
                              "available": 13,
                              "isActive": true
                            }
                          ],
                          "page": 0,
                          "size": 20,
                          "totalItems": 1,
                          "totalPages": 1
                        }
                        """
                                .formatted(blackId, mouse.id()));
        assertThat(answer)
                .bodyText()
                .doesNotContainIgnoringCase("cost")
                .doesNotContainIgnoringCase("price");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void outListsVariantsWithNothingAvailableIncludingFullyReservedOnes() {
        createVariant("Empty shelf", 0);
        long fullyReserved = createVariant("Fully reserved", 2);
        reserve(fullyReserved, 1, "active", inHalfAnHour());
        reserve(fullyReserved, 1, "active", inHalfAnHour());
        long partlyReserved = createVariant("Partly reserved", 2);
        reserve(partlyReserved, 1, "active", inHalfAnHour());
        long expiredHold = createVariant("Expired hold", 1);
        reserve(expiredHold, 1, "active", Instant.now().minusSeconds(60));
        createVariant("In stock", 5);

        var answer = mvc.get().uri("/api/v1/staff/stock").param("show", "out");

        assertProductNames(answer, "Empty shelf", "Fully reserved");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void reservedListsOnlyVariantsWithAnActiveUnexpiredHold() {
        long held = createVariant("Held", 3);
        reserve(held, 2, "active", inHalfAnHour());
        long expired = createVariant("Expired", 3);
        reserve(expired, 1, "active", Instant.now().minusSeconds(60));
        long released = createVariant("Released", 3);
        reserve(released, 1, "released", inHalfAnHour());

        var answer = mvc.get().uri("/api/v1/staff/stock").param("show", "reserved");

        assertProductNames(answer, "Held");
        assertThat(answer).bodyJson().extractingPath("$.items[0].reserved").isEqualTo(2);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void reservedIsEmptyWhenNothingIsHeld() {
        createVariant("In stock", 5);

        var answer = mvc.get().uri("/api/v1/staff/stock").param("show", "reserved");

        assertThat(answer).hasStatusOk().bodyJson().extractingPath("$.totalItems").isEqualTo(0);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void aFilterAndASearchApplyTogetherAndPageByProductName() {
        createVariant("Cable C", 0);
        createVariant("cable a", 0);
        createVariant("Cable B", 0);
        createVariant("Cable D", 4);
        createVariant("Mouse", 0);

        var secondPage =
                mvc.get()
                        .uri("/api/v1/staff/stock")
                        .param("q", "cable")
                        .param("show", "out")
                        .param("page", "1")
                        .param("size", "2");

        assertProductNames(secondPage, "Cable C");
        assertThat(secondPage)
                .bodyJson()
                .isLenientlyEqualTo("{\"page\": 1, \"size\": 2, \"totalItems\": 3}");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void anEmployeeDoesNotSeeArchivedVariants() {
        createArchivedVariant("Archived arm", 2);
        createVariant("Monitor arm", 3);

        assertProductNames(mvc.get().uri("/api/v1/staff/stock"), "Monitor arm");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void anAdminSeesArchivedVariantsAfterTheActiveOnes() {
        createArchivedVariant("Archived arm", 2);
        createVariant("Monitor arm", 3);

        var answer = mvc.get().uri("/api/v1/staff/stock");

        assertProductNames(answer, "Monitor arm", "Archived arm");
        assertThat(answer).bodyJson().extractingPath("$.items[1].isActive").isEqualTo(false);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void anAdminsOutFilterListsArchivedVariantsAfterTheActiveOnes() {
        createArchivedVariant("Archived arm", 0);
        createArchivedVariant("Archived mouse", 2);
        createVariant("Monitor arm", 0);

        var answer = mvc.get().uri("/api/v1/staff/stock").param("show", "out");

        assertProductNames(answer, "Monitor arm", "Archived arm");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void oneVariantShowsItsThreeNumbers() {
        createVariant("Monitor arm", 9);
        long mouseId = createVariant("Smallwolf Mouse", 5);
        reserve(mouseId, 2, "active", Instant.now().plusSeconds(600));

        assertThat(mvc.get().uri("/api/v1/staff/stock/{id}", mouseId))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "variantId": %d,
                          "productName": "Smallwolf Mouse",
                          "variantLabel": "Black",
                          "onHand": 5,
                          "reserved": 2,
                          "available": 3,
                          "isActive": true
                        }
                        """
                                .formatted(mouseId));
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void anEmployeeCannotOpenAnArchivedVariantOrOneThatDoesNotExist() {
        long archivedId = createArchivedVariant("Archived arm", 2);

        assertNotFound(archivedId);
        assertNotFound(archivedId + 1000);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void anAdminCanOpenAnArchivedVariant() {
        long archivedId = createArchivedVariant("Archived arm", 2);

        assertThat(mvc.get().uri("/api/v1/staff/stock/{id}", archivedId))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isActive")
                .isEqualTo(false);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void anUnknownFilterIsABadRequest() {
        assertThat(mvc.get().uri("/api/v1/staff/stock").param("show", "low"))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
    }

    private static void assertProductNames(MockMvcRequestBuilder request, Object... names) {
        assertThat(request)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[*].productName")
                .asArray()
                .containsExactly(names);
    }

    private static VariantInput colorVariant(String color) {
        return new VariantInput(
                List.of(new VariantOptionSelectionInput("Color", color)), new BigDecimal("29.00"));
    }

    private static Instant inHalfAnHour() {
        return Instant.now().plusSeconds(1800);
    }

    private long createVariant(String productName, int onHand) {
        long variantId =
                productService
                        .create(
                                productName,
                                categoryId,
                                null,
                                180,
                                null,
                                List.of(new OptionInput("Color", List.of("Black"))),
                                List.of(colorVariant("Black")))
                        .variants()
                        .getFirst()
                        .id();
        setStock(variantId, onHand);
        return variantId;
    }

    private void assertNotFound(long variantId) {
        assertThat(mvc.get().uri("/api/v1/staff/stock/{id}", variantId))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
    }

    private long createArchivedVariant(String productName, int onHand) {
        long variantId = createVariant(productName, onHand);
        jdbc.sql("update product_variants set is_active = false where id = :id")
                .param("id", variantId)
                .update();
        return variantId;
    }

    private void setStock(long variantId, int onHand) {
        jdbc.sql("update product_variants set stock_on_hand = :onHand where id = :id")
                .param("onHand", onHand)
                .param("id", variantId)
                .update();
    }

    private void addThumbnail(long productId, String storageKey) {
        jdbc.sql("insert into product_images (product_id, storage_key) values (:productId, :key)")
                .param("productId", productId)
                .param("key", storageKey)
                .update();
        jdbc.sql(
                        """
                        update products
                        set thumbnail_image_id =
                            (select max(id) from product_images where product_id = :productId)
                        where id = :productId
                        """)
                .param("productId", productId)
                .update();
    }

    private void reserve(long variantId, int quantity, String status, Instant expiresAt) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Mouse', 'Black', :quantity, 0, 0, 0)
                        """)
                .param("orderId", orderId())
                .param("variantId", variantId)
                .param("quantity", quantity)
                .update();
        jdbc.sql(
                        """
                        insert into stock_reservations (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        values (:orderId, (select max(id) from order_items), :variantId, :quantity, :status, :expiresAt)
                        """)
                .param("orderId", orderId())
                .param("variantId", variantId)
                .param("quantity", quantity)
                .param("status", status)
                .param("expiresAt", Timestamp.from(expiresAt))
                .update();
    }

    /** The one order every reservation in a test belongs to. */
    private long orderId() {
        var existing = jdbc.sql("select min(id) from orders").query(Long.class).optional();
        if (existing.isPresent()) {
            return existing.get();
        }
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values ('ST-261221-0001', 'website', 'pending', :businessDate, 4100.00)
                        """)
                .param("businessDate", LocalDate.of(2026, 12, 21))
                .update();
        return jdbc.sql("select min(id) from orders").query(Long.class).single();
    }
}
