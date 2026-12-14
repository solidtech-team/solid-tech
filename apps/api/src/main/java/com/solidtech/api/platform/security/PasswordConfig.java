package com.solidtech.api.platform.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * How staff passwords are hashed: bcrypt, stored with a {@code {bcrypt}} prefix so a stronger
 * algorithm can take over later without breaking existing hashes. Its own class, so the staff
 * module can hash passwords without depending on the HTTP security rules.
 */
@Configuration(proxyBeanMethods = false)
class PasswordConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }
}
