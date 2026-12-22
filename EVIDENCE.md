# Evidence

| Claim | Evidence |
| --- | --- |
| The parity generator copies the canonical contract byte for byte | `tests/contract-parity.test.ts`, `docs/evidence/fd01-parity-green.txt` |
| The parity check fails on a missing or stale fragment and on a malformed contract | `tests/contract-parity.test.ts`, `docs/evidence/fd01-parity-red.txt` |
| The parity check never writes to the contract or the fragment | `tests/contract-parity.test.ts` |
| Every valid fixture is accepted with its declared kind | `tests/contract.test.ts`, `docs/evidence/fd01-green.txt`, `fixtures/valid/` |
| Every invalid fixture fails for its declared reason | `tests/contract.test.ts`, `docs/evidence/fd01-green.txt`, `fixtures/invalid/` |
| Command validation rejects malformed shapes, hidden fields, unsafe identifiers, invalid timestamps, phones, services, channels, locales, versions and test-mode values | `tests/contract.test.ts`, `src/contract.ts` |
| The contract records `COMPLETED` and `appointment.completed` for completion from `BOOKED` and `REMINDER_SCHEDULED` | `01_contract/conversation.state.json`, `tests/contract.test.ts` |
| Full local verification passes | `docs/evidence/fd01-verify.txt` |
| CI runs the full verification with pinned actions | `.github/workflows/ci.yml` |
| Verification stays offline and fails fast | `scripts/verify.sh` |
