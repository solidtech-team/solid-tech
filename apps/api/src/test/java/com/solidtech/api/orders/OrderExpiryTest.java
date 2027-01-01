package com.solidtech.api.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.catalog.CategoryService;
import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.OptionInput;
import com.solidtech.api.catalog.ProductService.VariantInput;
import com.solidtech.api.catalog.ProductService.VariantOptionSelectionInput;
import com.solidtech.api.inventory.ReservationService;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * INV-3 (#59): a website order whose hold runs out becomes expired and its stock is free again. The
 * tests run the job themselves; its schedule is off (config/application.properties).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class OrderExpiryTest {

    private record EventRow(
            String eventType, Long staffId, String statusBefore, String statusAfter) {}

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired EntityManager entityManager;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired ReservationService reservationService;
    @Autowired OrderService orderService;
    @Autowired OrderExpiryJob job;

    private long mouseId;
    private int orderCount;

    @BeforeEach
    void createMouseWithFiveOnHand() {
        long categoryId = categoryService.create("Mice", null).id();
        mouseId =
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
                                                new BigDecimal("29.00"))))
                        .variants()
                        .getFirst()
                        .id();
        jdbc.sql("update product_variants set stock_on_hand = 5 where id = :id")
                .param("id", mouseId)
                .update();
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
    }

    @ParameterizedTest
    @ValueSource(strings = {"pending", "acknowledged"})
    @WithMockUser(roles = "EMPLOYEE")
    void anOrderWhoseHoldEndedExpiresAndItsStockIsAvailableAgain(String status) {
        long orderId = insertOrder(status);
        reserve(orderId, 2, "active", aMinuteAgo());

        job.expireOrders();

        assertThat(orderStatus(orderId)).isEqualTo("expired");
        assertThat(reservationStatuses(orderId)).containsExactly("expired");
        assertThat(events(orderId))
                .containsExactly(new EventRow("expired", null, status, "expired"));
        assertStock(5, 0, 5);
    }

    @Test
    void theHistoryReadsBackTheValuesBeforeAndAfter() {
        long orderId = insertOrder("pending");
        reserve(orderId, 1, "active", aMinuteAgo());

        job.expireOrders();

        OrderEvent event =
                entityManager
                        .createQuery(
                                "select e from OrderEvent e where e.orderId = :orderId",
                                OrderEvent.class)
                        .setParameter("orderId", orderId)
                        .getSingleResult();
        assertThat(event.getDetails())
                .isEqualTo(Map.of("status", Map.of("before", "pending", "after", "expired")));
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void anOrderWithTimeLeftKeepsItsHold() {
        long orderId = insertOrder("pending");
        reserve(orderId, 2, "active", inHalfAnHour());

        job.expireOrders();

        assertUnchanged(orderId, "pending", "active");
        assertStock(5, 2, 3);
    }

    @Test
    void runningTheJobTwiceWritesOneEvent() {
        long orderId = insertOrder("pending");
        reserve(orderId, 1, "active", aMinuteAgo());

        job.expireOrders();
        job.expireOrders();

        assertThat(events(orderId)).hasSize(1);
    }

    @Test
    void everyLineOfAnOrderExpiresWithOneEvent() {
        long orderId = insertOrder("pending");
        Instant expiresAt = aMinuteAgo();
        reserve(orderId, 1, "active", expiresAt);
        reserve(orderId, 2, "active", expiresAt);

        job.expireOrders();

        assertThat(orderStatus(orderId)).isEqualTo("expired");
        assertThat(reservationStatuses(orderId)).containsExactly("expired", "expired");
        assertThat(events(orderId)).hasSize(1);
    }

    @Test
    void ordersThatEndTogetherEachExpireAndTheOthersKeepTheirHold() {
        long first = insertOrder("pending");
        long second = insertOrder("pending");
        long withTimeLeft = insertOrder("pending");
        reserve(first, 1, "active", aMinuteAgo());
        reserve(second, 1, "active", aMinuteAgo());
        reserve(withTimeLeft, 1, "active", inHalfAnHour());

        job.expireOrders();

        for (long orderId : List.of(first, second)) {
            assertThat(orderStatus(orderId)).isEqualTo("expired");
            assertThat(reservationStatuses(orderId)).containsExactly("expired");
            assertThat(events(orderId)).hasSize(1);
        }
        assertUnchanged(withTimeLeft, "pending", "active");
    }

    @Test
    void anOrderWhoseHoldWasExtendedAfterItWasListedStaysAsItIs() {
        long orderId = insertOrder("acknowledged");
        reserve(orderId, 1, "active", aMinuteAgo());
        assertThat(reservationService.orderIdsWithEndedHolds()).containsExactly(orderId);
        extendHold(orderId);

        orderService.expire(orderId);

        assertUnchanged(orderId, "acknowledged", "active");
    }

    @Test
    void expiringWaitsForSomeoneWhoIsExtendingTheHold() throws Exception {
        long orderId = insertOrder("acknowledged");
        reserve(orderId, 1, "active", aMinuteAgo());

        try (ExecutorService pool = Executors.newSingleThreadExecutor()) {
            Future<?> expiry =
                    new TransactionTemplate(transactionManager)
                            .execute(transaction -> {
                                jdbc.sql("select id from orders where id = :id for update")
                                        .param("id", orderId)
                                        .query(Long.class)
                                        .single();
                                Future<?> started = pool.submit(() -> orderService.expire(orderId));
                                // It can't finish while the order is locked, however long we wait.
                                assertThatThrownBy(() -> started.get(1, TimeUnit.SECONDS))
                                        .isInstanceOf(TimeoutException.class);
                                extendHold(orderId);
                                return started;
                            });
            expiry.get(10, TimeUnit.SECONDS);
        }

        assertUnchanged(orderId, "acknowledged", "active");
    }

    @Test
    void aPaidOrderStaysConfirmedAfterItsHoldTimePasses() {
        long orderId = insertOrder("confirmed");
        reserve(orderId, 1, "converted", aMinuteAgo());

        job.expireOrders();
        orderService.expire(orderId);

        assertUnchanged(orderId, "confirmed", "converted");
    }

    @Test
    void aHoldLeftOnACancelledOrderEndsButTheOrderStaysCancelled() {
        long orderId = insertOrder("cancelled");
        reserve(orderId, 1, "active", aMinuteAgo());

        job.expireOrders();

        assertUnchanged(orderId, "cancelled", "expired");
    }

    @Test
    void theDatabaseRefusesAReservationOfNothingOrWithoutAnOrderLine() {
        long orderId = insertOrder("pending");
        long orderItemId = insertOrderItem(orderId, 1);

        assertThatThrownBy(
                        () -> insertReservation(orderId, orderItemId, 0, "active", inHalfAnHour()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause()
                .message()
                .containsIgnoringCase("stock_reservations_quantity_check");
        assertThatThrownBy(() -> insertReservation(orderId, null, 1, "active", inHalfAnHour()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause()
                .message()
                .containsIgnoringCase("order_item_id");
    }

    private static Instant aMinuteAgo() {
        return Instant.now().minusSeconds(60);
    }

    private static Instant inHalfAnHour() {
        return Instant.now().plusSeconds(1800);
    }

    private void assertUnchanged(long orderId, String status, String reservationStatus) {
        assertThat(orderStatus(orderId)).isEqualTo(status);
        assertThat(reservationStatuses(orderId)).containsExactly(reservationStatus);
        assertThat(events(orderId)).isEmpty();
    }

    private void assertStock(int onHand, int reserved, int available) {
        assertThat(mvc.get().uri("/api/v1/staff/stock/{id}", mouseId))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"onHand": %d, "reserved": %d, "available": %d}
                        """
                                .formatted(onHand, reserved, available));
    }

    private String orderStatus(long orderId) {
        return jdbc.sql("select status from orders where id = :id")
                .param("id", orderId)
                .query(String.class)
                .single();
    }

    private List<String> reservationStatuses(long orderId) {
        return jdbc.sql("select status from stock_reservations where order_id = :orderId")
                .param("orderId", orderId)
                .query(String.class)
                .list();
    }

    /** {@code json_value} finds nothing unless the details are stored as a JSON object. */
    private List<EventRow> events(long orderId) {
        return jdbc.sql(
                        """
                        select event_type, staff_id,
                               json_value(details, '$.status.before') as status_before,
                               json_value(details, '$.status.after') as status_after
                        from order_events
                        where order_id = :orderId
                        """)
                .param("orderId", orderId)
                .query(EventRow.class)
                .list();
    }

    private void extendHold(long orderId) {
        jdbc.sql("update stock_reservations set expires_at = :expiresAt where order_id = :orderId")
                .param("expiresAt", Timestamp.from(inHalfAnHour()))
                .param("orderId", orderId)
                .update();
    }

    private long insertOrder(String status) {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values (:orderCode, 'website', :status, :businessDate, 4100.00)
                        """)
                .param("orderCode", "ST-270101-%04d".formatted(++orderCount))
                .param("status", status)
                .param("businessDate", LocalDate.of(2027, 1, 1))
                .update();
        return jdbc.sql("select max(id) from orders").query(Long.class).single();
    }

    private void reserve(long orderId, int quantity, String status, Instant expiresAt) {
        insertReservation(orderId, insertOrderItem(orderId, quantity), quantity, status, expiresAt);
    }

    private long insertOrderItem(long orderId, int quantity) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Smallwolf Mouse', 'Black', :quantity, 0, 0, 0)
                        """)
                .param("orderId", orderId)
                .param("variantId", mouseId)
                .param("quantity", quantity)
                .update();
        return jdbc.sql("select max(id) from order_items").query(Long.class).single();
    }

    private void insertReservation(
            long orderId, Long orderItemId, int quantity, String status, Instant expiresAt) {
        jdbc.sql(
                        """
                        insert into stock_reservations
                            (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        values (:orderId, :orderItemId, :variantId, :quantity, :status, :expiresAt)
                        """)
                .param("orderId", orderId)
                .param("orderItemId", orderItemId)
                .param("variantId", mouseId)
                .param("quantity", quantity)
                .param("status", status)
                .param("expiresAt", Timestamp.from(expiresAt))
                .update();
    }
}
