package com.solidtech.api.staff;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.solidtech.api.TestDatabase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;

/** There is no sign-up: the API creates the first admin from config while no admin exists. */
@SpringBootTest
@Import(TestDatabase.class)
class FirstAdminSetupTest {

    // Test-only password for a throwaway database.
    private static final String PASSWORD = "Kraft-Tag-2026!";

    @Autowired StaffService staffService;
    @Autowired StaffRepository repository;
    @Autowired JdbcClient jdbc;
    @Autowired PasswordEncoder passwordEncoder;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from staff").update();
    }

    @Test
    void createsTheFirstAdminWhenThereIsNone() {
        setup("Sothcheat", "sothcheat", PASSWORD).run(null);

        Staff admin = repository.findByUsername("sothcheat").orElseThrow();
        assertThat(admin.getRole()).isEqualTo(StaffRole.admin);
        assertThat(admin.isActive()).isTrue();
        assertThat(admin.getFullName()).isEqualTo("Sothcheat");
        assertThat(admin.getPasswordHash()).startsWith("{bcrypt}");
        assertThat(passwordEncoder.matches(PASSWORD, admin.getPasswordHash())).isTrue();
    }

    @Test
    void doesNothingOnceAnAdminExists() {
        staffService.createFirstAdminIfNone("Sothcheat", "sothcheat", PASSWORD);

        assertThat(staffService.createFirstAdminIfNone("Someone", "someone", PASSWORD))
                .isEqualTo(StaffService.FirstAdminResult.ADMIN_EXISTS);
        setup("Other", "other", "weak").run(null);
        assertThat(repository.count()).isEqualTo(1);
    }

    @Test
    void doesNothingWithoutConfig() {
        setup("", "", "").run(null);
        assertThat(repository.count()).isZero();
    }

    @Test
    void refusesAPasswordThatBreaksTheRule() {
        for (String weak :
                new String[] {"Short1!", "alllower1!", "ALLUPPER1!", "NoDigits!!", "NoSymbol12"}) {
            assertThatThrownBy(() -> setup("Sothcheat", "sothcheat", weak).run(null))
                    .as(weak)
                    .isInstanceOf(IllegalArgumentException.class);
        }
        assertThat(repository.count()).isZero();
    }

    private FirstAdminSetup setup(String fullName, String username, String password) {
        return new FirstAdminSetup(staffService, fullName, username, password);
    }
}
