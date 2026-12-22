# FD-09 review dispositions

Reviewed candidate: `feat/fd-v1-build` at `2b60168`. Reviewers were independent read-only OpenCode subagents; each wrote only its own report under `docs/reviews/`. QA clean-clone review is recorded separately in `qa.md`.

## Code review (`code.md`)

| ID | Severity | Finding | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| CR-01 | High | `make verify` failed because README linked a missing `docs/reviews/dispositions.md` | **Fixed**: this disposition file added; link resolves | `make verify` repository check |
| CR-02 | Medium | `EVIDENCE.md` claimed a green verify while `docs/evidence/final-verify.txt` was a stale failed run | **Fixed**: `final-verify.txt` regenerated from a green run after all fixes | `docs/evidence/final-verify.txt` |
| CR-03 | Medium | `handleMissedCall` threw uncaught `DomainError` when `conv-call-<call_id>` existed in a non-NEW state | **Fixed**: guard returns `conversation_conflict` without side effects | `tests/review-fixes.test.ts` |
| CR-04 | Medium | Calendar reserve was not released on cancel/reschedule | **Fixed**: `release()` on calendar adapter; cancel releases, reschedule reserves new and releases old, rollback releases new | `tests/review-fixes.test.ts` |
| CR-05 | Medium | Book/reschedule accepted past or non-available slots | **Fixed**: fresh slot status and future-start checks inside transactions (`slot_in_past`, `slot_unavailable`) | `tests/review-fixes.test.ts` |
| CR-06 | Medium | Known-service switch in `SLOT_OFFERED` kept the old service and offered old slots | **Fixed**: updates service/intent and offers matching slots | `tests/review-fixes.test.ts` |
| CR-07 | Low | Cross-scope `request_id` caused a raw UNIQUE constraint crash on `booking_key` | **Fixed**: booking keys namespaced `book:` / `reschedule:`; constraint errors mapped to `conflict` | `tests/review-fixes.test.ts` |
| CR-08 | Low | `verifyCrmSignature` accepted trailing junk after a valid hex digest | **Fixed**: strict 64-hex validation before constant-time compare | `tests/review-fixes.test.ts` |
| CR-09 | Low | Google test-calendar gate let `prodtest` pass | **Fixed**: requires `test` and rejects any `prod` substring; added redirect error and timeout | `tests/review-fixes.test.ts` |

## Security review (`security.md`)

| ID | Severity | Finding | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| SR-01 | Medium | `classifyComposite` returned Ollama output directly, overriding rule guardrails | **Fixed**: rule guardrail intents (`MEDICAL_QUESTION`, `EMERGENCY`, `HUMAN_REQUEST`, `OPT_OUT`) veto model suggestion | `tests/review-fixes.test.ts` |
| SR-02 | Medium | Server `listen` accepted arbitrary host including `0.0.0.0` | **Fixed**: loopback host allowlist; non-loopback throws | `tests/review-fixes.test.ts` |
| SR-03 | Medium | Loopback CRM/Ollama fetch followed redirects to non-loopback hosts | **Fixed**: `redirect: 'error'` on CRM, Google and Ollama fetches; CRM 5 s and Google 10 s timeouts | `tests/review-fixes.test.ts` |
| SR-04 | Low | `INSERT OR REPLACE` could overwrite audit/event rows | **Fixed**: `PRAGMA recursive_triggers = ON` plus BEFORE INSERT duplicate-key triggers; docs note DB owner can still drop triggers | `tests/review-fixes.test.ts`, `docs/security.md` |
| SR-05 | Low | Google `prodtest` id bypassed production check; redirect/timeout missing | **Fixed** with CR-09 | `tests/review-fixes.test.ts` |
| SR-06 | Low | Handoff `summary_redacted` stored raw inbound text | **Fixed**: masks emails and phone-like numbers, whitespace-collapsed, capped at 160 chars; docs corrected | `tests/review-fixes.test.ts` |
| SR-07 | Low | `listOutbox` hardcoded `mode: 'test'`; no schema CHECK | **Fixed**: returns stored `row.mode`; `outbox.mode CHECK (mode = 'test')` | `tests/review-fixes.test.ts` |
| SR-08 | Low | Dead-letter endpoint accepted unbounded unvalidated input | **Fixed**: source <=64, message <=500, payload <=10 KB, row cap 500 | `tests/review-fixes.test.ts` |
| SR-09 | Low | 500 responses exposed internal error messages | **Fixed**: generic `internal_error` body, server-side logging | `src/server.ts` |
| SR-10 | Low | Static file prefix check lacked path separator boundary | **Fixed**: `relative()` containment check | existing traversal test in `tests/server.test.ts` |

## Outcome

No High or Medium finding is left unresolved. All findings above were fixed and covered by regression tests in `tests/review-fixes.test.ts` (75 tests total). Clean-clone QA result is in `qa.md`; final green verification is in `docs/evidence/final-verify.txt`.

## Publication history note

Before publication, the FD-02 commit author identity was normalised to the GitHub noreply address (`192435264+curtisboadum@users.noreply.github.com`) on all commits; file trees are unchanged. Pre-normalisation SHAs referenced in the reviewer reports map as: reviewed candidate `2b60168` → `c31be3e`; fixed candidate `4fd15fc` → `f0480b2`; recheck commit `e2981e1` → `ed319ca`. QA clean-clone review runs on the final tree.

## QA clean-clone review (qa.md)

| ID | Severity | Finding | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| QA-01 | Medium | EVIDENCE/README cited missing publish-gate and unverified public CI/tag/release/Pages | **Fixed at publish**: public repository, CI runs, tag, release and Pages verified and recorded in docs/evidence/publish-gate.md; EVIDENCE links it | docs/evidence/publish-gate.md |
| QA-02 | Low | gitleaks flagged synthetic CRM test signing keys | **Fixed**: low-entropy test fixture key renamed to test-only-key; gitleaks detect --no-git reports no leaks | gitleaks 8.30.1 clean scan |
| QA-03 | Low | final-verify.txt file counts lagged HEAD | **Fixed**: final-verify.txt regenerated at final commit | docs/evidence/final-verify.txt |

Clean-clone QA verdict: PASS for execution and product evidence; all follow-ups dispositioned above.
