# Front Desk Agent

A local-first **working skeleton** for an after-hours front desk: missed calls, service routing, appointment booking and recovery. The workflow, rules, state machine and tests are built as a foundation to extend. It is currently a **test-mode demo**: every message, call and calendar slot is synthetic, outbound messages go to a local test inbox, and no live telephony, SMS, WhatsApp or production calendar is connected.

- Live page: https://curtisboadum.github.io/front-desk-agent/
- Repository: https://github.com/curtisboadum/front-desk-agent
- Release: https://github.com/curtisboadum/front-desk-agent/releases/tag/v1.0.1
- Demo video (100.6s): `docs/media/demo.mp4`

## 90-second path

1. Run `make verify` (offline; no network). It runs every test, the 28-conversation eval suite, the contract and n8n workflow checks, 3 mutation checks and the repository check.
2. Run `make demo` and open http://127.0.0.1:15900/demo/ for the local synthetic chat page. Slots are seeded relative to now in test mode.
3. Watch `docs/media/demo.mp4` or open `docs/index.html` for the labelled recorded replay and measured evidence.
4. Read `docs/architecture.md`, `docs/eval-report.md` and `docs/limits.md`.

## What it does

- **Inbound messages and missed calls** through validated commands (`src/contract.ts`) and `POST /webhook/inbound` / `POST /webhook/missed-call`.
- **Missed-call text-back**: one callback task and one test-mode `MISSED_CALL_TEXTBACK` per `call_id`; repeats are deduplicated.
- **Service routing**: `BOTOX_FILLER`, `LASER_FACIAL`, `SKIN_CONSULT`, `UNKNOWN` plus configured `PLUMBING` and `HVAC` hints. Unknown asks one clarifying question, then hands off on the second unknown turn.
- **Conversation state machine** over the canonical contract: booking, rescheduling, cancellation, reminders, no-show recovery, completion, handoff, opt-out and error edges.
- **SQLite persistence** (`node:sqlite`) with transactional slot uniqueness, atomic reschedule, idempotency keys and append-only audit/event tables.
- **Guardrails**: medical questions, diagnosis, emergency language, medication requests and explicit human requests move to `HANDOFF_REQUIRED` with a handoff ticket, notification outbox, `HANDOFF_ACK` and no advice or automated booking.
- **Reminders**: 24h and 2h keys, deduped across ticks; cancellation suppresses pending reminders; reschedule moves reminders to the new slot; no-show recovery is sent once.
- **Downstream events**: `appointment.booked`, `appointment.rescheduled`, `appointment.cancelled`, `appointment.completed`, `appointment.no_show`; optional HMAC-signed loopback CRM sync (`src/adapters/crm_sync.ts`).
- **n8n 2.50.17 workflow** (`workflows/front-desk.json`, `workflows/front-desk-errors.json`) for inbound/missed-call webhooks, reminder ticks, handoff notifications and an error-to-dead-letter path.
- **Local demo page** (`demo/chat.html`, `demo/chat.js`) with synthetic chat, missed-call simulator, slot booking, lifecycle actions, live state, outbox, handoffs and audit.
- **Scripted evaluations**: 28 conversations with deterministic pass/fail, forbidden-output count and handoff accuracy.

## Real, simulated and unverified

| Capability | Status |
| --- | --- |
| State machine, guardrails, templates, SQLite transactions, audit, events | **Real** local implementation |
| Missed call, messaging delivery, test inbox, calendar | **Simulated** local simulators; test mode only |
| Scripted conversation evals, mutation and adversarial tests | **Real** local runs with synthetic data |
| CRM sync | **Real** local signing/dry-run and loopback test receiver; no live CRM |
| n8n workflow import, webhooks and error trigger | **Real** local pinned n8n 2.50.17 headless smoke |
| Optional Ollama classifier (`qwen3:4b`) | **Simulated/advisory** smoke only; rules remain authoritative |
| Optional Google Calendar test adapter | Disabled by default; requires explicit gate and test calendar id; no live run claimed |
| Live telephony, SMS, WhatsApp, Respond.io, real patient data, EMR, clinical advice | **Unverified/absent** |
| Human usability study or human cold-read | **Absent**; walkthrough and evidence provided instead |

## Working skeleton, not a live service

This repository is the foundation. The contract, guardrails, booking rules, SQLite state, n8n workflows, evals and local test page are built and verified. A production launch still needs live telephony/SMS/WhatsApp delivery, a real calendar connection, operator authentication and roles, HTTPS hosting with database backups, privacy/DPIA and clinical governance, and load testing, monitoring and an on-call owner. The full list is in [docs/production-readiness.md](docs/production-readiness.md).

## Commands

| Command | What it does |
| --- | --- |
| `make verify` | Offline verification: tests, evals, workflow checks, mutation check and repository check |
| `make demo` | Starts the local test-mode server on http://127.0.0.1:15900 and serves `/demo/` |
| `make evals` | Runs the scripted evals and rewrites `eval-report.json` and `docs/eval-report.md` |
| `make benchmark` | Runs 200 local synthetic flows and writes `docs/eval-benchmark.json` |
| `make mutate` | Runs the three mutation checks (handoff guardrail, slot uniqueness, reminder dedupe) |
| `make smoke-n8n` | Imports/publishes workflows into pinned `n8n@2.50.17` and runs the loopback smoke |
| `make smoke-ollama` | Opt-in local `qwen3:4b` closed-schema smoke (`ALLOW_REAL_MODEL=1`) |

Requirements: Node 26 (built-ins only; no install step). `npm run verify`, `npm run demo`, `npm run evals`, `npm run benchmark`, `npm run mutate`, `npm run smoke:n8n` and `npm run smoke:ollama` mirror the Make targets. macOS may need `DEVELOPER_DIR=/Library/Developer/CommandLineTools` for `git`/`make`.

## Documentation

- [Architecture](docs/architecture.md)
- [n8n workflow](docs/workflow.md)
- [Case study](docs/case-study.md)
- [Runbook](docs/runbook.md)
- [Security](docs/security.md)
- [Limits](docs/limits.md)
- [Production readiness](docs/production-readiness.md)
- [Demo notes](docs/demo.md)
- [Eval report](docs/eval-report.md)
- [Review dispositions](docs/reviews/dispositions.md)
- [Publish gate](docs/evidence/publish-gate.md)
- [Landing page and recorded replay](docs/index.html)
- [Metrics dashboard](docs/metrics.html)

## Measured evidence

| Measure | Result | Artifact |
| --- | --- | --- |
| Automated tests | 78/78 passing | `docs/evidence/final-verify.txt` |
| Scripted evals | 28/28 passed, forbidden outputs 0, handoff accuracy 100% (7 expected / 7 detected) | `eval-report.json`, `docs/eval-report.md` |
| Mutation checks | 3/3 killed (handoff guardrail, slot uniqueness, reminder dedupe) | `docs/evidence/final-verify.txt` |
| Local in-memory benchmark (200 iterations, Apple M4 Pro, rules mode) | median: route+offer 0.156 ms, book 0.124 ms, reminders 0.091/0.090 ms, complete 0.090 ms | `docs/eval-benchmark.json` |
| n8n headless smoke (2.50.17) | import, publish, inbound webhook, missed-call webhook, error-trigger dead letter passed | `docs/evidence/fd05-n8n-smoke.txt` |
| Demo video | 100.56s, 1760x990, 25 fps, H.264/AAC, voice narration, 4-word caption rail + poster | `docs/media/demo.mp4` |

Benchmarks are local in-memory SQLite timings for synthetic traffic, not a production SLA. See `docs/limits.md`.

## Repository map

- `01_contract` to `05_followup` — stage contexts and the canonical `conversation.state.json`.
- `src/` — contract validator, SQLite schema, controller, templates, reminders, HTTP server and `src/adapters/` simulators/classifier/CRM/Google test adapter.
- `demo/` — local synthetic chat and simulator page.
- `evals/` — eval runner and 28 scripted conversation JSON files.
- `workflows/` — pinned n8n workflow JSON and contract hash.
- `scripts/` — verification, mutation, benchmark, n8n smoke, Ollama smoke and repository checks.
- `tests/` — contract, state, booking, guardrails, reminders, adapters, classifier, CRM sync, completion, adversarial, evals, n8n and server tests.
- `docs/` — portfolio landing page, metrics, reports, media, reviews and evidence.

## Security and limits

Test mode only; no secrets or real personal data; loopback-only HTTP and n8n URLs; allowlisted templates; closed-schema classifier; append-only audit. See `SECURITY.md`, `docs/security.md` and `docs/limits.md`.

## Licence

MIT. See `LICENSE`.
