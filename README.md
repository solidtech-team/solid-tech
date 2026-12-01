# Solid Tech System

Stock + sales system for a tech accessories store (Spring Boot, React, TanStack Start, Oracle/PostgreSQL).

One Spring Boot API serves two web apps: an admin/POS app for staff and a storefront for
customers. The API runs on Oracle 23ai (the university assignment) or PostgreSQL (the
store, later), chosen by a Spring profile.

- How the store works: [Business Flow Guide](https://claude.ai/artifact/CoGYEzBfXxZumrPivDc89S)
- How we work (board, branches, PRs, sprints): [Team Playbook](https://claude.ai/artifact/64cdUCmHzPrUqNKZVnsCav)
- Rules for contributors and AI agents: [AGENTS.md](AGENTS.md)

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Git | 2.40 or newer | |
| Docker | Docker Engine 29 or Docker Desktop, with Compose v2 | Tested with Docker 29.9.2, Compose 5.6.1 |
| JDK | 25 LTS (Eclipse Temurin 25.0.5) | For `apps/api`; Maven comes with the wrapper |
| Node.js | 26 LTS (26.14.0) | |
| pnpm | 12.25.1 | Pinned in `package.json`; any pnpm 12 switches to it automatically |

Windows: use Git Bash or WSL for the commands below. Line endings are handled by
`.gitattributes`, so leave `core.autocrlf` at its default.

## Getting started

```bash
git clone https://github.com/solidtech-team/solid-tech.git
cd solid-tech
cp .env.example .env          # local-only values; edit the passwords if you like
pnpm install
pnpm generate:api-client      # TypeScript client + mocks from contracts/openapi.yaml
```

## Start the databases

Docker Compose for Oracle 23ai Free and PostgreSQL arrives with issue #3.

## Run the API

The Spring Boot skeleton (profiles `oracle` and `postgres`) arrives with issue #5.

## Run the frontends

`apps/admin` and `apps/storefront` are scaffolded in issue #7. Until then they hold only
an `AGENTS.md` describing the stack and owner.

## Run the tests

API tests (Testcontainers, both databases) arrive with issue #5.

## The API contract and client

`contracts/openapi.yaml` is the single source of truth for the API. After changing it:

```bash
pnpm generate:api-client
```

This writes TanStack Query hooks and MSW mock handlers to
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
│  └─ api-client/          Generated TS client + MSW mocks (Orval)
├─ contracts/openapi.yaml  The API contract
├─ infra/                  Docker Compose for Oracle + PostgreSQL
├─ docs/                   Longer references
├─ .github/                Issue forms, PR template, CODEOWNERS
├─ AGENTS.md               Rules for contributors and AI agents
├─ .env.example            Template for your local .env
├─ package.json            Root scripts (pnpm)
└─ pnpm-workspace.yaml     JS workspaces: apps/admin, apps/storefront, packages/*
```
