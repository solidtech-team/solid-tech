package com.solidtech.api.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.catalog.CategoryService;
import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.OptionInput;
import com.solidtech.api.catalog.ProductService.VariantInput;
import com.solidtech.api.catalog.ProductService.VariantOptionSelectionInput;
import com.solidtech.api.inventory.ReservationService.HoldLine;
import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * INV-3 (#59): holding an order's lines, which Reactivate uses and the website checkout will. PAY-1
 * (#76): keeping them held once the order has a payment.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class ReservationServiceTest {

    private static final Instant UNTIL_HANDLED = Instant.parse("9999-12-31T00:00:00Z");

    @Autowired JdbcClient jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired ReservationService reservationService;

    private TransactionTemplate transaction;
    private String minutesBefore;
    private long categoryId;
    private long mouseId;
    private long padId;
    private int orderCount;

    @BeforeEach
    void setUp() {
        transaction = new TransactionTemplate(transactionManager);
        minutesBefore =
                jdbc.sql("select value from settings where key = 'reservation_minutes'")
                        .query(String.class)
                        .single();
        categoryId = categoryService.create("Mice", null).id();
        mouseId = createVariantWithOneOnHand("Smallwolf Mouse");
        padId = createVariantWithOneOnHand("Desk Pad");
    }

    @AfterEach
    void cleanUp() {
        setReservationMinutes(minutesBefore);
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

    @Test
    void everyLineIsHeldForTheReservationMinutesSetAtThatMoment() {
        long first = insertOrder();
        List<HoldLine> lines = List.of(line(first, mouseId), line(first, padId));
        setReservationMinutes("30");
        Instant before = Instant.now();
        hold(first, lines);
        assertHeldFor(first, 2, Duration.ofMinutes(30), before);

        endEveryHold();
        setReservationMinutes("45");
        long second = insertOrder();
        before = Instant.now();
        hold(second, List.of(line(second, mouseId)));
        assertHeldFor(second, 1, Duration.ofMinutes(45), before);
    }

    @Test
    void aVariantOnTwoLinesNeedsTheUnitsOfBoth() {
        long orderId = insertOrder();
        List<HoldLine> lines = List.of(line(orderId, mouseId), line(orderId, mouseId));

        assertUnavailable(() -> hold(orderId, lines), mouseId);
        assertThat(expiryTimes(orderId)).isEmpty();

        setOnHand(mouseId, 2);
        hold(orderId, lines);
        assertThat(expiryTimes(orderId)).hasSize(2);
    }

    @Test
    void theAnswerNamesEveryUnavailableVariantAndNoStockNumber() {
        long orderId = insertOrder();
        setOnHand(mouseId, 0);
        archive(padId);

        assertUnavailable(
                () -> hold(orderId, List.of(line(orderId, padId), line(orderId, mouseId))),
                mouseId,
                padId);
    }

    @Test
    void unitsAnotherOrderHoldsAreTakenUntilThatHoldEnds() {
        long holder = insertOrder();
        long orderId = insertOrder();
        hold(holder, List.of(line(holder, mouseId)));
        List<HoldLine> lines = List.of(line(orderId, mouseId));

        assertUnavailable(() -> hold(orderId, lines), mouseId);

        // The job that marks it expired hasn't run.
        endEveryHold();
        hold(orderId, lines);
        assertThat(expiryTimes(orderId)).hasSize(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"stock_on_hand = 0", "is_active = false"})
    void aVariantTheTransactionReadBeforeItChangedIsCheckedAsItIsNow(String change) {
        long orderId = insertOrder();
        List<HoldLine> lines = List.of(line(orderId, mouseId));

        assertUnavailable(
                () ->
                        transaction.executeWithoutResult(status -> {
                            assertThat(
                                            productService
                                                    .stockByIds(List.of(mouseId))
                                                    .getFirst()
                                                    .available())
                                    .isEqualTo(1);
                            changeMouseInAnotherTransaction(change);
                            reservationService.hold(orderId, lines);
                        }),
                mouseId);
    }

    @Test
    void variantsAreLockedByAscendingIdWhateverTheOrderOfTheLines() throws Exception {
        long orderId = insertOrder();
        List<HoldLine> lines = List.of(line(orderId, padId), line(orderId, mouseId));

        assertWaitsForTheMouseBeforeThePad(() -> hold(orderId, lines));
        assertThat(expiryTimes(orderId)).hasSize(2);

        assertWaitsForTheMouseBeforeThePad(() -> keepUntilHandled(orderId));
        assertThat(expiryTimes(orderId)).containsExactly(UNTIL_HANDLED, UNTIL_HANDLED);
    }

    @Test
    void keepingAnOrderKeepsEveryLineAndNoOtherOrder() {
        long orderId = insertOrder();
        hold(orderId, List.of(line(orderId, mouseId), line(orderId, padId)));
        setOnHand(mouseId, 2);
        long other = insertOrder();
        hold(other, List.of(line(other, mouseId)));
        List<Instant> otherBefore = expiryTimes(other);

        keepUntilHandled(orderId);

        assertThat(expiryTimes(orderId)).containsExactly(UNTIL_HANDLED, UNTIL_HANDLED);
        assertThat(expiryTimes(other)).isEqualTo(otherBefore);
    }

    @Test
    void anotherOrderCannotTakeAKeptUnitAfterItsOldEndTime() {
        long kept = insertOrder();
        long unpaid = insertOrder();
        hold(kept, List.of(line(kept, mouseId)));
        hold(unpaid, List.of(line(unpaid, padId)));
        endEveryHoldAt(Instant.now().plusSeconds(3));
        keepUntilHandled(kept);
        long other = insertOrder();
        HoldLine mouse = line(other, mouseId);
        HoldLine pad = line(other, padId);

        awaitEndOfHold(unpaid);

        assertUnavailable(() -> hold(other, List.of(mouse)), mouseId);
        // The same end time without a payment: that unit is free.
        hold(other, List.of(pad));
    }

    @Test
    void anOrderThatWantsAUnitWaitsForThePaymentThatKeepsIt() throws Exception {
        long kept = insertOrder();
        long unpaid = insertOrder();
        hold(kept, List.of(line(kept, mouseId)));
        hold(unpaid, List.of(line(unpaid, padId)));
        long other = insertOrder();
        List<HoldLine> lines = List.of(line(other, mouseId));
        endEveryHoldAt(Instant.now().plusSeconds(3));

        try (ExecutorService pool = Executors.newSingleThreadExecutor()) {
            Future<?> holding =
                    transaction.execute(status -> {
                        reservationService.keepUntilHandled(kept);
                        // The old end time passes before the payment is saved.
                        awaitEndOfHold(unpaid);
                        Future<?> started = pool.submit(() -> hold(other, lines));
                        assertThatThrownBy(() -> started.get(1, TimeUnit.SECONDS))
                                .isInstanceOf(TimeoutException.class);
                        return started;
                    });
            assertThatThrownBy(() -> holding.get(10, TimeUnit.SECONDS))
                    .cause()
                    .isInstanceOfSatisfying(
                            ApiException.class,
                            ex -> assertThat(ex.getCode()).isEqualTo("ITEMS_UNAVAILABLE"));
        }

        assertThat(expiryTimes(kept)).containsExactly(UNTIL_HANDLED);
        assertThat(expiryTimes(other)).isEmpty();
    }

    private void assertWaitsForTheMouseBeforeThePad(Runnable action) throws Exception {
        try (ExecutorService pool = Executors.newSingleThreadExecutor()) {
            Future<?> running =
                    transaction.execute(status -> {
                        lock(mouseId, "for update");
                        Future<?> started = pool.submit(action);
                        // It can't finish while the mouse is locked, however long we wait.
                        assertThatThrownBy(() -> started.get(1, TimeUnit.SECONDS))
                                .isInstanceOf(TimeoutException.class);
                        // The pad is still free: it waits for the mouse first.
                        lock(padId, "for update nowait");
                        return started;
                    });
            running.get(10, TimeUnit.SECONDS);
        }
    }

    private void keepUntilHandled(long orderId) {
        transaction.executeWithoutResult(status -> reservationService.keepUntilHandled(orderId));
    }

    /**
     * Waits until the database says that the hold of an order without a payment has ended.
     * Awaitility asks from its own thread, so outside any transaction of the test.
     */
    private void awaitEndOfHold(long orderId) {
        await().atMost(30, TimeUnit.SECONDS)
                .until(() -> reservationService.orderIdsWithEndedHolds().contains(orderId));
    }

    private void hold(long orderId, List<HoldLine> lines) {
        transaction.executeWithoutResult(status -> reservationService.hold(orderId, lines));
    }

    private static void assertUnavailable(ThrowingCallable hold, Long... variantIds) {
        assertThatThrownBy(hold)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.getCode()).isEqualTo("ITEMS_UNAVAILABLE"))
                .hasMessage(
                        "Variants "
                                + List.of(variantIds)
                                + " are archived or don't have enough available units");
    }

    private void assertHeldFor(long orderId, int lines, Duration time, Instant before) {
        // The database rounds to microseconds.
        assertThat(expiryTimes(orderId))
                .hasSize(lines)
                .allSatisfy(expiresAt ->
                        assertThat(expiresAt)
                                .isBetween(
                                        before.plus(time).minusMillis(1),
                                        Instant.now().plus(time).plusMillis(1)));
        assertThat(expiryTimes(orderId).stream().distinct()).hasSize(1);
    }

    private List<Instant> expiryTimes(long orderId) {
        return jdbc
                .sql(
                        """
                        select expires_at from stock_reservations
                        where order_id = :orderId and status = 'active'
                        """)
                .param("orderId", orderId)
                .query(Timestamp.class)
                .list()
                .stream()
                .map(Timestamp::toInstant)
                .toList();
    }

    private void endEveryHold() {
        endEveryHoldAt(Instant.now().minusSeconds(60));
    }

    private void endEveryHoldAt(Instant end) {
        jdbc.sql("update stock_reservations set expires_at = :expiresAt")
                .param("expiresAt", Timestamp.from(end))
                .update();
    }

    private void changeMouseInAnotherTransaction(String change) {
        TransactionTemplate another = new TransactionTemplate(transactionManager);
        another.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        another.executeWithoutResult(status ->
                jdbc.sql("update product_variants set " + change + " where id = :id")
                        .param("id", mouseId)
                        .update());
    }

    private void lock(long variantId, String clause) {
        jdbc.sql("select id from product_variants where id = :id " + clause)
                .param("id", variantId)
                .query(Long.class)
                .single();
    }

    private void setReservationMinutes(String minutes) {
        jdbc.sql("update settings set value = :value where key = 'reservation_minutes'")
                .param("value", minutes)
                .update();
    }

    private void setOnHand(long variantId, int onHand) {
        jdbc.sql("update product_variants set stock_on_hand = :onHand where id = :id")
                .param("onHand", onHand)
                .param("id", variantId)
                .update();
    }

    private void archive(long variantId) {
        jdbc.sql("update product_variants set is_active = false where id = :id")
                .param("id", variantId)
                .update();
    }

    private long createVariantWithOneOnHand(String productName) {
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
                                                new BigDecimal("29.00"))))
                        .variants()
                        .getFirst()
                        .id();
        setOnHand(variantId, 1);
        return variantId;
    }

    private long insertOrder() {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values (:orderCode, 'website', 'pending', :businessDate, 4100.00)
                        """)
                .param("orderCode", "ST-270101-%04d".formatted(++orderCount))
                .param("businessDate", LocalDate.of(2027, 1, 1))
                .update();
        return jdbc.sql("select max(id) from orders").query(Long.class).single();
    }

    /** Saves an order line for one unit and returns it as {@code hold} takes it. */
    private HoldLine line(long orderId, long variantId) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Test item', 'Black', 1, 29.00, 29.00, 0)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .update();
        return new HoldLine(
                jdbc.sql("select max(id) from order_items").query(Long.class).single(),
                variantId,
                1);
    }
}
