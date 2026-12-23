# Front Desk Agent v1.0.0 publish gate

22 December 2026 UTC · Release commit `7728b843269106400c0974c99caf96aac6dd3034`

## Public release

- Repository: https://github.com/curtisboadum/front-desk-agent (public, MIT)
- Landing page / recorded replay: https://curtisboadum.github.io/front-desk-agent/
- Release: https://github.com/curtisboadum/front-desk-agent/releases/tag/v1.0.0
- Tag: `v1.0.0` at `7728b843269106400c0974c99caf96aac6dd3034`
- Main CI run: https://github.com/curtisboadum/front-desk-agent/actions/runs/51164519089 (success at release commit)
- Tag CI run: https://github.com/curtisboadum/front-desk-agent/actions/runs/51164636075 (success at release tag)
- Pages build run: https://github.com/curtisboadum/front-desk-agent/actions/runs/51164528618 (success at release commit)
- Post-release docs follow-up: `70e55182e816a55ba071bde181f3610b164f820c` added the production-readiness matrix, package scripts and contract error-state note; main CI run https://github.com/curtisboadum/front-desk-agent/actions/runs/51166242418 succeeded and Pages rebuilt with the updated index hash above.

## Verification evidence

- Local candidate `7728b84`: `make verify` passed 75/75 tests, workflow-fragment parity, evals 28/28 with forbidden output count 0 and handoff accuracy 1 (7 expected / 7 detected), 3/3 mutations killed and repository check OK. Transcript: `docs/evidence/final-verify.txt`.
- Public unauthenticated clean clone at `7728b84`: `make verify` exit 0 with the same 75/75 tests, 28/28 evals, 3/3 mutations and repository check OK; cloned working tree clean. Transcript: `docs/evidence/public-clean-clone.txt`.
- Live Pages checks: `/` 200 and SHA-256 equals `docs/index.html` (`40d82d53f83e87de6782e65b00d8fccf16d3b878a4ea389580762bed2b32b248`); `/media/demo.mp4` 200, 2,931,239 bytes and SHA-256 equals `docs/media/demo.mp4` (`f0ad13cc714a116d35a5270d37446144c7bb71976fd273e2e7b55e2b77b45fb7`); `/metrics.html`, `/eval-report.md`, `/media/poster.jpg`, `/media/screenshots/03-booked.png` and `/evidence/final-verify.txt` returned 200.
- Demo media: `docs/media/demo.mp4` 68.346125 s, 1280x720, 25 fps, H.264/AAC; 9 screenshots; poster.
- n8n 2.50.17 headless smoke passed and was re-run after fixes (`docs/evidence/fd05-n8n-smoke.txt`); optional Ollama smoke recorded (`docs/evidence/fd05-ollama-smoke.txt`). Browser end-to-end demo flow (`docs/evidence/fd10-e2e-browser.txt`) passed with zero page errors: booking, reminder tick, reschedule, cancel, medical handoff and missed-call text-back.
- Gitleaks 8.30.1: working tree and 12-commit history clean with `.gitleaks.toml`. The config documents one allowlist entry for the synthetic CRM test fixture string `synthetic-signing-key-0001` used in pre-release commits; the current tree uses low-entropy `test-only-key`. No real secrets or personal data found; all commit identities use the GitHub noreply address.
- Independent reviews: code review PASS after recheck; security review PASS after recheck; QA clean-clone PASS. All findings dispositioned in `docs/reviews/dispositions.md`; regression tests in `tests/review-fixes.test.ts`.

## Cold-read and limits

- No human cold-read or usability study was run; the walkthrough is `docs/index.html` (landing + recorded replay), `docs/media/demo.mp4`, `docs/demo.md`, `docs/runbook.md` and `docs/eval-report.md`.
- Test mode only: no live telephony, SMS, WhatsApp, Respond.io, CRM or production calendar; no real patient data, EMR, clinical advice or Arabic review. Benchmarks are local in-memory SQLite timings, not a production SLA. See `docs/limits.md`.

## Release decision

Publish approved and executed under the owner's explicit "go" instruction for the filled FD-03..FD-10 prompt. Programme queue bookkeeping (`flowaudit-portfolio-programme/tasks.json`, `PROJECT_STATUS.md`) remains a supervisor step outside this repository's writable scope.

## v1.0.1 patch release

22 December 2026 UTC. Release commit `a8953d01e1f02bdf0319d08bf57e45fc64de0e59`; annotated tag and GitHub release `v1.0.1` at https://github.com/curtisboadum/front-desk-agent/releases/tag/v1.0.1. The `v1.0.0` tag and release remain unchanged at `7728b843269106400c0974c99caf96aac6dd3034`.

- Main CI run https://github.com/curtisboadum/front-desk-agent/actions/runs/51176303580 succeeded at `a8953d0`; tag CI run https://github.com/curtisboadum/front-desk-agent/actions/runs/51176371536 succeeded; Pages build run https://github.com/curtisboadum/front-desk-agent/actions/runs/51176301919 succeeded.
- Live index SHA-256 equals local `docs/index.html`: `8f9a3069d779700d3221ed2c989695c784d66ccbf7a23be79cc18935bf20ec4a`.
- Public unauthenticated clean clone at `a8953d0`: `make verify` exit 0 — 78/78 tests, 28/28 evals, forbidden outputs 0, handoff accuracy 1 (7 expected / 7 detected), 3/3 mutations killed, repository check OK.
- Changes: no-show recovery template now includes the test-mode rebook link (`https://front-desk.test/book?ref=<appointment_id>`); month-end/year-boundary and Europe/London spring/autumn DST reminder boundary tests added in `tests/time-edges.test.ts`. Total suite 78 tests.
- Boundaries unchanged: local-first test mode, simulators only, synthetic fictional data, no live telephony/SMS/WhatsApp/CRM/production calendar, no human cold-read or usability study. Live production gaps are documented in `docs/production-readiness.md`.

## Demo re-record (FD-11) — 23 December 2026

- Commits `a3eddb5f91ff5d12ffc7a78758096246e1445a05` — "FD-11: re-record demo with ElevenLabs Curtis Clone voice" — and `c301a605bf4230ec26571c66ffd408933938c6d0` — evidence hash alignment, release label v1.0.1 and case-study note. Current GitHub Pages build at `9ac5580` (docs-only verification transcript) completed at 2026-12-23T14:22:35Z.
- Live `/` returns 200 and is byte-identical to local `docs/index.html`: SHA-256 `4e7ba706b56bda585642a287a6bc126f43d2e3bca537f95331e7be8976730a77`. Live copy includes "Watch the 85s demo", "Curtis Clone narration", release v1.0.1 and the transcript link.
- Live `/media/demo.mp4` supports range requests (206) and is byte-identical to local `docs/media/demo.mp4`: 5,163,170 bytes, SHA-256 `76c5c78cb98726e078d01ddf6d322dd16f8f22b04ee39f7e3f4e326c8d64b8cf`, 85.08 s, 1760x990, 25 fps, H.264/AAC, 2,127 frames.
- `make verify` exit 0: 78/78 tests, 28/28 evals, forbidden outputs 0, handoff accuracy 1, 3/3 mutations killed, repository check OK (`docs/evidence/demo-final-verify.txt`).
- Narration: ElevenLabs `Curtis Clone` (`3BmJa2CD7Ot7CF2vo1Zy`, `eleven_multilingual_v2`), single 84.242 s generation. Live `/media/demo-narration.mp3` is byte-identical to local (1,348,797 bytes, SHA-256 `2ca6d6b9bb5ee3ebc980f336cdb129db8e8bf0f9d9ae343583872183cd416e25`). Old macOS `say` narration retired. QA and limits: `docs/evidence/demo-qa.md`.
- Not used for any AY Automate application; this re-record is a portfolio demo replacement only.
