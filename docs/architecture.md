# Architecture

Front Desk Agent is a local-first Node 26 TypeScript service with built-in SQLite (`node:sqlite`) and zero runtime dependencies. `.ts` files run directly through Node type stripping; there is no build step.

```mermaid
flowchart LR
  P[Synthetic patient / simulator] -->|validated command| C[src/contract.ts]
  C --> K[src/controller.ts]
  K --> D[(SQLite via src/db.ts)]
  K --> T[src/templates.ts]
  K --> R[src/reminders.ts]
  K --> CL[src/adapters/classifier.ts]
  K --> O[Outbox: test mode only]
  O --> I[src/adapters/messaging_sim.ts test inbox]
  S[src/server.ts loopback HTTP] --> K
  N[n8n 2.50.17 workflow] --> S
  K --> E[Downstream events]
  E --> CRM[src/adapters/crm_sync.ts signed dry-run / loopback]
  K --> H[Handoff ticket + notification outbox]
```

## Components

| File | Role |
| --- | --- |
| `src/contract.ts` | Single validator and `allowed(from, event, to)` transition check for the canonical contract |
| `01_contract/conversation.state.json` | Canonical services, intents, states, events, transitions, templates, guardrails and invariants |
| `src/controller.ts` | Command handling, state machine, SQLite transactions, idempotency, audit, outbox, events, handoffs, reminders, completions |
| `src/db.ts` | Schema, unique partial index on active appointments, append-only triggers on `audit_log` and `events` |
| `src/templates.ts` | Twelve allowlisted template renderers with forbidden-term guard |
| `src/reminders.ts` | 24h/2h reminder planning, keys and template mapping |
| `src/adapters/classifier.ts` | Deterministic rule classifier plus optional closed-schema local Ollama classifier (advisory, gated) |
| `src/adapters/telephony_sim.ts` | Synthetic missed-call command builder |
| `src/adapters/messaging_sim.ts` | Local test inbox reading only test-mode outbox rows |
| `src/adapters/calendar_sim.ts` | In-memory slot calendar with timeout injection |
| `src/adapters/calendar_google_test.ts` | Optional Google Calendar test adapter, disabled by default, test-calendar gate |
| `src/adapters/crm_sync.ts` | HMAC-SHA256 signed event payloads, dry-run default, loopback-only send gate |
| `src/server.ts` | Loopback HTTP server: webhooks, command API, state, slots, handoffs, dead letters and demo page |

## Data model

SQLite tables mirror the specification: `conversations`, `messages`, `slots`, `appointments`, `reminders`, `handoffs`, `classification_events`, `outbox`, `idempotency_keys`, `audit_log`, plus `events`, `callback_tasks`, `handoff_notifications` and `dead_letters`.

Key constraints:

- `idx_appointments_active_slot` is a unique partial index on `appointments(slot_id) WHERE status != 'CANCELLED'`.
- `appointments.booking_key` is unique; idempotency is also stored in `idempotency_keys` by key and scope.
- `reminders.idempotency_key` is unique; tick marks `pending` to `sent` inside a transaction.
- `audit_log` and `events` reject UPDATE and DELETE through SQLite triggers.
- `callback_tasks.call_id` is unique.

## State machine

States and transitions come from `01_contract/conversation.state.json`: `NEW`, `ROUTING`, `COLLECTING`, `SLOT_OFFERED`, `BOOKING_PENDING`, `BOOKED`, `REMINDER_SCHEDULED`, `RESCHEDULE_PENDING`, `CANCELLED`, `COMPLETED`, `NO_SHOW_RECOVERY`, `HANDOFF_REQUIRED`, `OPTED_OUT`, `CLOSED`, `ERROR`. Accepted commands apply contract-allowed transitions and bump the conversation version once. Stale `expected_version` and duplicate ids fail closed without side effects.

- **Booking** runs in one `BEGIN IMMEDIATE` transaction: slot check, appointment insert, `booking_confirmed`, reminders, outbox, event.
- **Reschedule** runs in one transaction: insert new appointment, cancel old appointment and reminders, free old slot, create new reminders, emit `RESCHEDULE_CONFIRMED`. A conflict rolls everything back.
- **Cancel** frees the slot, cancels pending reminders and emits `appointment.cancelled`.
- **Completion** moves to `COMPLETED` once and writes a single `appointment.completed` event via a unique event id.
- **Tick** sends due reminders once, transitions `BOOKED -> REMINDER_SCHEDULED` then keeps using `reminder_due`, and cancels reminders for inactive appointments.

## Guardrails

Guardrail intents (`MEDICAL_QUESTION`, `EMERGENCY`, `HUMAN_REQUEST`) and the second unknown turn (`UNKNOWN_AFTER_TWO_TURNS`) move to `HANDOFF_REQUIRED`. Handoff creates a ticket, a notification row, `HANDOFF_ACK` and stops automated booking. Templates are allowlisted and scanned against the contract's forbidden terms. Opt-out moves to `OPTED_OUT` and blocks later messages and bookings.

## Interfaces and walls

- HTTP server binds `127.0.0.1` and never sends external messages.
- n8n nodes only call the loopback controller URL.
- Google Calendar adapter is disabled unless explicitly enabled with a test calendar id containing "test".
- CRM sync is dry-run by default and only sends signed payloads to loopback when `allowSend` is true.
- The optional Ollama classifier is disabled unless `ALLOW_REAL_MODEL=1`, targets localhost only and returns a closed-schema object.
