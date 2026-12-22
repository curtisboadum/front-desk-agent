# n8n workflow

`workflows/front-desk.json` connects the pinned local n8n `2.50.17` instance to the loopback controller at `http://127.0.0.1:15900`. `workflows/front-desk-errors.json` is wired as the main workflow's error workflow and writes workflow failures to the controller's dead-letter endpoint.

```mermaid
flowchart LR
  W1[Webhook POST fd-inbound] --> H1[HTTP POST /webhook/inbound] --> R1[Respond JSON]
  W2[Webhook POST fd-missed-call] --> H2[HTTP POST /webhook/missed-call] --> R2[Respond JSON]
  S1[Schedule every minute] --> H3[HTTP POST /webhook/tick]
  S2[Schedule every 5 minutes] --> H4[HTTP POST /api/handoffs/notify]
  E[Error Trigger] --> H5[HTTP POST /api/dead-letter]
```

| Path | Method | Purpose |
| --- | --- | --- |
| `/webhook/fd-inbound` | POST | Forwards an inbound command JSON body to `POST /webhook/inbound` |
| `/webhook/fd-missed-call` | POST | Forwards a missed-call command JSON body to `POST /webhook/missed-call` |
| Schedule every minute | internal | Sends a tick command with the current UTC time |
| Schedule every 5 minutes | internal | Calls `POST /api/handoffs/notify` to retry handoff notifications |
| Error workflow | internal | Posts workflow error details to `POST /api/dead-letter` as `source: n8n:front-desk` |

`workflows/front-desk.json` pins `meta.contractSha256` to the SHA-256 of `01_contract/conversation.state.json`; `tests/n8n.test.ts` verifies the hash, node types, loopback URLs, connections and error workflow link.

## Headless smoke

`make smoke-n8n` runs `scripts/n8n_smoke.sh` → `scripts/n8n_smoke.ts`:

1. Starts the controller on `127.0.0.1:15900` with seeded demo slots in test mode.
2. Uses `npx --yes --offline n8n@2.50.17` in a private temp folder on `127.0.0.1:15930` (runner broker `15931`) with diagnostics, templates and community packages disabled.
3. Imports and publishes both workflows (`fdMain000001`, `fdErr0000001`).
4. Waits for readiness, posts a synthetic booking enquiry to `/webhook/fd-inbound` and checks `SLOT_OFFERED`, posts a missed-call to `/webhook/fd-missed-call` and checks the text-back in the controller outbox, then forces a workflow error and checks one dead letter from `n8n:front-desk`.
5. Stops n8n, removes the temp folder and closes the controller.

Latest transcript: `docs/evidence/fd05-n8n-smoke.txt`. The workflow uses loopback HTTP without authentication for local demonstration only; do not expose it beyond loopback.

## Optional Google Calendar test-calendar smoke

`src/adapters/calendar_google_test.ts` is disabled by default. It only becomes eligible when all of these hold: `ALLOW_GOOGLE_TEST_CALENDAR=1`, `enabled: true`, an access token is supplied, and the calendar id contains "test" and does not look like production. No live Google run is claimed in this repository; only offline gate tests exist.
