# A module's classes

A module is one flat package, `com.solidtech.api.<module>`, owned by one person (its
`package-info.java` says who and what it owns). Files are named after the thing, not the layer
pattern: `Category.java` (entity), `CategoryRepository.java`, `CategoryService.java`,
`CategoryController.java`.

| Class | Visibility | Who may use it |
| --- | --- | --- |
| Service and the records/enums it returns | `public` | Any module |
| Entity, repository, controller, helpers | package-private (no modifier) | This module only |

`platform/` (security, web, time, storage) is shared plumbing, not a business module. It follows
the same style, but its classes may talk to Spring directly: the sign-in controller
(`platform/security/StaffSessionController`) calls Spring Security's `AuthenticationManager`
and turns its `AuthenticationException` into `INVALID_CREDENTIALS`. Business modules never do
that; they go through a service.

## Entity

```java
@Entity
@Table(name = "categories")
class Category {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "parent_id")
    private Long parentId;

    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    protected Category() {}

    Category(String name, String slug, Long parentId) { ... }

    Long getId() { return id; }
    boolean isActive() { return isActive; }
    void setActive(boolean active) { isActive = active; }
}
```

- Every column has `@Column(name = ...)` with the migration's `nullable` and `length`, so
  `ddl-auto=validate` checks the mapping against the real table on both databases.
- Types follow the table in `apps/api/AGENTS.md` (`Long` ids, `BigDecimal` money, `Instant`
  timestamps, enums with `@Enumerated(EnumType.STRING)` and constants spelled like the stored
  value, e.g. `StaffRole.admin`).
- Columns the database fills (`created_at default now()`) are
  `@Column(name = "created_at", insertable = false, updatable = false)`.
- A protected no-argument constructor for JPA, and one package-private constructor that takes
  every required value, so a new entity is never half-built.
- Package-private getters. A setter only for a field that the service changes; nothing else.
- Other rows are referenced **by id** (`Long parentId`), as every entity does today. Across
  modules this is required: never hold another module's entity. If a story needs a JPA
  association inside a module, say so in the plan; it is then `fetch = FetchType.LAZY`.
- A read-only view of another table inside the same module is allowed (see
  `CatalogProduct.java`); it has no setters.

## Repository

```java
interface CategoryRepository extends JpaRepository<Category, Long> {

    boolean existsBySlug(String slug);

    List<Category> findAllByOrderByNameAscIdAsc();

    @Query(
            """
            select count(p.id)
            from CatalogProduct p
            where p.isActive = true and p.categoryId in :categoryIds
            """)
    long countActiveProductsInCategories(@Param("categoryIds") Collection<Long> categoryIds);
}
```

- Derived queries for simple lookups; JPQL in a text block with named `@Param`s for anything
  else. No native SQL (see `apps/api/AGENTS.md`); no string concatenation into a query.
- A query that returns a summary uses an interface projection declared inside the repository
  (`CategoryProductCount`).
- Lists that can grow (orders, stock movements, customers) take a `Pageable` and return a
  `Page` or `Slice`; see `data.md`.

## Service

```java
/** Public service for the catalog's categories; other modules talk through this service only. */
@Service
public class CategoryService {

    public record CategoryView(Long id, Long parentId, String name, String slug,
            boolean isActive, int activeProductCount) {}

    private final CategoryRepository repository;

    CategoryService(CategoryRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<CategoryView> listAll() { ... }

    @Transactional
    public CategoryView archive(Long id) {
        Category category = findCategory(id);
        ...
        return toView(category, 0);
    }

    private Category findCategory(Long id) {
        return repository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND",
                                "Category " + id + " not found"));
    }

    private CategoryView toView(Category category, int activeProductCount) { ... }
}
```

- The class Javadoc says what it serves; each public method that applies a business rule has a
  Javadoc naming the rule (and the `docs/business-flow.md` section when it isn't obvious).
- It returns **records declared inside the service** (`CategoryService.CategoryView`,
  `StaffService.StaffLogin`), named for what they are. Never return an entity: it would leak the
  module's internals and keep a database session hanging.
- It takes **plain values or its own records**, never the generated web models
  (`com.solidtech.api.generated.model.*`). Then another module, a startup task or a test can call
  it without HTTP.
- Constructor injection only: `private final` fields, one package-private constructor, no
  `@Autowired` on fields.
- Each public method is one transaction: `@Transactional` for a write,
  `@Transactional(readOnly = true)` for a read. Public methods first, then private helpers, then
  `toView` mappers at the end.
- Load-or-404 lives in one private `find<Thing>(id)` helper, reused by every method.
- Business rules that the contract can't express (a parent must be a main category, the
  category still has active products) are checked here and fail with an `ApiException`
  (`errors.md`).
- Calling another module: inject its public service and call it inside your transaction. Never
  its repository.

## Controller

```java
/** Every staff member reads categories; only an admin changes them (business-flow, Catalog). */
@RestController
class CategoryController implements CatalogApi {

    private final CategoryService service;

    CategoryController(CategoryService service) {
        this.service = service;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Category> createCategory(CreateCategoryRequest request) {
        CategoryService.CategoryView created =
                service.create(request.getName(), request.getParentId());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    private static Category toModel(CategoryService.CategoryView view) { ... }
}
```

- `implements` the generated interface for the contract's tag; no `@RequestMapping`, path or
  OpenAPI annotation of its own (the contract holds them).
- The class comment says who may call it. Admin-only methods carry
  `@PreAuthorize("hasRole('ADMIN')")` (`security.md`).
- Each method: unpack the request, call **one** service method, map the result with a
  `private static toModel(...)`, return. 201 for a create, 204 when there is nothing to return
  (sign out), 200 otherwise. No business rule, repository, transaction or try/catch here.
- Money leaves as a decimal string (`"12.50"`, root `AGENTS.md` rule 3). In `contracts/openapi.yaml`,
  non-nullable USD fields reference `Money` (`type: string`, `pattern: "^\\d{1,8}(\\.\\d{1,2})?$"`),
  and nullable USD fields declare `type: [string, "null"]` with the same pattern. Parse requests with
  `new BigDecimal(value).setScale(2, RoundingMode.UNNECESSARY)`, and format responses with
  `value.setScale(2, RoundingMode.UNNECESSARY).toPlainString()`, never `toString()` (it can print
  `1E+3`).

## Something that runs on its own

A startup task is an `ApplicationRunner` in the module (`FirstAdminSetup`), reading settings
with `@Value("${solidtech.<module>.<name>:}")` (declared in `application.yml` from an
environment variable). It calls the module's public service, logs one line saying what it did,
and fails startup with a clear message when a setting is wrong.

A scheduled job is a package-private `@Component` in the module (`OrderExpiryJob`) that calls the
module's public service. Its cron is a `solidtech.<module>.<name>` value in `application.yml`, which
the tests turn off (`-`) and call the job directly instead. Ask Sothcheat before adding one.
