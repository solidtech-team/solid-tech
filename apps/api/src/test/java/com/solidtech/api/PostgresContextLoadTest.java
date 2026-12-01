package com.solidtech.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** The whole app starts on PostgreSQL: datasource, Flyway (db/migration/postgresql) and JPA. */
@SpringBootTest
@Import(PostgresTestcontainers.class)
class PostgresContextLoadTest {

    @Autowired DataSource dataSource;

    @Test
    void contextLoadsOnPostgres() throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            assertThat(connection.getMetaData().getDatabaseProductName()).isEqualTo("PostgreSQL");
        }
    }
}
