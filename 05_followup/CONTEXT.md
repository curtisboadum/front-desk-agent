# 05_followup

## Inputs

Completed, cancelled, no-show and handoff events from the conversation controller.

## Process

The controller publishes `appointment.booked`, `appointment.rescheduled`, `appointment.cancelled`, `appointment.completed` and `appointment.no_show` into the append-only `events` table (one unique event per appointment transition). No-show creates one `NO_SHOW_RECOVERY` outbox message per appointment. Handoff tickets retain reason, priority, redacted summary, status and a notification outbox row with retry when delivery fails. `src/adapters/crm_sync.ts` signs exact event bodies with HMAC-SHA256 and defaults to dry-run; sending only happens to an explicit loopback endpoint when enabled. Opt-out and handoff stop automation. No live SMS, telephony, WhatsApp, vendor CRM or real customer data is used.

## Outputs

Recovery messages, downstream events, handoff tickets, handoff notification rows, dead letters and signed CRM dry-run/loopback payloads.

## Check

`tests/completion.test.ts`, `tests/reminders.test.ts`, `tests/crm-sync.test.ts`, `tests/adapters.test.ts` and `tests/adversarial.test.ts`.
