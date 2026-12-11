package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.AfterEach;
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

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class SupplierApiTest {

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from stock_receipt_items").update();
        jdbc.sql("delete from stock_receipts").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
        jdbc.sql("delete from suppliers").update();
        jdbc.sql("delete from staff").update();
    }

    @Test
    void staffEndpointsRequireAuthentication() {
        assertThat(mvc.get().uri("/api/v1/staff/suppliers"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createNormalizesPhoneAndTelegramAndSearchFindsMatches() {
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Sun Tech Supply",
                                          "phone": "012 345 678",
                                          "telegram": "https://t.me/suntechsupply",
                                          "note": "Cables, mice and accessories."
                                        }
                                        """))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Sun Tech Supply",
                          "phone": "+85512345678",
                          "telegram": "suntechsupply",
                          "note": "Cables, mice and accessories.",
                          "defaultProductCount": 0,
                          "arrivalCount": 0,
                          "lastArrivalAt": null
                        }
                        """);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Aula Official Store",
                                          "telegram": "@aula_kh"
                                        }
                                        """))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.telegram")
                .isEqualTo("aula_kh");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Aula Other Store",
                                          "telegram": "aulaxkh"
                                        }
                                        """))
                .hasStatus(HttpStatus.CREATED);

        assertThat(mvc.get().uri("/api/v1/staff/suppliers"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(3);

        assertThat(mvc.get().uri("/api/v1/staff/suppliers").param("q", "12345678"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[0].name")
                .isEqualTo("Sun Tech Supply");

        assertThat(mvc.get().uri("/api/v1/staff/suppliers").param("q", "012 345 678"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[0].name")
                .isEqualTo("Sun Tech Supply");

        assertThat(mvc.get().uri("/api/v1/staff/suppliers").param("q", "+855 12 345"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[0].name")
                .isEqualTo("Sun Tech Supply");

        // Underscore in Telegram username is escaped, so @aula_kh does not match aulaxkh.
        assertThat(mvc.get().uri("/api/v1/staff/suppliers").param("q", "@aula_kh"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(1);
        assertThat(mvc.get().uri("/api/v1/staff/suppliers").param("q", "@aula_kh"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[0].name")
                .isEqualTo("Aula Official Store");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void createRejectsBlankNameInvalidPhoneAndInvalidTelegram() {
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "" }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "   " }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "code": "VALIDATION_FAILED",
                          "errors": [{ "field": "name", "message": "Enter a name." }]
                        }
                        """);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Bad Phone", "phone": "0123" }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_PHONE");

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Bad Telegram", "telegram": "ab" }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_TELEGRAM");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void updateEditsDetailsClearsOptionalFieldsAndRejectsUnknownId() {
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Orient Cable Co.",
                                          "phone": "023 880 412",
                                          "telegram": "orientcable",
                                          "note": "Initial note"
                                        }
                                        """))
                .hasStatus(HttpStatus.CREATED);

        long id =
                jdbc.sql("select id from suppliers where name = 'Orient Cable Co.'")
                        .query(Long.class)
                        .single();

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/suppliers/{id}", id)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "name": "Orient Cable Supply",
                                          "phone": "096 555 0142",
                                          "telegram": "",
                                          "note": ""
                                        }
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Orient Cable Supply",
                          "phone": "+855965550142",
                          "telegram": null,
                          "note": null
                        }
                        """);

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/suppliers/{id}", 999999)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Missing" }
                                        """))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void listAndUpdateReportDistinctArrivalCountAndLastArrivalAt() {
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/suppliers")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Khor Tech" }
                                        """))
                .hasStatus(HttpStatus.CREATED);

        long supplierId =
                jdbc.sql("select id from suppliers where name = 'Khor Tech'")
                        .query(Long.class)
                        .single();

        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role)
                        values ('Test Admin', 'test_admin', 'hash', 'admin')
                        """)
                .update();
        long staffId =
                jdbc.sql("select id from staff where username = 'test_admin'")
                        .query(Long.class)
                        .single();

        jdbc.sql("insert into categories (name, slug) values ('Cables', 'cables')").update();
        long categoryId =
                jdbc.sql("select id from categories where slug = 'cables'")
                        .query(Long.class)
                        .single();

        jdbc.sql(
                        """
                        insert into products (category_id, name, slug)
                        values (:categoryId, 'USB-C Cable', 'usb-c-cable')
                        """)
                .param("categoryId", categoryId)
                .update();
        long productId =
                jdbc.sql("select id from products where slug = 'usb-c-cable'")
                        .query(Long.class)
                        .single();

        jdbc.sql(
                        """
                        insert into product_variants (product_id, sku, price)
                        values (:productId, 'USBC-1M', 5.00)
                        """)
                .param("productId", productId)
                .update();
        long variantId =
                jdbc.sql("select id from product_variants where sku = 'USBC-1M'")
                        .query(Long.class)
                        .single();

        OffsetDateTime older = OffsetDateTime.parse("2026-12-05T03:00:00Z");
        OffsetDateTime newer = OffsetDateTime.parse("2026-12-09T08:30:00Z");
        jdbc.sql(
                        """
                        insert into stock_receipts (receipt_code, received_by, received_at)
                        values ('REC-001', :staffId, :receivedAt)
                        """)
                .param("staffId", staffId)
                .param("receivedAt", older)
                .update();
        long receipt1 =
                jdbc.sql("select id from stock_receipts where receipt_code = 'REC-001'")
                        .query(Long.class)
                        .single();

        jdbc.sql(
                        """
                        insert into stock_receipts (receipt_code, received_by, received_at)
                        values ('REC-002', :staffId, :receivedAt)
                        """)
                .param("staffId", staffId)
                .param("receivedAt", newer)
                .update();
        long receipt2 =
                jdbc.sql("select id from stock_receipts where receipt_code = 'REC-002'")
                        .query(Long.class)
                        .single();

        // Two lines in REC-001 + one line in REC-002 should count as 2 distinct arrivals.
        jdbc.sql(
                        """
                        insert into stock_receipt_items
                          (receipt_id, variant_id, supplier_id, quantity, stock_before, avg_cost_before)
                        values (:receiptId, :variantId, :supplierId, 5, 0, 0)
                        """)
                .param("receiptId", receipt1)
                .param("variantId", variantId)
                .param("supplierId", supplierId)
                .update();
        jdbc.sql(
                        """
                        insert into stock_receipt_items
                          (receipt_id, variant_id, supplier_id, quantity, stock_before, avg_cost_before)
                        values (:receiptId, :variantId, :supplierId, 3, 5, 0)
                        """)
                .param("receiptId", receipt1)
                .param("variantId", variantId)
                .param("supplierId", supplierId)
                .update();
        jdbc.sql(
                        """
                        insert into stock_receipt_items
                          (receipt_id, variant_id, supplier_id, quantity, stock_before, avg_cost_before)
                        values (:receiptId, :variantId, :supplierId, 10, 8, 0)
                        """)
                .param("receiptId", receipt2)
                .param("variantId", variantId)
                .param("supplierId", supplierId)
                .update();

        assertThat(mvc.get().uri("/api/v1/staff/suppliers"))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        [
                          {
                            "name": "Khor Tech",
                            "arrivalCount": 2,
                            "lastArrivalAt": "2026-12-09T08:30:00Z"
                          }
                        ]
                        """);

        assertThat(
                        mvc.patch()
                                .uri("/api/v1/staff/suppliers/{id}", supplierId)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Khor Tech Co." }
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "Khor Tech Co.",
                          "arrivalCount": 2,
                          "lastArrivalAt": "2026-12-09T08:30:00Z"
                        }
                        """);
    }
}
