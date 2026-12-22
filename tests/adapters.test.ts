import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrontDesk } from '../src/controller.ts';
import { simulateMissedCall } from '../src/adapters/telephony_sim.ts';
import { createTestInbox } from '../src/adapters/messaging_sim.ts';
import { createCalendarSim } from '../src/adapters/calendar_sim.ts';
import {
  createGoogleTestCalendarAdapter,
  GoogleCalendarAdapterDisabledError,
} from '../src/adapters/calendar_google_test.ts';
import { openDesk, iso, slot, inbound, book, PHONE_A, HOUR, T0 } from './helpers/frontdesk.ts';

test('telephony simulator dedupes missed calls and keeps delivery in the test inbox', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const call = {
    call_id: 'call-adapter-1',
    from: PHONE_A,
    service_hint: 'SKIN_CONSULT',
    occurred_at: iso(clock.value),
  };
  const first = simulateMissedCall(desk, call);
  assert.equal(first.ok, true);
  assert.equal(first.state, 'COLLECTING');

  const tasks = desk.listCallbackTasks(first.conversation_id);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].call_id, 'call-adapter-1');

  const inbox = createTestInbox(desk);
  const firstDrain = inbox.drain(first.conversation_id);
  assert.equal(firstDrain.filter((m) => m.template_id === 'MISSED_CALL_TEXTBACK').length, 1);
  assert.ok(firstDrain.every((m) => m.mode === 'test'));

  const second = simulateMissedCall(desk, call);
  assert.equal(second.duplicate, true);
  assert.equal(inbox.drain(first.conversation_id).length, 0);
  assert.equal(desk.listCallbackTasks(first.conversation_id).length, 1);
});

test('calendar timeout leaves BOOKING_PENDING and a retry books once', (t) => {
  const calendar = createCalendarSim();
  const clock = { value: T0 };
  const desk = createFrontDesk({ now: () => clock.value, calendar });
  t.after(() => desk.close());

  const slotOne = slot('slot-cal-1', 'BOTOX_FILLER', T0 + 48 * HOUR);
  desk.addSlot(slotOne);
  calendar.addSlot(slotOne);

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-cal-1',
      message_id: 'msg-cal-1-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(started.ok, true);
  assert.equal(started.state, 'SLOT_OFFERED');

  calendar.failNextTimeout();
  const timedOut = desk.handle(
    book({
      request_id: 'req-cal-1',
      conversation_id: 'conv-cal-1',
      slot_id: 'slot-cal-1',
      expected_version: started.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(timedOut.ok, false);
  assert.equal(timedOut.code, 'calendar_timeout');
  assert.equal(timedOut.state, 'BOOKING_PENDING');
  assert.equal(timedOut.version, started.version + 1);
  assert.equal(desk.listAppointments('conv-cal-1').length, 0);

  const recovered = desk.handle(
    book({
      request_id: 'req-cal-2',
      conversation_id: 'conv-cal-1',
      slot_id: 'slot-cal-1',
      expected_version: timedOut.version,
      occurred_at: iso(clock.value + 1000),
    }),
  );
  assert.equal(recovered.ok, true);
  assert.equal(recovered.state, 'BOOKED');
  assert.equal(desk.listAppointments('conv-cal-1').length, 1);
  assert.equal(
    desk.listEvents('conv-cal-1').filter((e) => e.event_type === 'appointment.booked').length,
    1,
  );
});

test('Google Calendar test adapter is disabled by default and refuses production ids', async (t) => {
  const previous = process.env.ALLOW_GOOGLE_TEST_CALENDAR;
  delete process.env.ALLOW_GOOGLE_TEST_CALENDAR;
  t.after(() => {
    if (previous === undefined) delete process.env.ALLOW_GOOGLE_TEST_CALENDAR;
    else process.env.ALLOW_GOOGLE_TEST_CALENDAR = previous;
  });

  const event = { summary: 'Synthetic appointment', start_at_utc: iso(T0), end_at_utc: iso(T0 + HOUR) };
  const disabled = createGoogleTestCalendarAdapter();
  assert.equal(disabled.enabled, false);
  await assert.rejects(() => disabled.writeEvent(event), GoogleCalendarAdapterDisabledError);

  const wrongId = createGoogleTestCalendarAdapter({
    enabled: true,
    calendarId: 'production-clinic',
    accessToken: 'synthetic-token',
  });
  assert.equal(wrongId.enabled, false);
  await assert.rejects(() => wrongId.writeEvent(event), GoogleCalendarAdapterDisabledError);

  const noEnvGate = createGoogleTestCalendarAdapter({
    enabled: true,
    calendarId: 'frontdesk-test-calendar',
    accessToken: 'synthetic-token',
  });
  assert.equal(noEnvGate.enabled, false);
  await assert.rejects(() => noEnvGate.writeEvent(event), GoogleCalendarAdapterDisabledError);

  process.env.ALLOW_GOOGLE_TEST_CALENDAR = '1';
  let calledUrl = '';
  const enabled = createGoogleTestCalendarAdapter({
    enabled: true,
    calendarId: 'frontdesk-test-calendar',
    accessToken: 'synthetic-token',
    fetchImpl: (async (url: string | URL | Request) => {
      calledUrl = String(url);
      return new Response(JSON.stringify({ id: 'synthetic-event' }), { status: 200 });
    }) as typeof fetch,
  });
  assert.equal(enabled.enabled, true);
  const result = await enabled.writeEvent(event);
  assert.equal(result.ok, true);
  assert.ok(calledUrl.includes('frontdesk-test-calendar'));
});

test('failed handoff notification is retained and retried', (t) => {
  let failNotify = true;
  const clock = { value: T0 };
  const desk = createFrontDesk({
    now: () => clock.value,
    notify: () => {
      if (failNotify) throw new Error('notification channel down');
    },
  });
  t.after(() => desk.close());

  const result = desk.handle(
    inbound({
      conversation_id: 'conv-handoff-fail',
      message_id: 'msg-handoff-fail-1',
      text: 'Can I speak to a human receptionist please?',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.state, 'HANDOFF_REQUIRED');
  assert.equal(desk.listHandoffs('conv-handoff-fail').length, 1);

  let notifications = desk.listHandoffNotifications('conv-handoff-fail');
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].status, 'failed');
  assert.equal(notifications[0].attempts, 1);

  failNotify = false;
  assert.equal(desk.retryHandoffNotifications(), 1);
  notifications = desk.listHandoffNotifications('conv-handoff-fail');
  assert.equal(notifications[0].status, 'sent');
  assert.equal(notifications[0].attempts, 2);
});

test('unknown service asks one clarifying question then hands off', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const first = desk.handle(
    inbound({
      conversation_id: 'conv-unknown-1',
      message_id: 'msg-unknown-1-1',
      text: 'Hello, I need some help please.',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(first.ok, true);
  assert.equal(first.state, 'COLLECTING');

  const second = desk.handle(
    inbound({
      conversation_id: 'conv-unknown-1',
      message_id: 'msg-unknown-1-2',
      text: 'I am not sure what I need.',
      expected_version: first.version,
      occurred_at: iso(clock.value + 1000),
    }),
  );
  assert.equal(second.ok, true);
  assert.equal(second.state, 'HANDOFF_REQUIRED');
  assert.equal(desk.listHandoffs('conv-unknown-1')[0].reason, 'UNKNOWN_AFTER_TWO_TURNS');

  const templates = desk.listOutbox('conv-unknown-1').map((m) => m.template_id);
  assert.deepEqual(templates, ['ASK_SERVICE', 'HANDOFF_ACK']);
});
