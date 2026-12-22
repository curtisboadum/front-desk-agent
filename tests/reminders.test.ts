import test from 'node:test';
import assert from 'node:assert/strict';
import { openDesk, iso, slot, inbound, book, PHONE_A, HOUR, T0 } from './helpers/frontdesk.ts';
import type { FrontDesk } from '../src/controller.ts';

function bookSlot(
  desk: FrontDesk,
  clock: { value: number },
  conversationId: string,
  slotId: string,
  startMs: number,
) {
  desk.addSlot(slot(slotId, 'BOTOX_FILLER', startMs));
  const started = desk.handle(
    inbound({
      conversation_id: conversationId,
      message_id: `msg-${conversationId}-1`,
      from: PHONE_A,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started.ok, true);
  const booked = desk.handle(
    book({
      request_id: `req-${conversationId}-book`,
      conversation_id: conversationId,
      slot_id: slotId,
      expected_version: started.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(booked.state, 'BOOKED');
  assert.equal(booked.ok, true);
  return booked;
}

test('24h and 2h reminders are sent once and deduped', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const startMs = T0 + 48 * HOUR;
  bookSlot(desk, clock, 'conv-rem-1', 'slot-rem-1', startMs);

  clock.value = startMs - 24 * HOUR;
  const tick24a = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-24a',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(tick24a.ok, true);

  const count24 = () =>
    desk.listOutbox('conv-rem-1').filter((m) => m.template_id === 'REMINDER_24H').length;
  assert.equal(count24(), 1);
  const first24 = desk.listOutbox('conv-rem-1').find((m) => m.template_id === 'REMINDER_24H');
  assert.ok(first24);
  assert.equal(first24.mode, 'test');

  clock.value = startMs - 24 * HOUR + 1000;
  const tick24b = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-24b',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(tick24b.ok, true);
  assert.equal(count24(), 1);

  clock.value = startMs - 2 * HOUR;
  const tick2a = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-2a',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(tick2a.ok, true);

  const count2 = () =>
    desk.listOutbox('conv-rem-1').filter((m) => m.template_id === 'REMINDER_2H').length;
  assert.equal(count2(), 1);

  clock.value = startMs - 2 * HOUR + 1000;
  const tick2b = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-2b',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(tick2b.ok, true);
  assert.equal(count2(), 1);
});

test('cancelled appointment suppresses reminders', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const startMs = T0 + 48 * HOUR;
  const booked = bookSlot(desk, clock, 'conv-rem-cancel', 'slot-rem-cancel', startMs);
  const cancel = desk.handle({
    kind: 'cancel',
    request_id: 'req-rem-cancel',
    conversation_id: 'conv-rem-cancel',
    expected_version: booked.version,
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(cancel.ok, true);
  assert.equal(cancel.state, 'CANCELLED');

  clock.value = startMs - 24 * HOUR;
  const tick1 = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-cancel-1',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(tick1.ok, true);

  clock.value = startMs - 2 * HOUR;
  const tick2 = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-cancel-2',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(tick2.ok, true);

  const outbox = desk.listOutbox('conv-rem-cancel');
  assert.equal(
    outbox.some((m) => m.template_id === 'REMINDER_24H' || m.template_id === 'REMINDER_2H'),
    false,
  );
});

test('reschedule moves reminders to the new slot', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const oldStart = T0 + 48 * HOUR;
  const newStart = T0 + 72 * HOUR;
  const booked = bookSlot(desk, clock, 'conv-rem-move', 'slot-rem-old', oldStart);
  desk.addSlot(slot('slot-rem-new', 'BOTOX_FILLER', newStart));

  const rescheduled = desk.handle({
    kind: 'reschedule',
    request_id: 'req-rem-move',
    conversation_id: 'conv-rem-move',
    expected_version: booked.version,
    slot_id: 'slot-rem-new',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(rescheduled.ok, true);
  assert.equal(rescheduled.state, 'BOOKED');

  clock.value = oldStart - 24 * HOUR;
  const oldTick = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-move-old',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(oldTick.ok, true);
  assert.equal(
    desk.listOutbox('conv-rem-move').filter((m) => m.template_id === 'REMINDER_24H').length,
    0,
  );

  clock.value = oldStart - 2 * HOUR;
  const oldTick2 = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-move-old-2',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(oldTick2.ok, true);
  assert.equal(
    desk.listOutbox('conv-rem-move').filter((m) => m.template_id === 'REMINDER_2H').length,
    0,
  );

  clock.value = newStart - 24 * HOUR;
  const newTick = desk.handle({
    kind: 'tick',
    request_id: 'tick-rem-move-new',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(newTick.ok, true);
  assert.equal(
    desk.listOutbox('conv-rem-move').filter((m) => m.template_id === 'REMINDER_24H').length,
    1,
  );
});

test('no-show recovery is sent once per appointment', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const startMs = T0 + 48 * HOUR;
  const booked = bookSlot(desk, clock, 'conv-rem-noshow', 'slot-rem-noshow', startMs);

  clock.value = startMs + 30 * 60 * 1000;
  const first = desk.handle({
    kind: 'no_show',
    request_id: 'req-rem-noshow-1',
    conversation_id: 'conv-rem-noshow',
    expected_version: booked.version,
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(first.ok, true);
  assert.equal(first.state, 'NO_SHOW_RECOVERY');

  const countRecovery = () =>
    desk.listOutbox('conv-rem-noshow').filter((m) => m.template_id === 'NO_SHOW_RECOVERY').length;
  assert.equal(countRecovery(), 1);
  const recoveryMessage = desk.listOutbox('conv-rem-noshow').find((m) => m.template_id === 'NO_SHOW_RECOVERY');
  assert.ok(recoveryMessage);
  assert.ok(recoveryMessage.body.includes('https://front-desk.test/book?ref='));

  desk.handle({
    kind: 'no_show',
    request_id: 'req-rem-noshow-2',
    conversation_id: 'conv-rem-noshow',
    expected_version: first.version,
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(countRecovery(), 1);
});
