package com.solidtech.api.platform.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/**
 * HTTP security. Staff sign in at {@code POST /api/v1/staff/session} and get a server session in an
 * httpOnly, Secure, SameSite=Strict cookie (no JWT). Sessions are stored in the database by Spring
 * Session JDBC; the idle timeout is server.servlet.session.timeout in application.yml.
 *
 * <ul>
 *   <li>Public endpoints, product photos, the API docs and the health check are open; every other
 *       request needs a session, or answers 401 UNAUTHENTICATED.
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

    private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

    static final String SESSION_PATH = "/api/v1/staff/session";

    /**
     * Product photos, which the storefront shows to everyone. They only load, so they need no CSRF
     * token; its cookie would also end up in shared caches, which keep a photo for a year.
     */
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    SecurityFilterChain mediaFilterChain(
            HttpSecurity http, ProblemDetailSecurityHandler problemDetails) {
        http.securityMatcher("/media/**")
                .authorizeHttpRequests(auth ->
                        auth.requestMatchers(HttpMethod.GET)
                                .permitAll()
                                .requestMatchers(HttpMethod.HEAD)
                                .permitAll()
                                .anyRequest()
                                .denyAll())
                .csrf(csrf -> csrf.disable())
                .requestCache(cache -> cache.disable())
                .logout(logout -> logout.disable())
                .exceptionHandling(errors ->
                        errors.authenticationEntryPoint(problemDetails)
                                .accessDeniedHandler(problemDetails));
        return http.build();
    }

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            ProblemDetailSecurityHandler problemDetails,
            SecurityContextRepository securityContextRepository,
            CsrfTokenRepository csrfTokenRepository) {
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
                .csrf(csrf ->
                        csrf.spa()
                                .csrfTokenRepository(csrfTokenRepository)
                                .ignoringRequestMatchers("/api/v1/public/**"))
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
                .addFilterAfter(
                        new MustChangePasswordFilter(problemDetails), AuthorizationFilter.class)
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
     *
     * <p>{@code secure} is false only when a developer sets SESSION_COOKIE_SECURE=false, to sign in
     * from a phone over plain http (application.yml).
     */
    @Bean
    CookieSerializer sessionCookieSerializer(
            @Value("${solidtech.session.secure-cookie:true}") boolean secure) {
        if (!secure) {
            log.warn(
                    "The SESSION cookie is not Secure (SESSION_COOKIE_SECURE=false). For local"
                            + " development only: never in production.");
        }
        DefaultCookieSerializer cookie = new DefaultCookieSerializer();
        cookie.setUseHttpOnlyCookie(true);
        cookie.setUseSecureCookie(secure);
        cookie.setSameSite("Strict");
        return cookie;
    }

    /**
     * The XSRF-TOKEN cookie, readable by the admin app's scripts. It is the same store {@code
     * csrf.spa()} uses; a bean so signing in can replace the token (StaffSessionController).
     */
    @Bean
    CsrfTokenRepository csrfTokenRepository() {
        return CookieCsrfTokenRepository.withHttpOnlyFalse();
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
