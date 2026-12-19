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
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Blocks staff API calls while the signed-in account has {@code must_change_password = true} (after
 * an admin password reset), except checking/signing out/signing in and setting a new password.
 */
class MustChangePasswordFilter extends OncePerRequestFilter {

    private static final PathPatternRequestMatcher.Builder MATCHER =
            PathPatternRequestMatcher.withDefaults();
    private static final RequestMatcher STAFF_ENDPOINTS = MATCHER.matcher("/api/v1/staff/**");
    private static final RequestMatcher SESSION_ENDPOINT =
            MATCHER.matcher(SecurityConfig.SESSION_PATH);
    private static final RequestMatcher CHANGE_PASSWORD_ENDPOINT =
            MATCHER.matcher(HttpMethod.POST, "/api/v1/staff/session/password");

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
        if (!STAFF_ENDPOINTS.matches(request)) {
            return false;
        }
        return !SESSION_ENDPOINT.matches(request) && !CHANGE_PASSWORD_ENDPOINT.matches(request);
    }
}
