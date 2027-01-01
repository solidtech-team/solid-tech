package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import java.util.List;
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
 * RCV-6 (#128): admin-only forwarders CRUD, archive/unarchive, LODA/CTT seed rows, and CHECK
 * constraints. Runs against both PostgreSQL and Oracle 23ai.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class ForwarderApiTest {

    private static final String SESSION = "/api/v1/staff/session";
    private static final String FORWARDERS = "/api/v1/staff/forwarders";
    private static final String BATCHES = "/api/v1/staff/batches";
    private static final String SESSION_COOKIE = "SESSION";
    // Test-only passwords for throwaway accounts in a throwaway database.
    private static final String ADMIN_PASSWORD = "Shelf-Blue-41";
    private static final String EMPLOYEE_PASSWORD = "Counter-Desk-62";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JsonMapper jsonMapper;

    private Cookie adminSession;
    private Cookie employeeSession;

    @BeforeEach
    void setUp() throws Exception {
        insertStaff("Chanthy Admin", "chanthy", ADMIN_PASSWORD, "admin");
        insertStaff("Sophea Chan", "sophea", EMPLOYEE_PASSWORD, "employee");
        adminSession = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        employeeSession = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));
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
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    @Test
    void seededLodaAndCttForwardersExistFromStart() throws Exception {
        MvcTestResult response = mvc.get().uri(FORWARDERS).cookie(adminSession).exchange();

        assertThat(response).hasStatusOk();
        JsonNode list = jsonMapper.readTree(response.getResponse().getContentAsString());
        assertThat(list).hasSize(2);
        assertThat(list.get(0).get("name").asText()).isEqualTo("CTT");
        assertThat(list.get(0).get("feeBasis").asText()).isEqualTo("volume");
        assertThat(list.get(0).get("isActive").asBoolean()).isTrue();
        assertThat(list.get(1).get("name").asText()).isEqualTo("LODA");
        assertThat(list.get(1).get("feeBasis").asText()).isEqualTo("weight");
        assertThat(list.get(1).get("isActive").asBoolean()).isTrue();
    }

    @Test
    void adminCanCreateEditArchiveEvenWhenInUseAndUnarchiveForwarder() throws Exception {
        MvcTestResult created =
                mvc.post()
                        .uri(FORWARDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "  FastCargo  ",
                                  "feeBasis": "weight",
                                  "note": "  Backup forwarder  "
                                }
                                """)
                        .exchange();

        assertThat(created)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "FastCargo",
                          "feeBasis": "weight",
                          "isActive": true,
                          "note": "Backup forwarder"
                        }
                        """);
        Long forwarderId =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        // Create a batch referencing this forwarder so archiving while referenced is verified.
        MvcTestResult batch =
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
        assertThat(batch).hasStatus(HttpStatus.CREATED);

        // Edit name, feeBasis and blank note (blank becomes null on both PostgreSQL and Oracle).
        MvcTestResult updated =
                mvc.put()
                        .uri(FORWARDERS + "/{id}", forwarderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "name": "FastCargo KH",
                                  "feeBasis": "volume",
                                  "note": "   "
                                }
                                """)
                        .exchange();
        assertThat(updated)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "name": "FastCargo KH",
                          "feeBasis": "volume",
                          "isActive": true,
                          "note": null
                        }
                        """
                                .formatted(forwarderId));

        // Archive succeeds even with an existing batch referencing it.
        MvcTestResult archived =
                mvc.post()
                        .uri(FORWARDERS + "/{id}/archive", forwarderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .exchange();
        assertThat(archived).hasStatusOk().bodyJson().extractingPath("$.isActive").isEqualTo(false);

        // Archived forwarders come after active ones in the list.
        MvcTestResult listed = mvc.get().uri(FORWARDERS).cookie(adminSession).exchange();
        JsonNode items = jsonMapper.readTree(listed.getResponse().getContentAsString());
        assertThat(items).hasSize(3);
        assertThat(items.get(2).get("name").asText()).isEqualTo("FastCargo KH");
        assertThat(items.get(2).get("isActive").asBoolean()).isFalse();

        // Unarchive brings it back.
        MvcTestResult unarchived =
                mvc.post()
                        .uri(FORWARDERS + "/{id}/unarchive", forwarderId)
                        .cookie(adminSession)
                        .with(csrf())
                        .exchange();
        assertThat(unarchived)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.isActive")
                .isEqualTo(true);
    }

    @Test
    void duplicateNameReturns409AndUnknownIdReturns404() throws Exception {
        var dupCreate =
                mvc.post()
                        .uri(FORWARDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "name": "loda", "feeBasis": "weight" }
                                """);
        assertThat(dupCreate)
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORWARDER_NAME_EXISTS");

        Long cttId =
                jdbc.sql("select id from forwarders where name = 'CTT'").query(Long.class).single();
        var dupUpdate =
                mvc.put()
                        .uri(FORWARDERS + "/{id}", cttId)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "name": "LODA", "feeBasis": "volume" }
                                """);
        assertThat(dupUpdate)
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORWARDER_NAME_EXISTS");

        var blankName =
                mvc.post()
                        .uri(FORWARDERS)
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "name": "   ", "feeBasis": "weight" }
                                """);
        assertThat(blankName)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        var missing =
                mvc.post()
                        .uri(FORWARDERS + "/{id}/archive", 999999L)
                        .cookie(adminSession)
                        .with(csrf());
        assertThat(missing)
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
    }

    @Test
    void employeeGets403AndUnauthenticatedGets401OnAllForwarderEndpoints() {
        Long lodaId =
                jdbc.sql("select id from forwarders where name = 'LODA'")
                        .query(Long.class)
                        .single();

        assertThat(mvc.get().uri(FORWARDERS))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");

        List<MockMvcTester.MockMvcRequestBuilder> employeeCalls =
                List.of(
                        mvc.get().uri(FORWARDERS).cookie(employeeSession),
                        mvc.post()
                                .uri(FORWARDERS)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "Other", "feeBasis": "weight" }
                                        """),
                        mvc.put()
                                .uri(FORWARDERS + "/{id}", lodaId)
                                .cookie(employeeSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "name": "LODA", "feeBasis": "weight" }
                                        """),
                        mvc.post()
                                .uri(FORWARDERS + "/{id}/archive", lodaId)
                                .cookie(employeeSession)
                                .with(csrf()),
                        mvc.post()
                                .uri(FORWARDERS + "/{id}/unarchive", lodaId)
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
    void forwarderFeeBasisCheckConstraintHoldsOnBothDatabases() {
        assertThatThrownBy(() ->
                        jdbc.sql("insert into forwarders (name, fee_basis) values ('Bad', 'flat')")
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private void insertStaff(String fullName, String username, String password, String role) {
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
