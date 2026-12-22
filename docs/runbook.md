# Runbook

## Requirements

- Node 26 (`node --version`); zero runtime dependencies and no install step.
- macOS: if `git` or `make` exits 69 because of the Xcode licence shim, export `DEVELOPER_DIR=/Library/Developer/CommandLineTools` for the process.
- Optional: local Ollama with `qwen3:4b` for `make smoke-ollama`; `npx` cache with `n8n@2.50.17` for `make smoke-n8n`.

## Common commands

| Task | Command |
| --- | --- |
| Full offline verification | `make verify` |
| Contract only | `make contract` |
| Workflow fragment parity | `make workflow-check` |
| Scripted evals (rewrites reports) | `make evals` |
| Local benchmark (200 iterations) | `make benchmark` |
| Mutation checks | `make mutate` |
| Local demo server | `make demo` → http://127.0.0.1:15900/demo/ |
| n8n headless smoke | `make smoke-n8n` |
| Optional Ollama smoke | `make smoke-ollama` |

## Local demo

`make demo` starts `src/server.ts` with an in-memory SQLite database, seeded synthetic slots and test mode. Open http://127.0.0.1:15900/demo/. Use the scenario chips (book botox filler, laser facial, skin consult, medical question, emergency, talk to a human, unknown twice, opt out), the missed-call simulator, slot booking and lifecycle buttons. The live state panel shows state, version, outbox, handoffs and audit.

Environment variables:

| Variable | Default | Use |
| --- | --- | --- |
| `FD_PORT` | `15900` | Local server port |
| `FD_DB` | `:memory:` | SQLite filename; use a temp path for persistence |
| `FD_SEED_DEMO` | `1` | Set `0` to start without demo slots |
| `ALLOW_REAL_MODEL` | unset | Set `1` only for the optional Ollama smoke/classifier |
| `FD_OLLAMA_MODEL` | `qwen3:4b` | Local model name for the optional classifier |
| `ALLOW_GOOGLE_TEST_CALENDAR` | unset | Enables the Google test adapter only with a test calendar id and token |
| `FD_GOOGLE_TEST_CALENDAR_ID` | empty | Dedicated test calendar id containing "test" |
| `FD_SMOKE_CONTROLLER_PORT` / `FD_SMOKE_N8N_PORT` / `FD_SMOKE_BROKER_PORT` | `15900` / `15930` / `15931` | n8n smoke ports (must be loopback and free) |
| `FD_PLAYWRIGHT_MODULE` | unset | Optional local Playwright module path for `scripts/capture_demo.ts` media capture |

## Failed checks

- **`stale_version` in a flow**: refresh the conversation version from the last accepted result or `GET /api/state`; commands need the current `expected_version`.
- **`slot_unavailable`**: the slot has an active appointment. Use another slot or cancel/reschedule.
- **`booking_blocked`**: conversation is in `HANDOFF_REQUIRED` or `OPTED_OUT`; start a new conversation with a separate id.
- **n8n smoke cannot bind a port**: free 15900, 15930 and 15931 or set the `FD_SMOKE_*` overrides; check no old n8n or controller process remains.
- **n8n smoke cannot import**: confirm `npx --yes --offline n8n@2.50.17 --version` works; the smoke intentionally runs offline.
- **Ollama smoke fails**: confirm `ollama list` shows `qwen3:4b` and the local daemon is reachable at 127.0.0.1:11434; the classifier never falls back to a remote host.
- **`make verify` mutation step fails**: a mutation survived, meaning an invariant test is too weak. Do not weaken checks; restore the invariant test.

## Data and cleanup

Demo and test databases are in-memory by default. n8n smoke creates and deletes a private temp folder under the OS temp directory. No real personal data, secrets or customer transcripts should ever be added to the repo.
