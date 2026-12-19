package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * RCV-1 (#78): admin-only China sourcing links per product (or variant), keeping link history and
 * full URLs up to 1,000 characters. Runs against both PostgreSQL and Oracle 23ai.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class ProductLinkApiTest {

    private static final String SESSION = "/api/v1/staff/session";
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
    private Long mouseVariantId;
    private Long keyboardProductId;
    private Long keyboardVariantId;

    @BeforeEach
    void setUp() throws Exception {
        adminId = insertStaff("Chanthy Admin", "chanthy", ADMIN_PASSWORD, "admin");
        insertStaff("Sophea Chan", "sophea", EMPLOYEE_PASSWORD, "employee");
        adminSession = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        employeeSession = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        Long categoryId = createCategory("Mice");
        JsonNode mouse = createProduct(categoryId, "Smallwolf Mouse", "25.00");
        mouseProductId = mouse.get("id").asLong();
        mouseVariantId = mouse.get("variants").get(0).get("id").asLong();

        JsonNode keyboard = createProduct(categoryId, "Compact Keyboard", "45.00");
        keyboardProductId = keyboard.get("id").asLong();
        keyboardVariantId = keyboard.get("variants").get(0).get("id").asLong();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from product_links").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    // AC1: admin adds product-level and variant-level links across all three platforms.
    @Test
    void adminAddsProductAndVariantLinksAndListsThem() {
        String taobaoUrl = "https://item.taobao.com/item.htm?id=741234567890&spm=a1z10.1";
        MvcTestResult createdTaobao =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "taobao",
                                  "url": "%s",
                                  "note": "Main store"
                                }
                                """
                                        .formatted(taobaoUrl))
                        .exchange();

        assertThat(createdTaobao)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "productId": %d,
                          "variantId": null,
                          "platform": "taobao",
                          "url": "%s",
                          "isCurrent": true,
                          "note": "Main store",
                          "createdBy": %d
                        }
                        """
                                .formatted(mouseProductId, taobaoUrl, adminId));

        String aliUrl = "https://detail.1688.com/offer/678901234567.html";
        MvcTestResult createdVariantLink =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "alibaba_1688",
                                  "url": "%s",
                                  "variantId": %d
                                }
                                """
                                        .formatted(aliUrl, mouseVariantId))
                        .exchange();

        assertThat(createdVariantLink)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "productId": %d,
                          "variantId": %d,
                          "platform": "alibaba_1688",
                          "url": "%s",
                          "isCurrent": true,
                          "note": null,
                          "createdBy": %d
                        }
                        """
                                .formatted(mouseProductId, mouseVariantId, aliUrl, adminId));

        assertThat(
                        mvc.get()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items.length()")
                .isEqualTo(2);
    }

    // AC3: a variant belonging to another product is refused with 400.
    @Test
    void variantFromAnotherProductIsRefusedWith400() {
        MvcTestResult answer =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "url": "https://mobile.yangkeduo.com/goods.html?goods_id=123456",
                                  "variantId": %d
                                }
                                """
                                        .formatted(keyboardVariantId))
                        .exchange();

        assertThat(answer)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VARIANT_NOT_IN_PRODUCT");
    }

    // AC4: links are admin-only (403 for employee) and never appear on product responses.
    @Test
    void employeeGets403OnLinkEndpointsAndProductResponseHasNoLinks() throws Exception {
        mvc.post()
                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                .cookie(adminSession)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                        """
                        {
                          "platform": "pinduoduo",
                          "url": "https://mobile.yangkeduo.com/goods.html?goods_id=999"
                        }
                        """)
                .exchange();

        assertThat(
                        mvc.get()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(employeeSession))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "platform": "taobao",
                                          "url": "https://item.taobao.com/item.htm?id=111"
                                        }
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        MvcTestResult productResponse =
                mvc.get()
                        .uri("/api/v1/staff/products/{id}", mouseProductId)
                        .cookie(employeeSession)
                        .exchange();
        assertThat(productResponse).hasStatusOk();
        assertThat(productResponse.getResponse().getContentAsString())
                .doesNotContain("yangkeduo")
                .doesNotContain("productLinks")
                .doesNotContain("\"links\"");
    }

    // AC5: a 1,000-char URL (with ?id=) is kept intact; 1,001 chars is refused with 400.
    @Test
    void urlUpTo1000CharactersIsSavedIntactAndLongerUrlIsRefused() {
        String prefix = "https://item.taobao.com/item.htm?id=741234567890&extra=";
        String exact1000 = prefix + "a".repeat(1000 - prefix.length());
        assertThat(exact1000).hasSize(1000);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"platform": "taobao", "url": "%s"}
                                        """
                                                .formatted(exact1000)))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.url")
                .isEqualTo(exact1000);

        String tooLong1001 = exact1000 + "b";
        assertThat(tooLong1001).hasSize(1001);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"platform": "taobao", "url": "%s"}
                                        """
                                                .formatted(tooLong1001)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.code").isEqualTo("VALIDATION_FAILED");
                    assertThat(json).extractingPath("$.errors[0].field").isEqualTo("url");
                    assertThat(json)
                            .extractingPath("$.errors[0].message")
                            .asString()
                            .contains("1000");
                });
    }

    @Test
    void unknownProductReturns404AndUnauthenticatedReturns401() {
        assertThat(
                        mvc.get()
                                .uri("/api/v1/staff/products/{productId}/links", 999_999L)
                                .cookie(adminSession))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        assertThat(mvc.get().uri("/api/v1/staff/products/{productId}/links", mouseProductId))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    // AC2: marking a link not current keeps it in link history (current links listed first).
    @Test
    void markingLinkNotCurrentKeepsItInHistoryAndOrdersCurrentFirst() throws Exception {
        MvcTestResult oldCreated =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "url": "https://mobile.yangkeduo.com/goods.html?goods_id=1001"
                                }
                                """)
                        .exchange();
        assertThat(oldCreated).hasStatus(HttpStatus.CREATED);
        Long oldLinkId =
                jsonMapper
                        .readTree(oldCreated.getResponse().getContentAsString())
                        .get("id")
                        .asLong();

        MvcTestResult newCreated =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "alibaba_1688",
                                  "url": "https://detail.1688.com/offer/2002.html"
                                }
                                """)
                        .exchange();
        assertThat(newCreated).hasStatus(HttpStatus.CREATED);
        Long newLinkId =
                jsonMapper
                        .readTree(newCreated.getResponse().getContentAsString())
                        .get("id")
                        .asLong();

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        oldLinkId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"id": %d, "productId": %d, "isCurrent": false}
                        """
                                .formatted(oldLinkId, mouseProductId));

        // Idempotent when called a second time on an already not-current link.
        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        oldLinkId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isCurrent")
                .isEqualTo(false);

        // Both links remain in history, with the current link listed before the historical one.
        MvcTestResult listResult =
                mvc.get()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(adminSession)
                        .exchange();
        assertThat(listResult).hasStatusOk();
        JsonNode items =
                jsonMapper.readTree(listResult.getResponse().getContentAsString()).get("items");
        assertThat(items).hasSize(2);
        assertThat(items.get(0).get("id").asLong()).isEqualTo(newLinkId);
        assertThat(items.get(0).get("isCurrent").asBoolean()).isTrue();
        assertThat(items.get(1).get("id").asLong()).isEqualTo(oldLinkId);
        assertThat(items.get(1).get("isCurrent").asBoolean()).isFalse();

        // Wrong product id returns 404, and employees get 403.
        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        keyboardProductId,
                                        oldLinkId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        newLinkId)
                                .cookie(employeeSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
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

    private JsonNode createProduct(Long categoryId, String name, String price) throws Exception {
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
                                  "price": "%s"
                                }
                                """
                                        .formatted(name, categoryId, price))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString());
    }
}
