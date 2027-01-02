package com.solidtech.api.platform.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.solidtech.api.TestDatabase;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * PLT-1 (#34): staff sign in and out with a server session, and role checks. Sessions are stored in
 * the database (Spring Session JDBC) and travel in the SESSION cookie, as in a browser.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class StaffSessionApiTest {

    private static final String SESSION = "/api/v1/staff/session";
    private static final String SESSION_PASSWORD = "/api/v1/staff/session/password";
    private static final String CATEGORIES = "/api/v1/staff/categories";
    private static final String ACCOUNTS = "/api/v1/staff/accounts";
    private static final String SESSION_COOKIE = "SESSION";
    // Test-only passwords for throwaway accounts in a throwaway database.
    private static final String ADMIN_PASSWORD = "Shelf-Blue-41";
    private static final String EMPLOYEE_PASSWORD = "Counter-Desk-62";

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;

    @BeforeEach
    void createStaff() {
        // Other test classes leave sessions behind, and these tests count them.
        jdbc.sql("delete from spring_session").update();
        insertStaff("Chanthy Admin", "chanthy", ADMIN_PASSWORD, "admin", true);
        insertStaff("Sophea Chan", "sophea", EMPLOYEE_PASSWORD, "employee", true);
        insertStaff("Dara Former", "dara", EMPLOYEE_PASSWORD, "employee", false);
    }

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from spring_session").update();
        jdbc.sql("update categories set parent_id = null").update();
        jdbc.sql("delete from categories").update();
        jdbc.sql("delete from staff").update();
    }

    // AC1: an active account with the right password is signed in and stays signed in.
    @Test
    void rightPasswordSignsInAndTheSessionKnowsWhoItIs() throws Exception {
        MvcTestResult signIn = signIn("sophea", EMPLOYEE_PASSWORD);
        assertThat(signIn)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"fullName": "Sophea Chan", "username": "sophea", "role": "employee"}
                        """);
        assertThat(signIn.getResponse().getContentAsString()).doesNotContain("password");

        assertThat(mvc.get().uri(SESSION).cookie(sessionCookie(signIn)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"fullName": "Sophea Chan", "username": "sophea", "role": "employee"}
                        """);
    }

    @Test
    void theSessionIsStoredInTheDatabaseSoItOutlivesARestart() {
        signIn("sophea", EMPLOYEE_PASSWORD);

        assertThat(jdbc.sql("select principal_name from spring_session").query(String.class).list())
                .containsExactly("sophea");
    }

    @Test
    void signingInStartsAFreshSession() {
        Cookie first = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        MvcTestResult again =
                mvc.post()
                        .uri(SESSION)
                        .cookie(first)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(credentials("chanthy", ADMIN_PASSWORD))
                        .exchange();

        assertThat(again).hasStatusOk();
        assertThat(sessionCookie(again).getValue()).isNotEqualTo(first.getValue());
        assertThat(mvc.get().uri(SESSION).cookie(first)).hasStatus(HttpStatus.UNAUTHORIZED);
        // Signed-in sessions only: in this shared test context spring-security-test's csrf() keeps
        // CSRF tokens in anonymous sessions (the app itself keeps them in the XSRF-TOKEN cookie).
        assertThat(
                        jdbc.sql(
                                        "select principal_name from spring_session where"
                                                + " principal_name is not null")
                                .query(String.class)
                                .list())
                .containsExactly("chanthy");
    }

    // AC2: a wrong password, an unknown username and a deactivated account look the same.
    @Test
    void wrongPasswordUnknownUserAndDeactivatedAccountGetOneGenericError() throws Exception {
        MvcTestResult wrongPassword = signIn("sophea", "Not-Her-Password-1");
        MvcTestResult unknownUser = signIn("nobody", EMPLOYEE_PASSWORD);
        MvcTestResult deactivated = signIn("dara", EMPLOYEE_PASSWORD);

        for (MvcTestResult result : new MvcTestResult[] {wrongPassword, unknownUser, deactivated}) {
            assertThat(result)
                    .hasStatus(HttpStatus.UNAUTHORIZED)
                    .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("INVALID_CREDENTIALS");
            assertThat(result.getResponse().getCookie(SESSION_COOKIE)).isNull();
        }
        String body = wrongPassword.getResponse().getContentAsString();
        assertThat(unknownUser.getResponse().getContentAsString()).isEqualTo(body);
        assertThat(deactivated.getResponse().getContentAsString()).isEqualTo(body);
        assertThat(jdbc.sql("select count(*) from spring_session").query(Long.class).single())
                .isZero();
    }

    @Test
    void aPasswordLongerThanBcryptReadsIsJustWrong() {
        // 60 characters (inside the contract's 72) but 120 bytes: past what bcrypt reads.
        assertThat(signIn("sophea", "é".repeat(60)))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("INVALID_CREDENTIALS");
    }

    @Test
    void blankFieldsAreValidationErrors() {
        assertThat(signIn("", ""))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"code": "VALIDATION_FAILED",
                         "errors": [{"field": "password"}, {"field": "username"}]}
                        """);
    }

    @Test
    void passwordsAreStoredOnlyAsBcryptHashes() {
        String hash =
                jdbc.sql("select password_hash from staff where username = 'sophea'")
                        .query(String.class)
                        .single();
        assertThat(hash).startsWith("{bcrypt}").doesNotContain(EMPLOYEE_PASSWORD);
    }

    @Test
    void signingInWithoutTheCsrfTokenIsRefused() {
        assertThat(
                        mvc.post()
                                .uri(SESSION)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(credentials("sophea", EMPLOYEE_PASSWORD)))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CSRF_TOKEN_INVALID");
    }

    // AC3: an employee is refused on admin-only endpoints, and can still read.
    @Test
    void employeeIsRefusedOnAdminOnlyEndpoints() {
        Cookie employee = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        assertThat(
                        mvc.post()
                                .uri(CATEGORIES)
                                .cookie(employee)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\": \"Mice\"}"))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"status": 403, "code": "FORBIDDEN", "instance": "/api/v1/staff/categories"}
                        """);
        assertThat(mvc.get().uri(CATEGORIES).cookie(employee)).hasStatusOk();
    }

    @Test
    void adminMayUseAdminOnlyEndpoints() {
        Cookie admin = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));

        assertThat(
                        mvc.post()
                                .uri(CATEGORIES)
                                .cookie(admin)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\": \"Mice\"}"))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC4: no session, no staff data.
    @Test
    void withoutASessionStaffEndpointsAnswer401() {
        for (String path : new String[] {SESSION, CATEGORIES}) {
            assertThat(mvc.get().uri(path))
                    .hasStatus(HttpStatus.UNAUTHORIZED)
                    .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("UNAUTHENTICATED");
        }
    }

    @Test
    void signingOutEndsTheSession() {
        Cookie session = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        MvcTestResult signOut = mvc.delete().uri(SESSION).cookie(session).with(csrf()).exchange();
        assertThat(signOut).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(signOut.getResponse().getCookie(SESSION_COOKIE).getMaxAge()).isZero();
        assertThat(jdbc.sql("select count(*) from spring_session").query(Long.class).single())
                .isZero();

        assertThat(mvc.get().uri(SESSION).cookie(session)).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void signingOutWithoutASessionIsFine() {
        assertThat(mvc.delete().uri(SESSION).with(csrf())).hasStatus(HttpStatus.NO_CONTENT);
    }

    // SET-1 (#89) AC2 & AC3: after an admin resets a password, the staff member must choose a new
    // password (different from the temporary one) before using any other staff endpoint.
    @Test
    void passwordResetForcesChoosingANewPasswordAtNextSignIn() {
        Cookie adminCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        Long sopheaId =
                jdbc.sql("select id from staff where username = 'sophea'")
                        .query(Long.class)
                        .single();
        String temporaryPassword = "Temp-Reset-77!";
        String chosenPassword = "Chosen-Secret-99#";

        assertThat(
                        mvc.post()
                                .uri(ACCOUNTS + "/{id}/reset-password", sopheaId)
                                .cookie(adminCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"temporaryPassword": "%s"}
                                        """
                                                .formatted(temporaryPassword)))
                .hasStatusOk();

        MvcTestResult firstSignIn = signIn("sophea", temporaryPassword);
        assertThat(firstSignIn)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"username": "sophea", "mustChangePassword": true}
                        """);
        Cookie restrictedSession = sessionCookie(firstSignIn);

        // Other staff endpoints are blocked until the password is changed.
        assertThat(mvc.get().uri(CATEGORIES).cookie(restrictedSession))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_CHANGE_REQUIRED");

        // Reusing the temporary password is refused.
        assertThat(
                        mvc.post()
                                .uri(SESSION_PASSWORD)
                                .cookie(restrictedSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"newPassword": "%s"}
                                        """
                                                .formatted(temporaryPassword)))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_SAME_AS_CURRENT");

        // A weak password is refused.
        assertThat(
                        mvc.post()
                                .uri(SESSION_PASSWORD)
                                .cookie(restrictedSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"newPassword\": \"NoSymbol123\"}"))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_TOO_WEAK");

        // Choosing a valid new password clears mustChangePassword and unlocks the app.
        assertThat(
                        mvc.post()
                                .uri(SESSION_PASSWORD)
                                .cookie(restrictedSession)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"newPassword": "%s"}
                                        """
                                                .formatted(chosenPassword)))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"username": "sophea", "mustChangePassword": false}
                        """);

        assertThat(mvc.get().uri(CATEGORIES).cookie(restrictedSession)).hasStatusOk();
        assertThat(signIn("sophea", temporaryPassword)).hasStatus(HttpStatus.UNAUTHORIZED);
        assertThat(signIn("sophea", chosenPassword))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"username": "sophea", "mustChangePassword": false}
                        """);
    }

    @Test
    void staffWhoMustChangePasswordCanStillSignOut() {
        jdbc.sql("update staff set must_change_password = true where username = 'sophea'").update();
        Cookie restrictedSession = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        assertThat(mvc.delete().uri(SESSION).cookie(restrictedSession).with(csrf()))
                .hasStatus(HttpStatus.NO_CONTENT);
    }

    @Test
    void deactivatingAnAccountEndsItsOpenSession() {
        Cookie adminCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        Cookie sopheaCookie = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));
        Long sopheaId = staffId("sophea");

        assertThat(
                        mvc.post()
                                .uri(ACCOUNTS + "/{id}/deactivate", sopheaId)
                                .cookie(adminCookie)
                                .with(csrf()))
                .hasStatusOk();

        assertThat(mvc.get().uri(SESSION).cookie(sopheaCookie))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void demotingAnAdminEndsItsOpenSession() {
        insertStaff("Davy Admin", "davy", ADMIN_PASSWORD, "admin", true);
        Cookie chanthyCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        Cookie davyCookie = sessionCookie(signIn("davy", ADMIN_PASSWORD));
        Long davyId = staffId("davy");

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", davyId)
                                .cookie(chanthyCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"fullName\": \"Davy Admin\", \"username\": \"davy\","
                                                + " \"role\": \"employee\"}"))
                .hasStatusOk();

        assertThat(mvc.get().uri(SESSION).cookie(davyCookie))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void resettingAPasswordEndsOpenSessions() {
        Cookie adminCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        Cookie sopheaCookie = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));
        Long sopheaId = staffId("sophea");

        assertThat(
                        mvc.post()
                                .uri(ACCOUNTS + "/{id}/reset-password", sopheaId)
                                .cookie(adminCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"temporaryPassword\": \"Temp-Reset-77!\"}"))
                .hasStatusOk();

        assertThat(mvc.get().uri(SESSION).cookie(sopheaCookie))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void changingOnlyFullNameKeepsTheOpenSessionAlive() {
        Cookie adminCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        Cookie sopheaCookie = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));
        Long sopheaId = staffId("sophea");

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", sopheaId)
                                .cookie(adminCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"fullName\": \"Sophea Renamed\", \"username\":"
                                                + " \"sophea\", \"role\": \"employee\"}"))
                .hasStatusOk();

        assertThat(mvc.get().uri(SESSION).cookie(sopheaCookie))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {"fullName": "Sophea Renamed", "username": "sophea", "role": "employee"}
                        """);
    }

    @Test
    void changingPasswordWhenNotRequiredIsRefused() {
        Cookie sopheaCookie = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));

        assertThat(
                        mvc.post()
                                .uri(SESSION_PASSWORD)
                                .cookie(sopheaCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"newPassword\": \"New-Secret-88!\"}"))
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_CHANGE_NOT_REQUIRED");

        assertThat(signIn("sophea", EMPLOYEE_PASSWORD)).hasStatusOk();
    }

    @Test
    void encodedStaffPathsAreStillBlockedWhilePasswordChangeIsRequired() {
        jdbc.sql("update staff set must_change_password = true where username = 'chanthy'")
                .update();
        Cookie restrictedSession = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));

        assertThat(mvc.get().uri(URI.create("/api/v1/%73taff/accounts")).cookie(restrictedSession))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_CHANGE_REQUIRED");
    }

    @Test
    void newAccountMustChoosePasswordAtFirstSignIn() {
        Cookie adminCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        String temporaryPassword = "Temp-First-44!";
        String chosenPassword = "Chosen-Own-55#";

        assertThat(
                        mvc.post()
                                .uri(ACCOUNTS)
                                .cookie(adminCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {
                                          "fullName": "Nita Sok",
                                          "username": "nita",
                                          "password": "%s",
                                          "role": "employee"
                                        }
                                        """
                                                .formatted(temporaryPassword)))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson()
                .extractingPath("$.mustChangePassword")
                .isEqualTo(true);

        MvcTestResult firstSignIn = signIn("nita", temporaryPassword);
        assertThat(firstSignIn)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.mustChangePassword")
                .isEqualTo(true);
        Cookie session = sessionCookie(firstSignIn);

        assertThat(mvc.get().uri(CATEGORIES).cookie(session))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("PASSWORD_CHANGE_REQUIRED");

        assertThat(
                        mvc.post()
                                .uri(SESSION_PASSWORD)
                                .cookie(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"newPassword\": \"%s\"}".formatted(chosenPassword)))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.mustChangePassword")
                .isEqualTo(false);

        assertThat(mvc.get().uri(CATEGORIES).cookie(session)).hasStatusOk();
    }

    @Test
    void changingUsernameEndsOpenSessions() {
        Cookie adminCookie = sessionCookie(signIn("chanthy", ADMIN_PASSWORD));
        Cookie sopheaCookie = sessionCookie(signIn("sophea", EMPLOYEE_PASSWORD));
        Long sopheaId = staffId("sophea");

        assertThat(
                        mvc.patch()
                                .uri(ACCOUNTS + "/{id}", sopheaId)
                                .cookie(adminCookie)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"fullName\": \"Sophea Chan\", \"username\":"
                                                + " \"sophea2\", \"role\": \"employee\"}"))
                .hasStatusOk();

        assertThat(mvc.get().uri(SESSION).cookie(sopheaCookie))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("UNAUTHENTICATED");
    }

    private Long staffId(String username) {
        return jdbc.sql("select id from staff where username = :username")
                .param("username", username)
                .query(Long.class)
                .single();
    }

    private MvcTestResult signIn(String username, String password) {
        return mvc.post()
                .uri(SESSION)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(credentials(username, password))
                .exchange();
    }

    private static String credentials(String username, String password) {
        return """
        {"username": "%s", "password": "%s"}
        """
                .formatted(username, password);
    }

    private static Cookie sessionCookie(MvcTestResult result) {
        Cookie cookie = result.getResponse().getCookie(SESSION_COOKIE);
        assertThat(cookie).as("session cookie after sign-in").isNotNull();
        assertThat(cookie.isHttpOnly()).isTrue();
        assertThat(cookie.getSecure()).isTrue();
        assertThat(cookie.getAttribute("SameSite")).isEqualTo("Strict");
        return cookie;
    }

    private void insertStaff(
            String fullName, String username, String password, String role, boolean active) {
        jdbc.sql(
                        """
                        insert into staff (full_name, username, password_hash, role, is_active)
                        values (:fullName, :username, :hash, :role, :active)
                        """)
                .param("fullName", fullName)
                .param("username", username)
                .param("hash", passwordEncoder.encode(password))
                .param("role", role)
                .param("active", active)
                .update();
    }
}
