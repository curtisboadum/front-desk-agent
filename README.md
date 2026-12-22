# Front Desk Agent

A local-first front desk agent. The FD-01 foundation defines the canonical conversation contract, validator, fixtures and offline verification scaffold for inbound messages, missed calls, routing, booking and follow-up.

## The contract in 90 seconds

1. Read `01_contract/CONTEXT.md` for the contract layer map.
2. Open `01_contract/conversation.state.json`, the canonical conversation state.
3. Run `make contract` to run the contract tests.
4. Run `make workflow-check` to confirm that `workflows/contract.fragment.json` matches the canonical contract.

Edit only the canonical contract, then run `node scripts/generate_workflow_contract.mjs` to refresh the fragment.

## Commands

| Command | What it does |
| --- | --- |
| `make verify` | Runs every test and the workflow contract check |
| `make contract` | Runs the contract tests |
| `make workflow-check` | Checks the generated fragment against the canonical contract |

## Requirements

Node 26. The scripts use Node built-ins only, so there is nothing to install.

## Layout

- `01_contract` holds the canonical conversation state.
- `02_intake` to `05_followup` hold the pipeline stages.
- `scripts` holds verification and the contract parity generator.
- `tests` holds the contract and parity tests. Runtime behaviour tests arrive with later tasks.
- `evals/conversations` holds recorded conversations for the eval runner.
- `docs/evidence` holds the saved red and green transcripts.

## Licence

MIT. See `LICENSE`.
