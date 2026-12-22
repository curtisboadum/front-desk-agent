# CONTEXT

Front Desk Agent is a local-first message pipeline for a front desk. It reads inbound messages and missed calls, normalises them, routes each request to a service, books or changes appointments and follows up. It is a test-mode portfolio demo; outbound messages stay in a local test inbox and no live telephony, SMS or calendar is connected.

## Current stage

v1.0.0 complete: the contract, controller, SQLite persistence, adapters, local demo page, n8n workflow, 28 scripted evals, mutation checks, benchmark, docs, media and reviews are in place.

## Map

| Path | Purpose |
| --- | --- |
| `01_contract` | Canonical conversation state and contract rules |
| `02_intake` | Inbound messages, missed calls and normalisation |
| `03_route` | Service routing, guardrails and classification |
| `04_book` | Slots, booking, changes and reminders |
| `05_followup` | No-show recovery, CRM sync and handoff |
| `src` | Validator, controller, database, templates, reminders, server and adapters |
| `demo` | Local synthetic chat and missed-call simulator page |
| `evals` | Eval runner and 28 scripted conversation files |
| `workflows` | Pinned n8n 2.50.17 workflow and error workflow |
| `scripts` | Verification, mutation, benchmark, n8n/Ollama smoke and repository checks |
| `tests` | Contract, runtime, adapter, adversarial, eval, n8n and server tests |
| `docs` | Portfolio landing page, metrics, reports, media, reviews and evidence |

## Commands

`make verify` runs all offline checks. `make demo` serves the local demo at http://127.0.0.1:15900/demo/. `make contract` runs contract tests. `make workflow-check` checks the generated fragment. `make evals`, `make benchmark`, `make mutate`, `make smoke-n8n` and `make smoke-ollama` run the named tasks.
