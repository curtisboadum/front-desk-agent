import test from 'node:test';
import assert from 'node:assert/strict';
import { openDesk, iso, slot, inbound, book, HOUR, T0 } from './helpers/frontdesk.ts';

async function bookOne(t: any) {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  desk.addSlot(slot('slot-cmp-1', 'BOTOX_FILLER', T0 + 48 * HOUR));
  const started = desk.handle(
    inbound({
      conversation_id: 'conv-cmp-1',
      message_id: 'msg-cmp-1-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started.ok, true);
  const booked = desk.handle(
    book({
      request_id: 'req-cmp-1',
      conversation_id: 'conv-cmp-1',
      slot_id: 'slot-cmp-1',
      expected_version: started.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(booked.state, 'BOOKED');
  return { desk, clock, booked };
}

test('appointment completion emits one appointment.completed and duplicates are idempotent', async (t) => {
  const { desk, clock, booked } = await bookOne(t);

  const completed = desk.handle({
    kind: 'complete',
    request_id: 'req-cmp-complete-1',
    conversation_id: 'conv-cmp-1',
    expected_version: booked.version,
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(completed.ok, true);
  assert.equal(completed.state, 'COMPLETED');
  assert.equal(desk.getConversation('conv-cmp-1')?.state, 'COMPLETED');
  assert.equal(desk.listAppointments('conv-cmp-1')[0].status, 'COMPLETED');

  const completedEvents = () =>
    desk.listEvents('conv-cmp-1').filter((e) => e.event_type === 'appointment.completed');
  assert.equal(completedEvents().length, 1);

  const sameRequest = desk.handle({
    kind: 'complete',
    request_id: 'req-cmp-complete-1',
    conversation_id: 'conv-cmp-1',
    expected_version: booked.version + 1,
    occurred_at: iso(clock.value + 2000),
    test_mode: true,
  });
  assert.equal(sameRequest.duplicate, true);
  assert.equal(sameRequest.state, 'COMPLETED');
  assert.equal(completedEvents().length, 1);

  const otherRequest = desk.handle({
    kind: 'complete',
    request_id: 'req-cmp-complete-2',
    conversation_id: 'conv-cmp-1',
    expected_version: completed.version,
    occurred_at: iso(clock.value + 3000),
    test_mode: true,
  });
  assert.equal(otherRequest.ok, true);
  assert.equal(otherRequest.duplicate, true);
  assert.equal(otherRequest.state, 'COMPLETED');
  assert.equal(completedEvents().length, 1);

  const afterTerminal = desk.handle(
    inbound({
      conversation_id: 'conv-cmp-1',
      message_id: 'msg-cmp-1-2',
      text: 'Hello again.',
      expected_version: otherRequest.version,
      occurred_at: iso(clock.value + 4000),
    }),
  );
  assert.equal(afterTerminal.ok, false);
  assert.equal(afterTerminal.code, 'terminal_state');
});

test('completion before booking is rejected and leaves state untouched', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  desk.addSlot(slot('slot-cmp-2', 'BOTOX_FILLER', T0 + 48 * HOUR));

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-cmp-2',
      message_id: 'msg-cmp-2-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started.state, 'SLOT_OFFERED');

  const completed = desk.handle({
    kind: 'complete',
    request_id: 'req-cmp-2',
    conversation_id: 'conv-cmp-2',
    expected_version: started.version,
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(completed.ok, false);
  assert.equal(completed.code, 'invalid_state');
  assert.equal(desk.getConversation('conv-cmp-2')?.state, 'SLOT_OFFERED');
  assert.equal(desk.listEvents('conv-cmp-2').length, 0);
});

test('invalid commands and stale versions fail closed without side effects', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const invalid = desk.handle({ kind: 'inbound', message_id: 'x' });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'missing_field');

  const first = desk.handle(
    inbound({
      conversation_id: 'conv-cmp-3',
      message_id: 'msg-cmp-3-1',
      text: 'Hello, I have a question about your services.',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(first.ok, true);
  const outboxCount = desk.listOutbox('conv-cmp-3').length;

  const stale = desk.handle(
    inbound({
      conversation_id: 'conv-cmp-3',
      message_id: 'msg-cmp-3-2',
      text: 'Hello again.',
      expected_version: 0,
      occurred_at: iso(clock.value + 1000),
    }),
  );
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'stale_version');
  assert.equal(desk.listOutbox('conv-cmp-3').length, outboxCount);
  assert.equal(desk.getConversation('conv-cmp-3')?.version, first.version);
});
