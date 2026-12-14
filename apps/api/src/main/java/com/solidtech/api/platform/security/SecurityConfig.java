package com.solidtech.api.platform.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/**
 * HTTP security. Staff sign in at {@code POST /api/v1/staff/session} and get a server session in an
 * httpOnly, Secure, SameSite=Strict cookie (no JWT). Sessions are stored in the database by Spring
 * Session JDBC; the idle timeout is server.servlet.session.timeout in application.yml.
 *
 * <ul>
 *   <li>Public endpoints, the API docs and the health check are open; every other request needs a
 *       session, or answers 401 UNAUTHENTICATED.
 *   <li>Admin-only endpoints say so on the controller method with
 *       {@code @PreAuthorize("hasRole('ADMIN')")}; an employee gets 403 FORBIDDEN.
 *   <li>CSRF: the API sets an {@code XSRF-TOKEN} cookie and every POST, PATCH, PUT or DELETE
 *       outside /api/v1/public sends its value in an {@code X-XSRF-TOKEN} header (the API client
 *       does this).
 * </ul>
 */
@Configuration
@EnableMethodSecurity
class SecurityConfig {

    static final String SESSION_PATH = "/api/v1/staff/session";

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            ProblemDetailSecurityHandler problemDetails,
            SecurityContextRepository securityContextRepository) {
        http.authorizeHttpRequests(auth ->
                        auth.requestMatchers(
                                        "/api/v1/public/**",
                                        "/swagger-ui/**",
                                        "/v3/api-docs/**",
                                        "/actuator/health")
                                .permitAll()
                                .requestMatchers(HttpMethod.POST, SESSION_PATH)
                                .permitAll()
                                .requestMatchers(HttpMethod.DELETE, SESSION_PATH)
                                .permitAll()
                                .anyRequest()
                                .authenticated())
                .securityContext(
                        context -> context.securityContextRepository(securityContextRepository))
                .csrf(csrf -> csrf.spa().ignoringRequestMatchers("/api/v1/public/**"))
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
                // A 401 must not open a session to remember the request.
                .requestCache(cache -> cache.disable())
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .logout(logout -> logout.disable())
                .exceptionHandling(errors ->
                        errors.authenticationEntryPoint(problemDetails)
                                .accessDeniedHandler(problemDetails));
        return http.build();
    }

    /**
     * The session cookie (SESSION, from Spring Session): httpOnly so scripts can't read it, Secure
     * (browsers accept it on http://localhost too) and SameSite=Strict so other sites can't send
     * it. Declared here rather than through server.servlet.session.cookie, which Spring Boot only
     * applies to Spring Session when an embedded server runs (so tests would see another cookie).
     */
    @Bean
    CookieSerializer sessionCookieSerializer() {
        DefaultCookieSerializer cookie = new DefaultCookieSerializer();
        cookie.setUseHttpOnlyCookie(true);
        cookie.setUseSecureCookie(true);
        cookie.setSameSite("Strict");
        return cookie;
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /**
     * Username + password against the staff table. A wrong password, an unknown username and a
     * deactivated account all fail the same way; the active check runs only after the password
     * check, so the answer takes as long either way.
     */
    @Bean
    AuthenticationManager authenticationManager(
            StaffUserDetailsService staffUserDetailsService, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(staffUserDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        provider.setPreAuthenticationChecks(user -> {});
        provider.setPostAuthenticationChecks(user -> {
            if (!user.isEnabled()) {
                throw new DisabledException("Staff account is deactivated");
            }
        });
        return new ProviderManager(provider);
    }
}
