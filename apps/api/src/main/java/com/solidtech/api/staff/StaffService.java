package com.solidtech.api.staff;

import com.solidtech.api.platform.web.ApiException;
import jakarta.persistence.EntityManager;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.validation.annotation.Validated;

/** Public service for staff accounts; other modules talk through this service only. */
@Service
@Validated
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
            boolean active,
            boolean mustChangePassword) {}

    /** Public projection of a staff account; never carries the password hash. */
    public record StaffView(
            Long id,
            String fullName,
            String username,
            StaffRole role,
            boolean isActive,
            boolean mustChangePassword,
            Instant createdAt) {}

    /**
     * Published when a staff account's access changes (deactivated, role or username changed, or
     * password reset) so any open sessions for {@code username} are ended after commit.
     */
    public record StaffAccessChanged(String username) {}

    /** What {@link #createFirstAdminIfNone} did. */
    public enum FirstAdminResult {
        /** No admin existed, so the account was created. */
        CREATED,
        /** An admin already exists; nothing changed. */
        ADMIN_EXISTS
    }

    private static final Pattern USERNAME_PATTERN = Pattern.compile("^[A-Za-z0-9]+$");

    private final StaffRepository repository;
    private final PasswordEncoder passwordEncoder;
    private final EntityManager entityManager;
    private final TransactionTemplate requiresNewTransaction;
    private final ApplicationEventPublisher eventPublisher;

    StaffService(
            StaffRepository repository,
            PasswordEncoder passwordEncoder,
            EntityManager entityManager,
            PlatformTransactionManager transactionManager,
            ApplicationEventPublisher eventPublisher) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
        this.entityManager = entityManager;
        this.requiresNewTransaction = new TransactionTemplate(transactionManager);
        this.requiresNewTransaction.setPropagationBehavior(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.eventPublisher = eventPublisher;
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
                                s.isActive(),
                                s.isMustChangePassword()));
    }

    @Transactional(readOnly = true)
    public Optional<StaffView> findById(Long id) {
        return repository.findById(id).map(StaffService::toView);
    }

    /** Batch-loads staff full names (active and deactivated) for a set of ids without N+1. */
    @Transactional(readOnly = true)
    public Map<Long, String> namesById(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> names = new HashMap<>();
        for (Staff staff : repository.findAllById(ids)) {
            names.put(staff.getId(), staff.getFullName());
        }
        return names;
    }

    @Transactional(readOnly = true)
    public boolean hasAdmin() {
        return repository.existsByRole(StaffRole.admin);
    }

    @Transactional(readOnly = true)
    public List<StaffView> listAll() {
        return repository.findAllByOrderByIsActiveDescFullNameAscIdAsc().stream()
                .map(StaffService::toView)
                .toList();
    }

    /** Creates an active staff account with a hashed password meeting the demo rule. */
    public StaffView create(
            @NotBlank String fullName, @NotBlank String username, String password, StaffRole role) {
        String cleanFullName = fullName.strip();
        String cleanUsername = username.strip();
        requireValidPassword(password);
        try {
            Staff saved =
                    requiresNewTransaction.execute(status -> {
                        if (repository.existsByUsername(cleanUsername)) {
                            throw usernameTaken(cleanUsername);
                        }
                        Staff newStaff =
                                new Staff(
                                        cleanFullName,
                                        cleanUsername,
                                        passwordEncoder.encode(password),
                                        role);
                        newStaff.setMustChangePassword(true);
                        Staff created = repository.saveAndFlush(newStaff);
                        entityManager.refresh(created);
                        return created;
                    });
            return toView(saved);
        } catch (DataIntegrityViolationException ex) {
            if (isUsernameConflict(cleanUsername)) {
                throw usernameTaken(cleanUsername);
            }
            throw ex;
        }
    }

    /**
     * Updates a staff member's display name, username and role, keeping at least one active admin.
     */
    public StaffView update(
            Long id, @NotBlank String fullName, @NotBlank String username, StaffRole role) {
        String cleanFullName = fullName.strip();
        String cleanUsername = username.strip();
        try {
            Staff saved =
                    requiresNewTransaction.execute(status -> {
                        Staff staff = findStaff(id);
                        StaffRole previousRole = staff.getRole();
                        String previousUsername = staff.getUsername();
                        if (staff.isActive()
                                && previousRole == StaffRole.admin
                                && role != StaffRole.admin) {
                            requireNotLastActiveAdmin(staff);
                        }
                        if (!previousUsername.equals(cleanUsername)
                                && repository.existsByUsernameAndIdNot(cleanUsername, id)) {
                            throw usernameTaken(cleanUsername);
                        }
                        staff.setFullName(cleanFullName);
                        staff.setUsername(cleanUsername);
                        staff.setRole(role);
                        Staff flushed = repository.saveAndFlush(staff);
                        if (previousRole != role || !previousUsername.equals(cleanUsername)) {
                            eventPublisher.publishEvent(new StaffAccessChanged(previousUsername));
                        }
                        return flushed;
                    });
            return toView(saved);
        } catch (DataIntegrityViolationException ex) {
            if (isUsernameConflictForOther(cleanUsername, id)) {
                throw usernameTaken(cleanUsername);
            }
            throw ex;
        }
    }

    /**
     * Admin password reset: stores a hashed temporary password and sets {@code
     * must_change_password} so the staff member must choose a new one at next sign-in.
     */
    @Transactional
    public StaffView resetPassword(Long id, String temporaryPassword) {
        Staff staff = findStaff(id);
        if (!staff.isActive()) {
            throw deactivatedConflict(id);
        }
        requireValidPassword(temporaryPassword);
        staff.setPasswordHash(passwordEncoder.encode(temporaryPassword));
        staff.setMustChangePassword(true);
        eventPublisher.publishEvent(new StaffAccessChanged(staff.getUsername()));
        return toView(staff);
    }

    /**
     * Lets an active staff member choose a new password (for example after an admin reset). Rejects
     * passwords that break the demo rule or match the current/temporary password.
     */
    @Transactional
    public StaffView changePassword(Long id, String newPassword) {
        Staff staff = findStaff(id);
        if (!staff.isActive()) {
            throw deactivatedConflict(id);
        }
        if (!staff.isMustChangePassword()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PASSWORD_CHANGE_NOT_REQUIRED",
                    "A password change is not required for this account.");
        }
        requireValidPassword(newPassword);
        if (passwordEncoder.matches(newPassword, staff.getPasswordHash())) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PASSWORD_SAME_AS_CURRENT",
                    "The new password can't equal the temporary password.");
        }
        staff.setPasswordHash(passwordEncoder.encode(newPassword));
        staff.setMustChangePassword(false);
        return toView(staff);
    }

    /** Deactivates a staff account without deleting it, keeping at least one active admin. */
    @Transactional
    public StaffView deactivate(Long id) {
        Staff staff = findStaff(id);
        if (!staff.isActive()) {
            return toView(staff);
        }
        if (staff.getRole() == StaffRole.admin) {
            requireNotLastActiveAdmin(staff);
            if (!staff.isActive()) {
                return toView(staff);
            }
        }
        staff.setActive(false);
        eventPublisher.publishEvent(new StaffAccessChanged(staff.getUsername()));
        return toView(staff);
    }

    /** Reactivates a previously deactivated staff account. */
    @Transactional
    public StaffView reactivate(Long id) {
        Staff staff = findStaff(id);
        staff.setActive(true);
        return toView(staff);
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
        if (!USERNAME_PATTERN.matcher(username.strip()).matches()) {
            throw new IllegalArgumentException(
                    "The first admin's username can use letters and numbers only, with no spaces.");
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

    private void requireNotLastActiveAdmin(Staff staff) {
        // Lock active admins in ascending id order so concurrent demotions or deactivations cannot
        // deadlock or leave the store with zero active admins.
        List<Staff> activeAdmins = repository.findActiveByRoleForUpdate(StaffRole.admin);
        boolean stillActiveAdmin =
                activeAdmins.stream().anyMatch(admin -> admin.getId().equals(staff.getId()));
        if (!stillActiveAdmin) {
            entityManager.refresh(staff);
            return;
        }
        if (activeAdmins.size() <= 1) {
            throw lastAdminConflict();
        }
    }

    private Staff findStaff(Long id) {
        return repository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Staff account " + id + " not found."));
    }

    private boolean isUsernameConflict(String username) {
        return Boolean.TRUE.equals(
                requiresNewTransaction.execute(status -> repository.existsByUsername(username)));
    }

    private boolean isUsernameConflictForOther(String username, Long id) {
        return Boolean.TRUE.equals(
                requiresNewTransaction.execute(
                        status -> repository.existsByUsernameAndIdNot(username, id)));
    }

    private static void requireValidPassword(String password) {
        if (!PasswordRule.isMetBy(password)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PASSWORD_TOO_WEAK",
                    "Password needs at least 8 characters with an uppercase letter, a lowercase"
                            + " letter, a number and a symbol.");
        }
    }

    private static ApiException usernameTaken(String username) {
        return new ApiException(
                HttpStatus.CONFLICT,
                "STAFF_USERNAME_TAKEN",
                "The username " + username + " is already taken.");
    }

    private static ApiException lastAdminConflict() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "LAST_ACTIVE_ADMIN",
                "Cannot demote or deactivate the last active admin.");
    }

    private static ApiException deactivatedConflict(Long id) {
        return new ApiException(
                HttpStatus.CONFLICT,
                "STAFF_DEACTIVATED",
                "Staff account " + id + " is deactivated.");
    }

    private static StaffView toView(Staff staff) {
        return new StaffView(
                staff.getId(),
                staff.getFullName(),
                staff.getUsername(),
                staff.getRole(),
                staff.isActive(),
                staff.isMustChangePassword(),
                staff.getCreatedAt());
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
