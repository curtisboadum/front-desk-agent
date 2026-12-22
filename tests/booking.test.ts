import test from 'node:test';
import assert from 'node:assert/strict';
import {
  openDesk,
  iso,
  slot,
  inbound,
  book,
  PHONE_A,
  PHONE_B,
  PHONE_C,
  HOUR,
  T0,
} from './helpers/frontdesk.ts';

test('slot double-booking is rejected and the first booking holds', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  desk.addSlot(slot('slot-book-1', 'BOTOX_FILLER', T0 + 48 * HOUR));

  const startA = desk.handle(
    inbound({
      conversation_id: 'conv-book-1',
      message_id: 'msg-book-1-1',
      from: PHONE_A,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(startA.ok, true);

  const bookedA = desk.handle(
    book({
      request_id: 'req-book-1',
      conversation_id: 'conv-book-1',
      slot_id: 'slot-book-1',
      expected_version: startA.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedA.state, 'BOOKED');
  assert.equal(bookedA.ok, true);

  const startB = desk.handle(
    inbound({
      conversation_id: 'conv-book-2',
      message_id: 'msg-book-2-1',
      from: PHONE_B,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(startB.ok, true);

  const bookedB = desk.handle(
    book({
      request_id: 'req-book-2',
      conversation_id: 'conv-book-2',
      slot_id: 'slot-book-1',
      expected_version: startB.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedB.ok, false);
  assert.notEqual(bookedB.state, 'BOOKED');
  assert.equal(desk.listAppointments('conv-book-2').length, 0);
  assert.equal(desk.listAppointments('conv-book-1').length, 1);
  assert.equal(desk.listAppointments().filter((a) => a.slot_id === 'slot-book-1').length, 1);
});

test('cancellation frees the slot for the next booking', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  desk.addSlot(slot('slot-book-cancel', 'BOTOX_FILLER', T0 + 48 * HOUR));

  const started1 = desk.handle(
    inbound({
      conversation_id: 'conv-book-cancel-1',
      message_id: 'msg-book-cancel-1-1',
      from: PHONE_A,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started1.ok, true);

  const booked1 = desk.handle(
    book({
      request_id: 'req-book-cancel-1',
      conversation_id: 'conv-book-cancel-1',
      slot_id: 'slot-book-cancel',
      expected_version: started1.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(booked1.state, 'BOOKED');
  assert.equal(booked1.ok, true);

  const cancelled = desk.handle({
    kind: 'cancel',
    request_id: 'req-book-cancel-2',
    conversation_id: 'conv-book-cancel-1',
    expected_version: booked1.version,
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state, 'CANCELLED');

  const started2 = desk.handle(
    inbound({
      conversation_id: 'conv-book-cancel-2',
      message_id: 'msg-book-cancel-2-1',
      from: PHONE_B,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started2.ok, true);

  const booked2 = desk.handle(
    book({
      request_id: 'req-book-cancel-3',
      conversation_id: 'conv-book-cancel-2',
      slot_id: 'slot-book-cancel',
      expected_version: started2.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(booked2.state, 'BOOKED');
  assert.equal(booked2.ok, true);
});

test('reschedule creates one new booking and cancels the old', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  desk.addSlot(slot('slot-book-old', 'BOTOX_FILLER', T0 + 48 * HOUR));
  desk.addSlot(slot('slot-book-new', 'BOTOX_FILLER', T0 + 72 * HOUR));

  const started1 = desk.handle(
    inbound({
      conversation_id: 'conv-book-resched-1',
      message_id: 'msg-book-resched-1-1',
      from: PHONE_A,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started1.ok, true);

  const bookedOld = desk.handle(
    book({
      request_id: 'req-book-resched-1',
      conversation_id: 'conv-book-resched-1',
      slot_id: 'slot-book-old',
      expected_version: started1.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedOld.state, 'BOOKED');
  assert.equal(bookedOld.ok, true);

  const rescheduled = desk.handle({
    kind: 'reschedule',
    request_id: 'req-book-resched-2',
    conversation_id: 'conv-book-resched-1',
    expected_version: bookedOld.version,
    slot_id: 'slot-book-new',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(rescheduled.ok, true);
  assert.equal(rescheduled.state, 'BOOKED');
  assert.ok(
    desk
      .listOutbox('conv-book-resched-1')
      .some((m) => m.template_id === 'RESCHEDULE_CONFIRMED'),
  );

  const started2 = desk.handle(
    inbound({
      conversation_id: 'conv-book-resched-2',
      message_id: 'msg-book-resched-2-1',
      from: PHONE_B,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started2.ok, true);

  const bookedOldAgain = desk.handle(
    book({
      request_id: 'req-book-resched-3',
      conversation_id: 'conv-book-resched-2',
      slot_id: 'slot-book-old',
      expected_version: started2.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedOldAgain.state, 'BOOKED');
  assert.equal(bookedOldAgain.ok, true);

  const started3 = desk.handle(
    inbound({
      conversation_id: 'conv-book-resched-3',
      message_id: 'msg-book-resched-3-1',
      from: PHONE_C,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started3.ok, true);

  const bookedNew = desk.handle(
    book({
      request_id: 'req-book-resched-4',
      conversation_id: 'conv-book-resched-3',
      slot_id: 'slot-book-new',
      expected_version: started3.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedNew.ok, false);
});

test('failed reschedule to an occupied slot leaves the old booking active', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  desk.addSlot(slot('slot-book-a', 'BOTOX_FILLER', T0 + 48 * HOUR));
  desk.addSlot(slot('slot-book-b', 'BOTOX_FILLER', T0 + 72 * HOUR));

  const startedA = desk.handle(
    inbound({
      conversation_id: 'conv-book-fail-1',
      message_id: 'msg-book-fail-1-1',
      from: PHONE_A,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(startedA.ok, true);

  const bookedA = desk.handle(
    book({
      request_id: 'req-book-fail-1',
      conversation_id: 'conv-book-fail-1',
      slot_id: 'slot-book-a',
      expected_version: startedA.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedA.state, 'BOOKED');
  assert.equal(bookedA.ok, true);

  const startedB = desk.handle(
    inbound({
      conversation_id: 'conv-book-fail-2',
      message_id: 'msg-book-fail-2-1',
      from: PHONE_B,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(startedB.ok, true);

  const bookedB = desk.handle(
    book({
      request_id: 'req-book-fail-2',
      conversation_id: 'conv-book-fail-2',
      slot_id: 'slot-book-b',
      expected_version: startedB.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(bookedB.state, 'BOOKED');
  assert.equal(bookedB.ok, true);

  const rescheduled = desk.handle({
    kind: 'reschedule',
    request_id: 'req-book-fail-3',
    conversation_id: 'conv-book-fail-1',
    expected_version: bookedA.version,
    slot_id: 'slot-book-b',
    occurred_at: iso(clock.value),
    test_mode: true,
  });
  assert.equal(rescheduled.ok, false);

  const snapshot = desk.getConversation('conv-book-fail-1');
  assert.ok(snapshot);
  assert.equal(snapshot.state, 'BOOKED');

  const startedC = desk.handle(
    inbound({
      conversation_id: 'conv-book-fail-3',
      message_id: 'msg-book-fail-3-1',
      from: PHONE_C,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(startedC.ok, true);

  const blockedOldSlot = desk.handle(
    book({
      request_id: 'req-book-fail-4',
      conversation_id: 'conv-book-fail-3',
      slot_id: 'slot-book-a',
      expected_version: startedC.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(blockedOldSlot.ok, false);

  const startedD = desk.handle(
    inbound({
      conversation_id: 'conv-book-fail-4',
      message_id: 'msg-book-fail-4-1',
      from: PHONE_C,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(startedD.ok, true);

  const blockedNewSlot = desk.handle(
    book({
      request_id: 'req-book-fail-5',
      conversation_id: 'conv-book-fail-4',
      slot_id: 'slot-book-b',
      expected_version: startedD.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(blockedNewSlot.ok, false);
});
