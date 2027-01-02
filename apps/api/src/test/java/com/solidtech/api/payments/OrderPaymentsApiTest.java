package com.solidtech.api.payments;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.solidtech.api.TestDatabase;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithAnonymousUser;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** PAY-1 (#76): what an order's payments add up to, and what is left to pay in both currencies. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
@WithMockUser(roles = "EMPLOYEE")
class OrderPaymentsApiTest {

    private static final String ORDER_CODE = "ST-270102-0001";
    private static final Instant TEN = Instant.parse("2027-01-02T03:00:00Z");

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;

    private long staffId;
    private String exchangeRateBefore;

    @BeforeEach
    void setUp() {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active, must_change_password)
                        values ('Sophea Chan', 'sophea', 'unused', 'employee', true, false)
                        """)
                .update();
        staffId = jdbc.sql("select id from staff").query(Long.class).single();
        exchangeRateBefore =
                jdbc.sql("select value from settings where key = 'exchange_rate'")
                        .query(String.class)
                        .single();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from payments").update();
        jdbc.sql("delete from orders").update();
        jdbc.sql("delete from staff").update();
        setExchangeRateSetting(exchangeRateBefore);
    }

    @ParameterizedTest
    @CsvSource({"15.05, 61800, true", "10.00, 41000, true", "0.01, 100, true", "0.00, 0, false"})
    void withoutPaymentsTheWholeTotalIsLeftAndItsRielIsRoundedUpToTheNext100(
            String total, String leftToPayKhr, boolean acceptsPayments) {
        long orderId = insertOrder("pending", "unpaid", total, "4100");

        assertThat(getPayments(orderId))
                .hasStatusOk()
                .bodyJson()
                .isStrictlyEqualTo(
                        """
                        {
                          "orderId": %d,
                          "orderCode": "ST-270102-0001",
                          "orderStatus": "pending",
                          "paymentStatus": "unpaid",
                          "total": "%s",
                          "paid": "0.00",
                          "leftToPay": "%s",
                          "leftToPayKhr": "%s",
                          "exchangeRate": 4100,
                          "acceptsPayments": %s,
                          "items": []
                        }
                        """
                                .formatted(orderId, total, total, leftToPayKhr, acceptsPayments));
    }

    @Test
    void aPartPaymentInRielLeavesTheRest() {
        long orderId = insertOrder("acknowledged", "partially_paid", "15.05", "4100");
        insertPayment(orderId, "cash", "KHR", "61500", "4100", "15.00", staffId, TEN);

        assertAmounts(orderId, "15.00", "0.05", "300");
    }

    @Test
    void rielInCashAndDollarsByAbaPayAnOrderTogether() {
        long orderId = insertOrder("confirmed", "paid", "15.00", "4100");
        long cash = insertPayment(orderId, "cash", "KHR", "41000", "4100", "10.00", staffId, TEN);
        long aba =
                insertPayment(
                        orderId, "aba", "USD", "5.00", "4100", "5.00", null, TEN.plusSeconds(60));

        assertThat(getPayments(orderId))
                .hasStatusOk()
                .bodyJson()
                .isStrictlyEqualTo(
                        """
                        {
                          "orderId": %d,
                          "orderCode": "ST-270102-0001",
                          "orderStatus": "confirmed",
                          "paymentStatus": "paid",
                          "total": "15.00",
                          "paid": "15.00",
                          "leftToPay": "0.00",
                          "leftToPayKhr": "0",
                          "exchangeRate": 4100,
                          "acceptsPayments": false,
                          "items": [
                            {
                              "id": %d,
                              "method": "cash",
                              "currency": "KHR",
                              "amount": "41000",
                              "exchangeRate": 4100,
                              "amountUsd": "10.00",
                              "receivedByName": "Sophea Chan",
                              "paidAt": "2027-01-02T03:00:00Z"
                            },
                            {
                              "id": %d,
                              "method": "aba",
                              "currency": "USD",
                              "amount": "5.00",
                              "exchangeRate": 4100,
                              "amountUsd": "5.00",
                              "receivedByName": null,
                              "paidAt": "2027-01-02T03:01:00Z"
                            }
                          ]
                        }
                        """
                                .formatted(orderId, cash, aba));
    }

    @Test
    void paymentsAreListedOldestFirst() {
        long orderId = insertOrder("pending", "partially_paid", "15.00", "4100");
        long last =
                insertPayment(
                        orderId,
                        "cash",
                        "USD",
                        "1.00",
                        "4100",
                        "1.00",
                        staffId,
                        TEN.plusSeconds(1));
        long first = insertPayment(orderId, "cash", "USD", "2.00", "4100", "2.00", staffId, TEN);
        long second =
                insertPayment(
                        orderId, "exchange_credit", "USD", "3.00", "4100", "3.00", staffId, TEN);

        assertThat(getPayments(orderId))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[*].id")
                .asArray()
                .containsExactly((int) first, (int) second, (int) last);
    }

    @ParameterizedTest
    @CsvSource({
        "pending, true",
        "acknowledged, true",
        "confirmed, true",
        "completed, false",
        "cancelled, false",
        "expired, false"
    })
    void onlyAnOpenOrderAcceptsAPayment(String status, boolean acceptsPayments) {
        long orderId = insertOrder(status, "unpaid", "15.05", "4100");

        assertThat(getPayments(orderId))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.acceptsPayments")
                .isEqualTo(acceptsPayments);
    }

    /** What a reader sees when a payment is saved between reading the order and its payments. */
    @ParameterizedTest
    @CsvSource({"5.00, partially_paid", "15.05, paid"})
    void thePaymentStatusAgreesWithTheListedPaymentsAlthoughTheOrderWasReadBefore(
            String amount, String paymentStatus) {
        long orderId = insertOrder("pending", "unpaid", "15.05", "4100");
        insertPayment(orderId, "aba", "USD", amount, "4100", amount, staffId, TEN);

        assertThat(getPayments(orderId))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.paymentStatus")
                .isEqualTo(paymentStatus);
    }

    @Test
    void anotherOrdersPaymentsAreNotCounted() {
        long orderId = insertOrder("pending", "unpaid", "15.00", "4100");
        long otherOrderId =
                insertOrder("ST-270102-0002", "pending", "partially_paid", "15.00", "4100");
        insertPayment(otherOrderId, "cash", "USD", "5.00", "4100", "5.00", staffId, TEN);

        assertAmounts(orderId, "0.00", "15.00", "61500");
    }

    @Test
    void anOrderKeepsTheRateItWasQuotedWhenTheSettingChanges() {
        long orderId = insertOrder("pending", "unpaid", "15.05", "4100");
        setExchangeRateSetting("4050");

        assertAmounts(orderId, "0.00", "15.05", "61800");
        assertThat(getPayments(orderId))
                .bodyJson()
                .extractingPath("$.exchangeRate")
                .isEqualTo(4100);
    }

    @Test
    void rielRoundedUpPayMoreThanTheTotalAndNothingIsLeft() {
        long orderId = insertOrder("pending", "paid", "15.05", "4100");
        insertPayment(orderId, "aba", "KHR", "61800", "4100", "15.07", staffId, TEN);

        assertAmounts(orderId, "15.07", "0.00", "0");
    }

    @Test
    void aRateWithDecimalsFailsInsteadOfBeingRounded() {
        long orderId = insertOrder("pending", "unpaid", "15.00", "4100.50");

        assertProblem(getPayments(orderId), HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR");
    }

    @ParameterizedTest
    @CsvSource({"41000, 4100.50", "41000.50, 4100"})
    void aRielPaymentWithDecimalsFailsInsteadOfBeingRounded(String amount, String exchangeRate) {
        long orderId = insertOrder("pending", "partially_paid", "15.00", "4100");
        insertPayment(orderId, "cash", "KHR", amount, exchangeRate, "10.00", staffId, TEN);

        assertProblem(getPayments(orderId), HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void anAdminReadsPaymentsToo() {
        long orderId = insertOrder("pending", "unpaid", "15.05", "4100");

        assertThat(getPayments(orderId)).hasStatusOk();
    }

    @Test
    @WithAnonymousUser
    void readingPaymentsNeedsASession() {
        long orderId = insertOrder("pending", "unpaid", "15.05", "4100");

        assertProblem(getPayments(orderId), HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
    }

    @Test
    void anUnknownOrderIsNotFound() {
        long orderId = insertOrder("pending", "unpaid", "15.05", "4100");

        assertProblem(getPayments(orderId + 1000), HttpStatus.NOT_FOUND, "NOT_FOUND");
    }

    @ParameterizedTest
    @ValueSource(strings = {"acleda", "wing", "khqr", "warranty_credit", "other"})
    void theDatabaseRefusesAMethodTheStoreDoesNotTake(String method) {
        long orderId = insertOrder("pending", "unpaid", "15.00", "4100");

        assertRefusedBy(
                "payments_method_check",
                () -> insertPayment(orderId, method, "USD", "5", "4100", "5", staffId, TEN));
    }

    @ParameterizedTest
    @CsvSource({
        "0, 4100, 5, payments_amount_check",
        "5, 4100, 0, payments_amount_check",
        "5, 0, 5, payments_exchange_rate_check"
    })
    void theDatabaseRefusesAPaymentOfNothingOrWithoutARate(
            String amount, String exchangeRate, String amountUsd, String constraint) {
        long orderId = insertOrder("pending", "unpaid", "15.00", "4100");

        assertRefusedBy(
                constraint,
                () ->
                        insertPayment(
                                orderId,
                                "cash",
                                "USD",
                                amount,
                                exchangeRate,
                                amountUsd,
                                staffId,
                                TEN));
    }

    private MvcTestResult getPayments(long orderId) {
        return mvc.get().uri("/api/v1/staff/orders/{orderId}/payments", orderId).exchange();
    }

    private void assertAmounts(long orderId, String paid, String leftToPay, String leftToPayKhr) {
        assertThat(getPayments(orderId))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"paid": "%s", "leftToPay": "%s", "leftToPayKhr": "%s"}
                        """
                                .formatted(paid, leftToPay, leftToPayKhr));
    }

    private static void assertProblem(MvcTestResult result, HttpStatus status, String code) {
        assertThat(result)
                .hasStatus(status)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo(code);
    }

    private static void assertRefusedBy(String constraint, Runnable insert) {
        assertThatThrownBy(insert::run)
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause()
                .message()
                .containsIgnoringCase(constraint);
    }

    private void setExchangeRateSetting(String value) {
        jdbc.sql("update settings set value = :value where key = 'exchange_rate'")
                .param("value", value)
                .update();
    }

    private long insertOrder(
            String status, String paymentStatus, String total, String exchangeRate) {
        return insertOrder(ORDER_CODE, status, paymentStatus, total, exchangeRate);
    }

    private long insertOrder(
            String orderCode,
            String status,
            String paymentStatus,
            String total,
            String exchangeRate) {
        jdbc.sql(
                        """
                        insert into orders
                            (order_code, channel, status, payment_status, business_date, total, exchange_rate)
                        values
                            (:orderCode, 'website', :status, :paymentStatus, :businessDate, :total, :exchangeRate)
                        """)
                .param("orderCode", orderCode)
                .param("status", status)
                .param("paymentStatus", paymentStatus)
                .param("businessDate", LocalDate.of(2027, 1, 2))
                .param("total", new BigDecimal(total))
                .param("exchangeRate", new BigDecimal(exchangeRate))
                .update();
        return jdbc.sql("select max(id) from orders").query(Long.class).single();
    }

    private long insertPayment(
            long orderId,
            String method,
            String currency,
            String amount,
            String exchangeRate,
            String amountUsd,
            Long receivedBy,
            Instant paidAt) {
        jdbc.sql(
                        """
                        insert into payments
                            (order_id, method, currency, amount, exchange_rate, amount_usd, received_by, paid_at)
                        values
                            (:orderId, :method, :currency, :amount, :exchangeRate, :amountUsd, :receivedBy, :paidAt)
                        """)
                .param("orderId", orderId)
                .param("method", method)
                .param("currency", currency)
                .param("amount", new BigDecimal(amount))
                .param("exchangeRate", new BigDecimal(exchangeRate))
                .param("amountUsd", new BigDecimal(amountUsd))
                .param("receivedBy", receivedBy, Types.BIGINT)
                .param("paidAt", Timestamp.from(paidAt))
                .update();
        return jdbc.sql("select max(id) from payments").query(Long.class).single();
    }
}
