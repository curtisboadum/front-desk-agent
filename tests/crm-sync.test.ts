import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createCrmSync,
  signCrmBody,
  verifyCrmSignature,
} from '../src/adapters/crm_sync.ts';
import type { CrmEventPayload } from '../src/adapters/crm_sync.ts';
import { openDesk, iso, slot, inbound, book, HOUR, T0 } from './helpers/frontdesk.ts';

const SIGNING_KEY = 'synthetic-signing-key-0001';

function sampleEvent(): CrmEventPayload {
  return {
    event_id: 'appointment.booked:ap-1',
    event_type: 'appointment.booked',
    conversation_id: 'conv-crm-1',
    appointment_id: 'ap-1',
    payload: { slot_id: 'slot-crm-1' },
    created_at: iso(T0),
  };
}

test('CRM signatures verify the exact body and reject tampering', () => {
  const event = sampleEvent();
  const body = JSON.stringify(event);
  const signature = signCrmBody(SIGNING_KEY, body);
  assert.equal(verifyCrmSignature(SIGNING_KEY, body, signature), true);
  assert.equal(verifyCrmSignature(SIGNING_KEY, body, `sha256=${signature}`), true);
  assert.equal(verifyCrmSignature(SIGNING_KEY, `${body} `, signature), false);
  assert.equal(verifyCrmSignature('another-synthetic-key', body, signature), false);
});

test('CRM sync is dry-run by default and never calls the network', async () => {
  let networkCalls = 0;
  const sync = createCrmSync({
    signingKey: SIGNING_KEY,
    fetchImpl: (async () => {
      networkCalls += 1;
      throw new Error('network must not be called in dry run');
    }) as typeof fetch,
  });
  const event = sampleEvent();
  const request = sync.prepare(event);
  assert.equal(request.method, 'POST');
  assert.equal(verifyCrmSignature(SIGNING_KEY, request.body, request.headers['x-frontdesk-signature']), true);

  const result = await sync.send([event]);
  assert.deepEqual(result, { dry_run: true, prepared: 1, delivered: 0 });
  assert.equal(networkCalls, 0);
});

test('CRM sync sends signed events only to an explicit loopback endpoint', async (t) => {
  const received: Array<{ body: string; signature: string; eventId: string }> = [];
  const server = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => (body += chunk));
    req.on('end', () => {
      received.push({
        body,
        signature: String(req.headers['x-frontdesk-signature'] ?? ''),
        eventId: String(req.headers['x-frontdesk-event-id'] ?? ''),
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const port = (server.address() as AddressInfo).port;

  const event = sampleEvent();
  const sync = createCrmSync({
    signingKey: SIGNING_KEY,
    endpoint: `http://127.0.0.1:${port}/front-desk/events`,
    allowSend: true,
  });
  const result = await sync.send([event]);
  assert.deepEqual(result, { dry_run: false, prepared: 1, delivered: 1 });
  assert.equal(received.length, 1);
  assert.equal(received[0].eventId, event.event_id);
  assert.equal(verifyCrmSignature(SIGNING_KEY, received[0].body, received[0].signature), true);
  assert.deepEqual(JSON.parse(received[0].body), event);

  const remote = createCrmSync({
    signingKey: SIGNING_KEY,
    endpoint: 'https://example.com/front-desk/events',
    allowSend: true,
  });
  await assert.rejects(() => remote.send([event]), /loopback/);
});

test('booking and completion emit downstream events that CRM sync can prepare', async (t) => {
  const { desk, clock } = openDesk();
  t.after(() => desk.close());
  desk.addSlot(slot('slot-crm-1', 'BOTOX_FILLER', T0 + 48 * HOUR));

  const started = desk.handle(
    inbound({
      conversation_id: 'conv-crm-1',
      message_id: 'msg-crm-1-1',
      text: "Hi, I'd like to book a botox filler appointment.",
      expected_version: 0,
      occurred_at: iso(clock.value),
    }),
  );
  const booked = desk.handle(
    book({
      request_id: 'req-crm-1',
      conversation_id: 'conv-crm-1',
      slot_id: 'slot-crm-1',
      expected_version: started.version,
      occurred_at: iso(clock.value),
    }),
  );
  const completed = desk.handle({
    kind: 'complete',
    request_id: 'req-crm-2',
    conversation_id: 'conv-crm-1',
    expected_version: booked.version,
    occurred_at: iso(clock.value + 1000),
    test_mode: true,
  });
  assert.equal(completed.state, 'COMPLETED');

  const events = desk.listEvents('conv-crm-1');
  assert.deepEqual(
    events.map((e) => e.event_type),
    ['appointment.booked', 'appointment.completed'],
  );
  const sync = createCrmSync({ signingKey: SIGNING_KEY });
  const result = await sync.send(events);
  assert.deepEqual(result, { dry_run: true, prepared: 2, delivered: 0 });
});
