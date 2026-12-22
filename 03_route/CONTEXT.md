# 03_route

## Inputs

Validated conversation messages and missed-call service hints.

## Process

FD-01 defines the closed intent, service and template sets in `01_contract/conversation.state.json`. Routing will map each request to the clinic services by default and accept configured home-service mappings. Any medical question, diagnosis, emergency, medication request, explicit human request or second unknown turn must move the conversation to `HANDOFF_REQUIRED`. Replies use allowlisted templates only.

The v1 validator accepts the fixed home-service hints `PLUMBING` and `HVAC`. A wider configurable home-service catalogue arrives with the runtime router.

A local rule classifier is the default. An optional local Ollama model may suggest an intent or service, but its output stays advisory and cannot decide routing, approval or bookings.

The canonical contract sets `max_clarifying_turns: 2` and lists `UNKNOWN_AFTER_TWO_TURNS`. The contract test checks those metadata values and allowed transitions, not a runtime turn counter. FD-03 must define where the counter lives and which turn triggers handoff.

## Outputs

Service and intent decisions, guardrail outcomes, allowlisted template selections and handoff records. Runtime classification arrives in later tasks.

## Check

Guardrail invariants are encoded in `tests/contract.test.ts`. Scripted routing and injection checks belong to FD-02, FD-04 and FD-06.
