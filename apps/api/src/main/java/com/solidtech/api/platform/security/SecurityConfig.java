package com.solidtech.api.platform.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Placeholder security until the staff login story: public endpoints, API docs and the health check
 * are open; everything else answers 401. Staff will log in with a server session in an httpOnly
 * cookie (no JWT).
 */
@Configuration
class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http, ProblemDetailSecurityHandler problemDetails) {
        http.authorizeHttpRequests(auth ->
                        auth.requestMatchers(
                                        "/api/v1/public/**",
                                        "/swagger-ui/**",
                                        "/v3/api-docs/**",
                                        "/actuator/health")
                                .permitAll()
                                .anyRequest()
                                .authenticated())
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .exceptionHandling(errors ->
                        errors.authenticationEntryPoint(problemDetails)
                                .accessDeniedHandler(problemDetails));
        return http.build();
    }

    /** No users until the login story; stops Spring Boot from generating a default user. */
    @Bean
    UserDetailsService noUsersYet() {
        return new InMemoryUserDetailsManager();
    }
}
