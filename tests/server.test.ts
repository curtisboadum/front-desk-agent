import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrontDeskServer } from '../src/server.ts';
import { iso, inbound, T0 } from './helpers/frontdesk.ts';

test('local HTTP server exposes webhooks, demo page, state and dead letters in test mode', async (t) => {
  const app = createFrontDeskServer({ seedDemo: true, now: () => T0 });
  const { url } = await app.listen(0);
  t.after(() => app.close());

  const health = await fetch(`${url}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', mode: 'test', service: 'front-desk-agent' });

  const demo = await fetch(`${url}/demo/`);
  assert.equal(demo.status, 200);
  const html = await demo.text();
  assert.ok(html.includes('TEST MODE'));
  assert.ok(html.includes('Front Desk Agent'));
  const script = await fetch(`${url}/demo/chat.js`);
  assert.equal(script.status, 200);
  assert.ok((await script.text()).includes('sendInbound'));

  const root = await fetch(`${url}/`, { redirect: 'manual' });
  assert.equal(root.status, 302);

  const traversal = await fetch(`${url}/demo/..%2F..%2Fpackage.json`);
  assert.equal(traversal.status, 404);

  const slotsResponse = await fetch(`${url}/api/slots`);
  const slots = (await slotsResponse.json()) as { slots: Array<{ slot_id: string; available: boolean }> };
  assert.ok(slots.slots.some((s) => s.slot_id === 'slot-botox-1' && s.available));

  const inboundResponse = await fetch(`${url}/webhook/inbound`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(
      inbound({
        conversation_id: 'conv-web-1',
        message_id: 'msg-web-1-1',
        text: "Hi, I'd like to book a botox filler appointment.",
        expected_version: 0,
        occurred_at: iso(T0),
      }),
    ),
  });
  assert.equal(inboundResponse.status, 200);
  const first = (await inboundResponse.json()) as any;
  assert.equal(first.ok, true);
  assert.equal(first.state, 'SLOT_OFFERED');

  const stateResponse = await fetch(`${url}/api/state?conversation_id=conv-web-1`);
  const state = (await stateResponse.json()) as any;
  assert.equal(state.conversation.state, 'SLOT_OFFERED');
  assert.equal(state.outbox[0].template_id, 'OFFER_SLOTS');
  assert.equal(state.outbox[0].mode, 'test');

  const missedResponse = await fetch(`${url}/webhook/missed-call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      call_id: 'call-web-1',
      from: '+447700900101',
      service_hint: 'SKIN_CONSULT',
      occurred_at: iso(T0),
      test_mode: true,
    }),
  });
  const missed = (await missedResponse.json()) as any;
  assert.equal(missed.ok, true);
  assert.equal(missed.state, 'COLLECTING');
  assert.ok(missed.conversation_id.startsWith('conv-call-'));

  const bookResponse = await fetch(`${url}/api/command`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      kind: 'book',
      request_id: 'req-web-1',
      conversation_id: 'conv-web-1',
      slot_id: 'slot-botox-1',
      expected_version: first.version,
      occurred_at: iso(T0),
      test_mode: true,
    }),
  });
  const booked = (await bookResponse.json()) as any;
  assert.equal(booked.ok, true);
  assert.equal(booked.state, 'BOOKED');

  const invalidResponse = await fetch(`${url}/webhook/inbound`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'inbound', message_id: 'x' }),
  });
  assert.equal(invalidResponse.status, 400);

  const deadLetterResponse = await fetch(`${url}/api/dead-letter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'test-suite', message: 'synthetic workflow error', payload: { n: 1 } }),
  });
  assert.equal(deadLetterResponse.status, 201);
  const deadLetters = (await (await fetch(`${url}/api/dead-letters`)).json()) as any;
  assert.equal(deadLetters.deadLetters.length, 1);

  const notify = (await (await fetch(`${url}/api/handoffs/notify`, { method: 'POST' })).json()) as any;
  assert.equal(notify.ok, true);

  const missing = await fetch(`${url}/no-such-route`);
  assert.equal(missing.status, 404);
});
