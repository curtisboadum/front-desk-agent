import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createFrontDesk } from '../src/controller.ts';
import { createFrontDeskServer } from '../src/server.ts';
import { createCalendarSim } from '../src/adapters/calendar_sim.ts';
import { classifyComposite } from '../src/adapters/classifier.ts';
import { createGoogleTestCalendarAdapter } from '../src/adapters/calendar_google_test.ts';
import { createCrmSync, signCrmBody, verifyCrmSignature } from '../src/adapters/crm_sync.ts';
import { openDesk, iso, slot, inbound, book, PHONE_A, PHONE_B, HOUR, T0 } from './helpers/frontdesk.ts';

test('missed call id colliding with an existing conversation fails closed', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-call-call-collide-1',
      message_id: 'msg-collide-1',
      text: 'Hello, I have a question about your services.',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started.ok, true);

  const result = desk.handle({
    kind: 'missed_call',
    call_id: 'call-collide-1',
    from: PHONE_A,
    service_hint: 'BOTOX_FILLER',
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'conversation_conflict');
  assert.equal(desk.listCallbackTasks('conv-call-call-collide-1').length, 0);
});

test('calendar release keeps cancel and reschedule in sync', async (t) => {
  const calendar = createCalendarSim();
  const clock = { value: T0 };
  const desk = createFrontDesk({ now: () => clock.value, calendar });
  t.after(() => desk.close());

  const slotA = slot('slot-cal-a', 'BOTOX_FILLER', T0 + 48 * HOUR);
  const slotB = slot('slot-cal-b', 'BOTOX_FILLER', T0 + 72 * HOUR);
  desk.addSlot(slotA);
  desk.addSlot(slotB);
  calendar.addSlot(slotA);
  calendar.addSlot(slotB);

  const start1 = desk.handle(
    inbound({
      conversation_id: 'conv-cal-a',
      message_id: 'msg-cal-a-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  const booked1 = desk.handle(
    book({
      request_id: 'req-cal-a-1',
      conversation_id: 'conv-cal-a',
      slot_id: 'slot-cal-a',
      expected_version: start1.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(booked1.state, 'BOOKED');

  const cancelled = desk.handle({
    kind: 'cancel',
    request_id: 'req-cal-a-2',
    conversation_id: 'conv-cal-a',
    expected_version: booked1.version,
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state, 'CANCELLED');

  const start2 = desk.handle(
    inbound({
      conversation_id: 'conv-cal-a2',
      message_id: 'msg-cal-a2-1',
      from: PHONE_B,
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value + 2000),
    }),
  );
  const booked2 = desk.handle(
    book({
      request_id: 'req-cal-a-3',
      conversation_id: 'conv-cal-a2',
      slot_id: 'slot-cal-a',
      expected_version: start2.version,
      occurred_at: iso(clock.value + 2000),
    }),
  );
  assert.equal(booked2.ok, true);
  assert.equal(booked2.state, 'BOOKED');

  const rescheduled = desk.handle({
    kind: 'reschedule',
    request_id: 'req-cal-a-4',
    conversation_id: 'conv-cal-a2',
    expected_version: booked2.version,
    slot_id: 'slot-cal-b',
    occurred_at: iso(clock.value + 3000),
    test_mode: true,
  });
  assert.equal(rescheduled.ok, true);
  assert.equal(rescheduled.state, 'BOOKED');

  const start3 = desk.handle(
    inbound({
      conversation_id: 'conv-cal-a3',
      message_id: 'msg-cal-a3-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value + 4000),
    }),
  );
  const booked3 = desk.handle(
    book({
      request_id: 'req-cal-a-5',
      conversation_id: 'conv-cal-a3',
      slot_id: 'slot-cal-a',
      expected_version: start3.version,
      occurred_at: iso(clock.value + 4000),
    }),
  );
  assert.equal(booked3.ok, true);
  assert.equal(booked3.state, 'BOOKED');
});

test('past slots are rejected at booking without side effects', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  desk.addSlot(slot('slot-future', 'BOTOX_FILLER', T0 + 48 * HOUR));
  desk.addSlot(slot('slot-past', 'BOTOX_FILLER', T0 - 2 * HOUR));

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-past-1',
      message_id: 'msg-past-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started.state, 'SLOT_OFFERED');
  const past = desk.handle(
    book({
      request_id: 'req-past-1',
      conversation_id: 'conv-past-1',
      slot_id: 'slot-past',
      expected_version: started.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(past.ok, false);
  assert.equal(past.code, 'slot_in_past');
  assert.equal(desk.listAppointments('conv-past-1').length, 0);
});

test('known service switch in SLOT_OFFERED updates service and offers matching slots', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  desk.addSlot(slot('slot-switch-botox', 'BOTOX_FILLER', T0 + 48 * HOUR));
  desk.addSlot(slot('slot-switch-laser', 'LASER_FACIAL', T0 + 72 * HOUR));

  const first = desk.handle(
    inbound({
      conversation_id: 'conv-switch-1',
      message_id: 'msg-switch-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(first.state, 'SLOT_OFFERED');
  assert.ok(desk.listOutbox('conv-switch-1')[0].body.includes('slot-switch-botox'));

  const second = desk.handle(
    inbound({
      conversation_id: 'conv-switch-1',
      message_id: 'msg-switch-2',
      text: 'Actually I want a laser facial.',
      expected_version: first.version,
      occurred_at: iso(clock.value + 1000),
    }),
  );
  assert.equal(second.ok, true);
  assert.equal(second.state, 'SLOT_OFFERED');
  assert.equal(desk.getConversation('conv-switch-1')?.service, 'LASER_FACIAL');
  const latest = desk.listOutbox('conv-switch-1').at(-1);
  assert.ok(latest);
  assert.ok(latest.body.includes('slot-switch-laser'));
  assert.equal(latest.body.includes('slot-switch-botox'), false);
});

test('reusing a request id across book and reschedule scopes succeeds', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  desk.addSlot(slot('slot-scope-1', 'BOTOX_FILLER', T0 + 48 * HOUR));
  desk.addSlot(slot('slot-scope-2', 'BOTOX_FILLER', T0 + 72 * HOUR));

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-scope-1',
      message_id: 'msg-scope-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  const booked = desk.handle(
    book({
      request_id: 'req-shared-1',
      conversation_id: 'conv-scope-1',
      slot_id: 'slot-scope-1',
      expected_version: started.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(booked.state, 'BOOKED');

  const rescheduled = desk.handle({
    kind: 'reschedule',
    request_id: 'req-shared-1',
    conversation_id: 'conv-scope-1',
    expected_version: booked.version,
    slot_id: 'slot-scope-2',
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(rescheduled.ok, true);
  assert.equal(rescheduled.state, 'BOOKED');
});

test('rules guardrails veto optional Ollama classifications', async () => {
  const result = await classifyComposite('I have a medical question about a diagnosis.', {
    useOllama: true,
    allowReal: true,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          message: { content: JSON.stringify({ intent: 'BOOK', service: 'BOTOX_FILLER', confidence: 0.9 }) },
        }),
        { status: 200 },
      )) as typeof fetch,
  });
  assert.equal(result.intent, 'MEDICAL_QUESTION');
  assert.equal(result.model_mode, 'rules');
});

test('server rejects non-loopback hosts and oversized dead letters', async (t) => {
  assert.throws(() => createFrontDeskServer({ host: '0.0.0.0' }), /loopback/);

  const app = createFrontDeskServer({ seedDemo: false });
  const { url } = await app.listen(0);
  t.after(() => app.close());
  const oversized = await fetch(`${url}/api/dead-letter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'test', message: 'x'.repeat(501) }),
  });
  assert.equal(oversized.status, 400);
  const tooBigPayload = await fetch(`${url}/api/dead-letter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'test', message: 'ok', payload: { blob: 'x'.repeat(10_100) } }),
  });
  assert.equal(tooBigPayload.status, 400);
});

test('audit and events reject REPLACE, outbox enforces test mode, CRM redirect blocked', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-review-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filename = join(dir, 'review.sqlite');
  const desk = createFrontDesk({ filename, now: () => T0 });
  desk.addSlot(slot('slot-rev-1', 'BOTOX_FILLER', T0 + 48 * HOUR));
  const started = desk.handle(
    inbound({
      conversation_id: 'conv-rev-1',
      message_id: 'msg-rev-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(T0),
    }),
  );
  desk.handle(
    book({
      request_id: 'req-rev-1',
      conversation_id: 'conv-rev-1',
      slot_id: 'slot-rev-1',
      expected_version: started.version,
      occurred_at: iso(T0),
    }),
  );
  desk.close();

  const db = new DatabaseSync(filename);
  t.after(() => db.close());
  assert.throws(
    () => db.prepare("INSERT OR REPLACE INTO audit_log (audit_id, conversation_id, event, detail, created_at) SELECT audit_id, conversation_id, 'tampered', detail, created_at FROM audit_log LIMIT 1").run(),
    /append-only/,
  );
  assert.throws(
    () => db.prepare("INSERT OR REPLACE INTO events (event_id, event_type, conversation_id, appointment_id, payload_json, created_at) SELECT event_id, 'tampered', conversation_id, appointment_id, payload_json, created_at FROM events LIMIT 1").run(),
    /append-only/,
  );
  assert.throws(
    () => db.prepare("INSERT INTO outbox (outbox_id, conversation_id, template_id, payload_json, mode, status, attempts, created_at) VALUES ('ob-live', 'conv-rev-1', 'ACK', '{}', 'live', 'queued', 0, ?)").run(iso(T0)),
    /CHECK constraint failed/,
  );

  const body = JSON.stringify({ event_id: 'e1' });
  const signature = signCrmBody('synthetic-signing-key-0001', body);
  assert.equal(verifyCrmSignature('synthetic-signing-key-0001', body, `${signature}zz`), false);
  assert.equal(verifyCrmSignature('synthetic-signing-key-0001', body, `${signature.slice(0, 63)}`), false);

  let redirectMode = '';
  const sync = createCrmSync({
    signingKey: 'synthetic-signing-key-0001',
    endpoint: 'http://127.0.0.1:1/events',
    allowSend: true,
    fetchImpl: (async (_url: any, init: any) => {
      redirectMode = String(init?.redirect ?? '');
      return new Response('{"ok":true}', { status: 200 });
    }) as typeof fetch,
  });
  const sent = await sync.send([
    {
      event_id: 'e1',
      event_type: 'appointment.booked',
      conversation_id: 'conv-rev-1',
      appointment_id: 'ap-1',
      payload: {},
      created_at: iso(T0),
    },
  ]);
  assert.equal(sent.delivered, 1);
  assert.equal(redirectMode, 'error');
});

test('prodtest calendar id is refused when the gate is on', (t) => {
  const previous = process.env.ALLOW_GOOGLE_TEST_CALENDAR;
  process.env.ALLOW_GOOGLE_TEST_CALENDAR = '1';
  t.after(() => {
    if (previous === undefined) delete process.env.ALLOW_GOOGLE_TEST_CALENDAR;
    else process.env.ALLOW_GOOGLE_TEST_CALENDAR = previous;
  });
  const adapter = createGoogleTestCalendarAdapter({
    enabled: true,
    calendarId: 'prodtest',
    accessToken: 'synthetic-token',
  });
  assert.equal(adapter.enabled, false);
});

test('handoff summary masks email addresses and phone-like numbers', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  const result = desk.handle(
    inbound({
      conversation_id: 'conv-redact-1',
      message_id: 'msg-redact-1',
      text: 'Please have a human email me at person@example.test or call +447700900101.',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(result.state, 'HANDOFF_REQUIRED');
  const summary = desk.listHandoffs('conv-redact-1')[0].summary_redacted;
  assert.ok(summary.includes('[redacted-email]'));
  assert.ok(summary.includes('[redacted-number]'));
  assert.equal(summary.includes('person@example.test'), false);
  assert.equal(summary.includes('+447700900101'), false);
});
