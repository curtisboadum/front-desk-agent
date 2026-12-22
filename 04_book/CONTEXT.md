# 04_book

## Inputs

Conversations ready for slot selection, bookings, reschedules, cancellations, appointment completion, no-show marks and reminder ticks.

## Process

`src/db.ts` defines the SQLite schema with a unique partial index on active appointments (`slot_id WHERE status != 'CANCELLED'`), unique booking keys and unique reminder keys. `src/controller.ts` runs booking, reschedule, cancel, completion and no-show inside `BEGIN IMMEDIATE` transactions. Reschedule creates the new appointment and cancels the old appointment and its pending reminders atomically; conflicts roll back. Cancellation frees the slot and cancels reminders. Completion moves to `COMPLETED` once and writes one `appointment.completed` event. `src/reminders.ts` plans 24h and 2h keys; ticks send each once and cancel reminders for inactive appointments. `src/adapters/calendar_sim.ts` injects simulated slots and timeout recovery; the optional Google Calendar test adapter is disabled by default and requires a test calendar id. `src/server.ts` and `demo/chat.html` expose the flow locally.

## Outputs

Slots, appointments, reminders, outbox messages, downstream appointment events and `appointment.completed` records.

## Check

`tests/booking.test.ts`, `tests/reminders.test.ts`, `tests/completion.test.ts`, `tests/adapters.test.ts` and `tests/adversarial.test.ts`.
