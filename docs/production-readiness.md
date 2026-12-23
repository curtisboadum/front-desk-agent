# Production readiness

## Short answer

Front Desk Agent is **complete as the approved programme deliverable**: a local-first, test-mode portfolio demo with real code, tests, evals, CI, release and video. It is **not** configured to receive real patient/customer traffic or connect to live channels. Treat it as a strong, honest demonstration and engineering baseline, not a hosted clinical service.

## Complete and verified now

| Area | Evidence |
| --- | --- |
| Contract-driven state machine, guardrails, allowlisted templates | `01_contract/conversation.state.json`, `src/contract.ts`, `src/controller.ts`, `tests/guardrails.test.ts` |
| SQLite transactions, slot uniqueness, atomic reschedule/cancel, completion/no-show | `src/db.ts`, `tests/booking.test.ts`, `tests/completion.test.ts`, `tests/adversarial.test.ts` |
| Reminder dedupe/suppression and idempotency | `src/reminders.ts`, `tests/reminders.test.ts`, `tests/state.test.ts` |
| Simulator adapters, signed CRM dry-run/loopback, gated Google/Ollama paths | `src/adapters/`, `tests/adapters.test.ts`, `tests/classifier.test.ts`, `tests/crm-sync.test.ts` |
| Local HTTP server and demo page (test mode, loopback only) | `src/server.ts`, `demo/chat.html`, `tests/server.test.ts` |
| n8n 2.50.17 workflow + error trigger headless smoke | `workflows/`, `docs/evidence/fd05-n8n-smoke.txt` |
| 28 scripted evals, forbidden outputs 0, handoff accuracy 100% (7/7) | `eval-report.json`, `docs/eval-report.md` |
| 78 tests, 3/3 mutations killed, repository check | `docs/evidence/final-verify.txt` |
| Local benchmark, landing page, metrics, recorded replay, 85.08 s demo video | `docs/eval-benchmark.json`, `docs/index.html`, `docs/metrics.html`, `docs/media/demo.mp4` |
| Public repo, CI, tag, release, Pages, clean-clone verification | https://github.com/curtisboadum/front-desk-agent · `docs/evidence/publish-gate.md` |

## What would be needed before live production

These items are intentionally **not** in the approved scope and mostly require accounts, credentials or money:

| Gap | Why it is not included | What live production needs |
| --- | --- | --- |
| Live SMS / telephony / WhatsApp | Paid providers (e.g. Twilio, Meta WhatsApp Business) and consent, outside programme spec ("no live telephony/SMS/WhatsApp") | Provider account, sender IDs, phone number, webhook signatures, opt-out compliance |
| Messaging delivery | Local test inbox only; all outbox rows are `mode: test` | Live transport adapter, delivery receipts, retry policy, rate limits |
| Calendar | Local SQLite simulator; optional Google Calendar test adapter is opt-in only and never run live | Google Cloud project + OAuth consent + dedicated test calendar first, then production calendar policy |
| Hosting and TLS | Loopback local only; server rejects non-loopback binds | Reverse proxy/TLS, domain, process manager or container platform (some free tiers exist for HTTPS hosting, not for telephony) |
| Operator authentication / SSO | Explicit non-goal in spec; HTTP API and n8n webhooks are unauthenticated on loopback | Login, session/API tokens, role-based access, audit of operator actions |
| Persistence and backups | In-memory SQLite by default; `FD_DB` enables a local file | Managed database or encrypted volume, backup/restore drills, retention policy |
| Compliance and clinical safety | Synthetic data only; no EMR, clinical advice or multilingual review | Privacy/DPIA review, data-processing agreements, clinical governance, accessibility and human usability testing |
| Scale/observability | Local single-process in-memory benchmark only | Load/soak testing, metrics/alerting, structured logs, on-call runbook |

## Cost note

Everything shipped here is free to run locally and on GitHub's free public repo/Pages/Actions tiers: Node 26, `node:sqlite`, local n8n 2.50.17, local Ollama (optional), HMAC signing, Playwright/ffmpeg only as local media tooling. No paid API, subscription or vendor is used. The live-channel gaps above are where real recurring cost or accounts would start.

## Honest boundary

- "Production ready" in this repository means **ready to present, clone, verify and demo**, not ready to serve real patients without the gaps above.
- No human cold-read or usability study was run; see `docs/limits.md`.
- Local benchmark latency is in-memory SQLite on an Apple M4 Pro, not a production SLA.
