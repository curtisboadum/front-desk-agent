# FD-09 Clean-Clone QA

## Scope
Clean clone: `/private/var/folders/1l/b5kt0nlx1_98zzv0dg98c71w0000gn/T/opencode/fd-qa.fhBIk6/fd-qa-clone`, HEAD `feat/fd-v1-build` (`origin/main`), commit `6913f259a7296e07cfb997db0e815ee5d9968801`, 2026-12-22. Read-only except this report.

## Commands and results
- `DEVELOPER_DIR=/Library/Developer/CommandLineTools make verify`: exit 0. Tests 75 pass, 0 fail/skipped; workflow parity OK; evals 28/28, forbidden 0, handoff_accuracy 1 (7/7); mutations 3/3 killed; repository check OK (9 screenshots, 11 links across 25 Markdown files, 152 text files scanned, benchmark 200/0).
- `git status --short`: clean before and after verify and server smoke.
- `gitleaks detect --no-git --source .` (8.30.1): exit 1, two `generic-api-key` hits at `tests/crm-sync.test.ts:13` and `tests/review-fixes.test.ts:332` for `synthetic-signing-key-0001`; test-only dummy values, no real secret or personal data. `check_repository.mjs` scan clean.
- Server: `FD_PORT=15960 FD_SEED_DEMO=1 node src/server.ts`; `/healthz` 200; `/demo/` 200 (13,663 bytes, TEST MODE); POST `/webhook/inbound` with fixture `inbound-chat.json` (fresh `occurred_at`) returned 200, `ok:true`, state `SLOT_OFFERED`, version 1, outbox `OFFER_SLOTS` mode `test`; stopped.
- `ffprobe docs/media/demo.mp4`: 2,931,239 bytes, 68.346125 s, H.264 1280x720 25 fps, AAC. 9 PNG screenshots, 1280x826.

## Claims spot-check
| Claim | Result |
| --- | --- |
| 75/75 tests, 28/28 evals, 3/3 mutations, repository OK | Verified in clean clone and green `docs/evidence/final-verify.txt` |
| Eval fields: failed 0, forbidden 0, 7/7 handoffs, accuracy 1 | `eval-report.json` equals `docs/eval-report.json`; matches `docs/eval-report.md` |
| Benchmark medians 0.156/0.124/0.091/0.090/0.090 ms | Matches README and `docs/eval-benchmark.json` |
| README links, recorded replay, offline assets | 11/11 links resolve; `docs/index.html` labels static recorded replay; 5 local assets resolve; 0 external assets |
| Review artifacts | `code.md`, `security.md`, `dispositions.md` present |
| Demo duration and format | 68.3 s, 1280x720, 25 fps, H.264/AAC verified |

## Findings
QA-01 [Medium] `EVIDENCE.md:22` (also `CHANGELOG.md:16`, `README.md:5-7`) - cites missing `docs/evidence/publish-gate.md` and asserts public CI, tag, release and Pages; file is absent, tag list empty, external checks out of scope. Required disposition: add publish-gate evidence after verifying publication, or qualify these claims as unverified.

QA-02 [Low] `tests/crm-sync.test.ts:13`, `tests/review-fixes.test.ts:332` - gitleaks 8.30.1 exits 1 on synthetic test signing keys while `make verify` reports a clean scan. Required disposition: add documented gitleaks allowlist for these synthetic values, or lower-entropy fixtures, and record a green scan.

QA-03 [Low] `docs/evidence/final-verify.txt:93,95` - counts 24 Markdown/150 text files versus clean-clone HEAD 25/152; functional counts match. Required disposition: regenerate at final commit after adding `docs/reviews/qa.md`.

## Verdict
PASS for clean-clone execution and product evidence. QA-01 to QA-03 remain documentation/tooling follow-ups. Clean-clone verification: PASS (`make verify` exit 0, HEAD `6913f259a7296e07cfb997db0e815ee5d9968801`, clean tree).

## Recheck (d3bdb35)

Rechecked main at `d3bdb352ef58e6682dd05c22c409b563e73b077d` (clean tree, 2026-12-22). `make verify` exited 0: 75/75 tests, 28/28 evals (forbidden 0, handoff_accuracy 1), 3/3 mutations killed, repository check OK (12 links across 27 Markdown files, 156 text files scanned). Live `curl` checks returned 200 for repository, release v1.0.0, three CI/Pages runs, Pages root and requested assets. CI pages show success at `7728b84`; tag `v1.0.0` peels to `7728b84`; Pages root and demo SHA-256 hashes match local files. Gitleaks worktree scan and 13-commit history scan both exited 0 with no leaks.

- QA-01 **Resolved** (`publish-gate.md`): `docs/evidence/publish-gate.md` exists; EVIDENCE.md and README.md link it; public URLs, CI, tag and Pages hashes verified.
- QA-02 **Resolved**: fixtures use `test-only-key`; `.gitleaks.toml` documents the synthetic allowlist; both gitleaks scans clean.
- QA-03 **Resolved**: `docs/evidence/final-verify.txt` counts (27 Markdown/156 text files) match this clean run.

**Verdict: PASS.** No open QA findings.
