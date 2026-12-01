package com.solidtech.api;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.oracle.OracleContainer;

/** Oracle 23ai Free for tests: same image as infra/docker-compose.yml. */
@TestConfiguration(proxyBeanMethods = false)
public class OracleTestcontainers {

    @Bean
    @ServiceConnection
    OracleContainer oracleContainer() {
        return new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart");
    }
}
