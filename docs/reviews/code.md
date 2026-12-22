# FD-09 Independent Code Review

## Scope
Front Desk Agent, branch `feat/fd-v1-build`, HEAD `2b60168`. Read README.md, AGENTS.md, CONTEXT.md, spec 02 sections 4/6/8/9, 01_contract/conversation.state.json, src/*.ts, src/adapters/*.ts, tests/*.test.ts, evals/run_evals.ts, workflows/*.json, scripts/mutation_check.ts, scripts/verify.sh, plus cited evidence. Read-only; only this file written.

## Method
Static adversarial review against the spec invariants, `make verify`, and throwaway in-memory Node probes using repo modules (no files changed).

## Verification observed
`DEVELOPER_DIR=/Library/Developer/CommandLineTools make verify` exits 1 at repository check: `broken relative link in README.md: docs/reviews/dispositions.md` (docs/reviews is empty). Before that: 65/65 tests, fragment parity, evals 28/28 forbidden_outputs=0 handoff_accuracy=1, mutation 3/3 killed. docs/evidence/final-verify.txt:80 records `repository check FAILED` (dispositions and publish-gate links); EVIDENCE.md:8 claims full pass.

## Findings

1. **CR-01 [High] README.md:69** — Acceptance command `make verify` fails: link target `docs/reviews/dispositions.md` is missing. Evidence: observed exit 1 `repository check FAILED: broken relative link in README.md: docs/reviews/dispositions.md`; directory empty. Disposition: add the dispositions artifact (or remove link until present) and rerun make verify green.

2. **CR-02 [Medium] EVIDENCE.md:8** — Claims "Full offline verification passes ... repository check OK", but cited artifact `docs/evidence/final-verify.txt:80` ends `repository check FAILED`. Disposition: regenerate final-verify from a green run and claim only observed results.

3. **CR-03 [Medium] src/controller.ts:430 (with 261-263)** — `handleMissedCall` throws uncaught `DomainError invalid_transition` when `conv-call-<call_id>` already exists outside NEW/ROUTING (e.g. inbound left it COLLECTING); public webhooks accept arbitrary ids; server returns 500. Reproduced. Disposition: guard collision and return a fail code (or wrap in transaction); add test.

4. **CR-04 [Medium] src/controller.ts:642-658, 698-742, 744-814** — Calendar reserve exists only on book; cancel never releases, reschedule neither releases old nor reserves new. Reproduced: book slot, cancel (DB slot available), rebook fails `calendar_unavailable`; reschedule drifts calendar. Disposition: reserve/release for all lifecycle paths; test with calendar sim.

5. **CR-05 [Medium] src/controller.ts:634-641, 757-761** — Book/reschedule accept any same-service slot_id without `status='available'` or future-start checks; reproduced booking a past slot (state BOOKED, confirmation emitted, zero reminders). Disposition: validate availability and time inside transaction; add tests.

6. **CR-06 [Medium] src/controller.ts:597-604** — In SLOT_OFFERED a known-service switch keeps stored service: "Actually I want a laser facial" after a botox offer stayed BOTOX_FILLER and re-offered the botox slot. Reproduced. Disposition: apply fresh classification service/intent and offer matching slots; test.

7. **CR-07 [Low] src/controller.ts:685,803 / src/db.ts:46** — Reusing a book `request_id` for reschedule bypasses scope-keyed idempotency and throws raw `UNIQUE constraint failed: appointments.booking_key` (500). Reproduced. Disposition: namespace booking_key or map to domain error; test.

8. **CR-08 [Low] src/adapters/crm_sync.ts:20-30** — `verifyCrmSignature` accepts trailing junk (`<valid>zz`) because `Buffer.from(hex)` ignores non-hex chars; reproduced true. Disposition: require strict 64-hex before timingSafeEqual.

9. **CR-09 [Low] src/adapters/calendar_google_test.ts:50** — `/production|prod\b/i` lets `prodtest` pass the "test" gate despite the production-looking refusal claim; reproduced enabled=true. Disposition: tighten predicate and add test.

## Recheck (4fd15fc)

`DEVELOPER_DIR=/Library/Developer/CommandLineTools make verify` is green: 75/75 tests, evals 28/28 (forbidden 0), mutations 3/3 killed, `repository check OK`. `docs/reviews/dispositions.md` exists and `docs/evidence/final-verify.txt` is regenerated green, matching EVIDENCE.md:8.

- CR-01 **Resolved**: link resolves; verify exits 0.
- CR-02 **Resolved**: artifact and claim agree.
- CR-03 **Resolved**: probe returns `conversation_conflict`, zero callback tasks.
- CR-04 **Resolved**: probe confirms reschedule releases old/reserves new, cancel releases; rollback releases new.
- CR-05 **Resolved**: past slot rejected `slot_in_past`; status/future checks inside transactions.
- CR-06 **Resolved**: SLOT_OFFERED switch updated service to `LASER_FACIAL` and offered the laser slot.
- CR-07 **Resolved**: book then reschedule with shared `request_id` succeeded.
- CR-08 **Resolved**: junk-suffixed signature rejected, valid accepted.
- CR-09 **Resolved**: `prodtest` disabled with gate on.

**Verdict: PASS.** All CR-01..CR-09 resolved; no remaining findings.
