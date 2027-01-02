# Tests

Every acceptance criterion has a test that would fail without the change. Most tests go through
HTTP, because that is what the apps use; pure logic gets a plain unit test.

## API test (the default)

```java
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class CategoryApiTest {

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;

    @AfterEach
    void cleanUp() {
        jdbc.sql("delete from products").update();
        jdbc.sql("delete from categories").update();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void archivingACategoryWithActiveProductsIsRefused() {
        // arrange: rows through the API or with jdbc
        var answer = mvc.post().uri("/api/v1/staff/categories/{id}/archive", id).with(csrf());

        assertThat(answer)
                .hasStatus(HttpStatus.CONFLICT)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("CATEGORY_IN_USE");
    }
}
```

- `@Import(TestDatabase.class)`, and never name a database: the same test runs on PostgreSQL
  (`./mvnw verify`) and Oracle (`./mvnw verify -Dtest.db=oracle`). A database-specific test uses
  `@EnabledIfSystemProperty(named = "test.db", ...)`, only when the behaviour really differs.
- `MockMvcTester` with AssertJ (`assertThat(mvc.get()...)`), not `MockMvc.perform`.
- Writes on staff paths send `.with(csrf())`.
- Roles: `@WithMockUser(roles = "ADMIN")` or `roles = "EMPLOYEE"` when the test is about what a
  role may do. When the test is about the session itself, sign in for real
  (`StaffSessionApiTest`).
- Assert the status, and for an error the problem content type and `$.code`. Assert a body with
  `isLenientlyEqualTo` and a JSON text block. Check money as the exact decimal string.
- Set up rows through the API when the story has the endpoint, otherwise with `jdbc.sql(...)`.
  Clean up in `@AfterEach`, children before parents.
- Every admin-only endpoint: one test that an employee gets 403, one that an admin succeeds.
- Races the guide cares about (the last unit sold twice, the same `Idempotency-Key` twice) get a
  test that runs the two requests at once (see the slug race in `CategoryApiTest`).
- Every Spring context in a run shares one database container, so rows one class leaves behind are
  there for the next. A new context still costs start-up time and keeps 10 connections open: there
  are six today, with room on Oracle for about four more. Don't add
  `@SpringBootTest(properties = ...)`, `@MockitoBean` or `@DirtiesContext` unless the test can't
  work without it, and say why in a comment (see `CsrfCookieFlowTest`).

## Unit test

Pure logic with no database (a password rule, a slug, a money formula) gets a plain JUnit test
with no Spring: `new` the class and call it. A service whose interesting part is one branch
(a retry that gives up) may be tested with a stand-in repository (`CategoryServiceTest`).

## Naming and shape

- Name a test for the behaviour, as a sentence: `employeeIsRefusedOnAdminOnlyEndpoints`,
  `wrongPasswordUnknownUserAndDeactivatedAccountGetOneGenericError`.
- One behaviour per test, in arrange / act / assert order, with blank lines between them.
- Test data is made up and obviously fake; test passwords exist only in the test.
