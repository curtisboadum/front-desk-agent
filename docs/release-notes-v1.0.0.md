# Front Desk Agent v1.0.0

Local-first, test-mode after-hours front desk and booking recovery demo for synthetic data.

## Highlights

- Contract-driven conversation state machine with allowlisted templates and guardrails (medical/emergency/human/second-unknown handoff).
- SQLite persistence with transactional slot uniqueness, atomic reschedule, cancellation, completion and no-show recovery.
- Deduped 24h/2h reminders, missed-call callback task + test-mode text-back, opt-out, idempotency and append-only audit/events.
- Simulator adapters: telephony/missed call, test inbox, calendar with timeout recovery, optional gated Google test-calendar adapter, HMAC-signed CRM dry-run/loopback sync, rules classifier and optional gated Ollama classifier.
- Loopback HTTP server, local synthetic chat demo page, 28 scripted evals and a pinned n8n 2.50.17 workflow + error workflow with headless smoke.
- 75 automated tests, 3/3 mutations killed (handoff guardrail, slot uniqueness, reminder dedupe), 200-iteration local benchmark, 68.3s demo video, landing page with labelled recorded replay and metrics dashboard.

## Verification

- `make verify`: offline verification (tests, contract/fragment parity, evals, mutations, repository check).
- `make smoke-n8n`: pinned n8n 2.50.17 import/publish/webhook/error trigger smoke on loopback.
- `make smoke-ollama`: optional local `qwen3:4b` closed-schema smoke (advisory only).
- Evidence and limits: `EVIDENCE.md`, `docs/eval-report.md`, `docs/limits.md`, `docs/reviews/`.

## Boundaries

Test mode only: no live SMS, telephony, WhatsApp, Respond.io, CRM or production calendar; synthetic fictional data only; no real patient data, EMR, clinical advice, or human usability study. Benchmarks are local in-memory SQLite timings, not a production SLA.
