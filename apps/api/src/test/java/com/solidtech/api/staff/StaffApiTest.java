package com.solidtech.api.staff;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import com.solidtech.api.platform.web.ApiException;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * SET-1 (#89): admin staff account management — create, role update, password reset with
 * must_change_password, password rules, and deactivation without deleting history.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class StaffApiTest {

    private static final String ACCOUNTS = "/api/v1/staff/accounts";
    private static final String SESSION = "/api/v1/staff/session";
    // Test-only passwords for throwaway accounts in a throwaway database.
    private static final String INITIAL_PASSWORD = "Shelf-Lamp-41!";
    private static final String TEMP_PASSWORD = "Counter-Key-88@";
    private static final String NEXT_PASSWORD = "Studio-Mouse-93#";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired StaffService staffService;
    @Autowired StaffRepository staffRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired PlatformTransactionManager transactionManager;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("delete from staff").update();
    }

    @Test
    void unauthenticatedRequestsGet401() {
        assertThat(mvc.get().uri(ACCOUNTS))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    @WithMockUser(roles = "EMPLOYEE")
    void employeeIsRefusedOnEveryStaffAccountEndpoint() {
        StaffService.StaffView existing =
                staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);

        assertForbidden(mvc.get().uri(ACCOUNTS));
        assertForbidden(
                mvc.post()
                        .uri(ACCOUNTS)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "fullName": "Sophea Chan",
                                  "username": "sophea",
                                  "password": "%s",
                                  "role": "employee"
                                }
                                """
                                        .formatted(INITIAL_PASSWORD)));
        assertForbidden(
                mvc.patch()
                        .uri(ACCOUNTS + "/{id}", existing.id())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"fullName": "Chanthy", "username": "chanthy", "role": "admin"}
                                """));
        assertForbidden(
                mvc.post()
                        .uri(ACCOUNTS + "/{id}/reset-password", existing.id())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"temporaryPassword": "%s"}
                                """
                                        .formatted(TEMP_PASSWORD)));
        assertForbidden(mvc.post().uri(ACCOUNTS + "/{id}/deactivate", existing.id()).with(csrf()));
        assertForbidden(mvc.post().uri(ACCOUNTS + "/{id}/reactivate", existing.id()).with(csrf()));
    }

    // AC1: a new staff member's password is stored only as a hash and never returned.
    @Test
    @WithMockUser(roles = "ADMIN")
    void creatingStaffHashesPasswordAndNeverReturnsIt() {
        var answer =
                mvc.post()
                        .uri(ACCOUNTS)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "fullName": "Sophea Chan",
                                  "username": "sophea",
                                  "password": "%s",
                                  "role": "employee"
                                }
                                """
                                        .formatted(INITIAL_PASSWORD));

        assertThat(answer)
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "fullName": "Sophea Chan",
                          "username": "sophea",
                          "role": "employee",
                          "isActive": true,
                          "mustChangePassword": true
                        }
                        """);
        assertThat(answer)
                .bodyText()
                .doesNotContain(INITIAL_PASSWORD)
                .doesNotContain("passwordHash");

        Staff stored = staffRepository.findByUsername("sophea").orElseThrow();
        assertThat(stored.getPasswordHash()).startsWith("{bcrypt}");
        assertThat(stored.getPasswordHash()).isNotEqualTo(INITIAL_PASSWORD);
        assertThat(passwordEncoder.matches(INITIAL_PASSWORD, stored.getPasswordHash())).isTrue();
        assertThat(stored.isMustChangePassword()).isTrue();
        assertThat(stored.getCreatedAt()).isNotNull();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void duplicateUsernameIsRefusedWithConflict() {
        staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);

        var answer =
                mvc.post()
                        .uri(ACCOUNTS)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "fullName": "Another Sophea",
                                  "username": "sophea",
                                  "password": "%s",
                                  "role": "employee"
                                }
                                """
                                        .formatted(INITIAL_PASSWORD));

        assertThat(answer)
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("STAFF_USERNAME_TAKEN");
    }

    // AC2: password reset stores a hashed temporary password and sets must_change_password = true.
    @Test
    @WithMockUser(roles = "ADMIN")
    void resettingPasswordSetsTemporaryHashAndMustChangePassword() {
        StaffService.StaffView created =
                staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);

        var answer =
                mvc.post()
                        .uri(ACCOUNTS + "/{id}/reset-password", created.id())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"temporaryPassword": "%s"}
                                """
                                        .formatted(TEMP_PASSWORD));

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "username": "sophea",
                          "mustChangePassword": true
                        }
                        """
                                .formatted(created.id()));
        assertThat(answer).bodyText().doesNotContain(TEMP_PASSWORD);

        Staff stored = staffRepository.findById(created.id()).orElseThrow();
        assertThat(stored.isMustChangePassword()).isTrue();
        assertThat(stored.getPasswordHash()).startsWith("{bcrypt}");
        assertThat(passwordEncoder.matches(TEMP_PASSWORD, stored.getPasswordHash())).isTrue();
        assertThat(passwordEncoder.matches(INITIAL_PASSWORD, stored.getPasswordHash())).isFalse();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void resettingPasswordOfDeactivatedStaffIsRefused() {
        staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);
        StaffService.StaffView employee =
                staffService.create("Dara Former", "dara", INITIAL_PASSWORD, StaffRole.employee);
        staffService.deactivate(employee.id());

        var answer =
                mvc.post()
                        .uri(ACCOUNTS + "/{id}/reset-password", employee.id())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"temporaryPassword": "%s"}
                                """
                                        .formatted(TEMP_PASSWORD));

        assertThat(answer)
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("STAFF_DEACTIVATED");
    }

    // AC3: password complexity rule on create and reset, and new password can't equal temporary.
    @Test
    @WithMockUser(roles = "ADMIN")
    void weakPasswordsAreRefusedOnCreateAndReset() {
        var createWeak =
                mvc.post()
                        .uri(ACCOUNTS)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "fullName": "Sophea Chan",
                                  "username": "sophea",
                                  "password": "weakpassword1",
                                  "role": "employee"
                                }
                                """);

        assertThat(createWeak)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_TOO_WEAK");

        StaffService.StaffView created =
                staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);

        var resetWeak =
                mvc.post()
                        .uri(ACCOUNTS + "/{id}/reset-password", created.id())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"temporaryPassword": "NoSymbol123"}
                                """);

        assertThat(resetWeak)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_TOO_WEAK");
    }

    @Test
    void choosingNewPasswordRefusesReusingTemporaryAndClearsMustChangePassword() {
        StaffService.StaffView created =
                staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);
        staffService.resetPassword(created.id(), TEMP_PASSWORD);

        assertThatThrownBy(() -> staffService.changePassword(created.id(), TEMP_PASSWORD))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("PASSWORD_SAME_AS_CURRENT");

        assertThatThrownBy(() -> staffService.changePassword(created.id(), "alllower1!"))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("PASSWORD_TOO_WEAK");

        StaffService.StaffView updated = staffService.changePassword(created.id(), NEXT_PASSWORD);

        assertThat(updated.mustChangePassword()).isFalse();
        Staff stored = staffRepository.findById(created.id()).orElseThrow();
        assertThat(stored.isMustChangePassword()).isFalse();
        assertThat(passwordEncoder.matches(NEXT_PASSWORD, stored.getPasswordHash())).isTrue();
    }

    // AC4: deactivated account can't sign in, row stays in database, last admin is protected.
    @Test
    @WithMockUser(roles = "ADMIN")
    void deactivatedAccountStaysInDatabaseAndCannotSignIn() {
        staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);
        StaffService.StaffView employee =
                staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);

        var deactivated = mvc.post().uri(ACCOUNTS + "/{id}/deactivate", employee.id()).with(csrf());

        assertThat(deactivated)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"id": %d, "username": "sophea", "isActive": false}
                        """
                                .formatted(employee.id()));
        assertThat(staffRepository.findById(employee.id())).isPresent();

        var signInAttempt =
                mvc.post()
                        .uri(SESSION)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"username": "sophea", "password": "%s"}
                                """
                                        .formatted(INITIAL_PASSWORD));

        assertThat(signInAttempt)
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_CREDENTIALS");

        var reactivated = mvc.post().uri(ACCOUNTS + "/{id}/reactivate", employee.id()).with(csrf());

        assertThat(reactivated)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"id": %d, "username": "sophea", "isActive": true}
                        """
                                .formatted(employee.id()));

        var signInAfterReactivate =
                mvc.post()
                        .uri(SESSION)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"username": "sophea", "password": "%s"}
                                """
                                        .formatted(INITIAL_PASSWORD));

        assertThat(signInAfterReactivate).hasStatusOk();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void cannotDemoteOrDeactivateLastActiveAdmin() {
        StaffService.StaffView onlyAdmin =
                staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", onlyAdmin.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"fullName": "Chanthy Admin", "username": "chanthy", "role": "employee"}
                                        """))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("LAST_ACTIVE_ADMIN");

        assertThat(mvc.post().uri(ACCOUNTS + "/{id}/deactivate", onlyAdmin.id()).with(csrf()))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("LAST_ACTIVE_ADMIN");

        // Renaming the last active admin while keeping the admin role is allowed.
        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", onlyAdmin.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"fullName": "Chanthy Store Admin", "username": "chanthy", "role": "admin"}
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"fullName": "Chanthy Store Admin", "role": "admin"}
                        """);

        // Once a second active admin exists, updating role and deactivating are allowed.
        StaffService.StaffView secondAdmin =
                staffService.create("Sothcheat", "sothcheat", INITIAL_PASSWORD, StaffRole.admin);

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", secondAdmin.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"fullName": "Sothcheat Updated", "username": "sothcheat", "role": "employee"}
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"fullName": "Sothcheat Updated", "role": "employee"}
                        """);
    }

    @Test
    void concurrentDeactivationOfTwoRemainingAdminsKeepsOneActive() throws Exception {
        StaffService.StaffView first =
                staffService.create("First Admin", "adminone", INITIAL_PASSWORD, StaffRole.admin);
        StaffService.StaffView second =
                staffService.create("Second Admin", "admintwo", INITIAL_PASSWORD, StaffRole.admin);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<String> firstOutcome =
                    pool.submit(() -> runDeactivateRace(first.id(), ready, start));
            Future<String> secondOutcome =
                    pool.submit(() -> runDeactivateRace(second.id(), ready, start));
            ready.await();
            start.countDown();

            List<String> outcomes = List.of(firstOutcome.get(), secondOutcome.get());
            assertThat(outcomes).containsExactlyInAnyOrder("OK", "LAST_ACTIVE_ADMIN");
            long activeAdmins =
                    staffRepository.findAll().stream()
                            .filter(s -> s.isActive() && s.getRole() == StaffRole.admin)
                            .count();
            assertThat(activeAdmins).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void usernameCanBeEditedAndMustBeAlphanumericAndUnique() {
        StaffService.StaffView sophea =
                staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);
        staffService.create("Dara Sok", "dara", INITIAL_PASSWORD, StaffRole.employee);

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", sophea.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"fullName": "Sophea Chan", "username": "sophea2", "role": "employee"}
                                        """))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"username": "sophea2"}
                        """);

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", sophea.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"fullName": "Sophea Chan", "username": "dara", "role": "employee"}
                                        """))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("STAFF_USERNAME_TAKEN");

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", sophea.id())
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"fullName": "Sophea Chan", "username": "sophea-chan", "role": "employee"}
                                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");

        assertThat(
                        mvc.post()
                                .uri(ACCOUNTS)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "fullName": "Bad Name",
                                          "username": "bad name",
                                          "password": "%s",
                                          "role": "employee"
                                        }
                                        """
                                                .formatted(INITIAL_PASSWORD)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    void concurrentPasswordUpdateDoesNotOverwriteDeactivation() {
        StaffService.StaffView created =
                staffService.create("Sophea Chan", "sophea", INITIAL_PASSWORD, StaffRole.employee);

        TransactionTemplate outer = new TransactionTemplate(transactionManager);
        TransactionTemplate inner = new TransactionTemplate(transactionManager);
        inner.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        outer.executeWithoutResult(status -> {
            Staff loaded = staffRepository.findById(created.id()).orElseThrow();
            inner.executeWithoutResult(innerStatus -> staffService.deactivate(created.id()));
            loaded.setPasswordHash(passwordEncoder.encode(NEXT_PASSWORD));
            loaded.setMustChangePassword(false);
        });

        Staff stored = staffRepository.findById(created.id()).orElseThrow();
        assertThat(stored.isActive()).isFalse();
        assertThat(stored.isMustChangePassword()).isFalse();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void unknownAccountIdAnswers404OnWriteEndpoints() {
        long missingId = 999_999L;

        assertNotFound(
                mvc.patch()
                        .uri(ACCOUNTS + "/{id}", missingId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                "{\"fullName\": \"Nobody\", \"username\": \"nobody\", \"role\": \"employee\"}"));
        assertNotFound(
                mvc.post()
                        .uri(ACCOUNTS + "/{id}/reset-password", missingId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {"temporaryPassword": "%s"}
                                """
                                        .formatted(TEMP_PASSWORD)));
        assertNotFound(mvc.post().uri(ACCOUNTS + "/{id}/deactivate", missingId).with(csrf()));
        assertNotFound(mvc.post().uri(ACCOUNTS + "/{id}/reactivate", missingId).with(csrf()));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void blankFieldsAnswer400ValidationFailed() {
        var answer =
                mvc.post()
                        .uri(ACCOUNTS)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                """
                                {
                                  "fullName": "   ",
                                  "username": "   ",
                                  "password": "%s",
                                  "role": "employee"
                                }
                                """
                                        .formatted(INITIAL_PASSWORD));

        assertThat(answer)
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("VALIDATION_FAILED");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void listReturnsActiveAccountsFirstAlphabetically() {
        staffService.create("Vanna Lim", "vanna", INITIAL_PASSWORD, StaffRole.employee);
        StaffService.StaffView former =
                staffService.create("Bora Former", "bora", INITIAL_PASSWORD, StaffRole.employee);
        staffService.create("Chanthy Admin", "chanthy", INITIAL_PASSWORD, StaffRole.admin);
        staffService.deactivate(former.id());

        assertThat(mvc.get().uri(ACCOUNTS))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$[*].username")
                .asList()
                .containsExactly("chanthy", "vanna", "bora");
    }

    private String runDeactivateRace(Long id, CountDownLatch ready, CountDownLatch start)
            throws InterruptedException {
        ready.countDown();
        start.await();
        try {
            staffService.deactivate(id);
            return "OK";
        } catch (ApiException ex) {
            return ex.getCode();
        }
    }

    private void assertNotFound(MockMvcTester.MockMvcRequestBuilder request) {
        assertThat(request)
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
    }

    private void assertForbidden(MockMvcTester.MockMvcRequestBuilder request) {
        assertThat(request)
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("FORBIDDEN");
    }
}
