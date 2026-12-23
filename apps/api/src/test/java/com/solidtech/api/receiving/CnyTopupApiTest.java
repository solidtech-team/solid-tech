package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * RCV-4 (#126): admin-only USD-to-CNY Alipay top-ups, live CNY balance, weighted average rate, and
 * balance row lock. Runs against both PostgreSQL and Oracle 23ai.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class CnyTopupApiTest {

    private static final String SESSION = "/api/v1/staff/session";
    private static final String TOPUPS = "/api/v1/staff/cny-topups";
    private static final String SESSION_COOKIE = "SESSION";
    // Test-only passwords for throwaway accounts in a throwaway database.
    private static final String ADMIN_PASSWORD = "Shelf-Blue-41";
    private static final String EMPLOYEE_PASSWORD = "Counter-Desk-62";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JsonMapper jsonMapper;
    @Autowired CnyBalanceService balanceService;
    @Autowired PlatformTransactionManager transactionManager;

    private Long adminId;
    private Cookie adminSession;
    private Cookie employeeSession;

    @BeforeEach
    void setUp() {
        adminId = insertStaff("Chanthy Admin", "chanthy", ADMIN_PASSWORD, "admin");
        insertStaff("Sophea Chan", "sophea", EMPLOYEE_PASSWORD, "employee");
        adminSession = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        employeeSession = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from cny_topups").update();
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    @Test
    void emptyListReturnsZeroBalanceAndNullAverageRate() {
        var answer = mvc.get().uri(TOPUPS).cookie(adminSession);

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "balance": {
                            "cnyBalance": "0.00",
                            "usdValue": "0.00",
                            "averageRate": null
                          },
                          "items": []
                        }
                        """);
    }

    @Test
    void adminRecordsTopUpsAndSeesIndividualRateAndWeightedAverageRate() {
        var first =
                mvc.post()
                        .uri(TOPUPS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-20",
                                  "usdAmount": "500.00",
                                  "cnyAmount": "3280.00",
                                  "note": "Alipay top-up via ABA"
                                }
                                """);

        assertThat(first)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "toppedUpOn": "2026-12-20",
                          "usdAmount": "500.00",
                          "cnyAmount": "3280.00",
                          "rate": "6.560000",
                          "note": "Alipay top-up via ABA",
                          "editable": true,
                          "createdBy": %d,
                          "createdByName": "Chanthy Admin"
                        }
                        """
                                .formatted(adminId));

        var second =
                mvc.post()
                        .uri(TOPUPS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-21",
                                  "usdAmount": "300",
                                  "cnyAmount": "2070",
                                  "note": "   "
                                }
                                """);

        assertThat(second)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "toppedUpOn": "2026-12-21",
                          "usdAmount": "300.00",
                          "cnyAmount": "2070.00",
                          "rate": "6.900000",
                          "note": null,
                          "editable": true
                        }
                        """);

        var list = mvc.get().uri(TOPUPS).cookie(adminSession);

        assertThat(list)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "balance": {
                            "cnyBalance": "5350.00",
                            "usdValue": "800.00",
                            "averageRate": "6.687500"
                          },
                          "items": [
                            {
                              "toppedUpOn": "2026-12-21",
                              "usdAmount": "300.00",
                              "cnyAmount": "2070.00",
                              "rate": "6.900000"
                            },
                            {
                              "toppedUpOn": "2026-12-20",
                              "usdAmount": "500.00",
                              "cnyAmount": "3280.00",
                              "rate": "6.560000"
                            }
                          ]
                        }
                        """);
    }

    @Test
    void nonPositiveOrInvalidAmountsAreRefusedWithValidationFailed() {
        var zeroAmounts =
                mvc.post()
                        .uri(TOPUPS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-21",
                                  "usdAmount": "0.00",
                                  "cnyAmount": "0"
                                }
                                """);

        assertThat(zeroAmounts)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.code").isEqualTo("VALIDATION_FAILED");
                    assertThat(json)
                            .extractingPath("$.errors[*].field")
                            .asArray()
                            .containsExactlyInAnyOrder("cnyAmount", "usdAmount");
                });

        var tooManyDecimals =
                mvc.post()
                        .uri(TOPUPS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-21",
                                  "usdAmount": "100.123",
                                  "cnyAmount": "700.00"
                                }
                                """);

        assertThat(tooManyDecimals)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    void employeeIsRefusedAndUnauthenticatedGets401() {
        assertThat(mvc.get().uri(TOPUPS))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");

        assertThat(mvc.get().uri(TOPUPS).cookie(employeeSession))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");

        assertThat(
                        mvc.post()
                                .uri(TOPUPS)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "toppedUpOn": "2026-12-21",
                                          "usdAmount": "500.00",
                                          "cnyAmount": "3280.00"
                                        }
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    @Test
    void databaseChecksRejectNonPositiveAmountsAndSecondLockRow() {
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into cny_topups (topped_up_on, usd_amount, cny_amount, created_by)
                                        values (date '2026-12-21', 0, 100, :createdBy)
                                        """)
                                .param("createdBy", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into cny_topups (topped_up_on, usd_amount, cny_amount, created_by)
                                        values (date '2026-12-21', 100, 0, :createdBy)
                                        """)
                                .param("createdBy", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbc.sql("insert into cny_balance_lock (id) values (2)").update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void balanceLockSerializesConcurrentTransactions() throws Exception {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        CountDownLatch holderLocked = new CountDownLatch(1);
        CountDownLatch releaseHolder = new CountDownLatch(1);
        CountDownLatch waiterStarted = new CountDownLatch(1);
        AtomicBoolean waiterAcquiredBeforeRelease = new AtomicBoolean(false);
        AtomicBoolean holderReleased = new AtomicBoolean(false);

        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<?> holder =
                    pool.submit(() ->
                            tx.executeWithoutResult(status -> {
                                balanceService.lockBalance();
                                holderLocked.countDown();
                                await(releaseHolder);
                                holderReleased.set(true);
                            }));

            assertThat(holderLocked.await(10, TimeUnit.SECONDS)).isTrue();

            Future<?> waiter =
                    pool.submit(() ->
                            tx.executeWithoutResult(status -> {
                                waiterStarted.countDown();
                                balanceService.lockBalance();
                                if (!holderReleased.get()) {
                                    waiterAcquiredBeforeRelease.set(true);
                                }
                            }));

            assertThat(waiterStarted.await(10, TimeUnit.SECONDS)).isTrue();
            // Give the second transaction time to hit the FOR UPDATE lock before releasing.
            Thread.sleep(200);
            assertThat(waiter.isDone()).isFalse();

            releaseHolder.countDown();
            holder.get(10, TimeUnit.SECONDS);
            waiter.get(10, TimeUnit.SECONDS);
        }

        assertThat(waiterAcquiredBeforeRelease.get()).isFalse();
    }

    @Test
    void adminEditsTopupAndRecalculatesRateAndBalance() throws Exception {
        MvcTestResult created =
                mvc.post()
                        .uri(TOPUPS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-20",
                                  "usdAmount": "500.00",
                                  "cnyAmount": "3280.00",
                                  "note": "Initial note"
                                }
                                """)
                        .exchange();
        long id =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        var updated =
                mvc.patch()
                        .uri(TOPUPS + "/{id}", id)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "toppedUpOn": "2026-12-21",
                                  "usdAmount": "400.00",
                                  "cnyAmount": "2760.00",
                                  "note": "Corrected transfer"
                                }
                                """);

        assertThat(updated)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "toppedUpOn": "2026-12-21",
                          "usdAmount": "400.00",
                          "cnyAmount": "2760.00",
                          "rate": "6.900000",
                          "note": "Corrected transfer",
                          "editable": true
                        }
                        """
                                .formatted(id));

        assertThat(mvc.get().uri(TOPUPS).cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "balance": {
                            "cnyBalance": "2760.00",
                            "usdValue": "400.00",
                            "averageRate": "6.900000"
                          }
                        }
                        """);
    }

    @Test
    void editRejectsUnknownIdAndRefusesEmployee() throws Exception {
        assertThat(
                        mvc.patch()
                                .uri(TOPUPS + "/999999")
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "toppedUpOn": "2026-12-21",
                                          "usdAmount": "400.00",
                                          "cnyAmount": "2760.00"
                                        }
                                        """))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        MvcTestResult created =
                mvc.post()
                        .uri(TOPUPS)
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
                                """)
                        .exchange();
        long id =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        assertThat(
                        mvc.patch()
                                .uri(TOPUPS + "/{id}", id)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "toppedUpOn": "2026-12-21",
                                          "usdAmount": "400.00",
                                          "cnyAmount": "2760.00"
                                        }
                                        """))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new AssertionError("Timed out waiting for latch");
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new AssertionError(ex);
        }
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
        return mvc.post()
                .uri(SESSION)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                        """
                        {"username": "%s", "password": "%s"}
                        """
                                .formatted(username, password))
                .exchange();
    }

    private static Cookie sessionCookie(MvcTestResult result) {
        Cookie cookie = result.getResponse().getCookie(SESSION_COOKIE);
        assertThat(cookie).isNotNull();
        return cookie;
    }
}
