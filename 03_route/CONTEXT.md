# 03_route

## Inputs

Validated conversation messages and missed-call service hints.

## Process

The closed intent, service and template sets live in `01_contract/conversation.state.json`. `src/adapters/classifier.ts` provides the default deterministic rule classifier for the clinic services (`BOTOX_FILLER`, `LASER_FACIAL`, `SKIN_CONSULT`) and configured hints (`PLUMBING`, `HVAC`), plus intents. Medical question, emergency, medication/diagnosis wording and explicit human requests move to `HANDOFF_REQUIRED` with `HANDOFF_ACK` and no advice. Unknown service asks one clarifying question (`ASK_SERVICE`, `clarify_turns` stored on the conversation), then hands off with `UNKNOWN_AFTER_TWO_TURNS`. The optional Ollama classifier is disabled unless `ALLOW_REAL_MODEL=1`, localhost-only, returns a closed-schema object and stays advisory; rules remain authoritative and fallback is automatic.

## Outputs

Service and intent decisions, classification events, guardrail outcomes, allowlisted template selections and handoff tickets with notification outbox rows.

## Check

`tests/contract.test.ts`, `tests/guardrails.test.ts`, `tests/classifier.test.ts`, `tests/adapters.test.ts` and `tests/adversarial.test.ts`.
