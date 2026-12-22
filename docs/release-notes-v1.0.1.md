# Front Desk Agent v1.0.1

Patch release completing remaining spec details. `v1.0.0` tag and release remain untouched.

## Changes since v1.0.0

- No-show recovery template now includes the spec's test-mode rebook link (`https://front-desk.test/book?ref=<appointment_id>`); covered by `tests/reminders.test.ts`.
- Added month-end/year-boundary and Europe/London spring/autumn DST reminder boundary tests (`tests/time-edges.test.ts`); total suite 78 tests.
- Production-readiness matrix (`docs/production-readiness.md`), package metadata and npm scripts, ESM module config, contract error-state note, refreshed n8n/browser e2e evidence and repo topics (post-release docs follow-ups).

## Verification

- `make verify`: 78/78 tests, fragment parity, 28/28 evals with 0 forbidden outputs and handoff accuracy 1 (7/7), 3/3 mutations killed, repository check OK.
- `make smoke-n8n`: pinned n8n 2.50.17 import/publish/webhook/error-trigger smoke PASS.
- Browser end-to-end demo flow PASS with zero page errors (`docs/evidence/fd10-e2e-browser.txt`).
- Public clean-clone verify PASS; CI green at published SHA; Pages live and hash-matched.

## Boundaries

Unchanged: local-first test mode, simulators only, synthetic fictional data, no live telephony/SMS/WhatsApp/CRM/production calendar, no human cold-read or usability study. Live production gaps are documented in `docs/production-readiness.md`.
