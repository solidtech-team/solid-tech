package com.solidtech.api.platform.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.solidtech.api.PostgresTestcontainers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** Full app with real security: the public ping answers without login; the rest is 401. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestcontainers.class)
class PingEndpointTest {

    @Autowired MockMvcTester mvc;

    @Test
    void pingReturnsOk() {
        assertThat(mvc.get().uri("/api/v1/public/ping"))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo("{\"status\":\"ok\"}");
    }

    @Test
    void protectedEndpointsAnswer401AsProblemDetail() {
        assertThat(mvc.get().uri("/api/v1/staff/anything"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }
}
