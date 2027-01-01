package com.solidtech.api.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.catalog.CategoryService;
import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.OptionInput;
import com.solidtech.api.catalog.ProductService.VariantInput;
import com.solidtech.api.catalog.ProductService.VariantOptionSelectionInput;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** INV-3 (#59): staff reactivate an expired order, which holds all its items again or none. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class OrderReactivateApiTest {

    // Test-only password for a throwaway account in a throwaway database.
    private static final String PASSWORD = "Shelf-Blue-41";
    private static final String PRICE = "29.00";

    private record ReservationRow(Long orderItemId, Long variantId, int quantity, String status) {}

    private record EventRow(
            String eventType, Long staffId, String statusBefore, String statusAfter) {}

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired OrderExpiryJob job;

    private long employeeId;
    private Cookie employeeSession;
    private long categoryId;
    private long mouseId;
    private long padId;
    private int orderCount;

    @BeforeEach
    void setUp() {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active, must_change_password)
                        values ('Sophea Chan', 'sophea', :hash, 'employee', true, false)
                        """)
                .param("hash", passwordEncoder.encode(PASSWORD))
                .update();
        employeeId = jdbc.sql("select id from staff").query(Long.class).single();
        employeeSession = signIn();
        categoryId = categoryService.create("Mice", null).id();
        mouseId = createVariant("Smallwolf Mouse", 5);
        padId = createVariant("Desk Pad", 5);
    }

    @AfterEach
    void cleanUp() {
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
    }

    @Test
    void anEmployeeReactivatesAnExpiredOrderAndEveryLineIsHeldAgain() {
        long orderId = insertExpiredOrder();
        long mouseLine = insertLine(orderId, mouseId, 2);
        long padLine = insertLine(orderId, padId, 1);

        assertThat(reactivate(orderId)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(orderStatus(orderId)).isEqualTo("pending");
        assertThat(reservations(orderId))
                .containsExactlyInAnyOrder(
                        new ReservationRow(mouseLine, mouseId, 2, "expired"),
                        new ReservationRow(padLine, padId, 1, "expired"),
                        new ReservationRow(mouseLine, mouseId, 2, "active"),
                        new ReservationRow(padLine, padId, 1, "active"));
        assertThat(events(orderId))
                .containsExactly(new EventRow("reactivated", employeeId, "expired", "pending"));
        assertThat(available(mouseId)).isEqualTo(3);
        assertThat(available(padId)).isEqualTo(4);
    }

    @Test
    void anOrderThatNeedsExactlyWhatIsLeftIsReactivated() {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 5);

        assertThat(reactivate(orderId)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(available(mouseId)).isZero();
    }

    @Test
    void oneLineThatIsOneUnitShortRefusesTheWholeOrder() {
        long orderId = insertExpiredOrder();
        insertLine(orderId, padId, 1);
        insertLine(orderId, mouseId, 6);

        assertProblem(reactivate(orderId), HttpStatus.CONFLICT, "ITEMS_UNAVAILABLE");

        assertNothingChanged(orderId);
        assertThat(available(padId)).isEqualTo(5);
    }

    @ParameterizedTest
    @ValueSource(strings = {"product_variants", "products"})
    void anItemArchivedSinceRefusesTheOrderAlthoughItHasStock(String archivedTable) {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);
        jdbc.sql("update " + archivedTable + " set is_active = false").update();

        assertProblem(reactivate(orderId), HttpStatus.CONFLICT, "ITEMS_UNAVAILABLE");

        assertNothingChanged(orderId);
    }

    @ParameterizedTest
    @ValueSource(strings = {"pending", "acknowledged", "confirmed", "completed", "cancelled"})
    void anOrderThatIsNotExpiredIsRefused(String status) {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);
        jdbc.sql("update orders set status = :status").param("status", status).update();

        assertProblem(reactivate(orderId), HttpStatus.CONFLICT, "ORDER_NOT_EXPIRED");

        assertThat(orderStatus(orderId)).isEqualTo(status);
        assertThat(activeReservations(orderId)).isEmpty();
        assertThat(events(orderId)).isEmpty();
    }

    @Test
    void anUnknownOrderIsNotFound() {
        assertProblem(reactivate(insertExpiredOrder() + 1000), HttpStatus.NOT_FOUND, "NOT_FOUND");
    }

    @Test
    void reactivatingNeedsASessionAndACsrfToken() {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);

        assertProblem(
                mvc.post().uri(path(orderId)).with(csrf()).exchange(),
                HttpStatus.UNAUTHORIZED,
                "UNAUTHENTICATED");
        assertProblem(
                mvc.post().uri(path(orderId)).cookie(employeeSession).exchange(),
                HttpStatus.FORBIDDEN,
                "CSRF_TOKEN_INVALID");

        assertNothingChanged(orderId);
    }

    @Test
    void ofTwoClicksAtOnceOneHoldsTheItemsAndTheOtherIsRefused() throws Exception {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);

        List<MvcTestResult> answers = reactivateAtOnce(orderId, orderId);

        assertOneWorkedAndTheOtherGot(answers, "ORDER_NOT_EXPIRED");
        assertThat(activeReservations(orderId)).hasSize(1);
        assertThat(events(orderId)).hasSize(1);
    }

    @Test
    void ofTwoOrdersForTheLastUnitOneHoldsIt() throws Exception {
        setOnHand(mouseId, 1);
        long first = insertExpiredOrder();
        long second = insertExpiredOrder();
        insertLine(first, mouseId, 1);
        insertLine(second, mouseId, 1);

        List<MvcTestResult> answers = reactivateAtOnce(first, second);

        assertOneWorkedAndTheOtherGot(answers, "ITEMS_UNAVAILABLE");
        assertThat(activeReservations(first).size() + activeReservations(second).size())
                .isEqualTo(1);
    }

    @Test
    void aReactivatedOrderExpiresAgainWhenItsNewHoldEnds() {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 2);
        assertThat(reactivate(orderId)).hasStatus(HttpStatus.NO_CONTENT);
        jdbc.sql("update stock_reservations set expires_at = :expiresAt")
                .param("expiresAt", Timestamp.from(Instant.now().minusSeconds(60)))
                .update();

        job.expireOrders();

        assertThat(orderStatus(orderId)).isEqualTo("expired");
        assertThat(activeReservations(orderId)).isEmpty();
        assertThat(events(orderId))
                .containsExactly(
                        new EventRow("reactivated", employeeId, "expired", "pending"),
                        new EventRow("expired", null, "pending", "expired"));
        assertThat(available(mouseId)).isEqualTo(5);
    }

    @Test
    void anOrderJustUnderTwoDaysOldKeepsItsPricesAfterAPriceChange() {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);
        setAge(orderId, Duration.ofDays(2).minusMinutes(1));
        setPrice(mouseId, "35.00");

        assertThat(reactivate(orderId)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(jdbc.sql("select unit_price from order_items").query(BigDecimal.class).single())
                .isEqualByComparingTo(PRICE);
    }

    @Test
    void anOrderOverTwoDaysOldWithTheSamePricesIsReactivated() {
        long orderId = insertExpiredOrder();
        // The same mouse alone and in a bundle: its price is looked up once for both lines.
        insertLine(orderId, mouseId, 1);
        insertLine(orderId, mouseId, 1);
        setAge(orderId, Duration.ofDays(2).plusMinutes(1));

        assertThat(reactivate(orderId)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(activeReservations(orderId)).hasSize(2);
    }

    @ParameterizedTest
    @ValueSource(strings = {"29.01", "28.99"})
    void anOrderOverTwoDaysOldIsRefusedWhenAnyPriceWentUpOrDown(String newPrice) {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);
        insertLine(orderId, padId, 1);
        setAge(orderId, Duration.ofDays(2).plusMinutes(1));
        setPrice(padId, newPrice);

        assertProblem(reactivate(orderId), HttpStatus.CONFLICT, "ORDER_PRICES_CHANGED");

        assertNothingChanged(orderId);
        assertThat(available(mouseId)).isEqualTo(5);
    }

    @Test
    void aPriceBeingChangedWhileAnOldOrderIsReactivatedRefusesIt() throws Exception {
        long orderId = insertExpiredOrder();
        insertLine(orderId, mouseId, 1);
        setAge(orderId, Duration.ofDays(2).plusMinutes(1));

        try (ExecutorService pool = Executors.newSingleThreadExecutor()) {
            Future<MvcTestResult> answer =
                    new TransactionTemplate(transactionManager)
                            .execute(transaction -> {
                                setPrice(mouseId, "35.00");
                                Future<MvcTestResult> started =
                                        pool.submit(() -> reactivate(orderId));
                                // It can't finish before the price is saved, however long we wait.
                                assertThatThrownBy(() -> started.get(1, TimeUnit.SECONDS))
                                        .isInstanceOf(TimeoutException.class);
                                return started;
                            });
            assertProblem(
                    answer.get(10, TimeUnit.SECONDS), HttpStatus.CONFLICT, "ORDER_PRICES_CHANGED");
        }

        assertNothingChanged(orderId);
    }

    private void assertNothingChanged(long orderId) {
        assertThat(orderStatus(orderId)).isEqualTo("expired");
        assertThat(activeReservations(orderId)).isEmpty();
        assertThat(events(orderId)).isEmpty();
    }

    private static void assertOneWorkedAndTheOtherGot(List<MvcTestResult> answers, String code) {
        assertThat(answers)
                .filteredOn(answer -> answer.getResponse().getStatus() == 204)
                .hasSize(1);
        assertThat(answers)
                .filteredOn(answer -> answer.getResponse().getStatus() != 204)
                .singleElement()
                .satisfies(answer -> assertProblem(answer, HttpStatus.CONFLICT, code));
    }

    private static void assertProblem(MvcTestResult result, HttpStatus status, String code) {
        assertThat(result)
                .hasStatus(status)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo(code);
    }

    private static String path(long orderId) {
        return "/api/v1/staff/orders/" + orderId + "/reactivate";
    }

    private MvcTestResult reactivate(long orderId) {
        return mvc.post().uri(path(orderId)).cookie(employeeSession).with(csrf()).exchange();
    }

    private List<MvcTestResult> reactivateAtOnce(long... orderIds) throws Exception {
        CountDownLatch ready = new CountDownLatch(orderIds.length);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<MvcTestResult>> futures = new ArrayList<>();
        List<MvcTestResult> answers = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(orderIds.length)) {
            for (long orderId : orderIds) {
                futures.add(
                        pool.submit(() -> {
                            ready.countDown();
                            assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                            return reactivate(orderId);
                        }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            for (Future<MvcTestResult> future : futures) {
                answers.add(future.get(30, TimeUnit.SECONDS));
            }
        }
        return answers;
    }

    private Cookie signIn() {
        MvcTestResult answer =
                mvc.post()
                        .uri("/api/v1/staff/session")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"username": "sophea", "password": "%s"}
                                """
                                        .formatted(PASSWORD))
                        .exchange();
        assertThat(answer).hasStatusOk();
        return answer.getResponse().getCookie("SESSION");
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
                                List.of(
                                        new VariantInput(
                                                List.of(
                                                        new VariantOptionSelectionInput(
                                                                "Color", "Black")),
                                                new BigDecimal(PRICE))))
                        .variants()
                        .getFirst()
                        .id();
        setOnHand(variantId, onHand);
        return variantId;
    }

    private void setOnHand(long variantId, int onHand) {
        jdbc.sql("update product_variants set stock_on_hand = :onHand where id = :id")
                .param("onHand", onHand)
                .param("id", variantId)
                .update();
    }

    private void setPrice(long variantId, String price) {
        jdbc.sql("update product_variants set price = :price where id = :id")
                .param("price", new BigDecimal(price))
                .param("id", variantId)
                .update();
    }

    private void setAge(long orderId, Duration age) {
        jdbc.sql("update orders set created_at = :createdAt where id = :id")
                .param("createdAt", Timestamp.from(Instant.now().minus(age)))
                .param("id", orderId)
                .update();
    }

    private long insertExpiredOrder() {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values (:orderCode, 'website', 'expired', :businessDate, 4100.00)
                        """)
                .param("orderCode", "ST-270101-%04d".formatted(++orderCount))
                .param("businessDate", LocalDate.of(2027, 1, 1))
                .update();
        return jdbc.sql("select max(id) from orders").query(Long.class).single();
    }

    /** One line at {@link #PRICE} with the reservation that ended when the order expired. */
    private long insertLine(long orderId, long variantId, int quantity) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Test item', 'Black', :quantity, :price, 0, 0)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .param("quantity", quantity)
                .param("price", new BigDecimal(PRICE))
                .update();
        long orderItemId = jdbc.sql("select max(id) from order_items").query(Long.class).single();
        jdbc.sql(
                        """
                        insert into stock_reservations
                            (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        values (:orderId, :orderItemId, :variantId, :quantity, 'expired', :expiresAt)
                        """)
                .param("orderId", orderId)
                .param("orderItemId", orderItemId)
                .param("variantId", variantId)
                .param("quantity", quantity)
                .param("expiresAt", Timestamp.from(Instant.now().minusSeconds(3600)))
                .update();
        return orderItemId;
    }

    private String orderStatus(long orderId) {
        return jdbc.sql("select status from orders where id = :id")
                .param("id", orderId)
                .query(String.class)
                .single();
    }

    private List<ReservationRow> reservations(long orderId) {
        return jdbc.sql(
                        """
                        select order_item_id, variant_id, quantity, status
                        from stock_reservations
                        where order_id = :orderId
                        """)
                .param("orderId", orderId)
                .query(ReservationRow.class)
                .list();
    }

    private List<ReservationRow> activeReservations(long orderId) {
        return reservations(orderId).stream()
                .filter(reservation -> reservation.status().equals("active"))
                .toList();
    }

    private List<EventRow> events(long orderId) {
        return jdbc.sql(
                        """
                        select event_type, staff_id,
                               json_value(details, '$.status.before') as status_before,
                               json_value(details, '$.status.after') as status_after
                        from order_events
                        where order_id = :orderId
                        order by id
                        """)
                .param("orderId", orderId)
                .query(EventRow.class)
                .list();
    }

    /** What the stock page shows as available. */
    private int available(long variantId) {
        return productService.stockByIds(List.of(variantId)).getFirst().available();
    }
}
