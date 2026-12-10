package com.solidtech.api.platform.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * A validation failure answers 400 VALIDATION_FAILED with one {@code { field, message }} per wrong
 * field, whichever layer validated: the request body, a request parameter or a module's service.
 * The endpoints live only in this test; the running app has none.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({
    TestDatabase.class,
    ValidationProblemTest.ProbeController.class,
    ValidationProblemTest.ProbeService.class
})
class ValidationProblemTest {

    private static final String PATH = "/api/v1/public/test-validation";

    @Autowired MockMvcTester mvc;

    @Test
    void invalidBodyListsEachFieldWithItsJsonPath() {
        assertThat(
                        mvc.post()
                                .uri(PATH)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"name": " ", "note": "too long", "itemCount": 0, "variants": [{"price": "5.00"}, {"price": "0"}]}
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isStrictlyEqualTo(
                        """
                        {
                          "title": "Bad Request",
                          "status": 400,
                          "detail": "Some fields aren't valid. Each one is listed in errors.",
                          "instance": "/api/v1/public/test-validation",
                          "code": "VALIDATION_FAILED",
                          "errors": [
                            {"field": "itemCount", "message": "Enter an item count of 1 or more."},
                            {"field": "name", "message": "Enter a name."},
                            {"field": "note", "message": "Enter a note of up to 5 characters."},
                            {"field": "variants[1].price", "message": "Enter a price above 0."}
                          ]
                        }
                        """);
    }

    @Test
    void invalidParameterUsesItsRequestName() {
        assertThat(mvc.get().uri(PATH + "?page=0"))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"code": "VALIDATION_FAILED", "errors": [{"field": "page", "message": "Enter a page of 1 or more."}]}
                        """);
    }

    @Test
    void serviceValidationDropsTheMethodAndParameterFromThePath() {
        assertThat(
                        mvc.post()
                                .uri(PATH + "/service")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"name": "Aula F75", "note": "", "variants": [{"price": null}]}
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "code": "VALIDATION_FAILED",
                          "instance": "/api/v1/public/test-validation/service",
                          "errors": [{"field": "variants[0].price", "message": "Enter a price."}]
                        }
                        """);
    }

    record Variant(@NotNull @DecimalMin(value = "0", inclusive = false) BigDecimal price) {}

    record Product(
            @NotBlank String name,
            @Size(max = 5) String note,
            @Min(1) Integer itemCount,
            List<@Valid Variant> variants) {}

    @RestController
    @TestComponent
    static class ProbeController {

        private final ProbeService service;

        ProbeController(ProbeService service) {
            this.service = service;
        }

        @PostMapping(PATH)
        void create(@Valid @RequestBody Product product) {}

        @GetMapping(PATH)
        void list(@RequestParam("page") @Min(1) int page) {}

        @PostMapping(PATH + "/service")
        void createInService(@RequestBody Product product) {
            service.create(product);
        }
    }

    /** Stands in for a module's service validated with {@code @Validated}. */
    @Validated
    @TestComponent
    static class ProbeService {
        public void create(@Valid Product product) {}
    }
}
