package com.solidtech.api.platform.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * Exposes the signed-in staff member's id and role to business modules without leaking {@link
 * StaffPrincipal} outside {@code platform.security}.
 */
@Component
public class CurrentStaff {

    /** Returns the id of the staff account signed in on the current request. */
    public Long id() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null
                && authentication.getPrincipal() instanceof StaffPrincipal staff) {
            return staff.id();
        }
        throw new IllegalStateException("No signed-in staff principal in the security context");
    }

    /**
     * True when the current request comes from an admin, for an endpoint every staff member may
     * call but that shows an admin more. An admin-only endpoint uses {@code @PreAuthorize}.
     */
    public boolean isAdmin() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null
                && authentication.getAuthorities().stream()
                        .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }
}
