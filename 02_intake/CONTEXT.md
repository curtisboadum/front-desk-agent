# 02_intake

## Inputs

Synthetic chat, SMS and WhatsApp messages and missed-call events. Every command carries `test_mode: true` and a strict UTC timestamp.

## Process

`src/contract.ts` validates the contract envelope and rejects hidden fields, unsafe identifiers, non-canonical timestamps and non-fictional phone numbers. `src/controller.ts` handles intake: duplicate `message_id` and missed-call `call_id` return the stored result with `duplicate: true`; stale `expected_version` is rejected and audited without side effects; missed calls create one callback task and one test-mode `MISSED_CALL_TEXTBACK`. Outbound replies stay in test mode. `src/server.ts` exposes `POST /webhook/inbound` and `POST /webhook/missed-call`; `src/adapters/telephony_sim.ts` builds synthetic missed-call commands.

## Outputs

Validated commands, conversation rows, messages, callback tasks, idempotency records and redacted contact hashes.

## Check

`tests/contract.test.ts`, `tests/state.test.ts`, `tests/adapters.test.ts`, `tests/server.test.ts` and `evals/conversations/EV-04..EV-06.json`.
