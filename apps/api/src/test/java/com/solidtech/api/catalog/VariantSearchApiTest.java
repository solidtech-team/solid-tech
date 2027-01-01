package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.solidtech.api.TestDatabase;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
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

/** CAT-7 (#47): staff search across active variants by product name and option values. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class VariantSearchApiTest {

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired ProductOptionRepository optionRepository;
    @Autowired OptionValueRepository optionValueRepository;
    @Autowired VariantOptionValueRepository variantOptionValueRepository;
    @Autowired ProductVariantRepository variantRepository;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from stock_reservations").update();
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
    void staffVariantSearchRequiresAuthentication() {
        var answer = mvc.get().uri("/api/v1/staff/variants/search").param("q", "smallwolf");

        assertThat(answer)
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeSearchMatchesProductNameAndOptionValuesWithoutCostFields() {
        long categoryId = categoryService.create("Mice", null).id();
        long mouseId = createSingleVariantProduct("Smallwolf Mouse", categoryId, 180, "29.00").id();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants where product_id = :id")
                .param("id", mouseId)
                .update();

        ProductOption color = optionRepository.saveAndFlush(new ProductOption(mouseId, "Color", 0));
        ProductOption grip =
                optionRepository.saveAndFlush(new ProductOption(mouseId, "Edition", 1));
        OptionValue black =
                optionValueRepository.saveAndFlush(new OptionValue(color.getId(), "Black", 0));
        OptionValue white =
                optionValueRepository.saveAndFlush(new OptionValue(color.getId(), "White", 1));
        OptionValue pro =
                optionValueRepository.saveAndFlush(new OptionValue(grip.getId(), "Pro", 0));

        long blackProId = createVariantWithStockAndCost(mouseId, "29.00", "17.2500", 8, true);
        linkOptionValue(blackProId, color.getId(), black.getId());
        linkOptionValue(blackProId, grip.getId(), pro.getId());

        long whiteProId = createVariantWithStockAndCost(mouseId, "31.00", "18.0000", 5, true);
        linkOptionValue(whiteProId, color.getId(), white.getId());
        linkOptionValue(whiteProId, grip.getId(), pro.getId());

        var answer = mvc.get().uri("/api/v1/staff/variants/search").param("q", "smallwolf black");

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
                              "variantLabel": "Black, Pro",
                              "price": "29.00",
                              "availableStock": 8
                            }
                          ],
                          "page": 0,
                          "size": 20,
                          "totalItems": 1,
                          "totalPages": 1
                        }
                        """
                                .formatted(blackProId, mouseId));
        assertThat(answer).bodyJson().doesNotHavePath("$.items[0].avgCost");
        assertThat(answer).bodyJson().doesNotHavePath("$.items[0].cost");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void searchSupportsReversedTokenOrderDefaultVariantsAndExcludesArchivedRows() {
        long categoryId = categoryService.create("Cables", null).id();
        long cableId =
                createSingleVariantProduct("Ugreen USB-C Cable", categoryId, 90, "5.50").id();
        long cableDefaultId =
                variantRepository.findByProductIdOrderByIdAsc(cableId).getFirst().getId();
        jdbc.sql("update product_variants set stock_on_hand = 12 where id = :id")
                .param("id", cableDefaultId)
                .update();

        long archivedVariantId = createVariantWithStockAndCost(cableId, "7.00", "3.0000", 4, false);
        ProductOption length =
                optionRepository.saveAndFlush(new ProductOption(cableId, "Length", 1));
        OptionValue twoMeter =
                optionValueRepository.saveAndFlush(new OptionValue(length.getId(), "2m", 0));
        linkOptionValue(archivedVariantId, length.getId(), twoMeter.getId());

        long archivedProductId =
                createSingleVariantProduct("Ugreen Old Cable", categoryId, 90, "4.00").id();
        jdbc.sql("update products set is_active = false where id = :id")
                .param("id", archivedProductId)
                .update();

        var answer = mvc.get().uri("/api/v1/staff/variants/search").param("q", "cable ugreen");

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
                              "productName": "Ugreen USB-C Cable",
                              "variantLabel": "Black",
                              "price": "5.50",
                              "availableStock": 12
                            }
                          ],
                          "totalItems": 1
                        }
                        """
                                .formatted(cableDefaultId, cableId));
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void availableStockSubtractsOnlyActiveUnexpiredReservationsAndClampsAtZero() {
        long categoryId = categoryService.create("Keyboards", null).id();
        long keyboardId = createSingleVariantProduct("Aula F75", categoryId, 365, "55.00").id();
        long variantId =
                variantRepository.findByProductIdOrderByIdAsc(keyboardId).getFirst().getId();
        jdbc.sql("update product_variants set stock_on_hand = 5 where id = :id")
                .param("id", variantId)
                .update();

        long orderId = insertOrder("ST-261220-0001");
        Instant future = Instant.now().plusSeconds(1800);
        Instant past = Instant.now().minusSeconds(60);

        insertReservation(orderId, variantId, 2, "active", future);
        insertReservation(orderId, variantId, 1, "active", future);
        insertReservation(orderId, variantId, 4, "active", past);
        insertReservation(orderId, variantId, 3, "released", future);
        insertReservation(orderId, variantId, 3, "converted", future);
        insertReservation(orderId, variantId, 3, "expired", past);

        var answer = mvc.get().uri("/api/v1/staff/variants/search").param("q", "aula");

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[0].availableStock")
                .isEqualTo(2);

        // Over-reserved rows clamp cleanly at 0 rather than returning negative stock.
        insertReservation(orderId, variantId, 5, "active", future);

        var clamped = mvc.get().uri("/api/v1/staff/variants/search").param("q", "aula");
        assertThat(clamped)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[0].availableStock")
                .isEqualTo(0);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void searchTreatsLikeWildcardsLiterallyAndSupportsPaging() {
        long categoryId = categoryService.create("Accessories", null).id();
        createSingleVariantProduct("100% Cotton Wrist Rest", categoryId, 30, "10.00");
        createSingleVariantProduct("1000mAh Mini Fan", categoryId, 30, "12.00");
        createSingleVariantProduct("100W GaN Charger", categoryId, 180, "25.00");

        var literalPercent = mvc.get().uri("/api/v1/staff/variants/search").param("q", "100%");
        assertThat(literalPercent)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.totalItems")
                .isEqualTo(1);
        assertThat(literalPercent)
                .bodyJson()
                .extractingPath("$.items[0].productName")
                .isEqualTo("100% Cotton Wrist Rest");

        var secondPage =
                mvc.get()
                        .uri("/api/v1/staff/variants/search")
                        .param("q", "100")
                        .param("page", "1")
                        .param("size", "2");
        assertThat(secondPage)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "page": 1,
                          "size": 2,
                          "totalItems": 3,
                          "totalPages": 2
                        }
                        """);
        assertThat(secondPage).bodyJson().extractingPath("$.items.length()").isEqualTo(1);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void searchSplitsNonBreakingSpacesHandlesNulCharsAndHonorsMoreThanTenTokens() {
        long categoryId = categoryService.create("Mice", null).id();
        createSingleVariantProduct("Smallwolf Mouse", categoryId, 180, "29.00");
        createSingleVariantProduct(
                "One Two Three Four Five Six Seven Eight Nine Ten", categoryId, 180, "19.00");

        var nbsp =
                mvc.get().uri("/api/v1/staff/variants/search").param("q", "smallwolf\u00a0mouse");
        assertThat(nbsp).hasStatusOk().bodyJson().extractingPath("$.totalItems").isEqualTo(1);
        assertThat(nbsp)
                .bodyJson()
                .extractingPath("$.items[0].productName")
                .isEqualTo("Smallwolf Mouse");

        var withNul = mvc.get().uri("/api/v1/staff/variants/search").param("q", "small\u0000wolf");
        assertThat(withNul).hasStatusOk();

        var elevenWords =
                mvc.get()
                        .uri("/api/v1/staff/variants/search")
                        .param("q", "one two three four five six seven eight nine ten nomatch");
        assertThat(elevenWords)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.totalItems")
                .isEqualTo(0);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void invalidPagingParametersReturnValidationFailed() {
        var answer = mvc.get().uri("/api/v1/staff/variants/search").param("size", "51");

        assertThat(answer)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void adminVariantSearchIncludesAverageCostWhileStaffEndpointOmitsIt() {
        long categoryId = categoryService.create("Mice", null).id();
        long mouseId = createSingleVariantProduct("Smallwolf Mouse", categoryId, 180, "29.00").id();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants where product_id = :id")
                .param("id", mouseId)
                .update();

        ProductOption color = optionRepository.saveAndFlush(new ProductOption(mouseId, "Color", 0));
        OptionValue black =
                optionValueRepository.saveAndFlush(new OptionValue(color.getId(), "Black", 0));
        long blackVariantId = createVariantWithStockAndCost(mouseId, "29.00", "17.2550", 6, true);
        linkOptionValue(blackVariantId, color.getId(), black.getId());

        var adminAnswer =
                mvc.get().uri("/api/v1/staff/admin/variants/search").param("q", "smallwolf black");

        assertThat(adminAnswer)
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
                              "price": "29.00",
                              "avgCost": "17.26",
                              "availableStock": 6,
                              "isActive": true
                            }
                          ],
                          "totalItems": 1
                        }
                        """
                                .formatted(blackVariantId, mouseId));

        var staffAnswer =
                mvc.get().uri("/api/v1/staff/variants/search").param("q", "smallwolf black");
        assertThat(staffAnswer).hasStatusOk().bodyJson().doesNotHavePath("$.items[0].avgCost");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void adminSearchIncludesArchivedProductsAndVariantsAfterActiveWhileStaffSearchExcludesThem() {
        long categoryId = categoryService.create("Mice", null).id();

        // Alphabetically first ("Alpha Mouse"), but archived product: must sort AFTER active items.
        long archivedProductId =
                createSingleVariantProduct("Alpha Mouse", categoryId, 180, "20.00").id();
        long archivedProductVariantId =
                variantRepository.findByProductIdOrderByIdAsc(archivedProductId).getFirst().getId();
        jdbc.sql("update products set is_active = false where id = :id")
                .param("id", archivedProductId)
                .update();

        // Active product ("Zeta Mouse") with one active variant and one archived variant.
        long activeProductId =
                createSingleVariantProduct("Zeta Mouse", categoryId, 180, "35.00").id();
        jdbc.sql(
                        "delete from variant_option_values where variant_id in (select id from product_variants where product_id = :id)")
                .param("id", activeProductId)
                .update();
        jdbc.sql(
                        "delete from option_values where option_id in (select id from product_options where product_id = :id)")
                .param("id", activeProductId)
                .update();
        jdbc.sql("delete from product_options where product_id = :id")
                .param("id", activeProductId)
                .update();
        jdbc.sql("delete from product_variants where product_id = :id")
                .param("id", activeProductId)
                .update();

        ProductOption color =
                optionRepository.saveAndFlush(new ProductOption(activeProductId, "Color", 0));
        OptionValue activeColor =
                optionValueRepository.saveAndFlush(new OptionValue(color.getId(), "Black", 0));
        OptionValue archivedColor =
                optionValueRepository.saveAndFlush(new OptionValue(color.getId(), "Silver", 1));

        long activeVariantId =
                createVariantWithStockAndCost(activeProductId, "35.00", "21.0000", 5, true);
        linkOptionValue(activeVariantId, color.getId(), activeColor.getId());

        long archivedVariantId =
                createVariantWithStockAndCost(activeProductId, "33.00", "19.5000", 2, false);
        linkOptionValue(archivedVariantId, color.getId(), archivedColor.getId());

        var adminAnswer = mvc.get().uri("/api/v1/staff/admin/variants/search").param("q", "mouse");
        assertThat(adminAnswer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "variantId": %d,
                              "productName": "Zeta Mouse",
                              "variantLabel": "Black",
                              "isActive": true
                            },
                            {
                              "variantId": %d,
                              "productName": "Alpha Mouse",
                              "variantLabel": "Black",
                              "isActive": false
                            },
                            {
                              "variantId": %d,
                              "productName": "Zeta Mouse",
                              "variantLabel": "Silver",
                              "isActive": false
                            }
                          ],
                          "totalItems": 3
                        }
                        """
                                .formatted(
                                        activeVariantId,
                                        archivedProductVariantId,
                                        archivedVariantId));

        // Even when called by an admin, the staff search (POS / receiving) returns active only.
        var staffAnswer = mvc.get().uri("/api/v1/staff/variants/search").param("q", "mouse");
        assertThat(staffAnswer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "variantId": %d,
                              "productName": "Zeta Mouse",
                              "variantLabel": "Black"
                            }
                          ],
                          "totalItems": 1
                        }
                        """
                                .formatted(activeVariantId));
        assertThat(staffAnswer).bodyJson().doesNotHavePath("$.items[0].isActive");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeIsRefusedOnAdminVariantSearchEndpoint() {
        var answer = mvc.get().uri("/api/v1/staff/admin/variants/search").param("q", "smallwolf");

        assertThat(answer)
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    @Test
    void adminVariantSearchRequiresAuthentication() {
        var answer = mvc.get().uri("/api/v1/staff/admin/variants/search").param("q", "smallwolf");

        assertThat(answer)
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    private ProductService.ProductDetailView createSingleVariantProduct(
            String name, long categoryId, int warrantyDays, String price) {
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
                                new BigDecimal(price))));
    }

    private long createVariantWithStockAndCost(
            long productId, String price, String avgCost, int stockOnHand, boolean isActive) {
        ProductVariant saved =
                variantRepository.saveAndFlush(
                        new ProductVariant(productId, new BigDecimal(price)));
        jdbc.sql(
                        """
                        update product_variants
                        set avg_cost = :avgCost, stock_on_hand = :stockOnHand, is_active = :isActive
                        where id = :id
                        """)
                .param("avgCost", new BigDecimal(avgCost))
                .param("stockOnHand", stockOnHand)
                .param("isActive", isActive)
                .param("id", saved.getId())
                .update();
        return saved.getId();
    }

    private void linkOptionValue(long variantId, long optionId, long optionValueId) {
        variantOptionValueRepository.saveAndFlush(
                new VariantOptionValue(variantId, optionId, optionValueId));
    }

    private long insertOrder(String orderCode) {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values (:code, 'website', 'pending', :businessDate, 4100.00)
                        """)
                .param("code", orderCode)
                .param("businessDate", LocalDate.of(2026, 12, 20))
                .update();
        return jdbc.sql("select id from orders where order_code = :code")
                .param("code", orderCode)
                .query(Long.class)
                .single();
    }

    private void insertReservation(
            long orderId, long variantId, int quantity, String status, Instant expiresAt) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Mouse', 'Black', :quantity, 0, 0, 0)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .param("quantity", quantity)
                .update();
        jdbc.sql(
                        """
                        insert into stock_reservations (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        values (:orderId, (select max(id) from order_items), :variantId, :quantity, :status, :expiresAt)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .param("quantity", quantity)
                .param("status", status)
                .param("expiresAt", Timestamp.from(expiresAt))
                .update();
    }
}
