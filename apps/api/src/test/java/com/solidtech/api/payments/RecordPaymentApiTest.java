package com.solidtech.api.payments;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.awaitility.Awaitility.await;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.catalog.CategoryService;
import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.OptionInput;
import com.solidtech.api.catalog.ProductService.VariantInput;
import com.solidtech.api.catalog.ProductService.VariantOptionSelectionInput;
import com.solidtech.api.inventory.ReservationService;
import com.solidtech.api.orders.OrderService;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.assertj.core.api.recursive.comparison.RecursiveComparisonConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** PAY-1 (#76): staff record a payment, and the order's payment status follows. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class RecordPaymentApiTest {

    // Test-only password for throwaway accounts in a throwaway database.
    private static final String PASSWORD = "Shelf-Blue-41";

    private record PaymentRow(
            Long orderId,
            String type,
            String method,
            String currency,
            BigDecimal amount,
            BigDecimal exchangeRate,
            BigDecimal amountUsd,
            Long receivedBy,
            String note) {}

    private record EventRow(
            String eventType,
            Long staffId,
            String method,
            String currency,
            String amount,
            String exchangeRate,
            String amountUsd,
            String statusBefore,
            String statusAfter) {}

    /** Everything a refused payment must leave as it was. */
    private record Saved(
            int payments, int events, String status, String paymentStatus, Long orderStaffId) {}

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired ReservationService reservationService;
    @Autowired OrderService orderService;

    private long employeeId;
    private Cookie employeeSession;
    private Cookie adminSession;
    private long variantId;
    private String exchangeRateBefore;
    private int orderCount;

    @BeforeEach
    void setUp() {
        insertStaff("Chanthy Admin", "chanthy", "admin");
        employeeId = insertStaff("Sophea Chan", "sophea", "employee");
        adminSession = signIn("chanthy");
        employeeSession = signIn("sophea");
        variantId = createVariant();
        exchangeRateBefore =
                jdbc.sql("select value from settings where key = 'exchange_rate'")
                        .query(String.class)
                        .single();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from payments").update();
        jdbc.sql("delete from order_events").update();
        jdbc.sql("delete from stock_reservations").update();
        jdbc.sql("delete from order_items").update();
        jdbc.sql("delete from orders").update();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
        setExchangeRateSetting(exchangeRateBefore);
    }

    @Test
    void anEmployeeRecordsPartOfTheTotalAndTheOrderIsPartlyPaid() {
        long orderId = insertOrder("pending", "15.05");

        assertThat(record(orderId, "cash", "USD", "5", "15.05"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "orderId": %d,
                          "orderStatus": "pending",
                          "paymentStatus": "partially_paid",
                          "total": "15.05",
                          "paid": "5.00",
                          "leftToPay": "10.05",
                          "leftToPayKhr": "41300",
                          "exchangeRate": 4100,
                          "acceptsPayments": true,
                          "items": [
                            {
                              "method": "cash",
                              "currency": "USD",
                              "amount": "5.00",
                              "exchangeRate": 4100,
                              "amountUsd": "5.00",
                              "receivedByName": "Sophea Chan"
                            }
                          ]
                        }
                        """
                                .formatted(orderId));

        assertOnlyPaymentIs(
                new PaymentRow(
                        orderId,
                        "payment",
                        "cash",
                        "USD",
                        new BigDecimal("5.00"),
                        new BigDecimal("4100.00"),
                        new BigDecimal("5.00"),
                        employeeId,
                        null));
        assertThat(jdbc.sql("select paid_at from payments").query(Timestamp.class).single())
                .satisfies(paidAt ->
                        assertThat(paidAt.toInstant())
                                .isCloseTo(Instant.now(), within(1, ChronoUnit.MINUTES)));
        assertThat(events(orderId))
                .containsExactly(
                        new EventRow(
                                "payment_recorded",
                                employeeId,
                                "cash",
                                "USD",
                                "5.00",
                                "4100",
                                "5.00",
                                "unpaid",
                                "partially_paid"));
        assertThat(saved(orderId)).isEqualTo(new Saved(1, 1, "pending", "partially_paid", null));
    }

    @Test
    void rielInCashThenDollarsByAbaPayTheOrder() {
        long orderId = insertOrder("acknowledged", "15.00");

        assertThat(record(orderId, "cash", "KHR", "41000", "15.00"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "paymentStatus": "partially_paid",
                          "paid": "10.00",
                          "leftToPay": "5.00",
                          "acceptsPayments": true
                        }
                        """);
        assertThat(record(orderId, "aba", "USD", "5.00", "5.00"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "paymentStatus": "paid",
                          "paid": "15.00",
                          "leftToPay": "0.00",
                          "leftToPayKhr": "0",
                          "acceptsPayments": false,
                          "items": [
                            {"method": "cash", "currency": "KHR", "amount": "41000", "amountUsd": "10.00"},
                            {"method": "aba", "currency": "USD", "amount": "5.00", "amountUsd": "5.00"}
                          ]
                        }
                        """);

        assertThat(events(orderId))
                .containsExactly(
                        new EventRow(
                                "payment_recorded",
                                employeeId,
                                "cash",
                                "KHR",
                                "41000",
                                "4100",
                                "10.00",
                                "unpaid",
                                "partially_paid"),
                        new EventRow(
                                "payment_recorded",
                                employeeId,
                                "aba",
                                "USD",
                                "5.00",
                                "4100",
                                "5.00",
                                "partially_paid",
                                "paid"));
        assertThat(saved(orderId)).isEqualTo(new Saved(2, 2, "acknowledged", "paid", null));
    }

    @ParameterizedTest
    @CsvSource({
        // The suggested amount, whole riel written with decimals, and less that still is $15.05.
        "61800,    15.07, 0.00, paid",
        "61800.00, 15.07, 0.00, paid",
        "61700,    15.05, 0.00, paid",
        "61500,    15.00, 0.05, partially_paid"
    })
    void rielUpToTheSuggestedAmountAreAcceptedAndRoundedToTheNearestCent(
            String riel, String amountUsd, String leftToPay, String paymentStatus) {
        long orderId = insertOrder("pending", "15.05");

        assertThat(record(orderId, "cash", "KHR", riel, "15.05"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"paid": "%s", "leftToPay": "%s", "paymentStatus": "%s"}
                        """
                                .formatted(amountUsd, leftToPay, paymentStatus));

        assertThat(saved(orderId).paymentStatus()).isEqualTo(paymentStatus);
    }

    @Test
    void oneRielMoreThanTheSuggestedAmountIsRefused() {
        long orderId = insertOrder("pending", "15.05");

        assertRefused(orderId, "KHR", "61801", "15.05", "PAYMENT_ABOVE_LEFT_TO_PAY");
        assertRefused(orderId, "KHR", "61900", "15.05", "PAYMENT_ABOVE_LEFT_TO_PAY");
    }

    @Test
    void dollarsAreAcceptedUpToExactlyWhatIsLeft() {
        long orderId = insertOrder("pending", "15.05");
        assertThat(record(orderId, "cash", "USD", "10.00", "15.05")).hasStatus(HttpStatus.CREATED);

        assertRefused(orderId, "USD", "5.06", "5.05", "PAYMENT_ABOVE_LEFT_TO_PAY");

        assertThat(record(orderId, "cash", "USD", "5.05", "5.05"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.paymentStatus")
                .isEqualTo("paid");
    }

    @Test
    void anOrderThatIsPaidTakesNothingMore() {
        long orderId = insertOrder("confirmed", "15.05");
        assertThat(record(orderId, "aba", "USD", "15.05", "15.05")).hasStatus(HttpStatus.CREATED);

        assertRefused(orderId, "USD", "0.01", "0.00", "PAYMENT_ABOVE_LEFT_TO_PAY");
        assertRefused(orderId, "KHR", "100", "0.00", "PAYMENT_ABOVE_LEFT_TO_PAY");
    }

    @ParameterizedTest
    @ValueSource(strings = {"4050", "4200"})
    void theQuotedRielPayTheOrderAlthoughTheRateSettingChanged(String newRate) {
        long orderId = insertOrder("pending", "15.05");
        setExchangeRateSetting(newRate);

        assertThat(record(orderId, "cash", "KHR", "61800", "15.05"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.paymentStatus")
                .isEqualTo("paid");

        assertOnlyPaymentIs(
                new PaymentRow(
                        orderId,
                        "payment",
                        "cash",
                        "KHR",
                        new BigDecimal("61800"),
                        new BigDecimal("4100"),
                        new BigDecimal("15.07"),
                        employeeId,
                        null));
    }

    @Test
    void rielThatAreNotWholeOrWorthLessThanACentAreRefused() {
        long orderId = insertOrder("pending", "15.05");

        assertRefused(orderId, "KHR", "100.50", "15.05", "PAYMENT_AMOUNT_INVALID");
        assertRefused(orderId, "KHR", "20", "15.05", "PAYMENT_AMOUNT_INVALID");

        // 20.5 riel is half a cent at 4100, so 21 is the first amount worth one.
        assertThat(record(orderId, "cash", "KHR", "21", "15.05"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.paid")
                .isEqualTo("0.01");
    }

    @ParameterizedTest
    @ValueSource(strings = {"pending", "acknowledged", "confirmed"})
    void anOpenOrderTakesAPaymentAndKeepsItsStatus(String status) {
        long orderId = insertOrder(status, "15.05");

        assertThat(record(orderId, "aba", "USD", "15.05", "15.05")).hasStatus(HttpStatus.CREATED);

        assertThat(saved(orderId)).isEqualTo(new Saved(1, 1, status, "paid", null));
    }

    @ParameterizedTest
    @CsvSource({
        "completed, ORDER_NOT_PAYABLE",
        "cancelled, ORDER_NOT_PAYABLE",
        "expired,   ORDER_HOLD_ENDED"
    })
    void anOrderThatIsOverTakesNoPayment(String status, String code) {
        long orderId = insertOrder(status, "15.05");

        assertRefused(orderId, "USD", "15.05", "15.05", code);
    }

    @Test
    void sendingTheSamePaymentTwiceSavesItOnce() {
        long orderId = insertOrder("pending", "15.00");
        assertThat(record(orderId, "aba", "USD", "5.00", "15.00")).hasStatus(HttpStatus.CREATED);

        assertRefused(orderId, "USD", "5.00", "15.00", "PAYMENTS_CHANGED");
    }

    @Test
    void ofTwoStaffSavingTheSameTransferAtOnceOneIsRefused() throws Exception {
        long orderId = insertOrder("pending", "15.00");
        List<MvcTestResult> answers = new ArrayList<>();

        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            List<Future<MvcTestResult>> requests =
                    new TransactionTemplate(transactionManager)
                            .execute(transaction -> {
                                // Both requests are running before either can save.
                                jdbc.sql("select id from orders where id = :id for update")
                                        .param("id", orderId)
                                        .query(Long.class)
                                        .single();
                                List<Future<MvcTestResult>> started =
                                        List.of(employeeSession, adminSession).stream()
                                                .map(session ->
                                                        pool.submit(() ->
                                                                record(
                                                                        session, orderId, "aba",
                                                                        "USD", "5.00", "15.00")))
                                                .toList();
                                assertThat(started)
                                        .allSatisfy(request ->
                                                assertThatThrownBy(() ->
                                                                request.get(1, TimeUnit.SECONDS))
                                                        .isInstanceOf(TimeoutException.class));
                                return started;
                            });
            for (Future<MvcTestResult> request : requests) {
                answers.add(request.get(30, TimeUnit.SECONDS));
            }
        }

        assertThat(answers)
                .filteredOn(answer -> answer.getResponse().getStatus() == 201)
                .hasSize(1);
        assertThat(answers)
                .filteredOn(answer -> answer.getResponse().getStatus() != 201)
                .singleElement()
                .satisfies(
                        answer -> assertProblem(answer, HttpStatus.CONFLICT, "PAYMENTS_CHANGED"));
        assertThat(saved(orderId)).isEqualTo(new Saved(1, 1, "pending", "partially_paid", null));
    }

    @ParameterizedTest
    @CsvSource(
            quoteCharacter = '|',
            value = {
                "|{'currency': 'USD', 'amount': '5.00', 'leftToPaySeen': '15.05'}|, method",
                "|{'method': 'cash', 'amount': '5.00', 'leftToPaySeen': '15.05'}|, currency",
                "|{'method': 'cash', 'currency': 'USD', 'leftToPaySeen': '15.05'}|, amount",
                "|{'method': 'cash', 'currency': 'USD', 'amount': '5.00'}|, leftToPaySeen",
                "|{'method': 'cash', 'currency': 'USD', 'amount': '0', 'leftToPaySeen': '15.05'}|, amount",
                "|{'method': 'cash', 'currency': 'KHR', 'amount': '0.00', 'leftToPaySeen': '15.05'}|, amount",
                "|{'method': 'cash', 'currency': 'USD', 'amount': '-5.00', 'leftToPaySeen': '15.05'}|, amount",
                "|{'method': 'cash', 'currency': 'USD', 'amount': '5.001', 'leftToPaySeen': '15.05'}|, amount",
                "|{'method': 'cash', 'currency': 'USD', 'amount': '5.00', 'leftToPaySeen': '-1'}|, leftToPaySeen"
            })
    void aMissingOrMalformedFieldIsNamedAndNothingIsSaved(String body, String field) {
        long orderId = insertOrder("pending", "15.05");
        Saved before = saved(orderId);

        MvcTestResult answer = send(employeeSession, orderId, body.replace('\'', '"'));

        assertProblem(answer, HttpStatus.BAD_REQUEST, "VALIDATION_FAILED");
        assertThat(answer)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly(field);
        assertThat(saved(orderId)).isEqualTo(before);
    }

    @ParameterizedTest
    @CsvSource({"exchange_credit, USD", "wing, USD", "cash, EUR"})
    void aMethodOrCurrencyStaffCannotRecordIsRefused(String method, String currency) {
        long orderId = insertOrder("pending", "15.05");
        Saved before = saved(orderId);

        assertProblem(
                record(orderId, method, currency, "5.00", "15.05"),
                HttpStatus.BAD_REQUEST,
                "BAD_REQUEST");

        assertThat(saved(orderId)).isEqualTo(before);
    }

    @Test
    void recordingNeedsASessionAndACsrfToken() {
        long orderId = insertOrder("pending", "15.05");
        String body = body("cash", "USD", "5.00", "15.05");
        Saved before = saved(orderId);

        assertProblem(
                mvc.post()
                        .uri(path(orderId))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .exchange(),
                HttpStatus.UNAUTHORIZED,
                "UNAUTHENTICATED");
        assertProblem(
                mvc.post()
                        .uri(path(orderId))
                        .cookie(employeeSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "CSRF_TOKEN_INVALID");

        assertThat(saved(orderId)).isEqualTo(before);
    }

    @Test
    void anUnknownOrderIsNotFound() {
        long orderId = insertOrder("pending", "15.05");

        assertProblem(
                record(orderId + 1000, "cash", "USD", "5.00", "15.05"),
                HttpStatus.NOT_FOUND,
                "NOT_FOUND");
    }

    @Test
    void theServerDecidesTheRateTheValueTheStaffMemberAndTheTime() {
        long orderId = insertOrder("pending", "15.05");

        assertThat(
                        send(
                                employeeSession,
                                orderId,
                                """
                                {
                                  "method": "cash",
                                  "currency": "KHR",
                                  "amount": "41000",
                                  "leftToPaySeen": "15.05",
                                  "exchangeRate": 1000,
                                  "amountUsd": "15.05",
                                  "receivedBy": %d,
                                  "paidAt": "2020-01-01T00:00:00Z"
                                }
                                """
                                        .formatted(employeeId - 1)))
                .hasStatus(HttpStatus.CREATED);

        assertOnlyPaymentIs(
                new PaymentRow(
                        orderId,
                        "payment",
                        "cash",
                        "KHR",
                        new BigDecimal("41000"),
                        new BigDecimal("4100"),
                        new BigDecimal("10.00"),
                        employeeId,
                        null));
        assertThat(jdbc.sql("select paid_at from payments").query(Timestamp.class).single())
                .isAfter(Timestamp.from(Instant.parse("2026-01-01T00:00:00Z")));
    }

    @Test
    void ordersWithAPaymentStayHeldAfterTheirOldEndTimeAndTheOthersExpire() {
        long pending = insertOrder("pending", "15.05");
        long acknowledged = insertOrder("acknowledged", "15.05");
        long unpaid = insertOrder("pending", "15.05");
        setHoldEnd(Instant.now().plusSeconds(5), pending, acknowledged, unpaid);
        assertThat(record(pending, "cash", "USD", "5.00", "15.05")).hasStatus(HttpStatus.CREATED);
        assertThat(record(acknowledged, "aba", "KHR", "4100", "15.05"))
                .hasStatus(HttpStatus.CREATED);

        await().atMost(30, TimeUnit.SECONDS)
                .until(() -> reservationService.orderIdsWithEndedHolds().contains(unpaid));
        expireEndedOrders();

        assertThat(saved(pending)).isEqualTo(new Saved(1, 1, "pending", "partially_paid", null));
        assertThat(saved(acknowledged))
                .isEqualTo(new Saved(1, 1, "acknowledged", "partially_paid", null));
        assertThat(saved(unpaid).status()).isEqualTo("expired");
        assertThat(mvc.get().uri("/api/v1/staff/stock/{id}", variantId).cookie(employeeSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"onHand": 5, "reserved": 2, "available": 3}
                        """);
        assertThat(record(pending, "cash", "USD", "10.05", "10.05"))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.paymentStatus")
                .isEqualTo("paid");
    }

    @Test
    void aPaymentAfterTheHoldEndedIsRefusedUntilTheOrderIsReactivated() {
        long orderId = insertOrder("pending", "15.05");
        setHoldEnd(Instant.now().minusSeconds(1), orderId);

        // The job that marks the order expired hasn't run.
        assertRefused(orderId, "USD", "15.05", "15.05", "ORDER_HOLD_ENDED");

        expireEndedOrders();
        assertRefused(orderId, "USD", "15.05", "15.05", "ORDER_HOLD_ENDED");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/orders/{id}/reactivate", orderId)
                                .cookie(employeeSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(record(orderId, "aba", "USD", "15.05", "15.05")).hasStatus(HttpStatus.CREATED);
    }

    @ParameterizedTest
    @ValueSource(strings = {"pending", "acknowledged"})
    void anOpenOrderThatHoldsNothingTakesNoPayment(String status) {
        long orderId = insertOrder(status, "15.05");
        jdbc.sql("update stock_reservations set status = 'released'").update();

        assertRefused(orderId, "USD", "15.05", "15.05", "ORDER_HOLD_ENDED");
    }

    @Test
    void aRefusedPaymentLeavesTheEndOfTheHoldAsItWas() {
        long orderId = insertOrder("pending", "15.05");
        Instant end = holdEnd(orderId);

        assertRefused(orderId, "USD", "15.06", "15.05", "PAYMENT_ABOVE_LEFT_TO_PAY");

        assertThat(holdEnd(orderId)).isEqualTo(end);
    }

    @Test
    void aPaymentThatWaitsForTheVariantUntilTheHoldHasEndedIsRefused() throws Exception {
        long orderId = insertOrder("pending", "15.05");

        try (ExecutorService pool = Executors.newSingleThreadExecutor()) {
            Future<MvcTestResult> answer =
                    new TransactionTemplate(transactionManager)
                            .execute(transaction -> {
                                jdbc.sql(
                                                "select id from product_variants where id = :id for update")
                                        .param("id", variantId)
                                        .query(Long.class)
                                        .single();
                                Future<MvcTestResult> started =
                                        pool.submit(() ->
                                                record(orderId, "aba", "USD", "15.05", "15.05"));
                                // Only the variant is locked here, so that is what it waits for.
                                assertThatThrownBy(() -> started.get(1, TimeUnit.SECONDS))
                                        .isInstanceOf(TimeoutException.class);
                                // The hold ends now, while the payment waits.
                                setHoldEnd(Instant.now(), orderId);
                                return started;
                            });
            assertProblem(
                    answer.get(30, TimeUnit.SECONDS), HttpStatus.CONFLICT, "ORDER_HOLD_ENDED");
        }

        assertThat(saved(orderId)).isEqualTo(new Saved(0, 0, "pending", "unpaid", null));
    }

    private void assertRefused(
            long orderId, String currency, String amount, String leftToPaySeen, String code) {
        Saved before = saved(orderId);

        assertProblem(
                record(orderId, "aba", currency, amount, leftToPaySeen), HttpStatus.CONFLICT, code);

        assertThat(saved(orderId)).isEqualTo(before);
    }

    private static void assertProblem(MvcTestResult result, HttpStatus status, String code) {
        assertThat(result)
                .hasStatus(status)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo(code);
    }

    private void assertOnlyPaymentIs(PaymentRow expected) {
        assertThat(
                        jdbc.sql(
                                        """
                                        select order_id, type, method, currency, amount, exchange_rate,
                                               amount_usd, received_by, note
                                        from payments
                                        """)
                                .query(PaymentRow.class)
                                .list())
                .usingRecursiveFieldByFieldElementComparator(
                        RecursiveComparisonConfiguration.builder()
                                .withComparatorForType(BigDecimal::compareTo, BigDecimal.class)
                                .build())
                .containsExactly(expected);
    }

    private static String path(long orderId) {
        return "/api/v1/staff/orders/" + orderId + "/payments";
    }

    private static String body(
            String method, String currency, String amount, String leftToPaySeen) {
        return """
        {"method": "%s", "currency": "%s", "amount": "%s", "leftToPaySeen": "%s"}
        """
                .formatted(method, currency, amount, leftToPaySeen);
    }

    private MvcTestResult record(
            long orderId, String method, String currency, String amount, String leftToPaySeen) {
        return record(employeeSession, orderId, method, currency, amount, leftToPaySeen);
    }

    private MvcTestResult record(
            Cookie session,
            long orderId,
            String method,
            String currency,
            String amount,
            String leftToPaySeen) {
        return send(session, orderId, body(method, currency, amount, leftToPaySeen));
    }

    private MvcTestResult send(Cookie session, long orderId, String body) {
        return mvc.post()
                .uri(path(orderId))
                .cookie(session)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
    }

    private Saved saved(long orderId) {
        return jdbc.sql(
                        """
                        select (select count(*) from payments where order_id = o.id) as payments,
                               (select count(*) from order_events where order_id = o.id) as events,
                               o.status, o.payment_status, o.staff_id as order_staff_id
                        from orders o
                        where o.id = :id
                        """)
                .param("id", orderId)
                .query(Saved.class)
                .single();
    }

    private List<EventRow> events(long orderId) {
        return jdbc.sql(
                        """
                        select event_type, staff_id,
                               json_value(details, '$.payment.method') as method,
                               json_value(details, '$.payment.currency') as currency,
                               json_value(details, '$.payment.amount') as amount,
                               json_value(details, '$.payment.exchangeRate') as exchange_rate,
                               json_value(details, '$.payment.amountUsd') as amount_usd,
                               json_value(details, '$.paymentStatus.before') as status_before,
                               json_value(details, '$.paymentStatus.after') as status_after
                        from order_events
                        where order_id = :orderId
                        order by id
                        """)
                .param("orderId", orderId)
                .query(EventRow.class)
                .list();
    }

    /** What the job does every minute; its schedule is off in tests. */
    private void expireEndedOrders() {
        reservationService.orderIdsWithEndedHolds().forEach(orderService::expire);
    }

    private void setHoldEnd(Instant end, Long... orderIds) {
        jdbc.sql("update stock_reservations set expires_at = :end where order_id in (:orderIds)")
                .param("end", Timestamp.from(end))
                .param("orderIds", List.of(orderIds))
                .update();
    }

    private Instant holdEnd(long orderId) {
        return jdbc.sql("select expires_at from stock_reservations where order_id = :orderId")
                .param("orderId", orderId)
                .query(Timestamp.class)
                .single()
                .toInstant();
    }

    private void setExchangeRateSetting(String value) {
        jdbc.sql("update settings set value = :value where key = 'exchange_rate'")
                .param("value", value)
                .update();
    }

    private long insertStaff(String fullName, String username, String role) {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active, must_change_password)
                        values (:fullName, :username, :hash, :role, true, false)
                        """)
                .param("fullName", fullName)
                .param("username", username)
                .param("hash", passwordEncoder.encode(PASSWORD))
                .param("role", role)
                .update();
        return jdbc.sql("select max(id) from staff").query(Long.class).single();
    }

    private Cookie signIn(String username) {
        MvcTestResult answer =
                mvc.post()
                        .uri("/api/v1/staff/session")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"username": "%s", "password": "%s"}
                                """
                                        .formatted(username, PASSWORD))
                        .exchange();
        assertThat(answer).hasStatusOk();
        return answer.getResponse().getCookie("SESSION");
    }

    private long createVariant() {
        long categoryId = categoryService.create("Mice", null).id();
        long id =
                productService
                        .create(
                                "Smallwolf Mouse",
                                categoryId,
                                null,
                                180,
                                null,
                                List.of(new OptionInput("Color", List.of("Black"))),
                                List.of(
                                        new VariantInput(
                                                List.of(
                                                        new VariantOptionSelectionInput(
                                                                "Color", "Black")),
                                                new BigDecimal("15.05"))))
                        .variants()
                        .getFirst()
                        .id();
        jdbc.sql("update product_variants set stock_on_hand = 5").update();
        return id;
    }

    /** An unpaid order at 4100 riel. A pending or acknowledged one holds one unit for an hour. */
    private long insertOrder(String status, String total) {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, total, exchange_rate)
                        values (:orderCode, 'website', :status, :businessDate, :total, 4100)
                        """)
                .param("orderCode", "ST-270102-%04d".formatted(++orderCount))
                .param("status", status)
                .param("businessDate", LocalDate.of(2027, 1, 2))
                .param("total", new BigDecimal(total))
                .update();
        long orderId = jdbc.sql("select max(id) from orders").query(Long.class).single();
        if (status.equals("pending") || status.equals("acknowledged")) {
            insertHeldLine(orderId, total);
        }
        return orderId;
    }

    private void insertHeldLine(long orderId, String price) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Smallwolf Mouse', 'Black', 1, :price, :price, 0)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .param("price", new BigDecimal(price))
                .update();
        jdbc.sql(
                        """
                        insert into stock_reservations
                            (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        select order_id, id, variant_id, quantity, 'active', :expiresAt
                        from order_items
                        where order_id = :orderId
                        """)
                .param("orderId", orderId)
                .param("expiresAt", Timestamp.from(Instant.now().plusSeconds(3600)))
                .update();
    }
}
