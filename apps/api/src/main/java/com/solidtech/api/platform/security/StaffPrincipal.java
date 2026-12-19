package com.solidtech.api.platform.security;

import com.solidtech.api.staff.StaffRole;
import java.util.Collection;
import java.util.List;
import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/**
 * The signed-in staff member, kept in the session (serialized into spring_session_attributes:
 * change its fields and existing sessions can't be read back, so their staff sign in again). Its
 * authority is {@code ROLE_ADMIN} or {@code ROLE_EMPLOYEE}, so endpoints check {@code
 * hasRole('ADMIN')}. The password hash is dropped right after sign-in.
 */
final class StaffPrincipal implements UserDetails, CredentialsContainer {

    private static final long serialVersionUID = 2L;

    private final Long id;
    private final String fullName;
    private final String username;
    private final StaffRole role;
    private final boolean active;
    private final boolean mustChangePassword;
    private String passwordHash;

    StaffPrincipal(
            Long id,
            String fullName,
            String username,
            String passwordHash,
            StaffRole role,
            boolean active,
            boolean mustChangePassword) {
        this.id = id;
        this.fullName = fullName;
        this.username = username;
        this.passwordHash = passwordHash;
        this.role = role;
        this.active = active;
        this.mustChangePassword = mustChangePassword;
    }

    Long id() {
        return id;
    }

    String fullName() {
        return fullName;
    }

    StaffRole role() {
        return role;
    }

    boolean mustChangePassword() {
        return mustChangePassword;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role.name().toUpperCase()));
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isEnabled() {
        return active;
    }

    @Override
    public void eraseCredentials() {
        passwordHash = null;
    }
}
