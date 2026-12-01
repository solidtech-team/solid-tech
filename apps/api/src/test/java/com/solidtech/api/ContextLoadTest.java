package com.solidtech.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/**
 * The whole app starts on the chosen database: datasource, Flyway (db/migration/{vendor}) and JPA
 * validating the entities against the migrated schema.
 */
@SpringBootTest
@Import(TestDatabase.class)
class ContextLoadTest {

    @Autowired DataSource dataSource;

    @Value("${" + TestDatabase.PROPERTY + ":postgres}")
    String testDb;

    @Test
    void contextLoadsOnTheChosenDatabase() throws Exception {
        String expected = testDb.equals("oracle") ? "Oracle" : "PostgreSQL";
        try (Connection connection = dataSource.getConnection()) {
            assertThat(connection.getMetaData().getDatabaseProductName()).isEqualTo(expected);
        }
    }
}
