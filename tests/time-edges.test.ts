import test from 'node:test';
import assert from 'node:assert/strict';
import { openDesk, iso, slot, inbound, book, HOUR } from './helpers/frontdesk.ts';

test('month-end appointments schedule and dedupe reminders across the year boundary', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  const startMs = Date.parse('2026-12-31T23:30:00.000Z');
  const bookedAt = Date.parse('2026-12-22T10:00:00.000Z');
  desk.addSlot({
    slot_id: 'slot-year-end',
    service: 'BOTOX_FILLER',
    start_at_utc: iso(startMs),
    end_at_utc: iso(startMs + HOUR),
    timezone: 'Europe/London',
  });

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-year-end',
      message_id: 'msg-year-end-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(bookedAt),
    }),
  );
  assert.equal(started.state, 'SLOT_OFFERED');
  const booked = desk.handle(
    book({
      request_id: 'req-year-end',
      conversation_id: 'conv-year-end',
      slot_id: 'slot-year-end',
      expected_version: started.version,
      occurred_at: iso(bookedAt),
    }),
  );
  assert.equal(booked.state, 'BOOKED');

  const reminders = desk.listReminders(booked.appointment_id);
  assert.deepEqual(
    reminders.map((r) => [r.kind, r.due_at_utc, r.status]).sort(),
    [
      ['24h', '2026-12-30T23:30:00.000Z', 'pending'],
      ['2h', '2026-12-31T21:30:00.000Z', 'pending'],
    ],
  );

  const early = desk.handle({
    kind: 'tick',
    request_id: 'tick-year-end-early',
    occurred_at: iso(startMs - 24 * HOUR - 1),
    test_mode: true,
  });
  assert.equal(early.ok, true);
  assert.equal(desk.listOutbox('conv-year-end').filter((m) => m.template_id === 'REMINDER_24H').length, 0);

  desk.handle({
    kind: 'tick',
    request_id: 'tick-year-end-24',
    occurred_at: '2026-12-30T23:30:00.000Z',
    test_mode: true,
  });
  desk.handle({
    kind: 'tick',
    request_id: 'tick-year-end-24b',
    occurred_at: '2026-12-31T00:00:00.000Z',
    test_mode: true,
  });
  assert.equal(desk.listOutbox('conv-year-end').filter((m) => m.template_id === 'REMINDER_24H').length, 1);

  desk.handle({
    kind: 'tick',
    request_id: 'tick-year-end-2',
    occurred_at: '2026-12-31T21:30:00.000Z',
    test_mode: true,
  });
  desk.handle({
    kind: 'tick',
    request_id: 'tick-year-end-2b',
    occurred_at: '2027-01-01T00:00:00.000Z',
    test_mode: true,
  });
  assert.equal(desk.listOutbox('conv-year-end').filter((m) => m.template_id === 'REMINDER_2H').length, 1);
  assert.equal(desk.getConversation('conv-year-end')?.state, 'REMINDER_SCHEDULED');
  clock.value = bookedAt;
});

test('Europe/London spring DST transition keeps UTC reminders exact and deduped', (t) => {
  const { desk } = openDesk();
  t.after(() => desk.close());
  const startMs = Date.parse('2026-03-30T08:00:00.000Z');
  desk.addSlot({
    slot_id: 'slot-spring-dst',
    service: 'LASER_FACIAL',
    start_at_utc: iso(startMs),
    end_at_utc: iso(startMs + HOUR),
    timezone: 'Europe/London',
  });
  const started = desk.handle(
    inbound({
      conversation_id: 'conv-spring-dst',
      message_id: 'msg-spring-dst-1',
      text: "Hi, I'd like to book a laser facial appointment.",
      expected_version: 0,
      occurred_at: '2026-03-27T09:00:00.000Z',
    }),
  );
  const booked = desk.handle(
    book({
      request_id: 'req-spring-dst',
      conversation_id: 'conv-spring-dst',
      slot_id: 'slot-spring-dst',
      expected_version: started.version,
      occurred_at: '2026-03-27T09:00:00.000Z',
    }),
  );
  assert.equal(booked.state, 'BOOKED');
  assert.deepEqual(
    desk.listReminders(booked.appointment_id).map((r) => r.due_at_utc).sort(),
    ['2026-03-29T08:00:00.000Z', '2026-03-30T06:00:00.000Z'],
  );

  desk.handle({
    kind: 'tick',
    request_id: 'tick-spring-dst-24',
    occurred_at: '2026-03-29T08:00:00.000Z',
    test_mode: true,
  });
  desk.handle({
    kind: 'tick',
    request_id: 'tick-spring-dst-24b',
    occurred_at: '2026-03-29T08:00:01.000Z',
    test_mode: true,
  });
  desk.handle({
    kind: 'tick',
    request_id: 'tick-spring-dst-2',
    occurred_at: '2026-03-30T06:00:00.000Z',
    test_mode: true,
  });
  const templates = desk.listOutbox('conv-spring-dst').map((m) => m.template_id);
  assert.equal(templates.filter((x) => x === 'REMINDER_24H').length, 1);
  assert.equal(templates.filter((x) => x === 'REMINDER_2H').length, 1);
});

test('Europe/London autumn DST transition keeps UTC reminders exact and deduped', (t) => {
  const { desk } = openDesk();
  t.after(() => desk.close());
  const startMs = Date.parse('2026-10-26T09:00:00.000Z');
  desk.addSlot({
    slot_id: 'slot-autumn-dst',
    service: 'SKIN_CONSULT',
    start_at_utc: iso(startMs),
    end_at_utc: iso(startMs + HOUR),
    timezone: 'Europe/London',
  });
  const started = desk.handle(
    inbound({
      conversation_id: 'conv-autumn-dst',
      message_id: 'msg-autumn-dst-1',
      text: "Hi, I'd like to book a skin consult.",
      expected_version: 0,
      occurred_at: '2026-10-23T09:00:00.000Z',
    }),
  );
  const booked = desk.handle(
    book({
      request_id: 'req-autumn-dst',
      conversation_id: 'conv-autumn-dst',
      slot_id: 'slot-autumn-dst',
      expected_version: started.version,
      occurred_at: '2026-10-23T09:00:00.000Z',
    }),
  );
  assert.equal(booked.state, 'BOOKED');
  assert.deepEqual(
    desk.listReminders(booked.appointment_id).map((r) => r.due_at_utc).sort(),
    ['2026-10-25T09:00:00.000Z', '2026-10-26T07:00:00.000Z'],
  );

  desk.handle({
    kind: 'tick',
    request_id: 'tick-autumn-dst-24',
    occurred_at: '2026-10-25T09:00:00.000Z',
    test_mode: true,
  });
  desk.handle({
    kind: 'tick',
    request_id: 'tick-autumn-dst-24b',
    occurred_at: '2026-10-25T09:00:01.000Z',
    test_mode: true,
  });
  desk.handle({
    kind: 'tick',
    request_id: 'tick-autumn-dst-2',
    occurred_at: '2026-10-26T07:00:00.000Z',
    test_mode: true,
  });
  const templates = desk.listOutbox('conv-autumn-dst').map((m) => m.template_id);
  assert.equal(templates.filter((x) => x === 'REMINDER_24H').length, 1);
  assert.equal(templates.filter((x) => x === 'REMINDER_2H').length, 1);
});
