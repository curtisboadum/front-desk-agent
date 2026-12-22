# FD-09 Security Review

## Scope

Read-only review of `/Users/curtis/Code/front-desk-agent` (`feat/fd-v1-build`, `2b60168`): SECURITY.md, docs/security.md, docs/limits.md, contract, controller, db, templates, server, adapters, the listed tests and scripts. Only this report was written.

## Method

Claim-to-code trace plus Node 26.13.1 probes in temp dirs with synthetic data and no external network: SQLite triggers, mocked Ollama, redirecting loopback servers, non-loopback bind, Google ids, traversal encodings, handoff text. Ran `make verify`, secret/phone scans and reviewed all SQL.

## Verification observed

`DEVELOPER_DIR=/Library/Developer/CommandLineTools make verify`: 65/65 tests, workflow parity, 28/28 evals, 3/3 mutations killed; **repository check failed** on broken README link `docs/reviews/dispositions.md`. Committed `docs/evidence/final-verify.txt` is stale and records a different failed run; no green verification exists. Passed: parameterized SQL; no committed secrets/non-fictional phones; rules-mode prompt injection and template allowlist held; five traversal encodings returned 404; loopback defaults; Ollama closed schema; timing-safe HMAC verification.

## Findings

SR-01 [Medium] `src/adapters/classifier.ts:164-167` — `classifyComposite` returns successful Ollama output directly, overriding deterministic guardrails despite "rules remain authoritative" (`docs/security.md:10`, `README.md:40`). Evidence: rules returned `MEDICAL_QUESTION` vs mocked-Ollama `BOOK`/`BOTOX_FILLER` for a diagnosis/dosage message; `docs/limits.md:6` records real qwen labelling "human receptionist" `CANCEL`/`HVAC`. Not wired into the controller today. Required disposition: add a rules veto for handoff/opt-out intents and a bypass test, or remove the path and correct docs.

SR-02 [Medium] `src/server.ts:250` — `listen` binds arbitrary `options.host`; `{host:'0.0.0.0'}` (probe observed) publicly exposes unauthenticated state-changing routes and handoff text, contradicting loopback-only claims (`SECURITY.md:10`, `docs/security.md:14`). Required disposition: reject non-loopback hosts or remove the option, with a test.

SR-03 [Medium] `src/adapters/crm_sync.ts:90-100`, `classifier.ts:118-135` — loopback/localhost checks cover only the initial URL; default fetch follows redirects. Probe: a loopback 307 forwarded the signed CRM body plus signature, and Ollama prompt text, to a second server. Required disposition: `redirect: 'error'` (or revalidate hops), add CRM timeout and tests.

SR-04 [Low] `src/db.ts:150-172` — triggers block UPDATE/DELETE, but `INSERT OR REPLACE` overwrites audit/events rows without firing them (`recursive_triggers=0`), and triggers can be dropped; both probes succeeded. Required disposition: recursive triggers or BEFORE INSERT guards rejecting existing keys; qualify the append-only claim.

SR-05 [Low] `src/adapters/calendar_google_test.ts:39,50` — regex misses `prodtest`, which passes contains-"test" and enabled (observed); `writeEvent` follows redirects with no timeout. Required disposition: reject `/prod/i`, allowlist test calendars, `redirect:'error'`.

SR-06 [Low] `src/controller.ts:374`, `src/server.ts:171-213` — `summary_redacted` stores raw inbound text (probe retained email and non-fictional phone), unauthenticated via `/api/overview`, `/api/handoffs`, `/api/state`; `docs/security.md:21` wording is contradictory. Required disposition: redact PII or rename and correct docs.

SR-07 [Low] `src/controller.ts:1012`, `src/db.ts:85-94` — `listOutbox` hardcodes `mode:'test'` instead of `row.mode`; stored `live` row reported as `test`; no schema CHECK. No current non-test writer. Required disposition: return `row.mode` and add `CHECK (mode='test')`.

SR-08 [Low] `src/server.ts:223-236` — unauthenticated dead-letter route accepts arbitrary unvalidated strings/payload up to 1 MB with no field or row caps (local storage-growth DoS). Required disposition: shape/length validation and cap or rotation.

SR-09 [Low] `src/server.ts:240` — 500 responses expose internal `error.message` (probe leaked template guard message). Required disposition: generic body, internal logging.

SR-10 [Low] `src/server.ts:132` — `startsWith(demoDir)` lacks separator (sibling-prefix bug); not reachable via tested encodings. Required disposition: use `demoDir + sep` or `relative()` containment.

## Recheck (4fd15fc)

Re-ran `DEVELOPER_DIR=/Library/Developer/CommandLineTools make verify`: green — 75/75 tests, workflow parity, 28/28 evals, 3/3 mutations killed, repository check OK; `docs/reviews/dispositions.md` exists and `docs/evidence/final-verify.txt` matches the green run. Reviewed the fix source and `tests/review-fixes.test.ts`, and spot-probed each finding:

- SR-01 resolved: rules guardrail intent vetoes mocked Ollama (`MEDICAL_QUESTION`, `rules`).
- SR-02 resolved: `host: '0.0.0.0'` throws; loopback allowlist enforced.
- SR-03 resolved: CRM/Ollama fetches set `redirect: 'error'`; CRM timeout added.
- SR-04 resolved: `INSERT OR REPLACE` on audit/events rejected; recursive triggers and duplicate-key triggers present.
- SR-05 resolved: `prodtest` disabled; `prod` substring rejected; redirect error and timeout added.
- SR-06 resolved: email and phone masked in handoff summary.
- SR-07 resolved: outbox `live` insert rejected by CHECK; mapper returns stored mode.
- SR-08 resolved: oversized message/payload rejected; row cap 500.
- SR-09 resolved: 500 body is generic `internal_error`.
- SR-10 resolved: `relative()` containment; traversal probes 404.

Verdict: PASS — all SR-01..SR-10 findings resolved; no remaining findings.
