package com.solidtech.api.receiving;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.json.JsonMapper;

/**
 * Verifies Phnom Penh date roll-over at 18:00 UTC (01:00 next day in {@code Asia/Phnom_Penh}) for
 * {@code B-YYMMDD-NN} batch codes and sent-date future checks.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestDatabase.class, BatchPhnomPenhClockApiTest.FixedClockConfig.class})
class BatchPhnomPenhClockApiTest {

    // 2026-12-21 18:00 UTC == 2026-12-22 01:00 Asia/Phnom_Penh.
    private static final Instant EIGHTEEN_UTC = Instant.parse("2026-12-21T18:00:00Z");
    private static final String ADMIN_PASSWORD = "Shelf-Clock-41";

    @TestConfiguration(proxyBeanMethods = false)
    static class FixedClockConfig {
        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(EIGHTEEN_UTC, ZoneOffset.UTC);
        }
    }

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JsonMapper jsonMapper;

    private Cookie adminSession;
    private Long lodaId;

    @BeforeEach
    void setUp() {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active, must_change_password)
                        values ('Clock Admin', 'clockadmin', :hash, 'admin', true, false)
                        """)
                .param("hash", passwordEncoder.encode(ADMIN_PASSWORD))
                .update();
        MvcTestResult login =
                mvc.post()
                        .uri("/api/v1/staff/session")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "username": "clockadmin", "password": "%s" }
                                """
                                        .formatted(ADMIN_PASSWORD))
                        .exchange();
        assertThat(login).hasStatusOk();
        adminSession = login.getResponse().getCookie("SESSION");
        lodaId =
                jdbc.sql("select id from forwarders where name = 'LODA'")
                        .query(Long.class)
                        .single();
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from batch_parcels").update();
        jdbc.sql("delete from batches").update();
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    @Test
    void eighteenUtcUsesNextPhnomPenhDayForBatchCodeAndSentDateCheck() throws Exception {
        MvcTestResult created =
                mvc.post()
                        .uri("/api/v1/staff/batches")
                        .cookie(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                { "forwarderId": %d }
                                """
                                        .formatted(lodaId))
                        .exchange();
        assertThat(created)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.batchCode")
                .isEqualTo("B-261222-01");

        Long batchId =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        // 2026-12-23 is tomorrow in Phnom Penh -> refused.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/batches/{id}/send", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "sentOn": "2026-12-23" }
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("BATCH_SENT_DATE_IN_FUTURE");

        // 2026-12-22 is today in Phnom Penh -> accepted.
        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/batches/{id}/send", batchId)
                                .cookie(adminSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        { "sentOn": "2026-12-22" }
                                        """))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.sentOn")
                .isEqualTo("2026-12-22");
    }
}
