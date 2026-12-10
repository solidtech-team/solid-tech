package com.solidtech.api.platform.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.solidtech.api.TestDatabase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A module's {@link ApiException} leaves the API with its status and its code unchanged, so the
 * client can pick the message for that code. The endpoint lives only in this test.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestDatabase.class, BusinessProblemTest.ProbeController.class})
class BusinessProblemTest {

    private static final String PATH = "/api/v1/public/test-business-problem";

    @Autowired MockMvcTester mvc;

    @Test
    void apiExceptionKeepsItsStatusAndCode() {
        assertThat(mvc.get().uri(PATH))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "status": 409,
                          "title": "Conflict",
                          "code": "INSUFFICIENT_STOCK",
                          "detail": "Only 2 left",
                          "instance": "/api/v1/public/test-business-problem"
                        }
                        """);
    }

    @RestController
    @TestComponent
    static class ProbeController {

        @GetMapping(PATH)
        void addToTicket() {
            throw new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_STOCK", "Only 2 left");
        }
    }
}
