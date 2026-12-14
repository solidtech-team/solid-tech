package com.solidtech.api.staff;

import java.util.Optional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for staff accounts; other modules talk through this service only. */
@Service
public class StaffService {

    /**
     * What sign-in needs to check an account. Only platform security uses it; the hash never leaves
     * the API.
     */
    public record StaffLogin(
            Long id,
            String fullName,
            String username,
            String passwordHash,
            StaffRole role,
            boolean active) {}

    /** What {@link #createFirstAdminIfNone} did. */
    public enum FirstAdminResult {
        /** No admin existed, so the account was created. */
        CREATED,
        /** An admin already exists; nothing changed. */
        ADMIN_EXISTS
    }

    private final StaffRepository repository;
    private final PasswordEncoder passwordEncoder;

    StaffService(StaffRepository repository, PasswordEncoder passwordEncoder) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
    }

    /** The account with exactly this username (usernames are case-sensitive), active or not. */
    @Transactional(readOnly = true)
    public Optional<StaffLogin> findLogin(String username) {
        return repository
                .findByUsername(username)
                .map(s ->
                        new StaffLogin(
                                s.getId(),
                                s.getFullName(),
                                s.getUsername(),
                                s.getPasswordHash(),
                                s.getRole(),
                                s.isActive()));
    }

    @Transactional(readOnly = true)
    public boolean hasAdmin() {
        return repository.existsByRole(StaffRole.admin);
    }

    /**
     * Creates the store's first admin when there is no admin yet; otherwise changes nothing. The
     * password must meet the demo password rule and is stored only as a hash.
     *
     * @throws IllegalArgumentException when a value is missing, the password is too weak, or the
     *     username is already taken
     */
    @Transactional
    public FirstAdminResult createFirstAdminIfNone(
            String fullName, String username, String password) {
        if (repository.existsByRole(StaffRole.admin)) {
            return FirstAdminResult.ADMIN_EXISTS;
        }
        if (isBlank(fullName) || isBlank(username) || isBlank(password)) {
            throw new IllegalArgumentException(
                    "The first admin needs a full name, a username and a password.");
        }
        if (fullName.strip().length() > 100 || username.strip().length() > 50) {
            throw new IllegalArgumentException(
                    "The first admin's full name is at most 100 characters and the username at"
                            + " most 50.");
        }
        if (!PasswordRule.isMetBy(password)) {
            throw new IllegalArgumentException(
                    "The first admin's password needs at least 8 characters with an uppercase"
                            + " letter, a lowercase letter, a number and a symbol.");
        }
        if (repository.existsByUsername(username.strip())) {
            throw new IllegalArgumentException(
                    "The username " + username.strip() + " is already taken by another account.");
        }
        repository.save(
                new Staff(
                        fullName.strip(),
                        username.strip(),
                        passwordEncoder.encode(password),
                        StaffRole.admin));
        return FirstAdminResult.CREATED;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
