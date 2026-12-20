# Security and safety

## Who may call what

- `/api/v1/public/**` needs no session (customers). `/api/v1/staff/**` needs a staff session;
  `platform/security/SecurityConfig` enforces that for every path. Don't add path rules in a
  module.
- An admin-only operation carries `@PreAuthorize("hasRole('ADMIN')")` on the controller method,
  and the contract lists its `403`. Check the role in the API even when the screen already hides
  the button: anyone can send the request by hand.
- Each admin-only endpoint has a test that a signed-in employee gets 403 `FORBIDDEN`.
- Need to know who is acting (the staff member who recorded a sale, added a link or decided a
  discount)? Inject `CurrentStaff` from `platform/security` into the controller and pass
  `currentStaff.id()` to its service as a plain value.

## What leaves the API

- **Cost and profit never reach an employee or the public.** Cost, average cost, landed cost,
  margin and profit live only in admin-role responses: a separate admin record and schema in
  the contract, never an optional field on a shared one.
- Map every response field by hand from a service record. Never serialise an entity, and never
  copy a request object into an entity wholesale: set each field the story allows.
- Password hashes, session ids and tokens never leave the module that owns them. The one
  exception: `StaffService.findLogin` hands a hash to `platform/security`, because Spring
  Security checks the password there. Nothing else calls it, and the hash never goes into a
  response or a log.

## What comes in

- Treat every value in a request as untrusted. Prices, totals, fees, costs and stock come from
  the database and are calculated on the server; a client value for them is ignored or refused.
- Ids in a request are checked: the row exists, is active where it must be, and belongs where the
  request says.
- Queries take parameters (`:name`), never strings built from input.
- Writes on staff paths need the CSRF token (the admin app and Swagger send it); keep CSRF on.

## Sign-in and accounts

- Passwords are stored only through the `PasswordEncoder` bean (bcrypt). Never compare, log or
  return a password or hash yourself.
- Sign-in answers the same `INVALID_CREDENTIALS` for an unknown user, a wrong password and a
  deactivated account, so it never reveals which accounts exist.

## Secrets and config

- Secrets come from environment variables (the root `.env` locally), declared in
  `application.yml` as `${NAME:}` and listed with a placeholder in `.env.example`. Never a real
  value in YAML, code, tests or comments.
- Test passwords and keys are made-up strings that exist only in the test.

## Logging

- SLF4J, one `private static final Logger log = LoggerFactory.getLogger(<Class>.class)`, with
  `{}` placeholders (`log.info("Created the first admin account, {}.", username)`).
- Log what happened and the ids involved. Never passwords, hashes, session ids, CSRF tokens,
  customers' phone numbers or addresses, or whole request bodies.
- `info` for something an operator should see once (startup, a job's result), `warn` for a
  setting that is missing, `error` only through the global handler for an unexpected failure.
