# AGENTS

This file routes agents to the right context. Read it first, then the file it points to.

## Start here

1. `CONTEXT.md` for the repository map and the current stage.
2. The `CONTEXT.md` inside the numbered stage folder you are changing.
3. `README.md` for the short tour and the common commands.

## Layout

- `01_contract` to `05_followup` hold the pipeline stages. Each stage has its own `CONTEXT.md`.
- `src/` holds the validator, controller, SQLite schema, templates, reminders, HTTP server and `src/adapters/` simulators/classifier/CRM/Google test adapter.
- `tests/` holds contract, runtime, adapter, completion, evals, n8n, server and adversarial tests.
- `scripts/` holds `verify.sh`, contract generation, mutation, benchmark, n8n smoke, Ollama smoke, media capture and repository checks.
- `workflows/` holds the generated contract fragment, the n8n workflow and the error workflow.
- `evals/conversations/` holds the 28 scripted conversations for the eval runner.
- `demo/` holds the local synthetic chat and missed-call simulator page.
- `docs/` holds the landing page, metrics, reports, media, evidence and reviews.

## Rules

- Run `make verify` before you call work done (offline, test mode).
- Keep the contract canonical in `01_contract/conversation.state.json`. Never edit the generated fragment by hand.
- Never commit secrets, real customer data, live transcripts or real phone numbers. Outbound messages are test mode only.
- Keep live/provider paths opt-in and loopback-only; never claim live SMS, telephony, production calendar or human review that did not happen.
