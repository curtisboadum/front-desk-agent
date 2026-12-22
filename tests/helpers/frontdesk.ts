// Shared fixtures and command builders for the FD-02 red tests.
// Synthetic data only: reserved fictional UK phone numbers, test_mode true.
import { createFrontDesk } from '../../src/controller.ts';
import type { FrontDesk, SlotInput } from '../../src/controller.ts';
import type { BookCommand, FrontDeskCommand, InboundCommand } from '../../src/contract.ts';

export const T0 = Date.parse('2026-12-22T10:00:00.000Z');
export const HOUR = 60 * 60 * 1000;
export const PHONE_A = '+447700900101';
export const PHONE_B = '+447700900102';
export const PHONE_C = '+447700900103';

export const iso = (ms: number): string => new Date(ms).toISOString();

export function openDesk(): { desk: FrontDesk; clock: { value: number } } {
  const clock = { value: T0 };
  const desk = createFrontDesk({ now: () => clock.value });
  return { desk, clock };
}

export function slot(slotId: string, service: string, startMs: number): SlotInput {
  return {
    slot_id: slotId,
    service,
    start_at_utc: iso(startMs),
    end_at_utc: iso(startMs + HOUR),
    timezone: 'Europe/London',
  };
}

export function inbound(
  overrides: Partial<InboundCommand> & {
    conversation_id: string;
    message_id: string;
    text: string;
    expected_version: number;
  },
): InboundCommand {
  return {
    kind: 'inbound',
    from: PHONE_A,
    channel: 'chat',
    locale: 'en-GB',
    occurred_at: iso(T0),
    test_mode: true,
    ...overrides,
  };
}

export function book(
  overrides: Partial<BookCommand> & {
    request_id: string;
    conversation_id: string;
    slot_id: string;
    expected_version: number;
  },
): BookCommand {
  return {
    kind: 'book',
    occurred_at: iso(T0),
    test_mode: true,
    ...overrides,
  };
}

export function command(value: FrontDeskCommand): FrontDeskCommand {
  return { ...value };
}
