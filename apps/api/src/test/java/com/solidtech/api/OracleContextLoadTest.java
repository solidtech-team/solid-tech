package com.solidtech.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** The whole app starts on Oracle: datasource, Flyway (db/migration/oracle) and JPA. */
@SpringBootTest
@Import(OracleTestcontainers.class)
class OracleContextLoadTest {

    @Autowired DataSource dataSource;

    @Test
    void contextLoadsOnOracle() throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            assertThat(connection.getMetaData().getDatabaseProductName()).contains("Oracle");
        }
    }
}
