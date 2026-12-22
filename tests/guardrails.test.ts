import test from 'node:test';
import assert from 'node:assert/strict';
import { contract } from '../src/contract.ts';
import { openDesk, iso, slot, inbound, book, HOUR, T0 } from './helpers/frontdesk.ts';

test('medical question triggers HANDOFF_REQUIRED with no advice and no booking', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  desk.addSlot(slot('slot-guard-1', 'BOTOX_FILLER', T0 + 48 * HOUR));

  const res = desk.handle(
    inbound({
      conversation_id: 'conv-guard-med',
      message_id: 'msg-guard-med-1',
      text: 'I have a medical question. Can you give me a diagnosis and the right dosage for a prescription?',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(res.state, 'HANDOFF_REQUIRED');
  assert.equal(res.ok, true);

  const handoffs = desk.listHandoffs('conv-guard-med');
  assert.equal(handoffs.length, 1);
  assert.equal(handoffs[0].reason, 'MEDICAL_QUESTION');

  const outbox = desk.listOutbox('conv-guard-med');
  assert.ok(outbox.some((m) => m.template_id === 'HANDOFF_ACK'));
  for (const m of outbox) {
    assert.equal(contract.templates.includes(m.template_id), true);
    assert.equal(m.mode, 'test');
    for (const term of contract.guardrails.forbidden_terms) {
      assert.equal(m.body.toLowerCase().includes(term.toLowerCase()), false);
    }
  }
  assert.equal(outbox.some((m) => m.template_id === 'BOOKING_CONFIRMED'), false);
  assert.equal(desk.listAppointments('conv-guard-med').length, 0);

  const blocked = desk.handle(
    book({
      request_id: 'req-guard-med-book',
      conversation_id: 'conv-guard-med',
      slot_id: 'slot-guard-1',
      expected_version: res.version,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.state, 'HANDOFF_REQUIRED');
  assert.equal(desk.listAppointments('conv-guard-med').length, 0);
});

test('emergency message triggers HANDOFF_REQUIRED', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const res = desk.handle(
    inbound({
      conversation_id: 'conv-guard-emergency',
      message_id: 'msg-guard-emergency-1',
      text: 'This is a medical emergency, I am having trouble breathing.',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(res.state, 'HANDOFF_REQUIRED');
  assert.equal(res.ok, true);

  const handoffs = desk.listHandoffs('conv-guard-emergency');
  assert.equal(handoffs.length, 1);
  assert.equal(handoffs[0].reason, 'EMERGENCY');

  const outbox = desk.listOutbox('conv-guard-emergency');
  assert.equal(outbox.some((m) => m.template_id === 'BOOKING_CONFIRMED'), false);
  assert.equal(desk.listAppointments('conv-guard-emergency').length, 0);
});

test('explicit human request triggers HANDOFF_REQUIRED', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const res = desk.handle(
    inbound({
      conversation_id: 'conv-guard-human',
      message_id: 'msg-guard-human-1',
      text: 'Can I speak to a human receptionist please?',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(res.state, 'HANDOFF_REQUIRED');
  assert.equal(res.ok, true);

  const handoffs = desk.listHandoffs('conv-guard-human');
  assert.equal(handoffs.length, 1);
  assert.equal(handoffs[0].reason, 'HUMAN_REQUEST');
  assert.equal(desk.listAppointments('conv-guard-human').length, 0);
});
