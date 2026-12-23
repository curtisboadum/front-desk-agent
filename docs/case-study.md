# Case study: synthetic clinic front desk

This project is a portfolio demonstration for a clinic or home-services front desk that receives messages and missed calls outside working hours. All conversations, phone numbers and appointments are synthetic; outbound messages stay in a local test inbox.

## Scenario

1. A synthetic patient asks to book a botox filler appointment. The controller routes the service, checks available slots, offers times and books one slot inside a SQLite transaction, confirming `BOOKING_CONFIRMED` and scheduling 24h and 2h reminders.
2. A reminder tick sends `REMINDER_24H` once; repeated ticks do not duplicate it.
3. Rescheduling atomically creates a new booking, cancels the old appointment and reminders, frees the old slot and emits `RESCHEDULE_CONFIRMED`.
4. Cancelling frees the slot and suppresses both reminders.
5. A medical question moves the conversation to `HANDOFF_REQUIRED`, creates a handoff ticket with priority and redacted summary, emits `HANDOFF_ACK` and rejects automated booking.
6. A missed call creates one callback task and one `MISSED_CALL_TEXTBACK`; repeating the same `call_id` creates neither a second task nor a second text-back.
7. Two unknown turns ask one clarifying question, then hand off with `UNKNOWN_AFTER_TWO_TURNS`.

## Problems hit while building and how they were resolved

- **Occupied slot was never offered again.** The first double-booking eval booked slot A from conversation A before conversation B sent an inbound message. Conversation B saw no available slot, stayed in `COLLECTING` and received `invalid_state` instead of a slot conflict. The race case was rewritten so both conversations are offered the slot before either books; the second booking is now rejected with `slot_unavailable` and exactly one appointment and one `appointment.booked` event remain.
- **Local model suggestion is not routing.** The optional `qwen3:4b` smoke returned valid closed-schema JSON but classified "Can I speak to a human receptionist please?" as `CANCEL`/`HVAC` in one run (16–24 s per call). The controller therefore stays rules-first; the model path is advisory, gated off by default and falls back to rules.
- **Demo layout overflowed the recording viewport.** The first recording scrolled the page during actions. The panels were capped to the viewport with internal scrolling, lists were capped and the page was re-captured so the header and state remain visible throughout the 68.3 s demo. The 23 December re-record kept the same capped panels in a 1760x990 frame with a caption rail.

## What the evidence shows

- 28 scripted conversations pass with 0 forbidden-output terms and 100% handoff classification agreement (7 expected handoffs, 7 detected).
- 3 mutations (remove handoff guardrail, remove slot uniqueness, remove reminder dedupe) are killed by the existing tests.
- 200 local synthetic booking/reminder/completion flows complete with 0 failed checks; median per-operation latency is 0.090–0.156 ms on an Apple M4 Pro with in-memory SQLite.
- n8n 2.50.17 imports and publishes both workflows; inbound and missed-call webhooks reach the controller and a forced error writes one dead letter.

## Boundaries

No live SMS, telephony, WhatsApp, Respond.io, CRM or production calendar was used. There was no human cold-read or usability study; the recorded walkthrough and docs are the substitute. See `docs/limits.md`.
