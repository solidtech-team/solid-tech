package com.solidtech.api.platform.security;

import com.solidtech.api.generated.api.SessionApi;
import com.solidtech.api.generated.model.ChangeStaffPasswordRequest;
import com.solidtech.api.generated.model.CreateStaffSessionRequest;
import com.solidtech.api.generated.model.StaffRole;
import com.solidtech.api.generated.model.StaffSession;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Sign in, see who is signed in, sign out: the staff session (contract tag "session"). Sessions are
 * stored in the database by Spring Session JDBC (spring_session tables), so they survive a restart.
 */
@RestController
class StaffSessionController implements SessionApi {

    static final String INVALID_CREDENTIALS = "INVALID_CREDENTIALS";

    /** bcrypt only reads the first 72 bytes; a longer password can never be a stored one. */
    private static final int MAX_PASSWORD_BYTES = 72;

    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final CsrfTokenRepository csrfTokenRepository;
    private final StaffService staffService;
    private final SecurityContextHolderStrategy contextHolder =
            SecurityContextHolder.getContextHolderStrategy();
    private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

    StaffSessionController(
            AuthenticationManager authenticationManager,
            SecurityContextRepository securityContextRepository,
            CsrfTokenRepository csrfTokenRepository,
            StaffService staffService) {
        this.authenticationManager = authenticationManager;
        this.securityContextRepository = securityContextRepository;
        this.csrfTokenRepository = csrfTokenRepository;
        this.staffService = staffService;
    }

    @Override
    public ResponseEntity<StaffSession> createStaffSession(CreateStaffSessionRequest body) {
        if (body.getPassword().getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw invalidCredentials();
        }
        Authentication authentication;
        try {
            authentication =
                    authenticationManager.authenticate(
                            UsernamePasswordAuthenticationToken.unauthenticated(
                                    body.getUsername(), body.getPassword()));
        } catch (AuthenticationException e) {
            throw invalidCredentials();
        }

        HttpServletRequest request = currentRequest();
        // A new session id on every sign-in, so a session id set before it is worthless.
        HttpSession previous = request.getSession(false);
        if (previous != null) {
            previous.invalidate();
        }
        SecurityContext context = contextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        contextHolder.setContext(context);
        HttpServletResponse response = currentResponse();
        securityContextRepository.saveContext(context, request, response);
        // A new CSRF token too, so a token picked up before signing in is worthless after it
        // (Spring Security's own login does the same).
        csrfTokenRepository.saveToken(
                csrfTokenRepository.generateToken(request), request, response);

        return ResponseEntity.ok(toModel((StaffPrincipal) authentication.getPrincipal()));
    }

    @Override
    public ResponseEntity<StaffSession> getStaffSession() {
        Authentication authentication = contextHolder.getContext().getAuthentication();
        // The security rules only let a signed-in request reach this method.
        StaffPrincipal principal = (StaffPrincipal) authentication.getPrincipal();
        String currentFullName =
                staffService
                        .findById(principal.id())
                        .map(StaffService.StaffView::fullName)
                        .orElse(principal.fullName());
        return ResponseEntity.ok(
                new StaffSession(
                        principal.id(),
                        currentFullName,
                        principal.getUsername(),
                        StaffRole.fromValue(principal.role().name()),
                        principal.mustChangePassword()));
    }

    @Override
    public ResponseEntity<Void> deleteStaffSession() {
        // Ends the session (its spring_session row is deleted); Spring Session then expires the
        // session cookie in the same answer.
        logoutHandler.logout(
                currentRequest(),
                currentResponse(),
                contextHolder.getContext().getAuthentication());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<StaffSession> changeOwnPassword(ChangeStaffPasswordRequest body) {
        Authentication current = contextHolder.getContext().getAuthentication();
        StaffPrincipal principal = (StaffPrincipal) current.getPrincipal();
        StaffService.StaffView updated =
                staffService.changePassword(principal.id(), body.getNewPassword());
        StaffPrincipal refreshed =
                new StaffPrincipal(
                        updated.id(),
                        updated.fullName(),
                        updated.username(),
                        null,
                        updated.role(),
                        updated.isActive(),
                        updated.mustChangePassword());
        Authentication refreshedAuth =
                UsernamePasswordAuthenticationToken.authenticated(
                        refreshed, null, refreshed.getAuthorities());
        SecurityContext context = contextHolder.createEmptyContext();
        context.setAuthentication(refreshedAuth);
        contextHolder.setContext(context);
        securityContextRepository.saveContext(context, currentRequest(), currentResponse());
        return ResponseEntity.ok(toModel(refreshed));
    }

    private static StaffSession toModel(StaffPrincipal principal) {
        return new StaffSession(
                principal.id(),
                principal.fullName(),
                principal.getUsername(),
                StaffRole.fromValue(principal.role().name()),
                principal.mustChangePassword());
    }

    private static ApiException invalidCredentials() {
        return new ApiException(
                HttpStatus.UNAUTHORIZED,
                INVALID_CREDENTIALS,
                "Wrong username or password, or the account is deactivated.");
    }

    private static HttpServletRequest currentRequest() {
        return attributes().getRequest();
    }

    private static HttpServletResponse currentResponse() {
        return attributes().getResponse();
    }

    private static ServletRequestAttributes attributes() {
        return (ServletRequestAttributes) RequestContextHolder.currentRequestAttributes();
    }
}
