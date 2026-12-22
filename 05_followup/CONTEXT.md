# 05_followup

## Inputs

Completed, cancelled, no-show and handoff events from the conversation controller.

## Process

The contract defines `appointment_completed` and `no_show_marked`. Runtime follow-up will publish the downstream events `appointment.booked`, `appointment.rescheduled`, `appointment.cancelled`, `appointment.completed` and `appointment.no_show`, create one recovery message for a no-show, stop automation after handoff or opt-out, and log appointments to a local CRM sink with an optional signed Follow-up Desk loopback sync. Handoff tickets retain the reason, redacted summary, priority and notification outbox entry.

No live SMS, telephony, WhatsApp, vendor CRM or real customer data is in scope.

## Outputs

Recovery messages, CRM events, handoff tickets and notification outbox entries. Runtime modules arrive in later tasks.

## Check

Contract states, events and guardrails are asserted in `tests/contract.test.ts`. No-show dedupe, CRM sync and handoff tests belong to FD-02 and later tasks.
