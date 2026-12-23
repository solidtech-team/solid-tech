package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * RCV-5 (#127): admin-only China orders, locked CNY/USD average rate, CNY balance checks under the
 * balance lock, link validation, and dual-DB schema CHECKs. Runs against both PostgreSQL and Oracle
 * 23ai.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class ChinaOrderApiTest {

    private static final String SESSION = "/api/v1/staff/session";
    private static final String TOPUPS = "/api/v1/staff/cny-topups";
    private static final String ORDERS = "/api/v1/staff/china-orders";
    private static final String SESSION_COOKIE = "SESSION";
    // Test-only passwords for throwaway accounts in a throwaway database.
    private static final String ADMIN_PASSWORD = "Shelf-Blue-41";
    private static final String EMPLOYEE_PASSWORD = "Counter-Desk-62";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JsonMapper jsonMapper;

    private Long adminId;
    private Cookie adminSession;
    private Cookie employeeSession;
    private Long mouseProductId;
    private Long mouseBlackVariantId;
    private Long mouseWhiteVariantId;
    private Long keyboardProductId;
    private Long keyboardVariantId;

    @BeforeEach
    void setUp() throws Exception {
        adminId = insertStaff("Chanthy Admin", "chanthy", ADMIN_PASSWORD, "admin");
        insertStaff("Sophea Chan", "sophea", EMPLOYEE_PASSWORD, "employee");
        adminSession = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        employeeSession = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        Long categoryId = createCategory("Accessories");
        JsonNode mouse =
                createProductWithColors(categoryId, "Smallwolf Mouse", "25.00", "Black", "White");
        mouseProductId = mouse.get("id").asLong();
        mouseBlackVariantId = mouse.get("variants").get(0).get("id").asLong();
        mouseWhiteVariantId = mouse.get("variants").get(1).get("id").asLong();

        JsonNode keyboard =
                createProductWithColors(categoryId, "Compact Keyboard", "45.00", "Black");
        keyboardProductId = keyboard.get("id").asLong();
        keyboardVariantId = keyboard.get("variants").get(0).get("id").asLong();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from china_tracking_numbers").update();
        jdbc.sql("delete from china_order_items").update();
        jdbc.sql("delete from china_orders").update();
        jdbc.sql("delete from cny_topups").update();
        jdbc.sql("delete from product_links").update();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    // AC2 + AC3: exact worked example from docs/business-flow.md, rate locked against later
    // top-ups,
    // and saving a China order locks earlier top-ups from editing.
    @Test
    void workedExampleLocksExactAverageRateAndNeverChangesAfterLaterTopup() throws Exception {
        Long firstTopupId = createTopup("2026-12-10", "500.00", "3280.00");

        MvcTestResult spentOrder =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "261210-1000001",
                                  "orderedOn": "2026-12-11",
                                  "items": [
                                    { "variantId": %d, "quantity": 100, "unitPriceCny": "30.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId))
                        .exchange();

        assertThat(spentOrder)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "platform": "pinduoduo",
                          "platformOrderNo": "261210-1000001",
                          "status": "ordered",
                          "cnyPerUsd": "6.560000",
                          "subtotalCny": "3000.00",
                          "chinaShippingCny": null,
                          "totalCny": "3000.00",
                          "totalUsd": "457.32"
                        }
                        """);

        // Earlier top-up is now locked because a China order was saved after it.
        var editLockedTopup =
                mvc.patch()
                        .uri(TOPUPS + "/{id}", firstTopupId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-10",
                                  "usdAmount": "510.00",
                                  "cnyAmount": "3300.00"
                                }
                                """);
        assertThat(editLockedTopup)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CNY_TOPUP_LOCKED");

        // Second top-up: $300 -> ¥2,070. Balance becomes ¥2,350 worth $342.68 -> rate 6.857710.
        createTopup("2026-12-12", "300.00", "2070.00");

        MvcTestResult nextOrder =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "TB-261212-002",
                                  "orderedOn": "2026-12-12",
                                  "items": [
                                    { "variantId": %d, "quantity": 10, "unitPriceCny": "100.00" }
                                  ]
                                }
                                """
                                        .formatted(keyboardVariantId))
                        .exchange();

        assertThat(nextOrder)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "platform": "taobao",
                          "platformOrderNo": "TB-261212-002",
                          "status": "ordered",
                          "cnyPerUsd": "6.857710",
                          "subtotalCny": "1000.00",
                          "totalCny": "1000.00",
                          "totalUsd": "145.82"
                        }
                        """);

        // Later top-up at a very different rate must never alter the saved orders' rates.
        createTopup("2026-12-15", "200.00", "1500.00");

        MvcTestResult list = mvc.get().uri(ORDERS).cookie(adminSession).exchange();
        assertThat(list).hasStatusOk();
        JsonNode listed = jsonMapper.readTree(list.getResponse().getContentAsString());
        assertThat(listed.get("items")).hasSize(2);
        assertThat(listed.get("items").get(0).get("platformOrderNo").asText())
                .isEqualTo("TB-261212-002");
        assertThat(listed.get("items").get(0).get("cnyPerUsd").asText()).isEqualTo("6.857710");
        assertThat(listed.get("items").get(0).get("totalUsd").asText()).isEqualTo("145.82");
        assertThat(listed.get("items").get(1).get("platformOrderNo").asText())
                .isEqualTo("261210-1000001");
        assertThat(listed.get("items").get(1).get("cnyPerUsd").asText()).isEqualTo("6.560000");
        assertThat(listed.get("items").get(1).get("totalUsd").asText()).isEqualTo("457.32");
    }

    // AC4: order costing more than CNY balance (lines + China shipping) is refused with 409.
    @Test
    void orderExceedingCnyBalanceIncludingChinaShippingIsRefusedWith409() throws Exception {
        createTopup("2026-12-20", "100.00", "650.00");

        var tooCostly =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "PDD-OVER-1",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "15.00",
                                  "items": [
                                    { "variantId": %d, "quantity": 10, "unitPriceCny": "64.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));

        assertThat(tooCostly)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INSUFFICIENT_CNY_BALANCE");

        // After adding a top-up, the same order saves at the updated average rate.
        createTopup("2026-12-21", "100.00", "700.00");

        var saved =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "PDD-OVER-1",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "15.00",
                                  "items": [
                                    { "variantId": %d, "quantity": 10, "unitPriceCny": "64.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));

        assertThat(saved)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "subtotalCny": "640.00",
                          "chinaShippingCny": "15.00",
                          "totalCny": "655.00",
                          "cnyPerUsd": "6.750000"
                        }
                        """);
    }

    // AC7 + AC8: duplicate variant -> 400; duplicate (platform, platform_order_no) -> 409.
    @Test
    void duplicateVariantReturns400AndDuplicatePlatformOrderNoReturns409() throws Exception {
        createTopup("2026-12-20", "500.00", "3280.00");

        var duplicateVariant =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "alibaba_1688",
                                  "platformOrderNo": "1688-DUP-VAR",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 2, "unitPriceCny": "50.00" },
                                    { "variantId": %d, "quantity": 3, "unitPriceCny": "50.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, mouseBlackVariantId));

        assertThat(duplicateVariant)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_DUPLICATE_VARIANT");

        var first =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "alibaba_1688",
                                  "platformOrderNo": "1688-9988",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 2, "unitPriceCny": "50.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(first).hasStatus(HttpStatus.CREATED);

        var duplicateSamePlatform =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "alibaba_1688",
                                  "platformOrderNo": "1688-9988",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 1, "unitPriceCny": "50.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(duplicateSamePlatform)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_DUPLICATE_NO");

        // Same order number on a different platform is allowed.
        var sameNoOtherPlatform =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "1688-9988",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 1, "unitPriceCny": "50.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(sameNoOtherPlatform).hasStatus(HttpStatus.CREATED);
    }

    // AC10: line link must match product, platform, and optional variant scope (400).
    @Test
    void productLinkValidationChecksProductPlatformAndVariantScope() throws Exception {
        createTopup("2026-12-20", "500.00", "3280.00");

        Long mouseTaobaoProductLink =
                createProductLink(mouseProductId, null, "taobao", "https://item.taobao.com/m1");
        Long mouseBlackOnlyLink =
                createProductLink(
                        mouseProductId,
                        mouseBlackVariantId,
                        "taobao",
                        "https://item.taobao.com/m2");
        Long keyboardTaobaoLink =
                createProductLink(keyboardProductId, null, "taobao", "https://item.taobao.com/k1");

        // Wrong product -> 400
        var wrongProduct =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "TB-LINK-1",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    {
                                      "variantId": %d,
                                      "productLinkId": %d,
                                      "quantity": 1,
                                      "unitPriceCny": "50.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, keyboardTaobaoLink));
        assertThat(wrongProduct)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_LINK_MISMATCH");

        // Wrong platform -> 400
        var wrongPlatform =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "PDD-LINK-1",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    {
                                      "variantId": %d,
                                      "productLinkId": %d,
                                      "quantity": 1,
                                      "unitPriceCny": "50.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, mouseTaobaoProductLink));
        assertThat(wrongPlatform)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_LINK_MISMATCH");

        // Variant-specific link attached to a different variant of the same product -> 400
        var wrongVariantScope =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "TB-LINK-2",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    {
                                      "variantId": %d,
                                      "productLinkId": %d,
                                      "quantity": 1,
                                      "unitPriceCny": "50.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(mouseWhiteVariantId, mouseBlackOnlyLink));
        assertThat(wrongVariantScope)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_LINK_MISMATCH");

        // Valid product-wide + variant-specific links succeed.
        var validOrder =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "TB-LINK-OK",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    {
                                      "variantId": %d,
                                      "productLinkId": %d,
                                      "quantity": 2,
                                      "unitPriceCny": "40.00"
                                    },
                                    {
                                      "variantId": %d,
                                      "productLinkId": %d,
                                      "quantity": 3,
                                      "unitPriceCny": "42.00"
                                    }
                                  ]
                                }
                                """
                                        .formatted(
                                                mouseBlackVariantId,
                                                mouseBlackOnlyLink,
                                                mouseWhiteVariantId,
                                                mouseTaobaoProductLink));
        assertThat(validOrder)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "subtotalCny": "206.00",
                          "items": [
                            { "variantId": %d, "productLinkUrl": "https://item.taobao.com/m2", "lineTotalCny": "80.00" },
                            { "variantId": %d, "productLinkUrl": "https://item.taobao.com/m1", "lineTotalCny": "126.00" }
                          ]
                        }
                        """
                                .formatted(mouseBlackVariantId, mouseWhiteVariantId));
    }

    // AC9: admin only (employee gets 403, unauthenticated gets 401).
    @Test
    void employeeGets403AndUnauthenticatedGets401() {
        assertThat(mvc.get().uri(ORDERS).cookie(employeeSession))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.post()
                                .uri(ORDERS)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "platform": "taobao",
                                          "platformOrderNo": "TB-EMP",
                                          "orderedOn": "2026-12-21",
                                          "items": [
                                            { "variantId": %d, "quantity": 1, "unitPriceCny": "10.00" }
                                          ]
                                        }
                                        """
                                                .formatted(mouseBlackVariantId)))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(mvc.get().uri(ORDERS))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    // AC5 + AC10: detail and editing lines / shipping while ordered, checking balance delta and
    // keeping cny_per_usd locked.
    @Test
    void adminGetsAndEditsOrderLinesAndShippingWhileKeepingRateLocked() throws Exception {
        createTopup("2026-12-20", "100.00", "656.00");

        MvcTestResult created =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "TB-EDIT-1",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 5, "unitPriceCny": "60.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId))
                        .exchange();
        assertThat(created).hasStatus(HttpStatus.CREATED);
        Long orderId =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        // With no newer top-up, increasing beyond remaining balance (¥356 remaining) -> 409.
        var overBalanceEdit =
                mvc.patch()
                        .uri(ORDERS + "/{id}", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platformOrderNo": "TB-EDIT-1",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "20.00",
                                  "items": [
                                    { "variantId": %d, "quantity": 10, "unitPriceCny": "100.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(overBalanceEdit)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INSUFFICIENT_CNY_BALANCE");

        // With no newer top-up, raising total within balance (¥300 -> ¥418) succeeds (200).
        var edited =
                mvc.patch()
                        .uri(ORDERS + "/{id}", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platformOrderNo": "TB-EDIT-1A",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "18.00",
                                  "note": "Added courier shipping",
                                  "items": [
                                    { "variantId": %d, "quantity": 4, "unitPriceCny": "60.00" },
                                    { "variantId": %d, "quantity": 2, "unitPriceCny": "80.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, mouseWhiteVariantId));
        assertThat(edited)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "platform": "taobao",
                          "platformOrderNo": "TB-EDIT-1A",
                          "cnyPerUsd": "6.560000",
                          "subtotalCny": "400.00",
                          "chinaShippingCny": "18.00",
                          "totalCny": "418.00",
                          "totalUsd": "63.72",
                          "note": "Added courier shipping",
                          "editable": true,
                          "cancellable": true,
                          "totalIncreaseLocked": false
                        }
                        """);

        // Add a newer top-up at a different rate.
        createTopup("2026-12-22", "100.00", "700.00");

        // Raising total after a newer top-up is refused with 409 CHINA_ORDER_TOTAL_LOCKED.
        var raiseAfterTopup =
                mvc.patch()
                        .uri(ORDERS + "/{id}", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platformOrderNo": "TB-EDIT-1A",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "18.00",
                                  "items": [
                                    { "variantId": %d, "quantity": 5, "unitPriceCny": "60.00" },
                                    { "variantId": %d, "quantity": 2, "unitPriceCny": "80.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, mouseWhiteVariantId));
        assertThat(raiseAfterTopup)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_TOTAL_LOCKED");

        // Keeping the same total after a newer top-up (e.g. fixing note) succeeds (200).
        var sameTotalAfterTopup =
                mvc.patch()
                        .uri(ORDERS + "/{id}", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platformOrderNo": "TB-EDIT-1A",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "18.00",
                                  "note": "Fixed note after top-up",
                                  "items": [
                                    { "variantId": %d, "quantity": 4, "unitPriceCny": "60.00" },
                                    { "variantId": %d, "quantity": 2, "unitPriceCny": "80.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, mouseWhiteVariantId));
        assertThat(sameTotalAfterTopup)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "cnyPerUsd": "6.560000",
                          "totalCny": "418.00",
                          "note": "Fixed note after top-up",
                          "totalIncreaseLocked": true
                        }
                        """);

        // Lowering the total after a newer top-up succeeds (200) and keeps original rate.
        var lowerAfterTopup =
                mvc.patch()
                        .uri(ORDERS + "/{id}", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platformOrderNo": "TB-EDIT-1A",
                                  "orderedOn": "2026-12-21",
                                  "chinaShippingCny": "18.00",
                                  "items": [
                                    { "variantId": %d, "quantity": 3, "unitPriceCny": "60.00" },
                                    { "variantId": %d, "quantity": 2, "unitPriceCny": "80.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId, mouseWhiteVariantId));
        assertThat(lowerAfterTopup)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "cnyPerUsd": "6.560000",
                          "subtotalCny": "340.00",
                          "totalCny": "358.00"
                        }
                        """);

        // GET detail reflects the saved edit and blocks employees with 403.
        assertThat(mvc.get().uri(ORDERS + "/{id}", orderId).cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items.length()")
                .isEqualTo(2);

        assertThat(mvc.get().uri(ORDERS + "/{id}", orderId).cookie(employeeSession))
                .hasStatus(HttpStatus.FORBIDDEN);
        assertThat(
                        mvc.patch()
                                .uri(ORDERS + "/{id}", orderId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "platformOrderNo": "TB-EDIT-1A",
                                          "orderedOn": "2026-12-21",
                                          "items": [
                                            { "variantId": %d, "quantity": 1, "unitPriceCny": "10.00" }
                                          ]
                                        }
                                        """
                                                .formatted(mouseBlackVariantId)))
                .hasStatus(HttpStatus.FORBIDDEN);
    }

    // AC5: add single and multiple China tracking numbers (optional carrier), refuse duplicate on
    // same order, allow same tracking on another order, remove tracking, block employees.
    @Test
    void adminAddsMultipleTrackingNumbersAndRemovesOne() throws Exception {
        createTopup("2026-12-20", "500.00", "3280.00");

        Long firstOrderId = createSimpleOrder("pinduoduo", "PDD-TRK-1", "100.00");
        Long secondOrderId = createSimpleOrder("pinduoduo", "PDD-TRK-2", "100.00");

        MvcTestResult firstTracking =
                mvc.post()
                        .uri(ORDERS + "/{id}/tracking-numbers", firstOrderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "carrier": "ZTO Express",
                                  "trackingNo": "79166443178815"
                                }
                                """)
                        .exchange();
        assertThat(firstTracking)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "carrier": "ZTO Express",
                          "trackingNo": "79166443178815"
                        }
                        """);
        Long firstTrackingId =
                jsonMapper
                        .readTree(firstTracking.getResponse().getContentAsString())
                        .get("id")
                        .asLong();

        // Second package on the same order with carrier omitted.
        var secondTracking =
                mvc.post()
                        .uri(ORDERS + "/{id}/tracking-numbers", firstOrderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "trackingNo": "79166443178816"
                                }
                                """);
        assertThat(secondTracking)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "carrier": null,
                          "trackingNo": "79166443178816"
                        }
                        """);

        // Duplicate tracking number on the same order -> 409.
        var duplicate =
                mvc.post()
                        .uri(ORDERS + "/{id}/tracking-numbers", firstOrderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "carrier": "ZTO Express",
                                  "trackingNo": "79166443178815"
                                }
                                """);
        assertThat(duplicate)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_TRACKING_NUMBER_EXISTS");

        // Same tracking number on a different order (store combined two orders in one box) -> 201.
        var sharedBox =
                mvc.post()
                        .uri(ORDERS + "/{id}/tracking-numbers", secondOrderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "carrier": "ZTO Express",
                                  "trackingNo": "79166443178815"
                                }
                                """);
        assertThat(sharedBox).hasStatus(HttpStatus.CREATED);

        // Employee gets 403.
        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/tracking-numbers", firstOrderId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"trackingNo": "EMP-123"}
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN);

        // Remove the first tracking number -> 204, leaving 1 on detail.
        assertThat(
                        mvc.delete()
                                .uri(
                                        ORDERS + "/{id}/tracking-numbers/{trackingId}",
                                        firstOrderId,
                                        firstTrackingId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(mvc.get().uri(ORDERS + "/{id}", firstOrderId).cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.trackingNumbers.length()")
                .isEqualTo(1);
    }

    // AC6 + AC9: cancelling an order restores its CNY to the balance, unlocks earlier top-ups,
    // refuses double cancel, and blocks employees.
    @Test
    void adminCancelsOrderAndRestoresCnyBalanceAndTopupEditability() throws Exception {
        Long topupId = createTopup("2026-12-20", "500.00", "3280.00");
        Long orderId = createSimpleOrder("taobao", "TB-CANCEL-1", "1000.00");

        // Employee gets 403.
        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/cancel", orderId)
                                .cookie(employeeSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN);

        // Cancel order as admin.
        var cancelled =
                mvc.post().uri(ORDERS + "/{id}/cancel", orderId).cookie(adminSession).with(csrf());
        assertThat(cancelled)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "status": "cancelled",
                          "editable": false,
                          "cancellable": false
                        }
                        """
                                .formatted(orderId));

        // Full CNY balance and USD value are back, and the top-up is editable again.
        assertThat(mvc.get().uri(TOPUPS).cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "balance": {
                            "cnyBalance": "3280.00",
                            "usdValue": "500.00",
                            "averageRate": "6.560000"
                          },
                          "items": [
                            { "id": %d, "editable": true }
                          ]
                        }
                        """
                                .formatted(topupId));

        // Double cancel -> 409 CHINA_ORDER_NOT_CANCELLABLE.
        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/cancel", orderId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_NOT_CANCELLABLE");

        // Editing the unlocked top-up now succeeds (200); adding another active order locks it
        // again.
        assertThat(
                        mvc.patch()
                                .uri(TOPUPS + "/{id}", topupId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "toppedUpOn": "2026-12-20",
                                          "usdAmount": "500.00",
                                          "cnyAmount": "3280.00",
                                          "note": "Edited after cancel"
                                        }
                                        """))
                .hasStatusOk();

        createSimpleOrder("taobao", "TB-LOCKS-TOPUP", "100.00");
        assertThat(
                        mvc.patch()
                                .uri(TOPUPS + "/{id}", topupId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "toppedUpOn": "2026-12-20",
                                          "usdAmount": "500.00",
                                          "cnyAmount": "3280.00"
                                        }
                                        """))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CNY_TOPUP_LOCKED");
    }

    // #185 regression: raising an order after a newer top-up cannot take CNY balance below zero
    // when the newer top-up is later lowered.
    @Test
    void raisingOrderAfterNewerTopupCannotProduceNegativeBalance() throws Exception {
        createTopup("2026-12-20", "100.00", "600.00");
        Long orderId = createSimpleOrder("taobao", "TB-NEG-GUARD", "600.00");
        Long secondTopupId = createTopup("2026-12-21", "100.00", "700.00");

        var attemptRaise =
                mvc.patch()
                        .uri(ORDERS + "/{id}", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platformOrderNo": "TB-NEG-GUARD",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 1, "unitPriceCny": "1300.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(attemptRaise)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_TOTAL_LOCKED");

        // Lowering the newer top-up to ¥1 leaves a valid positive balance (¥1.00, never -¥699).
        assertThat(
                        mvc.patch()
                                .uri(TOPUPS + "/{id}", secondTopupId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "toppedUpOn": "2026-12-21",
                                          "usdAmount": "0.15",
                                          "cnyAmount": "1.00"
                                        }
                                        """))
                .hasStatusOk();

        assertThat(mvc.get().uri(TOPUPS).cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.balance.cnyBalance")
                .isEqualTo("1.00");
    }

    // #185: a cancelled order frees its order number so it can be entered again, while a second
    // active order with the same number is refused (409).
    @Test
    void cancelledOrderFreesPlatformOrderNoForReentry() throws Exception {
        createTopup("2026-12-20", "500.00", "3280.00");
        Long firstId = createSimpleOrder("pinduoduo", "PDD-REUSE-1", "200.00");

        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/cancel", firstId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk();

        // Re-entering with the exact same platform + order number succeeds (201).
        Long secondId = createSimpleOrder("pinduoduo", "PDD-REUSE-1", "300.00");
        assertThat(secondId).isNotEqualTo(firstId);

        // A third active order with the same platform + order number is refused (409).
        var third =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "PDD-REUSE-1",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 1, "unitPriceCny": "100.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(third)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_DUPLICATE_NO");
    }

    // Quantity cap (<= 9999), preview calculation, list search (q) + items/tracking summaries, and
    // concurrent duplicate tracking add serialized to 201 + 409.
    @Test
    void quantityCapPreviewSearchAndConcurrentTrackingLockWork() throws Exception {
        createTopup("2026-12-20", "500.00", "3280.00");

        // Quantity above 9999 -> 400 VALIDATION_FAILED.
        var hugeQty =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "TB-HUGE-QTY",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 10000, "unitPriceCny": "0.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseBlackVariantId));
        assertThat(hugeQty)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Server preview calculates subtotal, shipping, total, USD, and remaining CNY balance.
        var preview =
                mvc.post()
                        .uri(ORDERS + "/preview")
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "chinaShippingCny": "20.00",
                                  "items": [
                                    { "quantity": 10, "unitPriceCny": "300.00" }
                                  ]
                                }
                                """);
        assertThat(preview)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "subtotalCny": "3000.00",
                          "chinaShippingCny": "20.00",
                          "totalCny": "3020.00",
                          "rate": "6.560000",
                          "totalUsd": "460.37",
                          "currentCnyBalance": "3280.00",
                          "remainingCnyBalance": "260.00",
                          "shortfallCny": null,
                          "hasEnoughBalance": true,
                          "totalIncreaseLocked": false
                        }
                        """);

        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/preview")
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"items": []}
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN);

        Long orderId = createSimpleOrder("taobao", "TB-SRCH-99", "100.00");

        // Concurrent identical tracking number add -> one 201 and one 409 (never 500).
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Integer> first =
                    pool.submit(() -> {
                        ready.countDown();
                        start.await(5, TimeUnit.SECONDS);
                        return postTrackingStatus(orderId, "ZTO Express", "79166443178899");
                    });
            Future<Integer> second =
                    pool.submit(() -> {
                        ready.countDown();
                        start.await(5, TimeUnit.SECONDS);
                        return postTrackingStatus(orderId, "ZTO Express", "79166443178899");
                    });
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            List<Integer> statuses =
                    List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
            assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }

        // Search by tracking number, courier, or product name returns the order with items and
        // tracking.
        for (String term : List.of("79166443178899", "ZTO", "Smallwolf")) {
            assertThat(mvc.get().uri(ORDERS + "?q={q}", term).cookie(adminSession))
                    .hasStatusOk()
                    .bodyJson()
                    .isLenientlyEqualTo(
                            """
                            {
                              "items": [
                                {
                                  "platformOrderNo": "TB-SRCH-99",
                                  "items": [
                                    { "productName": "Smallwolf Mouse", "variantLabel": "Black", "quantity": 1 }
                                  ],
                                  "trackingNumbers": [
                                    { "carrier": "ZTO Express", "trackingNo": "79166443178899" }
                                  ]
                                }
                              ]
                            }
                            """);
        }
    }

    private int postTrackingStatus(Long orderId, String carrier, String trackingNo) {
        MvcTestResult result =
                mvc.post()
                        .uri(ORDERS + "/{id}/tracking-numbers", orderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "carrier": "%s",
                                  "trackingNo": "%s"
                                }
                                """
                                        .formatted(carrier, trackingNo))
                        .exchange();
        return result.getResponse().getStatus();
    }

    private Long createSimpleOrder(String platform, String orderNo, String unitPriceCny)
            throws Exception {
        MvcTestResult result =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "%s",
                                  "platformOrderNo": "%s",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 1, "unitPriceCny": "%s" }
                                  ]
                                }
                                """
                                        .formatted(
                                                platform,
                                                orderNo,
                                                mouseBlackVariantId,
                                                unitPriceCny))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    // AC11: concurrent orders serialized under cny_balance_lock cannot overdraw the balance.
    @Test
    void concurrentOrdersUnderBalanceLockCannotOverdrawBalance() throws Exception {
        createTopup("2026-12-20", "100.00", "650.00");

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Integer> first =
                    pool.submit(() -> {
                        ready.countDown();
                        start.await(5, TimeUnit.SECONDS);
                        return postOrderStatus("CONC-1", "400.00");
                    });
            Future<Integer> second =
                    pool.submit(() -> {
                        ready.countDown();
                        start.await(5, TimeUnit.SECONDS);
                        return postOrderStatus("CONC-2", "400.00");
                    });

            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            List<Integer> statuses =
                    List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
            assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }
    }

    // AC12: database CHECK constraints hold on both PostgreSQL and Oracle.
    @Test
    void databaseCheckConstraintsHold() {
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into china_orders (platform, platform_order_no, status, ordered_on, cny_per_usd, created_by)
                                        values ('taobao', 'BAD-RATE', 'ordered', date '2026-12-21', 0, :adminId)
                                        """)
                                .param("adminId", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into china_orders (platform, platform_order_no, status, ordered_on, cny_per_usd, china_shipping_cny, created_by)
                                        values ('taobao', 'BAD-SHIP', 'ordered', date '2026-12-21', 6.500000, -1.00, :adminId)
                                        """)
                                .param("adminId", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private int postOrderStatus(String orderNo, String unitPriceCny) {
        MvcTestResult result =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "platformOrderNo": "%s",
                                  "orderedOn": "2026-12-21",
                                  "items": [
                                    { "variantId": %d, "quantity": 1, "unitPriceCny": "%s" }
                                  ]
                                }
                                """
                                        .formatted(orderNo, mouseBlackVariantId, unitPriceCny))
                        .exchange();
        return result.getResponse().getStatus();
    }

    private Long createTopup(String date, String usd, String cny) throws Exception {
        MvcTestResult result =
                mvc.post()
                        .uri(TOPUPS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "%s",
                                  "usdAmount": "%s",
                                  "cnyAmount": "%s"
                                }
                                """
                                        .formatted(date, usd, cny))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private Long createProductLink(Long productId, Long variantId, String platform, String url)
            throws Exception {
        String variantPart = variantId != null ? "\"variantId\": " + variantId + "," : "";
        MvcTestResult result =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", productId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  %s
                                  "platform": "%s",
                                  "url": "%s"
                                }
                                """
                                        .formatted(variantPart, platform, url))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private Long insertStaff(String fullName, String username, String password, String role) {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active, must_change_password)
                        values (:fullName, :username, :hash, :role, true, false)
                        """)
                .param("fullName", fullName)
                .param("username", username)
                .param("hash", passwordEncoder.encode(password))
                .param("role", role)
                .update();
        return jdbc.sql("select id from staff where username = :username")
                .param("username", username)
                .query(Long.class)
                .single();
    }

    private MvcTestResult signIn(String username, String password) {
        MvcTestResult result =
                mvc.post()
                        .uri(SESSION)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"username": "%s", "password": "%s"}
                                """
                                        .formatted(username, password))
                        .exchange();
        assertThat(result).hasStatusOk();
        return result;
    }

    private static Cookie sessionCookie(MvcTestResult result) {
        Cookie cookie = result.getResponse().getCookie(SESSION_COOKIE);
        assertThat(cookie).isNotNull();
        return cookie;
    }

    private Long createCategory(String name) throws Exception {
        MvcTestResult result =
                mvc.post()
                        .uri("/api/v1/staff/categories")
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"name": "%s"}
                                """
                                        .formatted(name))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private JsonNode createProductWithColors(
            Long categoryId, String name, String price, String... colors) throws Exception {
        StringBuilder values = new StringBuilder();
        StringBuilder variants = new StringBuilder();
        for (int i = 0; i < colors.length; i++) {
            if (i > 0) {
                values.append(", ");
                variants.append(", ");
            }
            values.append("\"").append(colors[i]).append("\"");
            variants.append(
                    """
                    {
                      "optionValues": [{ "optionName": "Color", "value": "%s" }],
                      "price": "%s"
                    }
                    """
                            .formatted(colors[i], price));
        }
        MvcTestResult result =
                mvc.post()
                        .uri("/api/v1/staff/products")
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "%s",
                                  "categoryId": %d,
                                  "warrantyDays": 180,
                                  "options": [{ "name": "Color", "values": [%s] }],
                                  "variants": [%s]
                                }
                                """
                                        .formatted(name, categoryId, values, variants))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString());
    }
}
