package com.solidtech.api.settings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.staff.StaffRole;
import com.solidtech.api.staff.StaffService;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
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

/**
 * SET-3 (#91): admin delivery methods — seeded methods (no JNT), editing zone, default fee/cost,
 * courier payer, pay-on-delivery flag, transit rule (days + same-day cutoff), and role checks.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class DeliveryMethodApiTest {

    private static final String METHODS = "/api/v1/staff/delivery-methods";
    private static final String SESSION = "/api/v1/staff/session";
    private static final String SESSION_COOKIE = "SESSION";
    // Test-only password for throwaway accounts in a throwaway database.
    private static final String INITIAL_PASSWORD = "Shelf-Lamp-41!";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired StaffService staffService;
    @Autowired DeliveryMethodService deliveryMethodService;

    private List<DeliveryMethodService.DeliveryMethodView> methodsBefore;

    @BeforeEach
    void setUp() {
        methodsBefore = deliveryMethodService.listAll();
        var admin =
                staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);
        jdbc.sql("update staff set must_change_password = false where id = :id")
                .param("id", admin.id())
                .update();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
        for (var method : methodsBefore) {
            deliveryMethodService.update(
                    method.id(),
                    method.name(),
                    method.zone(),
                    method.defaultFee().toPlainString(),
                    method.defaultCost().toPlainString(),
                    method.costPaidBy(),
                    method.allowsPayOnDelivery(),
                    method.transitDays(),
                    method.sameDayCutoff(),
                    method.isActive());
        }
    }

    @Test
    void unauthenticatedRequestsGet401() {
        assertThat(mvc.get().uri(METHODS))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");

        Long firstId = methodsBefore.getFirst().id();
        assertThat(
                        mvc.put()
                                .uri(METHODS + "/{id}", firstId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        validBody(
                                                "HOU",
                                                "phnom_penh",
                                                "1.50",
                                                "1.50",
                                                "shop",
                                                false,
                                                1,
                                                "12:00",
                                                true)))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeIsRefusedOnEveryDeliveryMethodEndpoint() {
        assertThat(mvc.get().uri(METHODS))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        Long firstId = methodsBefore.getFirst().id();
        assertThat(
                        mvc.put()
                                .uri(METHODS + "/{id}", firstId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        validBody(
                                                "HOU",
                                                "phnom_penh",
                                                "1.50",
                                                "1.50",
                                                "shop",
                                                false,
                                                1,
                                                "12:00",
                                                true)))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    @Test
    void adminReadsAllFiveSeededMethodsWithNoJnt() {
        var session = signInAsAdmin();
        var response = mvc.get().uri(METHODS).cookie(session).exchange();

        assertThat(response)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[*].code")
                .asArray()
                .containsExactly("PICKUP", "HOU", "VET", "GRAB_CUSTOMER", "GRAB_SHOP");

        assertThat(response)
                .bodyJson()
                .extractingPath("$[?(@.code == 'HOU')].sameDayCutoff")
                .asArray()
                .containsExactly("12:00");
        assertThat(response)
                .bodyJson()
                .extractingPath("$[?(@.code == 'HOU')].transitDays")
                .asArray()
                .containsExactly(1);
        assertThat(response)
                .bodyJson()
                .extractingPath("$[?(@.code == 'PICKUP')].transitDays")
                .asArray()
                .containsExactly((Object) null);
        assertThat(response)
                .bodyJson()
                .extractingPath("$[?(@.code == 'GRAB_CUSTOMER')].allowsPayOnDelivery")
                .asArray()
                .containsExactly(true);
        assertThat(response)
                .bodyJson()
                .extractingPath("$[?(@.code == 'GRAB_SHOP')].allowsPayOnDelivery")
                .asArray()
                .containsExactly(true);
        assertThat(response)
                .bodyJson()
                .extractingPath("$[?(@.code == 'VET')].allowsPayOnDelivery")
                .asArray()
                .containsExactly(false);
    }

    @Test
    void adminUpdatesMethodZoneFeesCostPayerPayOnDeliveryAndTransitRule() {
        var session = signInAsAdmin();
        Long houId = findIdByCode("HOU");

        var updated =
                mvc.put()
                        .uri(METHODS + "/{id}", houId)
                        .cookie(session)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                validBody(
                                        "HOU Express",
                                        "province",
                                        "2.5",
                                        "1.75",
                                        "customer",
                                        true,
                                        2,
                                        "14:30",
                                        false))
                        .exchange();

        assertThat(updated)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "code": "HOU",
                          "name": "HOU Express",
                          "zone": "province",
                          "defaultFee": "2.50",
                          "defaultCost": "1.75",
                          "costPaidBy": "customer",
                          "allowsPayOnDelivery": true,
                          "transitDays": 2,
                          "sameDayCutoff": "14:30",
                          "isActive": false
                        }
                        """
                                .formatted(houId));

        // Clearing transitDays and sameDayCutoff sets both to null.
        var cleared =
                mvc.put()
                        .uri(METHODS + "/{id}", houId)
                        .cookie(session)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                validBody(
                                        "HOU",
                                        "phnom_penh",
                                        "0",
                                        "0",
                                        "shop",
                                        false,
                                        null,
                                        null,
                                        true))
                        .exchange();

        assertThat(cleared).hasStatusOk();
        assertThat(cleared).bodyJson().extractingPath("$.defaultFee").isEqualTo("0.00");
        assertThat(cleared).bodyJson().extractingPath("$.defaultCost").isEqualTo("0.00");
        assertThat(cleared).bodyJson().extractingPath("$.transitDays").isNull();
        assertThat(cleared).bodyJson().extractingPath("$.sameDayCutoff").isNull();

        var persisted =
                deliveryMethodService.listAll().stream()
                        .filter(m -> m.id().equals(houId))
                        .findFirst()
                        .orElseThrow();
        assertThat(persisted.defaultFee()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(persisted.transitDays()).isNull();
    }

    @Test
    void invalidUpdatesReturn400AndUnknownIdReturns404() {
        var session = signInAsAdmin();
        Long houId = findIdByCode("HOU");

        // Cutoff without transitDays is rejected with 400 INVALID_DELIVERY_METHOD.
        assertThat(
                        mvc.put()
                                .uri(METHODS + "/{id}", houId)
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        validBody(
                                                "HOU",
                                                "phnom_penh",
                                                "1.50",
                                                "1.50",
                                                "shop",
                                                false,
                                                null,
                                                "12:00",
                                                true)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_DELIVERY_METHOD");

        // Cutoff with transitDays = 0 is also rejected.
        assertThat(
                        mvc.put()
                                .uri(METHODS + "/{id}", houId)
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        validBody(
                                                "HOU",
                                                "phnom_penh",
                                                "1.50",
                                                "1.50",
                                                "shop",
                                                false,
                                                0,
                                                "12:00",
                                                true)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_DELIVERY_METHOD");

        // Invalid cutoff format fails validation.
        assertThat(
                        mvc.put()
                                .uri(METHODS + "/{id}", houId)
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        validBody(
                                                "HOU",
                                                "phnom_penh",
                                                "1.50",
                                                "1.50",
                                                "shop",
                                                false,
                                                1,
                                                "25:00",
                                                true)))
                .hasStatus(HttpStatus.BAD_REQUEST);

        // Unknown id returns 404 DELIVERY_METHOD_NOT_FOUND.
        assertThat(
                        mvc.put()
                                .uri(METHODS + "/{id}", 999_999L)
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        validBody(
                                                "HOU",
                                                "phnom_penh",
                                                "1.50",
                                                "1.50",
                                                "shop",
                                                false,
                                                1,
                                                "12:00",
                                                true)))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("DELIVERY_METHOD_NOT_FOUND");
    }

    private Long findIdByCode(String code) {
        return methodsBefore.stream()
                .filter(m -> m.code().equals(code))
                .findFirst()
                .orElseThrow()
                .id();
    }

    private static String validBody(
            String name,
            String zone,
            String defaultFee,
            String defaultCost,
            String costPaidBy,
            boolean allowsPayOnDelivery,
            Integer transitDays,
            String sameDayCutoff,
            boolean isActive) {
        String daysJson = transitDays == null ? "null" : transitDays.toString();
        String cutoffJson = sameDayCutoff == null ? "null" : "\"" + sameDayCutoff + "\"";
        return """
        {
          "name": "%s",
          "zone": "%s",
          "defaultFee": "%s",
          "defaultCost": "%s",
          "costPaidBy": "%s",
          "allowsPayOnDelivery": %s,
          "transitDays": %s,
          "sameDayCutoff": %s,
          "isActive": %s
        }
        """
                .formatted(
                        name,
                        zone,
                        defaultFee,
                        defaultCost,
                        costPaidBy,
                        allowsPayOnDelivery,
                        daysJson,
                        cutoffJson,
                        isActive);
    }

    private Cookie signInAsAdmin() {
        var login =
                mvc.post()
                        .uri(SESSION)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"username":"chanthy","password":"%s"}
                                """
                                        .formatted(INITIAL_PASSWORD))
                        .exchange();
        assertThat(login).hasStatusOk();
        Cookie cookie = login.getResponse().getCookie(SESSION_COOKIE);
        assertThat(cookie).isNotNull();
        return cookie;
    }
}
