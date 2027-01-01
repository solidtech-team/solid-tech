package com.solidtech.api.settings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.staff.StaffRole;
import com.solidtech.api.staff.StaffService;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalTime;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * SET-2 (#90): admin store settings — list all 8 defaults, update individual settings with
 * validation, and record who changed each setting and when.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class SettingsApiTest {

    private static final String SETTINGS = "/api/v1/staff/settings";
    private static final String SESSION = "/api/v1/staff/session";
    private static final String SESSION_COOKIE = "SESSION";
    // Test-only password for throwaway accounts in a throwaway database.
    private static final String INITIAL_PASSWORD = "Shelf-Lamp-41!";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired StaffService staffService;
    @Autowired SettingsService settingsService;
    @Autowired PlatformTransactionManager transactionManager;

    private StaffService.StaffView admin;
    private Map<String, String> valuesBefore;

    @BeforeEach
    void setUp() {
        // Put back after each test, so every test starts from what the migration added.
        valuesBefore =
                jdbc.sql("select key, value from settings").query().listOfRows().stream()
                        .collect(
                                Collectors.toMap(
                                        row -> (String) row.get("key"),
                                        row -> (String) row.get("value")));
        admin = staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);
        // Let the test sign in directly without forcing the first password change.
        jdbc.sql("update staff set must_change_password = false where id = :id")
                .param("id", admin.id())
                .update();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("update settings set updated_by = null").update();
        jdbc.sql("delete from staff").update();
        valuesBefore.forEach((key, value) ->
                jdbc.sql("update settings set value = :value where key = :key")
                        .param("value", value)
                        .param("key", key)
                        .update());
    }

    @Test
    void unauthenticatedRequestsGet401() {
        assertThat(mvc.get().uri(SETTINGS))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");

        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/exchange_rate")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\"4200\"}"))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeIsRefusedOnEverySettingsEndpoint() {
        assertThat(mvc.get().uri(SETTINGS))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/exchange_rate")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\"4200\"}"))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    @Test
    void adminReadsAllEightSeededSettings() {
        var session = signInAsAdmin();
        var response = mvc.get().uri(SETTINGS).cookie(session).exchange();
        assertThat(response).hasStatusOk().bodyJson().extractingPath("$.length()").isEqualTo(8);

        Map<String, String> expected =
                Map.of(
                        "exchange_rate", "4100",
                        "reservation_minutes", "30",
                        "acknowledged_hold_until", "19:30",
                        "business_day_cutoff", "19:30",
                        "courier_return_days", "7",
                        "change_of_mind_days", "3",
                        "exchange_fee", "2.00",
                        "low_stock_threshold", "3");
        expected.forEach((key, value) ->
                assertThat(response)
                        .bodyJson()
                        .extractingPath("$[?(@.key == '" + key + "')].value")
                        .asArray()
                        .containsExactly(value));
    }

    @Test
    void aMissingSettingFailsInsteadOfUsingADefault() {
        // Roll back only the delete inside this test; @Transactional on the test method would also
        // roll back cleanUp()'s delete from staff while StaffService.create commits in
        // REQUIRES_NEW.
        new TransactionTemplate(transactionManager)
                .executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    jdbc.sql("delete from settings where key = 'exchange_rate'").update();

                    assertThatIllegalStateException()
                            .isThrownBy(() -> settingsService.getInt(SettingKey.exchange_rate))
                            .withMessageContaining("exchange_rate");
                });
    }

    @Test
    void adminUpdatesSettingAndRecordsWhoAndWhen() {
        var session = signInAsAdmin();
        jdbc.sql(
                        """
                        update settings set updated_at = timestamp '2026-01-01 00:00:00'
                        where key = 'exchange_fee'
                        """)
                .update();

        var updated =
                mvc.put()
                        .uri(SETTINGS + "/exchange_fee")
                        .cookie(session)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"value\":\"2.5\"}")
                        .exchange();

        assertThat(updated).hasStatusOk();
        assertThat(updated).bodyJson().extractingPath("$.key").isEqualTo("exchange_fee");
        assertThat(updated).bodyJson().extractingPath("$.value").isEqualTo("2.50");
        assertThat(updated)
                .bodyJson()
                .extractingPath("$.updatedBy")
                .isEqualTo(admin.id().intValue());
        assertThat(updated).bodyJson().extractingPath("$.updatedByName").isEqualTo("Chanthy Admin");
        assertThat(updated)
                .bodyJson()
                .extractingPath("$.updatedAt")
                .asString()
                .satisfies(at -> assertThat(Instant.parse(at)).isAfter("2026-06-01T00:00:00Z"));

        assertThat(settingsService.getMoney(SettingKey.exchange_fee))
                .isEqualByComparingTo(new BigDecimal("2.50"));

        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/business_day_cutoff")
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\"20:00\"}"))
                .hasStatusOk();
        assertThat(settingsService.getTime(SettingKey.business_day_cutoff))
                .isEqualTo(LocalTime.of(20, 0));

        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/low_stock_threshold")
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\"0\"}"))
                .hasStatusOk();
        assertThat(settingsService.getInt(SettingKey.low_stock_threshold)).isZero();
    }

    @Test
    void invalidValuesReturn400InvalidSettingValue() {
        var session = signInAsAdmin();

        assertInvalid(session, "exchange_rate", "3499");
        assertInvalid(session, "exchange_rate", "4501");
        assertInvalid(session, "exchange_rate", "4100.5");
        assertInvalid(session, "exchange_rate", "   ");
        assertInvalid(session, "reservation_minutes", "0");
        assertInvalid(session, "acknowledged_hold_until", "25:00");
        assertInvalid(session, "business_day_cutoff", "7:30pm");
        assertInvalid(session, "courier_return_days", "-1");
        assertInvalid(session, "change_of_mind_days", "abc");
        assertInvalid(session, "exchange_fee", "1.234");
        assertInvalid(session, "exchange_fee", "100000000.00");
        assertInvalid(session, "low_stock_threshold", "-2");
    }

    @ParameterizedTest
    @ValueSource(strings = {"3500", "4500"})
    void theExchangeRateLimitsAreIncluded(String rate) {
        settingsService.update(SettingKey.exchange_rate, rate, admin.id());

        assertThat(settingsService.getValue(SettingKey.exchange_rate)).isEqualTo(rate);
    }

    @Test
    void normalizesLeadingZerosAndWholeMoneyAmounts() {
        var session = signInAsAdmin();

        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/exchange_rate")
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\" 04200 \"}"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.value")
                .isEqualTo("4200");

        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/exchange_fee")
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\"0\"}"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.value")
                .isEqualTo("0.00");
    }

    private void assertInvalid(Cookie session, String key, String value) {
        assertThat(
                        mvc.put()
                                .uri(SETTINGS + "/" + key)
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"value\":\"%s\"}".formatted(value)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_SETTING_VALUE");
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
