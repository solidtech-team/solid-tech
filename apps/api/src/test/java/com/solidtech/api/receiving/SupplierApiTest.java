package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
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
        jdbc.sql("delete from suppliers").update();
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

        assertThat(mvc.get().uri("/api/v1/staff/suppliers"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.length()")
                .isEqualTo(2);

        assertThat(mvc.get().uri("/api/v1/staff/suppliers").param("q", "12345678"))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[0].name")
                .isEqualTo("Sun Tech Supply");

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
}
