# 01_contract

## Inputs

Synthetic inbound messages, missed calls, booking commands, appointment completions and clock ticks. Contact details use reserved fictional values only.

## Process

Validate every command through `src/contract.ts` against `conversation.state.json`. The contract defines the allowed services, intents, states, events, transitions, templates, guardrails and invariants. Tests check the contract directly; runtime code must reuse the same validator.

The contract includes `COMPLETED` and `appointment.completed`. Completion is allowed from `BOOKED` and `REMINDER_SCHEDULED` and emits one event for downstream Proposal Engine and Follow-up Desk handling.

`CLOSED` and `ERROR` are reserved states in v1. No event enters either state, so `allowed()` rejects transitions into them. Failed commands fail closed with explicit result codes; n8n workflow errors go to the dead-letter endpoint instead of entering `ERROR`.

Edit only `conversation.state.json`, then regenerate the workflow fragment with `node scripts/generate_workflow_contract.mjs`. The generated file must never be edited by hand.

## Outputs

- `conversation.state.json`, the canonical service, intent, state machine and guardrail contract.
- `workflows/contract.fragment.json`, generated from the canonical file.
- `src/contract.ts`, the reusable command validator and transition lookup.
- Valid and invalid fixtures under `fixtures/`.

## Check

```bash
make contract
make workflow-check
```

`make contract` runs `tests/contract.test.ts`. `make workflow-check` proves the committed fragment matches the canonical contract. Fixtures cover valid commands plus malformed shapes, hidden fields, unsafe identifiers, invalid timestamps, phone numbers, services, channels, locales, versions and test-mode flags. Red and green transcripts are in `docs/evidence/fd01-red.txt` and `docs/evidence/fd01-green.txt`.
