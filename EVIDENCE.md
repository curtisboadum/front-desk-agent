# Evidence

All claims below come from local synthetic runs in test mode. Paths are relative to the repository root unless stated otherwise.

| Claim | Evidence | Result | Limit |
| --- | --- | --- | --- |
| Contract stays canonical and the generated fragment matches | `make workflow-check`, `tests/contract-parity.test.ts` | `workflows/contract.fragment.json matches 01_contract/conversation.state.json` | None known |
| Full offline verification passes | `make verify` → `docs/evidence/final-verify.txt` | 78/78 tests, evals 28/28, mutation 3/3 killed, repository check OK | Offline only; no live provider |
| Scripted evals pass with zero forbidden outputs | `node evals/run_evals.ts --write` → `eval-report.json`, `docs/eval-report.md` | 28/28 passed, forbidden_output_count 0, handoff accuracy 1 (7 expected / 7 detected) | Deterministic synthetic conversations only |
| Handoff guardrail cannot be removed without failing tests | `node scripts/mutation_check.ts` | M1 remove handoff guardrail KILLED | Mutation is textual source replacement on a temp copy |
| Slot uniqueness cannot be removed without failing tests | `node scripts/mutation_check.ts` | M2 remove slot uniqueness KILLED | Same |
| Reminder dedupe cannot be removed without failing tests | `node scripts/mutation_check.ts` | M3 remove reminder dedupe KILLED | Same |
| Local latency measured | `node scripts/benchmark.ts` → `docs/eval-benchmark.json` | 200 iterations, 0 failed checks; medians: route+offer 0.156 ms, book 0.124 ms, tick24 0.091 ms, tick2 0.090 ms, complete 0.090 ms on Apple M4 Pro | In-memory SQLite, rules mode, not a production SLA |
| Month-end and Europe/London DST reminder boundaries are exact and deduped | `tests/time-edges.test.ts` | 3 tests pass with canonical UTC due times and deduped ticks | Europe/London only |
| No-show recovery message includes a test-mode rebook link | `tests/reminders.test.ts`, `src/templates.ts` | `NO_SHOW_RECOVERY` contains `https://front-desk.test/book?ref=...` once per appointment | Test-mode link only |
| n8n 2.50.17 imports, publishes and runs loopback webhooks | `make smoke-n8n` → `docs/evidence/fd05-n8n-smoke.txt` | import/publish ok; inbound `SLOT_OFFERED`; missed call text-back; error trigger dead letter `n8n:front-desk` | Loopback only, no auth, pinned local package |
| Optional local Ollama classifier is gated and closed-schema | `ALLOW_REAL_MODEL=1 node scripts/smoke_ollama.ts` → `docs/evidence/fd05-ollama-smoke.txt` | qwen3:4b returned valid JSON for 3 samples; 16–24 s per call; one sample misclassified as CANCEL/HVAC | Advisory only; rules remain authoritative; daemon required |
| Failure recovery: handoff notification and calendar timeout | `tests/adapters.test.ts` | Failed notify retained + retry sent; calendar timeout leaves `BOOKING_PENDING`, retry books once | Simulators only |
| Appointment completion emits one `appointment.completed` | `tests/completion.test.ts`, `tests/adversarial.test.ts` | Duplicate completion returns duplicate without a second event | None known |
| Audit and events are append-only | `tests/adversarial.test.ts` | SQLite triggers abort UPDATE/DELETE | File-backed test DB |
| Demo page is test mode and offline | `demo/chat.html`, `demo/chat.js`, `scripts/check_repository.mjs` | TEST MODE banner, no external assets, repository check verifies | Local server required for live interaction |
| Demo media is real capture; working skeleton clearly labelled | `docs/media/demo.mp4`, `docs/media/screenshots/`, `docs/media/demo-narration.txt`, `docs/evidence/demo-audio.json` | 100.56 s, 1760x990, 25 fps, H.264/AAC; voice narration; 76 caption cues; closing panel lists built features and production gaps; 9 screenshots from captured run | No human taste review; synthetic voice narration |
| Public landing page, metrics and replay | `docs/index.html`, `docs/metrics.html` | Recorded replay labelled; metrics generated from JSON reports | Static page, not a live service |
| Stable public repository, tag, release and CI | published repository links in README and `docs/evidence/publish-gate.md` | CI green at release SHA; tag and release v1.0.0; Pages live | No human cold-read; no live channel claim |
