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

/** Spring's own errors leave the API as RFC 9457 Problem Details with a code and the path. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestcontainers.class)
class ProblemDetailResponsesTest {

    @Autowired MockMvcTester mvc;

    @Test
    void unknownPublicPathAnswers404WithCode() {
        assertThat(mvc.get().uri("/api/v1/public/does-not-exist"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"status": 404, "code": "NOT_FOUND", "instance": "/api/v1/public/does-not-exist"}
                        """);
    }
}
