package com.solidtech.api;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.oracle.OracleContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The throwaway database every integration test runs on: {@code @Import(TestDatabase.class)}.
 *
 * <p>{@code -Dtest.db=postgres} (the default) or {@code -Dtest.db=oracle} picks the container; CI
 * runs the whole suite once per database. Same images as infra/docker-compose.yml.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestDatabase {

    /** Name of the system property that picks the database. */
    public static final String PROPERTY = "test.db";

    // One container for the whole run, shared by every Spring context; only the chosen one starts.
    // stop() does nothing: a context that closes, or fails to start, would stop the database for
    // the classes after it. Testcontainers removes the container when the run ends.
    private static final PostgreSQLContainer POSTGRES =
            new PostgreSQLContainer("postgres:18.7") {
                @Override
                public void stop() {}
            };

    private static final OracleContainer ORACLE =
            new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart") {
                @Override
                public void stop() {}
            };

    @Bean
    @ServiceConnection
    @ConditionalOnProperty(name = PROPERTY, havingValue = "postgres", matchIfMissing = true)
    PostgreSQLContainer postgresContainer() {
        return POSTGRES;
    }

    @Bean
    @ServiceConnection
    @ConditionalOnProperty(name = PROPERTY, havingValue = "oracle")
    OracleContainer oracleContainer() {
        return ORACLE;
    }
}
