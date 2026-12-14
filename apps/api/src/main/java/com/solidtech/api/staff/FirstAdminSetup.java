package com.solidtech.api.staff;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * There is no sign-up: an admin creates every other account. So at startup, while the store has no
 * admin, the API creates one from FIRST_ADMIN_FULL_NAME, FIRST_ADMIN_USERNAME and
 * FIRST_ADMIN_PASSWORD (the environment or the root .env; see .env.example). Once an admin exists
 * this does nothing, and the variables can be removed.
 */
@Component
class FirstAdminSetup implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(FirstAdminSetup.class);

    private final StaffService staffService;
    private final String fullName;
    private final String username;
    private final String password;

    FirstAdminSetup(
            StaffService staffService,
            @Value("${solidtech.first-admin.full-name:}") String fullName,
            @Value("${solidtech.first-admin.username:}") String username,
            @Value("${solidtech.first-admin.password:}") String password) {
        this.staffService = staffService;
        this.fullName = fullName;
        this.username = username;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (staffService.hasAdmin()) {
            return;
        }
        if (username.isBlank() && password.isBlank()) {
            log.warn(
                    "No admin account exists, so no one can sign in. Set FIRST_ADMIN_FULL_NAME,"
                            + " FIRST_ADMIN_USERNAME and FIRST_ADMIN_PASSWORD and restart the API"
                            + " to create the first admin.");
            return;
        }
        // A bad value stops the API on purpose: better than running with no way to sign in.
        staffService.createFirstAdminIfNone(fullName, username, password);
        log.info("Created the first admin account, {}.", username.strip());
    }
}
