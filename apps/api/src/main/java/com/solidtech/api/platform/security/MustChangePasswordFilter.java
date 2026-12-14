package com.solidtech.api.platform.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Blocks staff API calls while the signed-in account has {@code must_change_password = true} (after
 * an admin password reset), except checking/signing out/signing in and setting a new password.
 */
class MustChangePasswordFilter extends OncePerRequestFilter {

    private static final String STAFF_PREFIX = "/api/v1/staff/";
    private static final String CHANGE_PASSWORD_PATH = "/api/v1/staff/session/password";

    private final ProblemDetailSecurityHandler problemDetails;

    MustChangePasswordFilter(ProblemDetailSecurityHandler problemDetails) {
        this.problemDetails = problemDetails;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        if (!isBlockedWhilePasswordChangeRequired(request)) {
            filterChain.doFilter(request, response);
            return;
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null
                && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof StaffPrincipal principal
                && principal.mustChangePassword()) {
            problemDetails.write(
                    request,
                    response,
                    HttpStatus.FORBIDDEN,
                    "Choose a new password before using this endpoint.",
                    "PASSWORD_CHANGE_REQUIRED");
            return;
        }
        filterChain.doFilter(request, response);
    }

    private static boolean isBlockedWhilePasswordChangeRequired(HttpServletRequest request) {
        String path = request.getRequestURI();
        if (!path.startsWith(STAFF_PREFIX)) {
            return false;
        }
        if (SecurityConfig.SESSION_PATH.equals(path)) {
            return false;
        }
        return !(CHANGE_PASSWORD_PATH.equals(path) && HttpMethod.POST.matches(request.getMethod()));
    }
}
