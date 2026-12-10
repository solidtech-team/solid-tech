## What

<!-- One or two sentences on what this PR changes. -->

## Why

<!-- The problem it solves or the story it delivers. -->

Closes #

## Plan

<!-- The plan approved before building: one line per vertical slice (acceptance criterion →
contract, migrations, API, screen). Tick what this PR delivers. -->

- [ ]

## How to test

<!-- Steps a reviewer can follow, including which DB profile (oracle / postgres). -->

1.
2.

## Screenshots

<!-- For UI changes: before / after. Delete this section otherwise. -->

## Checklist

- [ ] Linked issue above with "Closes #"
- [ ] CI is green (API on both databases + Web)
- [ ] Self-review with the `review-pr` skill done; every "Must fix" fixed
- [ ] If the schema changed: migrations for **both** Oracle and PostgreSQL, timestamp version, DBML updated
- [ ] If the UI changed: matches its artboard on the Design canvas and `DESIGN.md` (tokens only, no arbitrary values); phone and laptop screenshots above; details pass with `make-interfaces-feel-better` and `unslop-ui` done
