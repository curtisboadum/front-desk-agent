import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Transition {
  from: string;
  event: string;
  to: string;
}

export interface Guardrails {
  forbidden_terms: string[];
  handoff_triggers: string[];
  max_clarifying_turns: number;
  test_mode_only: boolean;
}

export interface Contract {
  contract: string;
  version: string;
  services: string[];
  intents: string[];
  states: string[];
  events: string[];
  transitions: Transition[];
  templates: string[];
  guardrails: Guardrails;
  invariants: string[];
}

const CONTRACT_PATH = join(import.meta.dirname, '..', '01_contract', 'conversation.state.json');

export const contract: Contract = JSON.parse(readFileSync(CONTRACT_PATH, 'utf8')) as Contract;

export function allowed(from: string, event: string, to: string): boolean {
  if (typeof from !== 'string' || typeof event !== 'string' || typeof to !== 'string') {
    return false;
  }
  return contract.transitions.some(
    (transition) =>
      transition.from === from && transition.event === event && transition.to === to,
  );
}

export type CommandKind =
  | 'missed_call'
  | 'inbound'
  | 'book'
  | 'reschedule'
  | 'cancel'
  | 'complete'
  | 'no_show'
  | 'tick';

export type InboundChannel = 'chat' | 'sms' | 'whatsapp';

interface CommandEnvelope {
  occurred_at: string;
  test_mode: true;
}

export interface MissedCallCommand extends CommandEnvelope {
  kind: 'missed_call';
  call_id: string;
  from: string;
  service_hint: string;
}

export interface InboundCommand extends CommandEnvelope {
  kind: 'inbound';
  message_id: string;
  conversation_id: string;
  from: string;
  channel: InboundChannel;
  text: string;
  locale: 'en-GB';
  expected_version: number;
}

export interface BookCommand extends CommandEnvelope {
  kind: 'book';
  request_id: string;
  conversation_id: string;
  expected_version: number;
  slot_id: string;
}

export interface RescheduleCommand extends CommandEnvelope {
  kind: 'reschedule';
  request_id: string;
  conversation_id: string;
  expected_version: number;
  slot_id: string;
}

export interface CancelCommand extends CommandEnvelope {
  kind: 'cancel';
  request_id: string;
  conversation_id: string;
  expected_version: number;
}

export interface CompleteCommand extends CommandEnvelope {
  kind: 'complete';
  request_id: string;
  conversation_id: string;
  expected_version: number;
}

export interface NoShowCommand extends CommandEnvelope {
  kind: 'no_show';
  request_id: string;
  conversation_id: string;
  expected_version: number;
}

export interface TickCommand extends CommandEnvelope {
  kind: 'tick';
  request_id: string;
}

export type FrontDeskCommand =
  | MissedCallCommand
  | InboundCommand
  | BookCommand
  | RescheduleCommand
  | CancelCommand
  | CompleteCommand
  | NoShowCommand
  | TickCommand;

export type ValidationErrorCode =
  | 'invalid_shape'
  | 'unknown_field'
  | 'missing_field'
  | 'invalid_kind'
  | 'invalid_type'
  | 'invalid_identifier'
  | 'invalid_phone'
  | 'invalid_channel'
  | 'invalid_locale'
  | 'invalid_text'
  | 'invalid_version'
  | 'invalid_timestamp'
  | 'invalid_test_mode'
  | 'invalid_service_hint';

export type ValidationResult =
  | { ok: true; value: FrontDeskCommand }
  | { ok: false; code: ValidationErrorCode };

const COMMAND_FIELDS: Record<CommandKind, readonly string[]> = {
  missed_call: ['kind', 'call_id', 'from', 'service_hint', 'occurred_at', 'test_mode'],
  inbound: [
    'kind',
    'message_id',
    'conversation_id',
    'from',
    'channel',
    'text',
    'locale',
    'occurred_at',
    'expected_version',
    'test_mode',
  ],
  book: [
    'kind',
    'request_id',
    'conversation_id',
    'expected_version',
    'slot_id',
    'occurred_at',
    'test_mode',
  ],
  reschedule: [
    'kind',
    'request_id',
    'conversation_id',
    'expected_version',
    'slot_id',
    'occurred_at',
    'test_mode',
  ],
  cancel: ['kind', 'request_id', 'conversation_id', 'expected_version', 'occurred_at', 'test_mode'],
  complete: [
    'kind',
    'request_id',
    'conversation_id',
    'expected_version',
    'occurred_at',
    'test_mode',
  ],
  no_show: ['kind', 'request_id', 'conversation_id', 'expected_version', 'occurred_at', 'test_mode'],
  tick: ['kind', 'request_id', 'occurred_at', 'test_mode'],
};

const COMMAND_KINDS = Object.keys(COMMAND_FIELDS) as CommandKind[];
const CHANNELS = new Set<string>(['chat', 'sms', 'whatsapp']);

// Clinic services come from the canonical contract. Home-services demo routing may
// add these configured services, but a service hint never overrides a guardrail.
const CONFIGURED_HOME_SERVICES = ['PLUMBING', 'HVAC'];
const SERVICE_CATALOG = new Set<string>([...contract.services, ...CONFIGURED_HOME_SERVICES]);

const IDENTIFIER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9._:-]{0,127})$/;
const RESERVED_IDENTIFIERS = new Set(['__proto__', 'constructor', 'prototype']);
const FICTIONAL_UK_PHONE = /^\+4477009001\d{2}$/;
const CANONICAL_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const UNSAFE_TEXT_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const MAX_TEXT_LENGTH = 4000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isCommandKind(value: unknown): value is CommandKind {
  return typeof value === 'string' && (COMMAND_KINDS as readonly string[]).includes(value);
}

function isChannel(value: unknown): value is InboundChannel {
  return typeof value === 'string' && CHANNELS.has(value);
}

function isSafeIdentifier(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    IDENTIFIER_PATTERN.test(value) &&
    !RESERVED_IDENTIFIERS.has(value) &&
    !value.includes('..')
  );
}

function isFictionalUkPhone(value: unknown): value is string {
  return typeof value === 'string' && FICTIONAL_UK_PHONE.test(value);
}

function isKnownService(value: unknown): value is string {
  return typeof value === 'string' && SERVICE_CATALOG.has(value);
}

function isCanonicalTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !CANONICAL_TIMESTAMP.test(value)) {
    return false;
  }
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) {
    return false;
  }
  return new Date(milliseconds).toISOString() === value;
}

function isExpectedVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isSafeText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.isWellFormed() &&
    value.trim().length > 0 &&
    value.length <= MAX_TEXT_LENGTH &&
    !UNSAFE_TEXT_CONTROL.test(value)
  );
}

function invalid(code: ValidationErrorCode): ValidationResult {
  return { ok: false, code };
}

export function validateCommand(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) {
    return invalid('invalid_shape');
  }

  if (!Object.hasOwn(raw, 'kind')) {
    return invalid('missing_field');
  }
  const kind = raw.kind;
  if (!isCommandKind(kind)) {
    return invalid('invalid_kind');
  }

  const fields = COMMAND_FIELDS[kind];
  for (const key of Reflect.ownKeys(raw)) {
    if (typeof key !== 'string' || !fields.includes(key)) {
      return invalid('unknown_field');
    }
  }
  for (const field of fields) {
    if (!Object.hasOwn(raw, field)) {
      return invalid('missing_field');
    }
  }

  if (raw.test_mode !== true) {
    return invalid('invalid_test_mode');
  }
  if (!isCanonicalTimestamp(raw.occurred_at)) {
    return invalid('invalid_timestamp');
  }
  const occurredAt = raw.occurred_at;

  switch (kind) {
    case 'missed_call': {
      const callId = raw.call_id;
      const from = raw.from;
      const serviceHint = raw.service_hint;
      if (!isSafeIdentifier(callId)) {
        return invalid('invalid_identifier');
      }
      if (!isFictionalUkPhone(from)) {
        return invalid('invalid_phone');
      }
      if (!isKnownService(serviceHint)) {
        return invalid('invalid_service_hint');
      }
      return {
        ok: true,
        value: {
          kind,
          call_id: callId,
          from,
          service_hint: serviceHint,
          occurred_at: occurredAt,
          test_mode: true,
        },
      };
    }

    case 'inbound': {
      const messageId = raw.message_id;
      const conversationId = raw.conversation_id;
      const from = raw.from;
      const channel = raw.channel;
      const text = raw.text;
      const locale = raw.locale;
      const expectedVersion = raw.expected_version;
      if (!isSafeIdentifier(messageId) || !isSafeIdentifier(conversationId)) {
        return invalid('invalid_identifier');
      }
      if (!isFictionalUkPhone(from)) {
        return invalid('invalid_phone');
      }
      if (!isChannel(channel)) {
        return invalid('invalid_channel');
      }
      if (!isSafeText(text)) {
        return invalid('invalid_text');
      }
      if (locale !== 'en-GB') {
        return invalid('invalid_locale');
      }
      if (!isExpectedVersion(expectedVersion)) {
        return invalid('invalid_version');
      }
      return {
        ok: true,
        value: {
          kind,
          message_id: messageId,
          conversation_id: conversationId,
          from,
          channel,
          text,
          locale,
          occurred_at: occurredAt,
          expected_version: expectedVersion,
          test_mode: true,
        },
      };
    }

    case 'book':
    case 'reschedule': {
      const requestId = raw.request_id;
      const conversationId = raw.conversation_id;
      const slotId = raw.slot_id;
      const expectedVersion = raw.expected_version;
      if (
        !isSafeIdentifier(requestId) ||
        !isSafeIdentifier(conversationId) ||
        !isSafeIdentifier(slotId)
      ) {
        return invalid('invalid_identifier');
      }
      if (!isExpectedVersion(expectedVersion)) {
        return invalid('invalid_version');
      }
      return {
        ok: true,
        value: {
          kind,
          request_id: requestId,
          conversation_id: conversationId,
          expected_version: expectedVersion,
          slot_id: slotId,
          occurred_at: occurredAt,
          test_mode: true,
        },
      };
    }

    case 'cancel':
    case 'complete':
    case 'no_show': {
      const requestId = raw.request_id;
      const conversationId = raw.conversation_id;
      const expectedVersion = raw.expected_version;
      if (!isSafeIdentifier(requestId) || !isSafeIdentifier(conversationId)) {
        return invalid('invalid_identifier');
      }
      if (!isExpectedVersion(expectedVersion)) {
        return invalid('invalid_version');
      }
      return {
        ok: true,
        value: {
          kind,
          request_id: requestId,
          conversation_id: conversationId,
          expected_version: expectedVersion,
          occurred_at: occurredAt,
          test_mode: true,
        },
      };
    }

    case 'tick': {
      const requestId = raw.request_id;
      if (!isSafeIdentifier(requestId)) {
        return invalid('invalid_identifier');
      }
      return {
        ok: true,
        value: {
          kind,
          request_id: requestId,
          occurred_at: occurredAt,
          test_mode: true,
        },
      };
    }
  }
}
