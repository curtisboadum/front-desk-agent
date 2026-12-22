# 04_book

## Inputs

Conversations ready for slot selection, bookings, reschedules, cancellations, appointment completion, no-show marks and reminder ticks.

## Process

FD-01 defines the booking and follow-up states and transitions, including `BOOKED`, `REMINDER_SCHEDULED`, `RESCHEDULE_PENDING`, `COMPLETED` and `NO_SHOW_RECOVERY`. Runtime booking will use a local SQLite slot and appointment simulator with transactional uniqueness. A reschedule replaces the old booking and cancels it in one transaction. Cancellation frees the slot and suppresses reminders. Appointment completion moves a booked or reminder-scheduled conversation to `COMPLETED` once and emits one `appointment.completed` event; repeat completions are idempotent. Reminder keys cover 24 hours and 2 hours before the appointment.

An optional Google Calendar test adapter stays off by default and requires separate scope approval.

## Outputs

Slots, appointments, reminders, completion events and `appointment.completed` notifications. Runtime storage and transactions arrive in later tasks.

## Check

State transitions and completion paths are asserted in `tests/contract.test.ts`. Slot races, reschedule atomicity and reminder tests belong to FD-02, FD-03 and FD-04.
