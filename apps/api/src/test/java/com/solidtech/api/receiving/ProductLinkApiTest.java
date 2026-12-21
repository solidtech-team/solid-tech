package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.ArrayList;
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
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    // AC1: admin adds product-level and variant-level links across all three platforms.
    @Test
    void adminAddsProductAndVariantLinksAndListsThem() throws Exception {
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
                                  "url": "%s"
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
                          "createdBy": %d,
                          "createdByName": "Chanthy Admin",
                          "replacedAt": null,
                          "replacedBy": null,
                          "replacedByName": null,
                          "replacedReason": null
                        }
                        """
                                .formatted(mouseProductId, taobaoUrl, adminId));
        assertThat(createdTaobao.getResponse().getContentAsString()).doesNotContain("\"note\"");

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
                          "createdBy": %d,
                          "createdByName": "Chanthy Admin"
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

    // AC4: links are admin-only (403 on all four endpoints) and never appear on product responses.
    @Test
    void employeeGets403OnLinkEndpointsAndProductResponseHasNoLinks() throws Exception {
        Long linkId =
                createLink(
                        mouseProductId,
                        "pinduoduo",
                        "https://mobile.yangkeduo.com/goods.html?goods_id=999");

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

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "blocked"}
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/make-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(employeeSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        MvcTestResult productListResponse =
                mvc.get().uri("/api/v1/staff/products").cookie(employeeSession).exchange();
        assertThat(productListResponse).hasStatusOk();
        assertThat(productListResponse.getResponse().getContentAsString())
                .doesNotContain("yangkeduo")
                .doesNotContain("productLinks")
                .doesNotContain("\"links\"");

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

    // Item 1: product_links_replaced_check refuses inconsistent current / replaced columns.
    @Test
    void replacedColumnsConstraintIsEnforcedByDatabase() {
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into product_links (
                                          product_id, platform, url, is_current, replaced_reason, created_by
                                        )
                                        values (:productId, 'taobao', 'https://item.taobao.com/item.htm?id=1', true, 'out of stock', :createdBy)
                                        """)
                                .param("productId", mouseProductId)
                                .param("createdBy", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into product_links (
                                          product_id, platform, url, is_current, created_by
                                        )
                                        values (:productId, 'taobao', 'https://item.taobao.com/item.htm?id=2', false, :createdBy)
                                        """)
                                .param("productId", mouseProductId)
                                .param("createdBy", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        jdbc.sql(
                        """
                        insert into product_links (
                          product_id, platform, url, is_current, replaced_at, replaced_by, replaced_reason, created_by
                        )
                        values (:productId, 'taobao', 'https://item.taobao.com/item.htm?id=3', false, :replacedAt, :replacedBy, 'out of stock', :createdBy)
                        """)
                .param("productId", mouseProductId)
                .param("replacedAt", java.sql.Timestamp.from(Instant.now()))
                .param("replacedBy", adminId)
                .param("createdBy", adminId)
                .update();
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
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "out of stock"}
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"id": %d, "productId": %d, "isCurrent": false}
                        """
                                .formatted(oldLinkId, mouseProductId));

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
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "wrong product"}
                                        """))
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
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "not allowed"}
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    // Item 2: reason is required (1..200 chars trimmed), saved with date/staff, and idempotent.
    @Test
    void markingLinkNotCurrentSavesTrimmedReasonAndRefusesInvalidReasons() throws Exception {
        insertStaff("Second Admin", "admin2", ADMIN_PASSWORD, "admin");
        Cookie secondAdminSession = sessionCookie(signIn("admin2", ADMIN_PASSWORD));

        Long linkId =
                createLink(mouseProductId, "taobao", "https://item.taobao.com/item.htm?id=5001");
        Long link200Id =
                createLink(
                        mouseProductId,
                        "pinduoduo",
                        "https://mobile.yangkeduo.com/goods.html?goods_id=5002");

        for (String body :
                new String[] {
                    "{}",
                    """
                    {"reason": "   "}
                    """,
                    """
                    {"reason": "%s"}
                    """
                            .formatted("r".repeat(201))
                }) {
            assertThat(
                            mvc.post()
                                    .uri(
                                            "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                            mouseProductId,
                                            linkId)
                                    .cookie(adminSession)
                                    .with(csrf())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(body))
                    .hasStatus(HttpStatus.BAD_REQUEST)
                    .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                    .bodyJson()
                    .satisfies(json -> {
                        assertThat(json).extractingPath("$.code").isEqualTo("VALIDATION_FAILED");
                        assertThat(json).extractingPath("$.errors[0].field").isEqualTo("reason");
                    });
        }

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "  out of stock  "}
                                        """))
                .hasStatusOk();

        String savedReason =
                jdbc.sql("select replaced_reason from product_links where id = :id")
                        .param("id", linkId)
                        .query(String.class)
                        .single();
        Long savedBy =
                jdbc.sql("select replaced_by from product_links where id = :id")
                        .param("id", linkId)
                        .query(Long.class)
                        .single();
        Instant savedAt =
                jdbc.sql("select replaced_at from product_links where id = :id")
                        .param("id", linkId)
                        .query(Instant.class)
                        .single();
        assertThat(savedReason).isEqualTo("out of stock");
        assertThat(savedBy).isEqualTo(adminId);
        assertThat(savedAt).isNotNull();

        // Second mark by another admin answers 200 and keeps the original date, person and reason.
        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(secondAdminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "different reason"}
                                        """))
                .hasStatusOk();

        assertThat(
                        jdbc.sql("select replaced_reason from product_links where id = :id")
                                .param("id", linkId)
                                .query(String.class)
                                .single())
                .isEqualTo("out of stock");
        assertThat(
                        jdbc.sql("select replaced_by from product_links where id = :id")
                                .param("id", linkId)
                                .query(Long.class)
                                .single())
                .isEqualTo(adminId);
        assertThat(
                        jdbc.sql("select replaced_at from product_links where id = :id")
                                .param("id", linkId)
                                .query(Instant.class)
                                .single())
                .isEqualTo(savedAt);

        String reason200 = "x".repeat(200);
        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        link200Id)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "%s"}
                                        """
                                                .formatted(reason200)))
                .hasStatusOk();
        assertThat(
                        jdbc.sql("select replaced_reason from product_links where id = :id")
                                .param("id", link200Id)
                                .query(String.class)
                                .single())
                .isEqualTo(reason200);
    }

    // Item 3: Make current again clears replaced_at, replaced_by and replaced_reason.
    @Test
    void makingLinkCurrentAgainClearsReplacedFields() throws Exception {
        Long linkId =
                createLink(mouseProductId, "taobao", "https://item.taobao.com/item.htm?id=6001");

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "temporary stockout"}
                                        """))
                .hasStatusOk();

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/make-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"id": %d, "productId": %d, "isCurrent": true}
                        """
                                .formatted(linkId, mouseProductId));

        Integer nonNullReplaced =
                jdbc.sql(
                                """
                                select count(*) from product_links
                                where id = :id and (replaced_at is not null or replaced_by is not null or replaced_reason is not null)
                                """)
                        .param("id", linkId)
                        .query(Integer.class)
                        .single();
        assertThat(nonNullReplaced).isZero();

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/make-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isCurrent")
                .isEqualTo(true);

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/make-current",
                                        keyboardProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/make-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(employeeSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    // Item 4: duplicate URL on the same product returns 409 (current vs not current) and races save
    // once.
    @Test
    void duplicateLinkOnSameProductIsRefusedWith409AndConcurrentAddsSaveOnlyOne() throws Exception {
        String url = "https://item.taobao.com/item.htm?id=8001";
        Long linkId = createLink(mouseProductId, "taobao", url);

        // Same URL on the same product with another platform and variant is refused as current
        // duplicate.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"platform": "pinduoduo", "url": "%s", "variantId": %d}
                                        """
                                                .formatted(url, mouseVariantId)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_LINK_EXISTS");

        // Different URL on same product and same URL on another product both succeed.
        createLink(mouseProductId, "taobao", "https://item.taobao.com/item.htm?id=8002");
        createLink(keyboardProductId, "taobao", url);

        // Once marked not current, adding the same URL again answers
        // PRODUCT_LINK_EXISTS_NOT_CURRENT.
        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "out of stock"}
                                        """))
                .hasStatusOk();

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"platform": "alibaba_1688", "url": "%s"}
                                        """
                                                .formatted(url)))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PRODUCT_LINK_EXISTS_NOT_CURRENT");

        // Race: two admins adding the same URL at the same moment get one 201, one 409, and one
        // row.
        String raceUrl = "https://detail.1688.com/offer/race9999.html";
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> futures = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 2; i++) {
                futures.add(
                        pool.submit(() -> {
                            ready.countDown();
                            assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                            return mvc.post()
                                    .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                    .cookie(adminSession)
                                    .with(csrf())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            """
                                            {"platform": "alibaba_1688", "url": "%s"}
                                            """
                                                    .formatted(raceUrl))
                                    .exchange()
                                    .getResponse()
                                    .getStatus();
                        }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> future : futures) {
                statuses.add(future.get(30, TimeUnit.SECONDS));
            }
            assertThat(statuses)
                    .containsExactlyInAnyOrder(
                            HttpStatus.CREATED.value(), HttpStatus.CONFLICT.value());
        }

        Integer raceCount =
                jdbc.sql(
                                "select count(*) from product_links where product_id = :pid and url = :url")
                        .param("pid", mouseProductId)
                        .param("url", raceUrl)
                        .query(Integer.class)
                        .single();
        assertThat(raceCount).isEqualTo(1);
    }

    // Item 5: list returns createdByName and replacedByName, including for deactivated staff.
    @Test
    void listReturnsStaffNamesAndReplacedDetailsEvenAfterDeactivation() throws Exception {
        Long formerAdminId = insertStaff("Dara Former", "daraadmin", ADMIN_PASSWORD, "admin");
        Cookie formerAdminSession = sessionCookie(signIn("daraadmin", ADMIN_PASSWORD));

        MvcTestResult created =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                        .cookie(formerAdminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"platform": "taobao", "url": "https://item.taobao.com/item.htm?id=9001"}
                                """)
                        .exchange();
        assertThat(created).hasStatus(HttpStatus.CREATED);
        Long linkId =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        assertThat(
                        mvc.post()
                                .uri(
                                        "/api/v1/staff/products/{productId}/links/{linkId}/mark-not-current",
                                        mouseProductId,
                                        linkId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"reason": "price went up"}
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "isCurrent": false,
                          "createdBy": %d,
                          "createdByName": "Dara Former",
                          "replacedBy": %d,
                          "replacedByName": "Chanthy Admin",
                          "replacedReason": "price went up"
                        }
                        """
                                .formatted(linkId, formerAdminId, adminId));

        // Deactivate the creator and verify the list still resolves their name.
        jdbc.sql("update staff set is_active = false where id = :id")
                .param("id", formerAdminId)
                .update();

        assertThat(
                        mvc.get()
                                .uri("/api/v1/staff/products/{productId}/links", mouseProductId)
                                .cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "id": %d,
                              "isCurrent": false,
                              "createdBy": %d,
                              "createdByName": "Dara Former",
                              "replacedBy": %d,
                              "replacedByName": "Chanthy Admin",
                              "replacedReason": "price went up"
                            }
                          ]
                        }
                        """
                                .formatted(linkId, formerAdminId, adminId));
    }

    private Long createLink(Long productId, String platform, String url) throws Exception {
        MvcTestResult created =
                mvc.post()
                        .uri("/api/v1/staff/products/{productId}/links", productId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"platform": "%s", "url": "%s"}
                                """
                                        .formatted(platform, url))
                        .exchange();
        assertThat(created).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();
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
                                  "options": [{ "name": "Color", "values": ["Black"] }],
                                  "variants": [
                                    {
                                      "optionValues": [{ "optionName": "Color", "value": "Black" }],
                                      "price": "%s"
                                    }
                                  ]
                                }
                                """
                                        .formatted(name, categoryId, price))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString());
    }
}
