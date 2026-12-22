import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { allowed, contract, validateCommand } from '../src/contract.ts';
import type { ValidationErrorCode } from '../src/contract.ts';

const ROOT = join(import.meta.dirname, '..');
const VALID_DIR = join(ROOT, 'fixtures', 'valid');
const INVALID_DIR = join(ROOT, 'fixtures', 'invalid');

const CLINIC_SERVICES = ['BOTOX_FILLER', 'LASER_FACIAL', 'SKIN_CONSULT', 'UNKNOWN'];

const INTENTS = [
  'GREETING',
  'BOOK',
  'RESCHEDULE',
  'CANCEL',
  'ASK_SERVICE',
  'MEDICAL_QUESTION',
  'EMERGENCY',
  'HUMAN_REQUEST',
  'OPT_OUT',
  'OTHER',
];

const STATES = [
  'NEW',
  'ROUTING',
  'COLLECTING',
  'SLOT_OFFERED',
  'BOOKING_PENDING',
  'BOOKED',
  'REMINDER_SCHEDULED',
  'RESCHEDULE_PENDING',
  'CANCELLED',
  'COMPLETED',
  'NO_SHOW_RECOVERY',
  'HANDOFF_REQUIRED',
  'OPTED_OUT',
  'CLOSED',
  'ERROR',
];

const EVENTS = [
  'inbound_message',
  'missed_call',
  'service_routed',
  'slot_offered',
  'slot_selected',
  'booking_requested',
  'booking_confirmed',
  'reschedule_requested',
  'cancel_requested',
  'reminder_scheduled',
  'reminder_due',
  'appointment_completed',
  'no_show_marked',
  'recovery_offered',
  'handoff_triggered',
  'opt_out',
  'replayed_message',
];

const TEMPLATES = [
  'ACK',
  'ASK_SERVICE',
  'OFFER_SLOTS',
  'BOOKING_CONFIRMED',
  'RESCHEDULE_CONFIRMED',
  'CANCEL_CONFIRMED',
  'REMINDER_24H',
  'REMINDER_2H',
  'NO_SHOW_RECOVERY',
  'HANDOFF_ACK',
  'OPT_OUT_ACK',
  'MISSED_CALL_TEXTBACK',
];

const INVARIANTS = [
  'handoff state stops automated booking and advice',
  'no template can contain medical advice',
  'one active appointment per booking token/request',
  'slot uniqueness enforced in transaction',
  'cancelled appointment suppresses reminders',
  'missed_call call_id deduped',
  'duplicate message_id returns original result',
  'out-of-order message cannot overwrite newer state version',
  'all outbound messages are test mode in v1',
];

// States where automation must be fully stopped. No event may leave them.
const TERMINAL_STATES = ['CANCELLED', 'COMPLETED', 'CLOSED', 'OPTED_OUT', 'ERROR'];

const VALID_FIXTURE_KINDS: Record<string, string> = {
  'book.json': 'book',
  'cancel.json': 'cancel',
  'complete.json': 'complete',
  'inbound-chat.json': 'inbound',
  'inbound-whatsapp.json': 'inbound',
  'missed-call-clinic.json': 'missed_call',
  'missed-call-home.json': 'missed_call',
  'no-show.json': 'no_show',
  'reschedule.json': 'reschedule',
  'tick.json': 'tick',
};

const INVALID_FIXTURES: Record<string, ValidationErrorCode> = {
  'book-missing-slot.json': 'missing_field',
  'cancel-with-slot.json': 'unknown_field',
  'channel-invalid.json': 'invalid_channel',
  'date-format.json': 'invalid_timestamp',
  'date-impossible.json': 'invalid_timestamp',
  'date-no-ms.json': 'invalid_timestamp',
  'date-offset.json': 'invalid_timestamp',
  'field-extra.json': 'unknown_field',
  'field-hidden.json': 'unknown_field',
  'field-missing.json': 'missing_field',
  'id-reserved.json': 'invalid_identifier',
  'id-unsafe.json': 'invalid_identifier',
  'kind-unknown.json': 'invalid_kind',
  'locale-invalid.json': 'invalid_locale',
  'phone-invalid.json': 'invalid_phone',
  'service-invalid.json': 'invalid_service_hint',
  'shape-array.json': 'invalid_shape',
  'shape-null.json': 'invalid_shape',
  'test-mode-false.json': 'invalid_test_mode',
  'test-mode-string.json': 'invalid_test_mode',
  'text-empty.json': 'invalid_text',
  'version-float.json': 'invalid_version',
  'version-negative.json': 'invalid_version',
};

function fixtureFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort();
}

function readFixture(dir: string, name: string): unknown {
  return JSON.parse(readFileSync(join(dir, name), 'utf8'));
}

test('contract metadata matches the canonical front-desk contract', () => {
  assert.equal(contract.contract, 'front-desk.conversation');
  assert.equal(contract.version, '1.0');
  assert.deepEqual(contract.services, CLINIC_SERVICES);
  assert.deepEqual(contract.intents, INTENTS);
  assert.deepEqual(contract.states, STATES);
  assert.deepEqual(contract.events, EVENTS);
  assert.deepEqual(contract.templates, TEMPLATES);
  assert.deepEqual(contract.invariants, INVARIANTS);
  for (const list of [contract.services, contract.intents, contract.states, contract.events, contract.templates]) {
    assert.ok(list.length > 0);
    assert.equal(new Set(list).size, list.length);
  }
});

test('guardrails encode handoff, clarification and test-mode rules', () => {
  assert.deepEqual(contract.guardrails.forbidden_terms, [
    'diagnosis',
    'prescription',
    'dosage',
    'medical advice',
  ]);
  assert.deepEqual(contract.guardrails.handoff_triggers, [
    'MEDICAL_QUESTION',
    'EMERGENCY',
    'HUMAN_REQUEST',
    'UNKNOWN_AFTER_TWO_TURNS',
  ]);
  assert.equal(contract.guardrails.max_clarifying_turns, 2);
  assert.equal(contract.guardrails.test_mode_only, true);
  assert.ok(contract.invariants.includes('handoff state stops automated booking and advice'));
  assert.ok(contract.invariants.includes('cancelled appointment suppresses reminders'));
  assert.ok(contract.invariants.includes('missed_call call_id deduped'));
  assert.ok(contract.invariants.includes('all outbound messages are test mode in v1'));
});

test('transitions are explicit, unique triples over known states and events', () => {
  assert.ok(contract.transitions.length > 0);
  const seen = new Set<string>();
  for (const transition of contract.transitions) {
    assert.deepEqual(Object.keys(transition).sort(), ['event', 'from', 'to']);
    assert.ok(contract.states.includes(transition.from), transition.from);
    assert.ok(contract.states.includes(transition.to), transition.to);
    assert.ok(contract.events.includes(transition.event), transition.event);
    for (const part of [transition.from, transition.event, transition.to]) {
      assert.notEqual(part, '*');
    }
    const key = `${transition.from}|${transition.event}|${transition.to}`;
    assert.equal(seen.has(key), false, `duplicate transition ${key}`);
    seen.add(key);
  }
  for (const event of contract.events) {
    assert.ok(
      contract.transitions.some((transition) => transition.event === event),
      `event not covered by any transition: ${event}`,
    );
  }
  const destinations = (event: string) =>
    new Set(
      contract.transitions
        .filter((transition) => transition.event === event)
        .map((transition) => transition.to),
    );
  assert.ok(destinations('inbound_message').size > 1);
  assert.ok(destinations('slot_selected').size > 1);
});

test('terminal states never reopen, not even on a clock tick', () => {
  for (const state of TERMINAL_STATES) {
    assert.ok(contract.states.includes(state), state);
    assert.equal(
      contract.transitions.filter((transition) => transition.from === state).length,
      0,
      `${state} has outgoing transitions`,
    );
    for (const event of contract.events) {
      for (const to of contract.states) {
        assert.equal(allowed(state, event, to), false, `${state} ${event} ${to}`);
      }
    }
  }
});

test('booking is externally observable and completion works from BOOKED and REMINDER_SCHEDULED', () => {
  assert.equal(allowed('SLOT_OFFERED', 'slot_selected', 'BOOKING_PENDING'), true);
  assert.equal(allowed('BOOKING_PENDING', 'booking_confirmed', 'BOOKED'), true);
  assert.equal(allowed('BOOKED', 'reminder_scheduled', 'REMINDER_SCHEDULED'), true);
  assert.equal(allowed('BOOKED', 'appointment_completed', 'COMPLETED'), true);
  assert.equal(allowed('REMINDER_SCHEDULED', 'appointment_completed', 'COMPLETED'), true);
  assert.equal(allowed('BOOKED', 'no_show_marked', 'NO_SHOW_RECOVERY'), true);
  assert.equal(allowed('REMINDER_SCHEDULED', 'no_show_marked', 'NO_SHOW_RECOVERY'), true);
  assert.equal(allowed('NO_SHOW_RECOVERY', 'recovery_offered', 'SLOT_OFFERED'), true);
  // Completion is the appointment.completed event used by downstream consumers.
  assert.ok(contract.events.includes('appointment_completed'));
});

test('only one reschedule is pending at a time', () => {
  assert.equal(allowed('BOOKED', 'reschedule_requested', 'RESCHEDULE_PENDING'), true);
  assert.equal(allowed('REMINDER_SCHEDULED', 'reschedule_requested', 'RESCHEDULE_PENDING'), true);
  assert.equal(
    contract.transitions.some(
      (transition) =>
        transition.from === 'RESCHEDULE_PENDING' && transition.event === 'reschedule_requested',
    ),
    false,
  );
  assert.equal(allowed('RESCHEDULE_PENDING', 'booking_confirmed', 'BOOKED'), true);
});

test('handoff and opt-out stop automated booking, and opt-out is allowed on handoff', () => {
  assert.equal(allowed('ROUTING', 'handoff_triggered', 'HANDOFF_REQUIRED'), true);
  assert.equal(allowed('HANDOFF_REQUIRED', 'opt_out', 'OPTED_OUT'), true);
  for (const from of ['HANDOFF_REQUIRED', 'OPTED_OUT']) {
    for (const event of ['slot_selected', 'booking_requested', 'booking_confirmed']) {
      for (const to of contract.states) {
        assert.equal(allowed(from, event, to), false, `${from} ${event} ${to}`);
      }
    }
  }
});

test('contract records two clarification turns and the unknown handoff trigger', () => {
  assert.equal(contract.guardrails.max_clarifying_turns, 2);
  assert.ok(contract.guardrails.handoff_triggers.includes('UNKNOWN_AFTER_TWO_TURNS'));
  assert.equal(allowed('ROUTING', 'inbound_message', 'ROUTING'), true);
  assert.equal(allowed('ROUTING', 'handoff_triggered', 'HANDOFF_REQUIRED'), true);
});

test('service catalog defaults to the clinic set and accepts the v1 home service hints', () => {
  assert.deepEqual(contract.services, CLINIC_SERVICES);
  assert.equal(contract.services.includes('PLUMBING'), false);
  assert.equal(contract.services.includes('HVAC'), false);
  const base = {
    kind: 'missed_call',
    call_id: 'call-demo-010',
    from: '+447700900110',
    occurred_at: '2026-12-22T10:00:00.000Z',
    test_mode: true,
  };
  assert.equal(validateCommand({ ...base, service_hint: 'PLUMBING' }).ok, true);
  assert.equal(validateCommand({ ...base, service_hint: 'HVAC' }).ok, true);
  assert.equal(validateCommand({ ...base, service_hint: 'DENTISTRY' }).ok, false);
  // A configured service hint cannot override a guard.
  assert.equal(allowed('HANDOFF_REQUIRED', 'booking_confirmed', 'BOOKED'), false);
  assert.equal(allowed('OPTED_OUT', 'booking_confirmed', 'BOOKED'), false);
});

test('every valid fixture is accepted with its declared kind', () => {
  const files = fixtureFiles(VALID_DIR);
  assert.ok(files.length >= 5);
  assert.deepEqual(files, Object.keys(VALID_FIXTURE_KINDS).sort());
  for (const file of files) {
    const result = validateCommand(readFixture(VALID_DIR, file));
    assert.equal(result.ok, true, file);
    if (result.ok) {
      assert.equal(result.value.kind, VALID_FIXTURE_KINDS[file], file);
      assert.equal(result.value.test_mode, true, file);
      assert.equal(Object.hasOwn(result, 'code'), false, file);
    }
  }
  assert.deepEqual(
    new Set(Object.values(VALID_FIXTURE_KINDS)),
    new Set(['missed_call', 'inbound', 'book', 'reschedule', 'cancel', 'complete', 'no_show', 'tick']),
  );
});

test('every invalid fixture fails for the manifest reason', () => {
  const files = fixtureFiles(INVALID_DIR);
  assert.ok(files.length >= 12);
  assert.deepEqual(files, Object.keys(INVALID_FIXTURES).sort());
  for (const file of files) {
    const result = validateCommand(readFixture(INVALID_DIR, file));
    assert.equal(result.ok, false, file);
    if (!result.ok) {
      assert.equal(result.code, INVALID_FIXTURES[file], file);
      assert.equal(Object.hasOwn(result, 'value'), false, file);
    }
  }
});

test('validateCommand rejects non-plain input and hidden fields', () => {
  assert.deepEqual(validateCommand(null), { ok: false, code: 'invalid_shape' });
  assert.deepEqual(validateCommand([]), { ok: false, code: 'invalid_shape' });
  assert.deepEqual(validateCommand('tick'), { ok: false, code: 'invalid_shape' });
  assert.deepEqual(validateCommand(new Date()), { ok: false, code: 'invalid_shape' });
  assert.deepEqual(validateCommand(Object.create({ kind: 'tick' })), {
    ok: false,
    code: 'invalid_shape',
  });

  const base = {
    kind: 'tick',
    request_id: 'req-demo-001',
    occurred_at: '2026-12-22T10:00:00.000Z',
    test_mode: true,
  };
  assert.deepEqual(validateCommand({ ...base, extra: undefined }), {
    ok: false,
    code: 'unknown_field',
  });
  assert.deepEqual(validateCommand({ ...base, [Symbol('hidden')]: true }), {
    ok: false,
    code: 'unknown_field',
  });
  const hiddenProto = JSON.parse(
    '{"kind":"tick","request_id":"req-demo-001","occurred_at":"2026-12-22T10:00:00.000Z","test_mode":true,"__proto__":{"polluted":true}}',
  );
  assert.deepEqual(validateCommand(hiddenProto), { ok: false, code: 'unknown_field' });
});

test('validateCommand accepts only strict canonical UTC timestamps', () => {
  const base = { kind: 'tick', request_id: 'req-demo-001', test_mode: true };
  for (const occurred_at of ['2026-12-22T10:00:00.000Z', '2024-02-29T23:59:59.999Z']) {
    assert.equal(validateCommand({ ...base, occurred_at }).ok, true, occurred_at);
  }
  for (const occurred_at of [
    '2026-12-22T10:00:00Z',
    '2026-12-22T10:00:00.000+00:00',
    '2026-02-30T10:00:00.000Z',
    '2026-12-22T24:00:00.000Z',
    '2026-12-22 10:00:00.000Z',
    1766400000000,
  ]) {
    assert.deepEqual(
      validateCommand({ ...base, occurred_at }),
      { ok: false, code: 'invalid_timestamp' },
      String(occurred_at),
    );
  }
});

test('validateCommand requires test_mode to be the boolean true', () => {
  const base = {
    kind: 'tick',
    request_id: 'req-demo-001',
    occurred_at: '2026-12-22T10:00:00.000Z',
  };
  assert.equal(validateCommand({ ...base, test_mode: true }).ok, true);
  for (const test_mode of [false, 'true', 1, null, undefined]) {
    assert.deepEqual(
      validateCommand({ ...base, test_mode }),
      { ok: false, code: 'invalid_test_mode' },
      String(test_mode),
    );
  }
  assert.deepEqual(validateCommand(base), { ok: false, code: 'missing_field' });
});

test('validateCommand bounds expected_version to non-negative safe integers', () => {
  const base = {
    kind: 'book',
    request_id: 'req-demo-001',
    conversation_id: 'conv-demo-001',
    slot_id: 'slot-demo-001',
    occurred_at: '2026-12-22T10:00:00.000Z',
    test_mode: true,
  };
  assert.equal(validateCommand({ ...base, expected_version: 0 }).ok, true);
  assert.equal(validateCommand({ ...base, expected_version: Number.MAX_SAFE_INTEGER }).ok, true);
  for (const expected_version of [
    -1,
    1.5,
    '1',
    null,
    Number.MAX_SAFE_INTEGER + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    assert.deepEqual(
      validateCommand({ ...base, expected_version }),
      { ok: false, code: 'invalid_version' },
      String(expected_version),
    );
  }
});

test('validateCommand rejects unsafe identifiers', () => {
  const base = { kind: 'tick', occurred_at: '2026-12-22T10:00:00.000Z', test_mode: true };
  for (const request_id of ['req-demo-001', 'A', 'x'.repeat(128)]) {
    assert.equal(validateCommand({ ...base, request_id }).ok, true, request_id);
  }
  for (const request_id of [
    '',
    ' leading',
    'trailing ',
    'a/b',
    'a..b',
    '__proto__',
    'constructor',
    'x'.repeat(129),
    'a\nb',
  ]) {
    assert.deepEqual(
      validateCommand({ ...base, request_id }),
      { ok: false, code: 'invalid_identifier' },
      JSON.stringify(request_id),
    );
  }
  assert.deepEqual(validateCommand({ ...base, request_id: 42 }), {
    ok: false,
    code: 'invalid_identifier',
  });
});

test('validateCommand accepts only fictional UK phone numbers', () => {
  const base = {
    kind: 'missed_call',
    call_id: 'call-demo-001',
    service_hint: 'SKIN_CONSULT',
    occurred_at: '2026-12-22T10:00:00.000Z',
    test_mode: true,
  };
  for (const from of ['+447700900100', '+447700900101', '+447700900199']) {
    assert.equal(validateCommand({ ...base, from }).ok, true, from);
  }
  for (const from of [
    '+447700900099',
    '+447700900200',
    '07700900101',
    '+441234567890',
    '+44770090010',
  ]) {
    assert.deepEqual(
      validateCommand({ ...base, from }),
      { ok: false, code: 'invalid_phone' },
      from,
    );
  }
});

test('validateCommand checks inbound channel, locale and text', () => {
  const base = {
    kind: 'inbound',
    message_id: 'msg-demo-001',
    conversation_id: 'conv-demo-001',
    from: '+447700900101',
    text: 'Hello',
    locale: 'en-GB',
    occurred_at: '2026-12-22T10:00:00.000Z',
    expected_version: 0,
    test_mode: true,
  };
  for (const channel of ['chat', 'sms', 'whatsapp']) {
    assert.equal(validateCommand({ ...base, channel }).ok, true, channel);
  }
  assert.deepEqual(validateCommand({ ...base, channel: 'email' }), {
    ok: false,
    code: 'invalid_channel',
  });
  assert.deepEqual(validateCommand({ ...base, channel: 'sms', locale: 'en-US' }), {
    ok: false,
    code: 'invalid_locale',
  });
  for (const text of ['', '   ', 'bad\u0000text', 'x'.repeat(4001)]) {
    assert.deepEqual(
      validateCommand({ ...base, channel: 'sms', text }),
      { ok: false, code: 'invalid_text' },
      JSON.stringify(text.slice(0, 20)),
    );
  }
  assert.equal(
    validateCommand({ ...base, channel: 'sms', text: 'line one\nline two\tok' }).ok,
    true,
  );
});

test('allowed returns false for unknown or malformed triples', () => {
  assert.equal(allowed('NEW', 'inbound_message', 'ROUTING'), true);
  assert.equal(allowed('NEW', 'inbound_message', 'BOOKED'), false);
  assert.equal(allowed('NEW', 'opt_out', 'OPTED_OUT'), false);
  assert.equal(allowed('NOPE', 'inbound_message', 'ROUTING'), false);
  assert.equal(allowed('NEW', 'NOPE', 'ROUTING'), false);
  assert.equal(allowed('NEW', 'inbound_message', 'NOPE'), false);
  assert.equal(allowed(undefined as unknown as string, 'inbound_message', 'ROUTING'), false);
});
