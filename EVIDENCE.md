# Evidence

| Claim | Evidence |
| --- | --- |
| The parity generator copies the canonical contract byte for byte | `tests/contract-parity.test.ts`, `docs/evidence/fd01-parity-green.txt` |
| The parity check fails on a missing, stale or malformed contract | `tests/contract-parity.test.ts`, `docs/evidence/fd01-parity-red.txt` |
| The parity check never writes to the contract or the fragment | `tests/contract-parity.test.ts` |
| CI runs the full verification with pinned actions | `.github/workflows/ci.yml` |
| Verification stays offline and fails fast | `scripts/verify.sh` |
