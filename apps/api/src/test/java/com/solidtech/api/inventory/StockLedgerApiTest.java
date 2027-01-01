package com.solidtech.api.inventory;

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

/** INV-1 (#57): stock changes only through the ledger, by count corrections, damage and gifts. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class StockLedgerApiTest {

    // Test-only password for throwaway accounts in a throwaway database.
    private static final String PASSWORD = "Shelf-Blue-41";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired StockService stockService;

    private long employeeId;
    private Cookie adminSession;
    private Cookie employeeSession;
    private long categoryId;
    private long mouseId;

    @BeforeEach
    void setUp() {
        insertStaff("Chanthy Admin", "chanthy", "admin");
        employeeId = insertStaff("Sophea Chan", "sophea", "employee");
        adminSession = signIn("chanthy");
        employeeSession = signIn("sophea");
        categoryId = categoryService.create("Mice", null).id();
        mouseId = createVariant("Smallwolf Mouse");
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from stock_movements").update();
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
    void anEmployeeCorrectsACountAndTheMovementSaysWhatChangedAndWhoDidIt() {
        assertThat(correctCount(employeeSession, 14, 0, "  First count  "))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "quantityChange": 14,
                          "stockAfter": 14,
                          "reason": "count_correction",
                          "note": "First count",
                          "createdByName": "Sophea Chan"
                        }
                        """)
                .extractingPath("$.createdAt")
                .isNotNull();
        assertThat(onHand()).isEqualTo(14);
    }

    @Test
    void stockOnHandAlwaysEqualsTheSumOfTheMovements() {
        assertThat(correctCount(employeeSession, 14, 0, "First count"))
                .hasStatus(HttpStatus.CREATED);
        assertThat(correctCount(adminSession, 12, 14, "2 missing")).hasStatus(HttpStatus.CREATED);
        assertThat(correctCount(employeeSession, 13, 12, "Found 1 behind the shelf"))
                .hasStatus(HttpStatus.CREATED);
        assertThat(correctCount(employeeSession, 9, 14, "Old number"))
                .hasStatus(HttpStatus.CONFLICT);

        assertThat(onHand()).isEqualTo(13);
        assertThat(sumOfMovements()).isEqualTo(13);
        assertThat(movementCount()).isEqualTo(3);
    }

    @Test
    void aCountMadeAgainstAnOldNumberSavesNothing() {
        correctCount(employeeSession, 14, 0, "First count");

        assertProblem(
                correctCount(employeeSession, 5, 13, "Counted 5"),
                HttpStatus.CONFLICT,
                "STOCK_CHANGED");

        assertThat(onHand()).isEqualTo(14);
        assertThat(movementCount()).isEqualTo(1);
    }

    @Test
    void ofTwoCorrectionsAtOnceOneIsSavedAndTheOtherSeesTheStockChanged() throws Exception {
        correctCount(employeeSession, 14, 0, "First count");
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<MvcTestResult>> futures = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            for (int counted : List.of(13, 12)) {
                futures.add(
                        pool.submit(() -> {
                            ready.countDown();
                            assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                            return correctCount(employeeSession, counted, 14, "Sunday count");
                        }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<MvcTestResult> future : futures) {
                statuses.add(future.get(30, TimeUnit.SECONDS).getResponse().getStatus());
            }
            assertThat(statuses)
                    .containsExactlyInAnyOrder(
                            HttpStatus.CREATED.value(), HttpStatus.CONFLICT.value());
        }

        assertThat(movementCount()).isEqualTo(2);
        assertThat(onHand()).isEqualTo(sumOfMovements());
    }

    @Test
    void aMovementThatCannotBeSavedLeavesTheStockAsItWas() {
        long unknownStaffId = employeeId + 1000;

        assertThatThrownBy(() ->
                        stockService.correctCount(
                                mouseId, 14, 0, "First count", unknownStaffId, false))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThat(onHand()).isZero();
        assertThat(movementCount()).isZero();
    }

    @Test
    void aCountThatMatchesTheSystemIsRefused() {
        assertProblem(
                correctCount(employeeSession, 0, 0, "Counted 0"),
                HttpStatus.CONFLICT,
                "COUNT_UNCHANGED");
        assertThat(movementCount()).isZero();
    }

    @Test
    void aCountNeedsANoteAndCannotBeNegative() {
        assertProblem(
                correctCount(employeeSession, 14, 0, "   "),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");
        assertProblem(
                correctCount(employeeSession, -1, 0, "Counted"),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");
        assertThat(movementCount()).isZero();
    }

    @Test
    void aCountMayCutIntoReservedUnits() {
        correctCount(employeeSession, 5, 0, "First count");
        reserve(3);

        assertThat(correctCount(employeeSession, 1, 5, "4 missing")).hasStatus(HttpStatus.CREATED);

        assertThat(mvc.get().uri("/api/v1/staff/stock/{id}", mouseId).cookie(employeeSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo("{\"onHand\": 1, \"reserved\": 3, \"available\": 0}");
    }

    @Test
    void onlyAnAdminCorrectsAnArchivedVariant() {
        archiveMouse();

        assertProblem(
                correctCount(employeeSession, 2, 0, "Counted 2"),
                HttpStatus.NOT_FOUND,
                "NOT_FOUND");
        assertThat(correctCount(adminSession, 2, 0, "Counted 2")).hasStatus(HttpStatus.CREATED);
    }

    @Test
    void theHistoryListsMovementsNewestFirstInPages() {
        correctCount(employeeSession, 14, 0, "First count");
        correctCount(adminSession, 12, 14, "2 missing");
        correctCount(employeeSession, 13, 12, "Found 1");

        assertThat(movements(employeeSession, 0, 2))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {"quantityChange": 1, "stockAfter": 13, "createdByName": "Sophea Chan"},
                            {"quantityChange": -2, "stockAfter": 12, "createdByName": "Chanthy Admin"}
                          ],
                          "totalItems": 3,
                          "totalPages": 2
                        }
                        """);
        assertThat(movements(employeeSession, 1, 2))
                .bodyJson()
                .extractingPath("$.items[*].note")
                .asArray()
                .containsExactly("First count");
    }

    @Test
    void theHistoryOfAnArchivedVariantIsForAdmins() {
        archiveMouse();

        assertProblem(movements(employeeSession, 0, 20), HttpStatus.NOT_FOUND, "NOT_FOUND");
        assertThat(movements(adminSession, 0, 20)).hasStatusOk();
        assertProblem(movements(null, 0, 20), HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
    }

    @Test
    void theStockListShowsEachVariantsLastChange() {
        long padId = createVariant("Desk Pad");
        correctCount(employeeSession, 14, 0, "First count");
        correctCount(adminSession, 12, 14, "2 missing");

        assertThat(mvc.get().uri("/api/v1/staff/stock").cookie(employeeSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {"variantId": %d, "lastChange": null},
                            {
                              "variantId": %d,
                              "lastChange": {
                                "quantityChange": -2,
                                "reason": "count_correction",
                                "createdByName": "Chanthy Admin"
                              }
                            }
                          ]
                        }
                        """
                                .formatted(padId, mouseId));
    }

    @Test
    void aMovementTheSystemMadeHasNoName() {
        jdbc.sql(
                        """
                        insert into stock_movements (variant_id, quantity_change, stock_after, reason)
                        values (:variantId, 10, 10, 'received')
                        """)
                .param("variantId", mouseId)
                .update();

        assertThat(movements(employeeSession, 0, 20))
                .bodyJson()
                .extractingPath("$.items[0].createdByName")
                .isNull();
    }

    @Test
    void correctingACountNeedsSigningInAndARealVariant() {
        assertProblem(
                correctCount(null, 1, 0, "Counted 1"), HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        mouseId += 1000;
        assertProblem(
                correctCount(adminSession, 1, 0, "Counted 1"), HttpStatus.NOT_FOUND, "NOT_FOUND");
    }

    @Test
    void theDatabaseRefusesAZeroChangeAMissingNoteAndStockBelowZero() {
        assertRefusedByTheDatabase(0, 0, "Nothing changed");
        assertRefusedByTheDatabase(1, 1, null);
        assertRefusedByTheDatabase(-1, -1, "Below zero");
    }

    @Test
    void anAdminRecordsADamagedUnitAndItLeavesTheStock() {
        correctCount(employeeSession, 14, 0, "First count");

        assertThat(removal(adminSession, "damaged", 1, 14, "  Dropped while unboxing  "))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "quantityChange": -1,
                          "stockAfter": 13,
                          "reason": "damaged",
                          "note": "Dropped while unboxing",
                          "createdByName": "Chanthy Admin"
                        }
                        """);
        assertThat(onHand()).isEqualTo(13);
        assertThat(sumOfMovements()).isEqualTo(13);
    }

    @Test
    void aDamagedUnitMayCutIntoReservedUnitsButAGiftMayNot() {
        correctCount(employeeSession, 3, 0, "First count");
        reserve(2);

        assertProblem(
                removal(adminSession, "gift", 2, 3, "Giveaway"),
                HttpStatus.CONFLICT,
                "INSUFFICIENT_STOCK");
        assertThat(removal(adminSession, "gift", 1, 3, "Giveaway")).hasStatus(HttpStatus.CREATED);
        assertThat(removal(adminSession, "damaged", 2, 2, "Box crushed"))
                .hasStatus(HttpStatus.CREATED);

        assertThat(onHand()).isZero();
        assertThat(movementCount()).isEqualTo(3);
    }

    @Test
    void moreDamagedUnitsThanOnHandAreRefusedWithInsufficientStock() {
        correctCount(employeeSession, 2, 0, "First count");

        assertProblem(
                removal(adminSession, "damaged", 3, 2, "Box crushed"),
                HttpStatus.CONFLICT,
                "INSUFFICIENT_STOCK");

        assertThat(onHand()).isEqualTo(2);
        assertThat(movementCount()).isEqualTo(1);
    }

    @Test
    void sendingTheSameRemovalTwiceTakesTheStockOnce() {
        correctCount(employeeSession, 5, 0, "First count");

        assertThat(removal(adminSession, "damaged", 1, 5, "Cracked")).hasStatus(HttpStatus.CREATED);
        assertProblem(
                removal(adminSession, "damaged", 1, 5, "Cracked"),
                HttpStatus.CONFLICT,
                "STOCK_CHANGED");

        assertThat(onHand()).isEqualTo(4);
    }

    @Test
    void onlyAnAdminRecordsDamageOrAGiftOrListsTheManualChanges() {
        correctCount(employeeSession, 5, 0, "First count");

        assertProblem(
                removal(employeeSession, "damaged", 1, 5, "Cracked"),
                HttpStatus.FORBIDDEN,
                "FORBIDDEN");
        assertProblem(manualChanges(employeeSession), HttpStatus.FORBIDDEN, "FORBIDDEN");
        assertProblem(
                removal(null, "gift", 1, 5, "Giveaway"),
                HttpStatus.UNAUTHORIZED,
                "UNAUTHENTICATED");
        assertProblem(manualChanges(null), HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        assertThat(onHand()).isEqualTo(5);
    }

    @Test
    void anAdminRecordsDamageOnAnArchivedVariant() {
        correctCount(employeeSession, 5, 0, "First count");
        archiveMouse();

        assertThat(removal(adminSession, "damaged", 1, 5, "Cracked")).hasStatus(HttpStatus.CREATED);
    }

    @Test
    void aRemovalNeedsANoteAQuantityAndADamagedOrGiftReason() {
        correctCount(employeeSession, 5, 0, "First count");

        assertProblem(
                removal(adminSession, "damaged", 1, 5, " "),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");
        assertProblem(
                removal(adminSession, "gift", 0, 5, "Giveaway"),
                HttpStatus.BAD_REQUEST,
                "VALIDATION_FAILED");
        assertProblem(
                removal(adminSession, "sale", 1, 5, "Sold"), HttpStatus.BAD_REQUEST, "BAD_REQUEST");
        assertThat(movementCount()).isEqualTo(1);
    }

    @Test
    void theManualChangesListHasOnlyCorrectionsDamageAndGiftsNewestFirst() {
        long padId = createVariant("Desk Pad");
        correctCount(employeeSession, 14, 0, "First count");
        jdbc.sql(
                        """
                        insert into stock_movements (variant_id, quantity_change, stock_after, reason)
                        values (:variantId, 10, 10, 'received')
                        """)
                .param("variantId", padId)
                .update();
        removal(adminSession, "damaged", 1, 14, "Cracked");
        removal(adminSession, "gift", 1, 13, "Giveaway");

        assertThat(manualChanges(adminSession))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "items": [
                            {
                              "variantId": %d,
                              "productName": "Smallwolf Mouse",
                              "variantLabel": "Black",
                              "isActive": true,
                              "movement": {"reason": "gift", "quantityChange": -1, "note": "Giveaway"}
                            },
                            {"movement": {"reason": "damaged", "createdByName": "Chanthy Admin"}},
                            {"movement": {"reason": "count_correction", "createdByName": "Sophea Chan"}}
                          ],
                          "totalItems": 3,
                          "recentCount": 3
                        }
                        """
                                .formatted(mouseId));
    }

    @Test
    void aPageFarPastTheEndIsEmpty() {
        correctCount(employeeSession, 14, 0, "First count");

        assertThat(movements(adminSession, Integer.MAX_VALUE, 50))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"items": [], "page": %d, "totalItems": 1}
                        """
                                .formatted(Integer.MAX_VALUE));
        assertThat(
                        mvc.get()
                                .uri("/api/v1/staff/admin/stock/manual-changes")
                                .param("page", String.valueOf(Integer.MAX_VALUE))
                                .param("size", "50")
                                .cookie(adminSession)
                                .exchange())
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"items": [], "page": %d, "totalItems": 1, "recentCount": 1}
                        """
                                .formatted(Integer.MAX_VALUE));
    }

    @Test
    void aChangeOlderThanSevenDaysIsNotRecent() {
        insertCountCorrection(Instant.now().minus(Duration.ofDays(8)));
        insertCountCorrection(Instant.now().minus(Duration.ofDays(6)));

        assertThat(manualChanges(adminSession))
                .bodyJson()
                .isLenientlyEqualTo("{\"totalItems\": 2, \"recentCount\": 1}");
    }

    private void insertCountCorrection(Instant createdAt) {
        jdbc.sql(
                        """
                        insert into stock_movements
                            (variant_id, quantity_change, stock_after, reason, note, created_at)
                        values (:variantId, 1, 1, 'count_correction', 'Found 1', :createdAt)
                        """)
                .param("variantId", mouseId)
                .param("createdAt", Timestamp.from(createdAt))
                .update();
    }

    private MvcTestResult removal(
            Cookie session, String reason, int quantity, int onHandSeen, String note) {
        MockMvcTester.MockMvcRequestBuilder request =
                mvc.post()
                        .uri("/api/v1/staff/stock/{id}/removals", mouseId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"reason": "%s", "quantity": %d, "onHandSeen": %d, "note": "%s"}
                                """
                                        .formatted(reason, quantity, onHandSeen, note));
        return (session == null ? request : request.cookie(session)).exchange();
    }

    private MvcTestResult manualChanges(Cookie session) {
        MockMvcTester.MockMvcRequestBuilder request =
                mvc.get().uri("/api/v1/staff/admin/stock/manual-changes");
        return (session == null ? request : request.cookie(session)).exchange();
    }

    private void assertRefusedByTheDatabase(int change, int stockAfter, String note) {
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into stock_movements
                                            (variant_id, quantity_change, stock_after, reason, note)
                                        values (:variantId, :change, :stockAfter, 'count_correction', :note)
                                        """)
                                .param("variantId", mouseId)
                                .param("change", change)
                                .param("stockAfter", stockAfter)
                                .param("note", note)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private long createVariant(String productName) {
        return productService
                .create(
                        productName,
                        categoryId,
                        null,
                        180,
                        null,
                        List.of(new OptionInput("Color", List.of("Black"))),
                        List.of(
                                new VariantInput(
                                        List.of(new VariantOptionSelectionInput("Color", "Black")),
                                        new BigDecimal("29.00"))))
                .variants()
                .getFirst()
                .id();
    }

    private void archiveMouse() {
        jdbc.sql("update product_variants set is_active = false where id = :id")
                .param("id", mouseId)
                .update();
    }

    private MvcTestResult movements(Cookie session, int page, int size) {
        MockMvcTester.MockMvcRequestBuilder request =
                mvc.get()
                        .uri("/api/v1/staff/stock/{id}/movements", mouseId)
                        .param("page", String.valueOf(page))
                        .param("size", String.valueOf(size));
        return (session == null ? request : request.cookie(session)).exchange();
    }

    private MvcTestResult correctCount(
            Cookie session, int countedQuantity, int onHandSeen, String note) {
        MockMvcTester.MockMvcRequestBuilder request =
                mvc.post()
                        .uri("/api/v1/staff/stock/{id}/count-corrections", mouseId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"countedQuantity": %d, "onHandSeen": %d, "note": "%s"}
                                """
                                        .formatted(countedQuantity, onHandSeen, note));
        return (session == null ? request : request.cookie(session)).exchange();
    }

    private static void assertProblem(MvcTestResult result, HttpStatus status, String code) {
        assertThat(result)
                .hasStatus(status)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo(code);
    }

    private int onHand() {
        return jdbc.sql("select stock_on_hand from product_variants where id = :id")
                .param("id", mouseId)
                .query(Integer.class)
                .single();
    }

    private int sumOfMovements() {
        return jdbc.sql("select sum(quantity_change) from stock_movements where variant_id = :id")
                .param("id", mouseId)
                .query(Integer.class)
                .single();
    }

    private int movementCount() {
        return jdbc.sql("select count(*) from stock_movements").query(Integer.class).single();
    }

    private void reserve(int quantity) {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values ('ST-260101-0001', 'website', 'pending', :businessDate, 4100.00)
                        """)
                .param("businessDate", LocalDate.of(2026, 1, 1))
                .update();
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values ((select max(id) from orders), :variantId, 'Mouse', 'Black',
                                :quantity, 0, 0, 0)
                        """)
                .param("variantId", mouseId)
                .param("quantity", quantity)
                .update();
        jdbc.sql(
                        """
                        insert into stock_reservations (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        values ((select max(id) from orders), (select max(id) from order_items), :variantId, :quantity, 'active', :expiresAt)
                        """)
                .param("variantId", mouseId)
                .param("quantity", quantity)
                .param("expiresAt", Timestamp.from(Instant.now().plusSeconds(1800)))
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
        return jdbc.sql("select id from staff where username = :username")
                .param("username", username)
                .query(Long.class)
                .single();
    }

    private Cookie signIn(String username) {
        MvcTestResult result =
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
        assertThat(result).hasStatusOk();
        return result.getResponse().getCookie("SESSION");
    }
}
