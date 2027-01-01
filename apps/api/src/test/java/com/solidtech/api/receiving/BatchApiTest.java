package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.platform.time.StoreTime;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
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
 * RCV-6 (#128): admin-only batches, daily {@code B-YYMMDD-NN} code numbering, parcel management,
 * split orders, mark sent, RCV-5 batch-lock integration, and DBML CHECK constraints. Runs against
 * both PostgreSQL and Oracle 23ai.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class BatchApiTest {

    private static final String SESSION = "/api/v1/staff/session";
    private static final String TOPUPS = "/api/v1/staff/cny-topups";
    private static final String ORDERS = "/api/v1/staff/china-orders";
    private static final String FORWARDERS = "/api/v1/staff/forwarders";
    private static final String BATCHES = "/api/v1/staff/batches";
    private static final String SESSION_COOKIE = "SESSION";
    private static final DateTimeFormatter YYMMDD = DateTimeFormatter.ofPattern("yyMMdd");
    // Test-only passwords for throwaway accounts in a throwaway database.
    private static final String ADMIN_PASSWORD = "Shelf-Blue-41";
    private static final String EMPLOYEE_PASSWORD = "Counter-Desk-62";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JsonMapper jsonMapper;
    @Autowired StoreTime storeTime;

    private Long adminId;
    private Cookie adminSession;
    private Cookie employeeSession;
    private Long lodaId;
    private Long cttId;
    private Long mouseVariantId;

    @BeforeEach
    void setUp() throws Exception {
        adminId = insertStaff("Chanthy Admin", "chanthy", ADMIN_PASSWORD, "admin");
        insertStaff("Sophea Chan", "sophea", EMPLOYEE_PASSWORD, "employee");
        adminSession = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        employeeSession = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        lodaId =
                jdbc.sql("select id from forwarders where name = 'LODA'")
                        .query(Long.class)
                        .single();
        cttId = jdbc.sql("select id from forwarders where name = 'CTT'").query(Long.class).single();

        Long categoryId = createCategory("Accessories");
        mouseVariantId = createProductVariant(categoryId, "Smallwolf Mouse", "25.00");
        createTopup("2026-12-10", "500.00", "3280.00");
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from batch_parcels").update();
        jdbc.sql("delete from batches").update();
        jdbc.sql("delete from forwarders").update();
        jdbc.sql(
                        "insert into forwarders (name, fee_basis, is_active, note) values ('LODA', 'weight', true, null)")
                .update();
        jdbc.sql(
                        "insert into forwarders (name, fee_basis, is_active, note) values ('CTT', 'volume', true, null)")
                .update();
        jdbc.sql("delete from china_tracking_numbers").update();
        jdbc.sql("delete from china_order_items").update();
        jdbc.sql("delete from china_orders").update();
        jdbc.sql("delete from cny_topups").update();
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
    void createBatchGeneratesDailyPhnomPenhCodeAndDefaultsAndOverridesFeeBasis() throws Exception {
        LocalDate today = storeTime.today();
        String todayPrefix = "B-" + today.format(YYMMDD) + "-";
        String yesterdayCode = "B-" + today.minusDays(1).format(YYMMDD) + "-09";

        // A batch from yesterday must not affect today's numbering.
        jdbc.sql(
                        """
                        insert into batches (batch_code, forwarder_id, fee_basis, status, created_by)
                        values (:code, :forwarderId, 'weight', 'collecting', :createdBy)
                        """)
                .param("code", yesterdayCode)
                .param("forwarderId", lodaId)
                .param("createdBy", adminId)
                .update();

        MvcTestResult first =
                mvc.post()
                        .uri(BATCHES)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "forwarderId": %d,
                                  "forwarderTracking": "  LD-001  ",
                                  "totalWeightKg": "4.25",
                                  "note": "First batch"
                                }
                                """
                                        .formatted(lodaId))
                        .exchange();

        assertThat(first)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "batchCode": "%s01",
                          "forwarderId": %d,
                          "forwarderName": "LODA",
                          "feeBasis": "weight",
                          "forwarderTracking": "LD-001",
                          "status": "collecting",
                          "totalWeightKg": "4.250",
                          "note": "First batch",
                          "editable": true
                        }
                        """
                                .formatted(todayPrefix, lodaId));

        // Second batch today overrides CTT's default volume with weight -> -02.
        MvcTestResult second =
                mvc.post()
                        .uri(BATCHES)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "forwarderId": %d,
                                  "feeBasis": "weight"
                                }
                                """
                                        .formatted(cttId))
                        .exchange();

        assertThat(second)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "batchCode": "%s02",
                          "forwarderId": %d,
                          "forwarderName": "CTT",
                          "feeBasis": "weight",
                          "status": "collecting"
                        }
                        """
                                .formatted(todayPrefix, cttId));
        Long secondId =
                jsonMapper.readTree(second.getResponse().getContentAsString()).get("id").asLong();

        // Admin can edit feeBasis, tracking, totalWeightKg and note before costing.
        MvcTestResult edited =
                mvc.put()
                        .uri(BATCHES + "/{id}", secondId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "feeBasis": "volume",
                                  "forwarderTracking": "CTT-882",
                                  "totalWeightKg": "12.5",
                                  "note": "Switched to volume"
                                }
                                """)
                        .exchange();
        assertThat(edited)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "feeBasis": "volume",
                          "forwarderTracking": "CTT-882",
                          "totalWeightKg": "12.500",
                          "note": "Switched to volume"
                        }
                        """
                                .formatted(secondId));
    }

    @Test
    void archivedOrUnknownForwarderIsRefusedOnCreateBatch() {
        assertThat(
                        mvc.post()
                                .uri(FORWARDERS + "/{id}/archive", lodaId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk();

        var archivedCall =
                mvc.post()
                        .uri(BATCHES)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "forwarderId": %d }
                                """
                                        .formatted(lodaId));
        assertThat(archivedCall)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORWARDER_ARCHIVED");

        var unknownCall =
                mvc.post()
                        .uri(BATCHES)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "forwarderId": 999999 }
                                """);
        assertThat(unknownCall)
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORWARDER_NOT_FOUND");
    }

    @Test
    void parcelRulesSplitOrdersDuplicateRefusedOnlyOrderedAllowedAndRemovalKeepsOrderOrdered()
            throws Exception {
        Long orderA = createChinaOrder("PDD-A-001", "2026-12-12");
        Long orderB = createChinaOrder("PDD-B-002", "2026-12-13");
        Long cancelledOrder = createChinaOrder("PDD-C-003", "2026-12-14");
        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/cancel", cancelledOrder)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatusOk();

        Long batch1 = createBatch(lodaId);
        Long batch2 = createBatch(cttId);

        // Add orderA to batch1 with weight.
        MvcTestResult added1 =
                mvc.post()
                        .uri(BATCHES + "/{id}/parcels", batch1)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "chinaOrderId": %d, "weightKg": "1.75" }
                                """
                                        .formatted(orderA))
                        .exchange();
        assertThat(added1)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "batchId": %d,
                          "chinaOrderId": %d,
                          "platformOrderNo": "PDD-A-001",
                          "chinaOrderStatus": "ordered",
                          "weightKg": "1.750"
                        }
                        """
                                .formatted(batch1, orderA));
        Long parcel1Id =
                jsonMapper.readTree(added1.getResponse().getContentAsString()).get("id").asLong();

        // Duplicate order in the same batch is refused with 400 BATCH_PARCEL_DUPLICATE.
        var dupSameBatch =
                mvc.post()
                        .uri(BATCHES + "/{id}/parcels", batch1)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "chinaOrderId": %d }
                                """
                                        .formatted(orderA));
        assertThat(dupSameBatch)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_PARCEL_DUPLICATE");

        // Same order in ANOTHER batch (split order) is allowed.
        var splitOrder =
                mvc.post()
                        .uri(BATCHES + "/{id}/parcels", batch2)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "chinaOrderId": %d }
                                """
                                        .formatted(orderA));
        assertThat(splitOrder).hasStatus(HttpStatus.CREATED);

        // Cancelled China order is refused with 400 CHINA_ORDER_NOT_ORDERED.
        var cancelledAdd =
                mvc.post()
                        .uri(BATCHES + "/{id}/parcels", batch1)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "chinaOrderId": %d }
                                """
                                        .formatted(cancelledOrder));
        assertThat(cancelledAdd)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_NOT_ORDERED");

        // Non-positive weight is rejected by validation.
        var zeroWeight =
                mvc.put()
                        .uri(BATCHES + "/{id}/parcels/{parcelId}", batch1, parcel1Id)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "weightKg": "0" }
                                """);
        assertThat(zeroWeight)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        // Update parcel weight, then clear it to null.
        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batch1, parcel1Id)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "weightKg": "2.125" }
                                        """))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.weightKg")
                .isEqualTo("2.125");

        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batch1, parcel1Id)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "weightKg": null }
                                        """))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.weightKg")
                .isNull();

        // Add orderB to batch1, then remove orderB -> China order stays ordered.
        MvcTestResult addedB =
                mvc.post()
                        .uri(BATCHES + "/{id}/parcels", batch1)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "chinaOrderId": %d }
                                """
                                        .formatted(orderB))
                        .exchange();
        Long parcelBId =
                jsonMapper.readTree(addedB.getResponse().getContentAsString()).get("id").asLong();

        assertThat(
                        mvc.delete()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batch1, parcelBId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(mvc.get().uri(ORDERS + "/{id}", orderB).cookie(adminSession))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.status")
                .isEqualTo("ordered");
    }

    @Test
    void markSentAllowsEmptyBatchValidatesDateAndAllowsCorrectionUntilReceiving() throws Exception {
        LocalDate today = storeTime.today();
        LocalDate yesterday = today.minusDays(1);
        LocalDate tomorrow = today.plusDays(1);

        // Setting sentOn while the batch is still collecting is refused with 409
        // BATCH_SENT_DATE_LOCKED.
        Long emptyBatchId = createBatch(lodaId);
        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "weight", "sentOn": "%s" }
                                        """
                                                .formatted(today)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_SENT_DATE_LOCKED");

        // Sending an empty batch with a future date is refused with 400 BATCH_SENT_DATE_IN_FUTURE.
        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/send", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "sentOn": "%s" }
                                        """
                                                .formatted(tomorrow)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_SENT_DATE_IN_FUTURE");

        // An empty batch with today's date can be sent.
        MvcTestResult sentEmpty =
                mvc.post()
                        .uri(BATCHES + "/{id}/send", emptyBatchId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "sentOn": "%s" }
                                """
                                        .formatted(today))
                        .exchange();
        assertThat(sentEmpty)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "status": "sent",
                          "sentOn": "%s",
                          "editable": true
                        }
                        """
                                .formatted(emptyBatchId, today));

        // Sending again returns 409 BATCH_NOT_COLLECTING.
        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/send", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "sentOn": "%s" }
                                        """
                                                .formatted(today)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_NOT_COLLECTING");

        // Correcting sentOn while sent rejects a future date and accepts an earlier date.
        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "weight", "sentOn": "%s" }
                                        """
                                                .formatted(tomorrow)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_SENT_DATE_IN_FUTURE");

        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "weight", "sentOn": "%s" }
                                        """
                                                .formatted(yesterday)))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.sentOn")
                .isEqualTo(yesterday.toString());

        // Once receiving has started, changing sentOn is refused with 409 BATCH_SENT_DATE_LOCKED.
        jdbc.sql(
                        """
                        update batches
                        set status = 'receiving', arrived_on = :arrivedOn
                        where id = :id
                        """)
                .param("arrivedOn", today)
                .param("id", emptyBatchId)
                .update();

        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "weight", "sentOn": "%s" }
                                        """
                                                .formatted(today)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_SENT_DATE_LOCKED");

        // Saving other details on a receiving batch with the same sentOn succeeds.
        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", emptyBatchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "weight", "sentOn": "%s", "forwarderTracking": "LD-RCV-1" }
                                        """
                                                .formatted(yesterday)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "sentOn": "%s",
                          "forwarderTracking": "LD-RCV-1"
                        }
                        """
                                .formatted(emptyBatchId, yesterday));
    }

    @Test
    void getBatchReturnsParcelTotalsItemsAndTrackingAndRefusesUnknownOrArrivedOrders()
            throws Exception {
        Long batchId = createBatch(lodaId);
        // Order: 5 * 30.00 = 150.00 CNY + 10.00 shipping = 160.00 CNY; top-up rate = 3280 / 500 =
        // 6.56 -> 160 / 6.56 = 24.39 USD.
        MvcTestResult orderRes =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "PDD-DETAIL-1",
                                  "orderedOn": "2026-12-18",
                                  "chinaShippingCny": "10.00",
                                  "items": [
                                    { "variantId": %d, "quantity": 5, "unitPriceCny": "30.00" }
                                  ]
                                }
                                """
                                        .formatted(mouseVariantId))
                        .exchange();
        assertThat(orderRes).hasStatus(HttpStatus.CREATED);
        Long orderId =
                jsonMapper.readTree(orderRes.getResponse().getContentAsString()).get("id").asLong();

        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/tracking-numbers", orderId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "carrier": "ZTO Express", "trackingNo": "ZTO-778899" }
                                        """))
                .hasStatus(HttpStatus.CREATED);

        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/parcels", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "chinaOrderId": %d, "weightKg": "1.25" }
                                        """
                                                .formatted(orderId)))
                .hasStatus(HttpStatus.CREATED);

        MvcTestResult detail =
                mvc.get().uri(BATCHES + "/{id}", batchId).cookie(adminSession).exchange();
        assertThat(detail)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "forwarderName": "LODA",
                          "status": "collecting",
                          "parcels": [
                            {
                              "chinaOrderId": %d,
                              "platformOrderNo": "PDD-DETAIL-1",
                              "itemCount": 1,
                              "totalQuantity": 5,
                              "totalCny": "160.00",
                              "totalUsd": "24.39",
                              "weightKg": "1.250",
                              "itemsSummary": [
                                {
                                  "productName": "Smallwolf Mouse",
                                  "variantLabel": "Black",
                                  "quantity": 5
                                }
                              ],
                              "trackingNumbers": [
                                {
                                  "carrier": "ZTO Express",
                                  "trackingNo": "ZTO-778899"
                                }
                              ]
                            }
                          ]
                        }
                        """
                                .formatted(batchId, orderId));

        // Unknown China order -> 404 CHINA_ORDER_NOT_FOUND.
        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/parcels", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "chinaOrderId": 999999 }
                                        """))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_NOT_FOUND");

        // Arrived China order -> 400 CHINA_ORDER_NOT_ORDERED.
        Long arrivedOrderId = createChinaOrder("PDD-ARRIVED-1", "2026-12-18");
        jdbc.sql("update china_orders set status = 'arrived' where id = :id")
                .param("id", arrivedOrderId)
                .update();
        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/parcels", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "chinaOrderId": %d }
                                        """
                                                .formatted(arrivedOrderId)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_NOT_ORDERED");
    }

    @Test
    void concurrentCancelAndAddParcelExactlyOneSucceeds() throws Exception {
        Long batchId = createBatch(lodaId);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 5; i++) {
                Long orderId = createChinaOrder("PDD-RACE-" + i, "2026-12-18");
                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch start = new CountDownLatch(1);

                Future<Integer> cancelFuture =
                        pool.submit(() -> {
                            ready.countDown();
                            start.await(5, TimeUnit.SECONDS);
                            return mvc.post()
                                    .uri(ORDERS + "/{id}/cancel", orderId)
                                    .cookie(adminSession)
                                    .with(csrf())
                                    .exchange()
                                    .getResponse()
                                    .getStatus();
                        });
                Future<Integer> addFuture =
                        pool.submit(() -> {
                            ready.countDown();
                            start.await(5, TimeUnit.SECONDS);
                            return mvc.post()
                                    .uri(BATCHES + "/{id}/parcels", batchId)
                                    .cookie(adminSession)
                                    .with(csrf())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            """
                                            { "chinaOrderId": %d }
                                            """
                                                    .formatted(orderId))
                                    .exchange()
                                    .getResponse()
                                    .getStatus();
                        });

                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                start.countDown();

                int cancelStatus = cancelFuture.get(15, TimeUnit.SECONDS);
                int addStatus = addFuture.get(15, TimeUnit.SECONDS);

                // Either cancel won (200 + 400) or addParcel won (409 + 201), never both.
                boolean cancelWon = cancelStatus == 200 && addStatus == 400;
                boolean addWon = cancelStatus == 409 && addStatus == 201;
                assertThat(cancelWon || addWon)
                        .as("cancel=%d add=%d on attempt %d", cancelStatus, addStatus, i)
                        .isTrue();

                String finalStatus =
                        jdbc.sql("select status from china_orders where id = :id")
                                .param("id", orderId)
                                .query(String.class)
                                .single();
                long parcelRows =
                        jdbc.sql("select count(*) from batch_parcels where china_order_id = :id")
                                .param("id", orderId)
                                .query(Long.class)
                                .single();
                if (cancelWon) {
                    assertThat(finalStatus).isEqualTo("cancelled");
                    assertThat(parcelRows).isZero();
                } else {
                    assertThat(finalStatus).isEqualTo("ordered");
                    assertThat(parcelRows).isEqualTo(1L);
                }
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void chinaOrderBatchLookupEnforcesInBatchAndInCostedBatchAndBlocksCostedMutations()
            throws Exception {
        Long orderId = createChinaOrder("PDD-LOCK-1", "2026-12-18");
        Long otherOrderId = createChinaOrder("PDD-LOCK-2", "2026-12-18");
        Long batchId = createBatch(lodaId);

        MvcTestResult parcelRes =
                mvc.post()
                        .uri(BATCHES + "/{id}/parcels", batchId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "chinaOrderId": %d }
                                """
                                        .formatted(orderId))
                        .exchange();
        Long parcelId =
                jsonMapper
                        .readTree(parcelRes.getResponse().getContentAsString())
                        .get("id")
                        .asLong();

        // RCV-5 guard: order in a batch cannot be cancelled (CHINA_ORDER_IN_BATCH).
        assertThat(
                        mvc.post()
                                .uri(ORDERS + "/{id}/cancel", orderId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_IN_BATCH");

        // Mark batch costed directly to verify both batch immutability and RCV-5 costed lock.
        jdbc.sql(
                        """
                        update batches
                        set status = 'costed',
                            sent_on = :sentOn,
                            arrived_on = :arrivedOn,
                            fee_usd = 10.00,
                            costed_by = :costedBy,
                            costed_at = current_timestamp
                        where id = :id
                        """)
                .param("sentOn", LocalDate.of(2026, 12, 19))
                .param("arrivedOn", LocalDate.of(2026, 12, 22))
                .param("costedBy", adminId)
                .param("id", batchId)
                .update();

        // RCV-5 guard: order in a costed batch cannot be edited (CHINA_ORDER_IN_COSTED_BATCH).
        assertThat(
                        mvc.patch()
                                .uri(ORDERS + "/{id}", orderId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "platformOrderNo": "PDD-LOCK-1",
                                          "orderedOn": "2026-12-18",
                                          "items": [
                                            { "variantId": %d, "quantity": 5, "unitPriceCny": "30.00" }
                                          ]
                                        }
                                        """
                                                .formatted(mouseVariantId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CHINA_ORDER_IN_COSTED_BATCH");

        // Batch mutations are all blocked once costed.
        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "volume" }
                                        """))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_NOT_EDITABLE");

        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/parcels", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "chinaOrderId": %d }
                                        """
                                                .formatted(otherOrderId)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_NOT_EDITABLE");

        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batchId, parcelId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "weightKg": "2.000" }
                                        """))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_NOT_EDITABLE");

        assertThat(
                        mvc.delete()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batchId, parcelId)
                                .cookie(adminSession)
                                .with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_NOT_EDITABLE");
    }

    @Test
    void listBatchesFiltersByStatusForwarderAndSearch() throws Exception {
        Long batch1 = createBatch(lodaId);
        Long batch2 = createBatch(cttId);
        Long orderId = createChinaOrder("PDD-FLT-1", "2026-12-18");

        assertThat(
                        mvc.put()
                                .uri(BATCHES + "/{id}", batch2)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "volume", "forwarderTracking": "CTT-XYZ-99" }
                                        """))
                .hasStatusOk();
        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/parcels", batch2)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "chinaOrderId": %d }
                                        """
                                                .formatted(orderId)))
                .hasStatus(HttpStatus.CREATED);
        assertThat(
                        mvc.post()
                                .uri(BATCHES + "/{id}/send", batch2)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "sentOn": "2026-12-20" }
                                        """))
                .hasStatusOk();

        MvcTestResult sentOnly =
                mvc.get().uri(BATCHES + "?status=sent").cookie(adminSession).exchange();
        assertThat(sentOnly).hasStatusOk();
        JsonNode sentJson = jsonMapper.readTree(sentOnly.getResponse().getContentAsString());
        assertThat(sentJson.get("items")).hasSize(1);
        assertThat(sentJson.get("items").get(0).get("id").asLong()).isEqualTo(batch2);
        assertThat(sentJson.get("items").get(0).get("parcelCount").asInt()).isEqualTo(1);

        MvcTestResult searchTracking =
                mvc.get().uri(BATCHES + "?q=xyz-99").cookie(adminSession).exchange();
        JsonNode searchJson =
                jsonMapper.readTree(searchTracking.getResponse().getContentAsString());
        assertThat(searchJson.get("items")).hasSize(1);
        assertThat(searchJson.get("items").get(0).get("id").asLong()).isEqualTo(batch2);

        MvcTestResult byForwarder =
                mvc.get()
                        .uri(BATCHES + "?forwarderId={fid}", lodaId)
                        .cookie(adminSession)
                        .exchange();
        JsonNode forwarderJson =
                jsonMapper.readTree(byForwarder.getResponse().getContentAsString());
        assertThat(forwarderJson.get("items")).hasSize(1);
        assertThat(forwarderJson.get("items").get(0).get("id").asLong()).isEqualTo(batch1);
    }

    @Test
    void employeeGets403AndUnauthenticatedGets401OnAllBatchEndpoints() throws Exception {
        Long batchId = createBatch(lodaId);
        Long orderId = createChinaOrder("PDD-SEC-1", "2026-12-18");

        assertThat(mvc.get().uri(BATCHES))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");

        List<MockMvcTester.MockMvcRequestBuilder> employeeCalls =
                List.of(
                        mvc.get().uri(BATCHES).cookie(employeeSession),
                        mvc.get().uri(BATCHES + "/{id}", batchId).cookie(employeeSession),
                        mvc.post()
                                .uri(BATCHES)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "forwarderId": %d }
                                        """
                                                .formatted(lodaId)),
                        mvc.put()
                                .uri(BATCHES + "/{id}", batchId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "feeBasis": "weight" }
                                        """),
                        mvc.post()
                                .uri(BATCHES + "/{id}/send", batchId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "sentOn": "2026-12-20" }
                                        """),
                        mvc.post()
                                .uri(BATCHES + "/{id}/parcels", batchId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "chinaOrderId": %d }
                                        """
                                                .formatted(orderId)),
                        mvc.put()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batchId, 1L)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "weightKg": "1.000" }
                                        """),
                        mvc.delete()
                                .uri(BATCHES + "/{id}/parcels/{parcelId}", batchId, 1L)
                                .cookie(employeeSession)
                                .with(csrf()));

        for (var call : employeeCalls) {
            assertThat(call)
                    .hasStatus(HttpStatus.FORBIDDEN)
                    .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("FORBIDDEN");
        }
    }

    @Test
    void dbmlCheckConstraintsHoldOnBothDatabases() throws Exception {
        Long batchId = createBatch(lodaId);
        Long orderId = createChinaOrder("PDD-CHK-1", "2026-12-18");

        // batches_sent_on_check: sent without sent_on is refused.
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batches (batch_code, forwarder_id, fee_basis, status, created_by)
                                        values ('B-261201-91', :fid, 'weight', 'sent', :uid)
                                        """)
                                .param("fid", lodaId)
                                .param("uid", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        // batches_arrived_on_check: receiving without arrived_on is refused.
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batches (batch_code, forwarder_id, fee_basis, status, sent_on, created_by)
                                        values ('B-261201-92', :fid, 'weight', 'receiving', :sentOn, :uid)
                                        """)
                                .param("fid", lodaId)
                                .param("sentOn", LocalDate.of(2026, 12, 1))
                                .param("uid", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        // batches_dates_check: arrived_on before sent_on is refused.
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batches (batch_code, forwarder_id, fee_basis, status, sent_on, arrived_on, created_by)
                                        values ('B-261201-93', :fid, 'weight', 'receiving', :sentOn, :arrivedOn, :uid)
                                        """)
                                .param("fid", lodaId)
                                .param("sentOn", LocalDate.of(2026, 12, 5))
                                .param("arrivedOn", LocalDate.of(2026, 12, 4))
                                .param("uid", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        // batches_costed_check: costed without fee_usd/costed_by/costed_at is refused.
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batches (batch_code, forwarder_id, fee_basis, status, sent_on, arrived_on, created_by)
                                        values ('B-261201-94', :fid, 'weight', 'costed', :sentOn, :arrivedOn, :uid)
                                        """)
                                .param("fid", lodaId)
                                .param("sentOn", LocalDate.of(2026, 12, 5))
                                .param("arrivedOn", LocalDate.of(2026, 12, 6))
                                .param("uid", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        // batches_total_weight_kg_check and batches_fee_usd_check.
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batches (batch_code, forwarder_id, fee_basis, total_weight_kg, created_by)
                                        values ('B-261201-95', :fid, 'weight', 0, :uid)
                                        """)
                                .param("fid", lodaId)
                                .param("uid", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batches (batch_code, forwarder_id, fee_basis, fee_usd, created_by)
                                        values ('B-261201-96', :fid, 'weight', -1.00, :uid)
                                        """)
                                .param("fid", lodaId)
                                .param("uid", adminId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        // batch_parcels_weight_kg_check and batch_parcels_fee_share_usd_check.
        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batch_parcels (batch_id, china_order_id, weight_kg)
                                        values (:bid, :oid, 0)
                                        """)
                                .param("bid", batchId)
                                .param("oid", orderId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() ->
                        jdbc.sql(
                                        """
                                        insert into batch_parcels (batch_id, china_order_id, fee_share_usd)
                                        values (:bid, :oid, -0.01)
                                        """)
                                .param("bid", batchId)
                                .param("oid", orderId)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private Long createBatch(Long forwarderId) throws Exception {
        MvcTestResult result =
                mvc.post()
                        .uri(BATCHES)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "forwarderId": %d }
                                """
                                        .formatted(forwarderId))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private Long createChinaOrder(String orderNo, String orderedOn) throws Exception {
        MvcTestResult result =
                mvc.post()
                        .uri(ORDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "platform": "pinduoduo",
                                  "platformOrderNo": "%s",
                                  "orderedOn": "%s",
                                  "items": [
                                    { "variantId": %d, "quantity": 5, "unitPriceCny": "30.00" }
                                  ]
                                }
                                """
                                        .formatted(orderNo, orderedOn, mouseVariantId))
                        .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private void createTopup(String date, String usd, String cny) {
        assertThat(
                        mvc.post()
                                .uri(TOPUPS)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "toppedUpOn": "%s", "usdAmount": "%s", "cnyAmount": "%s" }
                                        """
                                                .formatted(date, usd, cny)))
                .hasStatus(HttpStatus.CREATED);
    }

    private Long createCategory(String name) throws Exception {
        MvcTestResult res =
                mvc.post()
                        .uri("/api/v1/staff/categories")
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "name": "%s" }
                                """
                                        .formatted(name))
                        .exchange();
        assertThat(res).hasStatus(HttpStatus.CREATED);
        return jsonMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private Long createProductVariant(Long categoryId, String name, String price) throws Exception {
        MvcTestResult res =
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
                                  "warrantyDays": 90,
                                  "options": [
                                    { "name": "Color", "values": ["Black"] }
                                  ],
                                  "variants": [
                                    {
                                      "price": "%s",
                                      "optionValues": [
                                        { "optionName": "Color", "value": "Black" }
                                      ]
                                    }
                                  ]
                                }
                                """
                                        .formatted(name, categoryId, price))
                        .exchange();
        assertThat(res).hasStatus(HttpStatus.CREATED);
        return jsonMapper
                .readTree(res.getResponse().getContentAsString())
                .get("variants")
                .get(0)
                .get("id")
                .asLong();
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
                                { "username": "%s", "password": "%s" }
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
}
