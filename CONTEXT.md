# CONTEXT

Front Desk Agent is a local-first message pipeline for a front desk. It reads inbound messages and missed calls, normalises them, routes each request to a service, books or changes appointments and follows up.

The repository follows the ICM form. Every numbered folder is one stage of the pipeline and carries its own `CONTEXT.md`. Read the stage context before you change a stage.

## Current stage

FD-01 is in place: the repository scaffold, contract parity generator, CI, canonical contract, valid and invalid fixtures, contract validator, contract tests and stage contexts are present. Runtime conversations, routing, booking, follow-up and evals arrive in later tasks.

## Map

| Path | Purpose |
| --- | --- |
| `01_contract` | Canonical conversation state and contract rules |
| `02_intake` | Inbound messages, missed calls and normalisation |
| `03_route` | Service routing, guardrails and classification |
| `04_book` | Slots, booking, changes and reminders |
| `05_followup` | No-show recovery, CRM sync and handoff |
| `scripts` | Verification and workflow contract generation |
| `tests` | Contract, parity and behaviour tests |
| `docs/evidence` | Saved command output for claims in `EVIDENCE.md` |

## Commands

`make verify` runs every test and the workflow contract check. `make contract` runs the contract tests alone. `make workflow-check` checks the generated fragment against the canonical contract.
