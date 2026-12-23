# Changelog

All notable changes to this project are recorded here.

## Unreleased — 2026-12-23

### Changed

- FD-11: re-record the demo with voice narration in place of the macOS `say` voice; 100.56 s, 1760x990, 25 fps, H.264/AAC, with a 440x990 four-word caption rail, staged focus highlights, a paced click timeline and a closing panel that labels the project a working skeleton and lists the remaining production work. Adds the narration, alignment, caption, VTT, transcript and audio evidence artifacts plus the local capture/render scripts.

## 1.0.0 — 2026-12-22

### Added

- FD-03: SQLite-backed controller with contract state machine, allowlisted templates, transactional booking/reschedule/cancel/completion/no-show, deduped 24h/2h reminders, idempotency keys, append-only audit and downstream appointment events.
- FD-04: simulator adapters for telephony/missed calls, test inbox messaging, calendar with timeout injection, optional gated Google test-calendar adapter, signed CRM sync (dry-run/loopback), rules classifier and optional gated Ollama classifier; handoff notification retry.
- FD-05: loopback HTTP server, local synthetic demo page (`demo/chat.html`, `demo/chat.js`), 28 scripted eval conversations and runner, pinned n8n 2.50.17 workflow and error workflow with headless loopback smoke.
- FD-06: adversarial and mutation checks (handoff guardrail, slot uniqueness, reminder dedupe all killed).
- FD-07: 200-iteration local benchmark, `eval-report.json`, `docs/eval-benchmark.json`, `docs/metrics.html` and updated `EVIDENCE.md`.
- FD-08: docs (architecture, workflow, case study, runbook, security, limits, demo, eval report), landing page with recorded replay, 9 screenshots, 68.3s demo video with narration and poster.
- FD-09: independent code, security and QA reviews with disposition table and clean-clone verification.
- FD-10: public GitHub repository, CI, release v1.0.0 and GitHub Pages.

## Unreleased before 1.0.0

### Added

- FD-01: repository scaffold, canonical `01_contract/conversation.state.json`, validator, fixtures, contract/parity tests, CI and stage contexts.
- FD-02: controller API stub, 15 failing invariant tests and red transcript (`docs/evidence/tdd-red.txt`).
