# AGENTS

This file routes agents to the right context. Read it first, then the file it points to.

## Start here

1. `CONTEXT.md` for the repository map and the current stage.
2. The `CONTEXT.md` inside the numbered stage folder you are changing.
3. `README.md` for the short tour and the common commands.

## Layout

- `01_contract` to `05_followup` hold the pipeline stages. Each stage has its own `CONTEXT.md`.
- `tests/` holds the contract and parity tests. Runtime behaviour tests arrive in later tasks.
- `scripts/` holds `verify.sh` and `generate_workflow_contract.mjs`.
- `workflows/` holds the generated contract fragment. The front desk workflow arrives in FD-05.
- `evals/conversations/` holds recorded conversations for the eval runner.
- `docs/` holds evidence notes. Architecture and runbook docs arrive with later tasks.

## Rules

- Run `make verify` before you call work done.
- Keep the contract canonical in `01_contract/conversation.state.json`. Never edit the generated fragment by hand.
- Never commit secrets, customer data or live transcripts.
