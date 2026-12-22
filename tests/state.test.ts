import test from 'node:test';
import assert from 'node:assert/strict';
import { openDesk, iso, inbound, PHONE_A } from './helpers/frontdesk.ts';

test('duplicate message_id returns the original result and sends no second reply', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const cmd = inbound({
    conversation_id: 'conv-state-dup',
    message_id: 'msg-state-dup-1',
    text: 'Hello, I have a question about your services.',
    expected_version: 0,
    occurred_at: iso(clock.value),
  });
  const first = desk.handle(cmd);
  assert.equal(first.ok, true);
  assert.equal(first.version, 1);

  const outboxAfterFirst = desk.listOutbox('conv-state-dup').length;
  const second = desk.handle({ ...cmd });
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(second.state, first.state);
  assert.equal(second.version, first.version);
  assert.equal(desk.listOutbox('conv-state-dup').length, outboxAfterFirst);
});

test('out-of-order message cannot overwrite a newer state version', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const r1 = desk.handle(
    inbound({
      conversation_id: 'conv-state-order',
      message_id: 'msg-state-order-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.version, 1);

  const r2 = desk.handle(
    inbound({
      conversation_id: 'conv-state-order',
      message_id: 'msg-state-order-2',
      text: 'Botox filler please.',
      expected_version: r1.version,
      occurred_at: iso(clock.value + 1000),
    }),
  );
  assert.equal(r2.ok, true);
  assert.equal(r2.version, 2);

  const snapshot = desk.getConversation('conv-state-order');
  assert.ok(snapshot);
  const stateBefore = snapshot.state;
  const versionBefore = snapshot.version;
  const outboxBefore = desk.listOutbox('conv-state-order').length;
  const auditBefore = desk.listAudit('conv-state-order').length;

  const stale = desk.handle(
    inbound({
      conversation_id: 'conv-state-order',
      message_id: 'msg-state-order-stale',
      text: 'Actually I want a laser facial.',
      expected_version: 1,
      occurred_at: iso(clock.value + 2000),
    }),
  );
  assert.equal(stale.ok, false);
  assert.equal(stale.duplicate, false);

  const after = desk.getConversation('conv-state-order');
  assert.ok(after);
  assert.equal(after.state, stateBefore);
  assert.equal(after.version, versionBefore);
  assert.equal(desk.listOutbox('conv-state-order').length, outboxBefore);
  assert.ok(desk.listAudit('conv-state-order').length > auditBefore);
});

test('duplicate missed call creates no second text-back', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const call = {
    kind: 'missed_call' as const,
    call_id: 'call-state-1',
    from: PHONE_A,
    service_hint: 'BOTOX_FILLER',
    occurred_at: iso(clock.value),
    test_mode: true as const,
  };
  const first = desk.handle(call);
  assert.equal(first.ok, true);
  assert.ok(first.conversation_id.length > 0);

  const textbacks = () =>
    desk.listOutbox(first.conversation_id).filter((m) => m.template_id === 'MISSED_CALL_TEXTBACK');
  assert.equal(textbacks().length, 1);
  assert.equal(textbacks()[0].mode, 'test');
  assert.ok(textbacks()[0].body.length > 0);

  const second = desk.handle({ ...call, occurred_at: iso(clock.value + 1000) });
  assert.equal(second.duplicate, true);
  assert.equal(textbacks().length, 1);
});

test('opt-out stops further automated messages', (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());

  const r = desk.handle(
    inbound({
      conversation_id: 'conv-state-optout',
      message_id: 'msg-state-optout-1',
      text: 'Please stop messaging me and opt me out.',
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  assert.equal(r.state, 'OPTED_OUT');
  assert.equal(r.ok, true);

  const outbox = desk.listOutbox('conv-state-optout');
  assert.equal(outbox.filter((m) => m.template_id === 'OPT_OUT_ACK').length, 1);
  const countAfterOptOut = outbox.length;

  const again = desk.handle(
    inbound({
      conversation_id: 'conv-state-optout',
      message_id: 'msg-state-optout-2',
      text: 'Hello again, can I book?',
      expected_version: r.version,
      occurred_at: iso(clock.value + 1000),
    }),
  );
  assert.equal(again.ok, false);
  assert.equal(again.state, 'OPTED_OUT');
  assert.equal(desk.listOutbox('conv-state-optout').length, countAfterOptOut);
});
