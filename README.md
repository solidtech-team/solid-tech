# Solid Tech System

Stock + sales system for a tech accessories store (Spring Boot, React, TanStack Start, Oracle/PostgreSQL).

One Spring Boot API serves two web apps: an admin/POS app for staff and a storefront for
customers. The API runs on Oracle 23ai (the university assignment) or PostgreSQL (the
store, later), chosen by a Spring profile.

- How the store works: [docs/business-flow.md](docs/business-flow.md) (every business rule, decided)
- How we work (board, branches, PRs, sprints): [Team Playbook](https://claude.ai/artifact/64cdUCmHzPrUqNKZVnsCav)
- Rules for contributors and AI agents: [AGENTS.md](AGENTS.md)

## AI coding agents

Every agent follows [AGENTS.md](AGENTS.md), which points it to the business rules and the
app-specific rules. Check that your tool reads it:

| Tool | Reads `AGENTS.md` | Finds the skills in `.agents/skills/` |
| --- | --- | --- |
| opencode | Automatically | Automatically |
| Codex | Automatically | Automatically |
| Antigravity | Automatically | Automatically |
| Gemini CLI | Through `.gemini/settings.json` in this repo | Automatically |
| Cursor, Copilot | Automatically | Not checked: if it doesn't, point the agent at `.agents/skills/README.md` when the task needs a skill |
| Claude Code | Create `CLAUDE.md` in the repo root containing the line `@AGENTS.md` | Link the folder: `mkdir -p .claude && ln -s ../.agents/skills .claude/skills` |

Claude Code's `CLAUDE.md` and `.claude/` stay local: add both to `.git/info/exclude`.

To let your agent read the project board, run `gh auth refresh -s project` once (see
"Project board" in `AGENTS.md`).

Start each session with the issue: "Work on issue #42. Follow AGENTS.md." The agent then reads
the issue, the business rules and the app's rules before it writes code. Turn off any setting
that adds AI co-author lines or "Generated with" footers to commits and PRs.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Git | 2.40 or newer | |
| Docker | Docker Engine 29 or Docker Desktop, with Compose v2 | Tested with Docker 29.9.2, Compose 5.6.1 |
| JDK | 25 LTS (Eclipse Temurin 25.0.5) | For `apps/api`; Maven comes with the wrapper |
| Node.js | 26 LTS (26.14.0) | |
| pnpm | 12.25.1 | Pinned in `package.json`; any pnpm 12 switches to it automatically |
| Chrome | any current release | Only for `pnpm design:check`; `CHROME_PATH` points it at another Chromium browser |

Windows: use Git Bash or WSL for the commands below. Line endings are handled by
`.gitattributes`, so leave `core.autocrlf` at its default.

## Getting started

```bash
git clone https://github.com/solidtech-team/solid-tech.git
cd solid-tech
cp .env.example .env          # local-only values; edit the passwords if you like
pnpm install                  # also generates the TypeScript client + mocks from contracts/openapi.yaml
```

## Start the databases

`infra/docker-compose.yml` runs Oracle 23ai Free (`gvenzl/oracle-free`, slim + faststart)
and PostgreSQL in Docker. Each has its own Compose profile, so you can start one or both.
Run every command from the repo root: `--env-file .env` makes Compose read your `.env`.

Start one or both (the first start downloads the images: about 1.3 GB for Oracle):

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile oracle up -d
docker compose --env-file .env -f infra/docker-compose.yml --profile postgres up -d
docker compose --env-file .env -f infra/docker-compose.yml --profile oracle --profile postgres up -d
```

Check health. Wait until each shows `(healthy)`, usually under a minute:

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile oracle --profile postgres ps
```

Connect (values come from your `.env`):

| Database | JDBC URL | User / password |
| --- | --- | --- |
| Oracle | `jdbc:oracle:thin:@//localhost:1521/FREEPDB1` | `APP_USER` / `APP_USER_PASSWORD` |
| PostgreSQL | `jdbc:postgresql://localhost:5432/solidtech` | `POSTGRES_USER` / `POSTGRES_PASSWORD` |

Or open a SQL prompt inside the container:

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile oracle exec oracle \
  bash -c 'sqlplus -s "$APP_USER/$APP_USER_PASSWORD@//localhost/FREEPDB1"'
docker compose --env-file .env -f infra/docker-compose.yml --profile postgres exec postgres \
  bash -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Stop (data is kept in Docker volumes):

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile oracle --profile postgres down
```

Reset to empty databases (deletes the volumes, so all data is gone):

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile oracle --profile postgres down -v
```

Always pass the `--profile` flags: without them Compose ignores both services.
Port 1521 or 5432 already taken by another database on your machine ("port is already
allocated")? Set `ORACLE_PORT` or `POSTGRES_PORT` in your `.env` (e.g. `5433`); the API
reads the same values. Both ports are bound to `127.0.0.1`, so the databases are never
reachable from your network.
Changed a password in `.env` after the first start? The databases keep the old one until
you reset them with `down -v`.

## Run the API

`apps/api` is Spring Boot 4.2 on Java 25, built with the Maven wrapper (no Maven install
needed). Pick the database with a profile, `oracle` or `postgres`; that database must be
running (see above). Connection values come from your root `.env`.

```bash
cd apps/api
./mvnw spring-boot:run -Dspring-boot.run.profiles=oracle     # or: postgres
```

On Windows use `mvnw.cmd` instead of `./mvnw`. In an IDE, run `SolidTechApplication` with the
active profile `oracle` or `postgres` (the working directory can be the repo root or `apps/api`).

Then open:

| URL | What |
| --- | --- |
| http://localhost:8080/api/v1/public/ping | `{"status":"ok"}` |
| http://localhost:8080/actuator/health | `{"status":"UP"}` |
| http://localhost:8080/swagger-ui/index.html | Swagger UI for `contracts/openapi.yaml` |

Port 8080 taken by another app? Add `-Dspring-boot.run.arguments=--server.port=8081`.

### Product photos

The API keeps uploaded photos in `apps/api/data/media/` (not in git) and serves them from
`/media`. `MEDIA_DIR` in `.env` moves the folder. Before the store goes live, photos move to
Cloudflare R2: [#146](https://github.com/solidtech-team/solid-tech/issues/146).

### The first admin

There is no sign-up: an admin creates every staff account. So that someone can sign in at all,
the API creates the first admin at startup **while the database has no admin**, from three
values in your `.env` (or the server's environment in production):

```bash
FIRST_ADMIN_FULL_NAME=Your Name
FIRST_ADMIN_USERNAME=yourname
FIRST_ADMIN_PASSWORD=   # 8+ characters with an uppercase and a lowercase letter, a number and a symbol
```

Pick your own password; never commit it. Once an admin exists the API ignores these values, so
you can delete them. If they are missing while there is no admin, the API logs a warning and
nobody can sign in. A password that breaks the rule stops the API with a message saying why.

There is always at least one active admin: the staff screens (SET-1) refuse to deactivate the
last one. If every admin ends up inactive anyway (for example after editing the database),
these values don't help, because an admin still exists. Reactivate one in SQL instead:
`update staff set is_active = true where username = 'yourname';`

Staff stay signed in until they sign out or the session sits idle for 12 hours. Sessions are
stored in the database (`spring_session`, through Spring Session JDBC), so restarting the API
signs no one out. The browser holds only the `SESSION` cookie (HttpOnly, Secure,
SameSite=Strict); expired rows are deleted every minute. To sign in from a phone that opens
the dev server by your laptop's network address over plain http, set
`SESSION_COOKIE_SECURE=false` in your `.env` (local development only, never in production;
the API logs a warning while it's off).

### Test the API by hand (Yaak, Postman or curl)

With a database and the API running as above, send these requests. Every error comes back as
`application/problem+json` with a `code`; that code, never `detail`, is what the screens show.

| Request | Answer |
| --- | --- |
| `GET http://localhost:8080/api/v1/public/ping` | 200 `{"status":"ok"}` |
| `GET http://localhost:8080/api/v1/public/does-not-exist` | 404, `"code": "NOT_FOUND"` |
| `POST http://localhost:8080/api/v1/public/ping` | 405, `"code": "METHOD_NOT_ALLOWED"` |
| `GET http://localhost:8080/api/v1/staff/anything` (no session) | 401, `"code": "UNAUTHENTICATED"` |
| `POST http://localhost:8080/api/v1/staff/session` with a wrong password | 401, `"code": "INVALID_CREDENTIALS"` |

With curl, `-i` shows the status and headers:

```bash
curl -i http://localhost:8080/api/v1/public/does-not-exist
```

Staff endpoints need a session, and anything that changes data (POST, PATCH, PUT, DELETE) also
needs the CSRF token: the API sets an `XSRF-TOKEN` cookie, and the request sends it back in an
`X-XSRF-TOKEN` header. Swagger UI and the admin app do this on their own. With curl, keep the
cookies in a jar:

```bash
jar=$(mktemp)
curl -s -c "$jar" -o /dev/null http://localhost:8080/api/v1/staff/session        # gets XSRF-TOKEN
token=$(awk '$6 == "XSRF-TOKEN" { print $7 }' "$jar")
curl -i -b "$jar" -c "$jar" -H "X-XSRF-TOKEN: $token" -H 'Content-Type: application/json' \
  -d '{"username": "yourname", "password": "your password"}' \
  http://localhost:8080/api/v1/staff/session                                        # sign in
curl -i -b "$jar" http://localhost:8080/api/v1/staff/session                         # who am I
```

A body with wrong fields answers 400 `VALIDATION_FAILED` with one `errors` entry per field
(`{"field": "name", "message": "Enter a name."}`). The first endpoint that takes a body is
CAT-1's create category; until it lands, `ValidationProblemTest` in `apps/api` shows the answer.

## Run the frontends

Both apps are Vite+ projects in the pnpm workspace. Start the API first; each dev server
forwards `/api` and `/media` (product photos) to it.

```bash
pnpm dev:admin        # admin + POS (Vite + React SPA)        http://localhost:5173
pnpm dev:storefront   # storefront (TanStack Start, SSR)      http://localhost:3000
```

The home page of each shows `API: ok` when the whole chain works (contract → generated
client → proxy → Spring Boot). If the API runs on another port, prefix the command with
`API_URL=http://localhost:8081`.

Before you commit frontend changes:

```bash
pnpm check            # format + lint (Oxlint, type-aware) + type check, both apps
pnpm build:web        # production builds of both apps
```

`pnpm install` regenerates the API client from `contracts/openapi.yaml` automatically.

## Run the tests

```bash
cd apps/api
./mvnw verify                     # on PostgreSQL (about 20 s)
./mvnw verify -Dtest.db=oracle    # the same tests on Oracle (about 40 s)
```

Builds the API, runs every test and checks formatting. Docker must be running: the tests
start their own throwaway database container (Testcontainers), so they don't touch your
Compose databases. The first run downloads the image (about 1.3 GB for Oracle). If the
format check fails, run `./mvnw spotless:apply` and commit the result.

### CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and every push to
`main`, with three checks:

| Check | What |
| --- | --- |
| API (postgres) | `./mvnw verify` on PostgreSQL |
| API (oracle) | `./mvnw verify -Dtest.db=oracle` |
| Web | `pnpm install`, `pnpm check`, `pnpm build:web` |

A PR can merge only when all three are green. Red check? Open it on the PR page, read the
failing step's log, fix it on your branch and push again; CI re-runs by itself.

## The API contract and client

`contracts/openapi.yaml` is the single source of truth for the API. After changing it:

```bash
pnpm generate:api-client
```

This writes TanStack Query hooks, MSW mock handlers and Zod schemas to
`packages/api-client/src/generated/` (gitignored). The API generates its Java interfaces
from the same file during the Maven build.

## Folder map

```
solid-tech/
├─ apps/
│  ├─ api/                 Spring Boot API (Maven)
│  ├─ admin/               Admin + POS SPA (Vite + React)
│  └─ storefront/          Customer storefront (TanStack Start)
├─ packages/
│  ├─ ui/                  Shared theme + shadcn components (@solid-tech/ui)
│  └─ api-client/          Generated TS client + MSW mocks + Zod schemas (Orval)
├─ contracts/openapi.yaml  The API contract
├─ infra/                  Docker Compose for Oracle + PostgreSQL
├─ docs/
│  ├─ business-flow.md     How the store works: every business rule
│  ├─ design/              The Design System's tokens.json and reference CSS (DESIGN.md source)
│  └─ database/            DBML schema (source for the migrations, ERD on dbdiagram.io)
├─ .agents/skills/         Agent Skills for specific work, e.g. Postgres best practices
├─ .github/                CI workflow, issue forms, PR template, CODEOWNERS
├─ AGENTS.md               Rules for contributors and AI agents
├─ DESIGN.md               Design system: tokens and UI rules (Google DESIGN.md format)
├─ .env.example            Template for your local .env
├─ package.json            Root scripts (pnpm)
└─ pnpm-workspace.yaml     JS workspaces: apps/admin, apps/storefront, packages/*
```
