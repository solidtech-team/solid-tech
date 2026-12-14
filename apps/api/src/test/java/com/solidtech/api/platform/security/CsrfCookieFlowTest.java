package com.solidtech.api.platform.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/**
 * The CSRF flow the admin app uses: any answer sets the XSRF-TOKEN cookie, and a POST sends it back
 * in the X-XSRF-TOKEN header.
 *
 * <p>Its own Spring context (the property below): spring-security-test's {@code csrf()} swaps the
 * shared CsrfFilter's token store for a session-based one, so in the context the other tests share,
 * the real cookie store is gone after their first POST.
 */
@SpringBootTest(properties = "test.context=csrf-cookie-flow")
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class CsrfCookieFlowTest {

    // Test-only password for a throwaway account in a throwaway database.
    private static final String PASSWORD = "Counter-Desk-62";
    private static final String SIGN_IN =
            """
            {"username": "sophea", "password": "Counter-Desk-62"}
            """;

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    @Test
    void theFirstAnswerSetsTheCookieAndSigningInSendsItBack() {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active)
                        values ('Sophea Chan', 'sophea', :hash, 'employee', true)
                        """)
                .param("hash", passwordEncoder.encode(PASSWORD))
                .update();

        Cookie xsrf =
                mvc.get()
                        .uri("/api/v1/staff/session")
                        .exchange()
                        .getResponse()
                        .getCookie("XSRF-TOKEN");
        assertThat(xsrf).isNotNull();
        assertThat(xsrf.isHttpOnly()).as("the app must be able to read it").isFalse();

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/session")
                                .cookie(xsrf)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(SIGN_IN))
                .hasStatus(HttpStatus.FORBIDDEN);

        assertThat(
                        mvc.post()
                                .uri("/api/v1/staff/session")
                                .cookie(xsrf)
                                .header("X-XSRF-TOKEN", xsrf.getValue())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(SIGN_IN))
                .hasStatusOk();
    }
}
