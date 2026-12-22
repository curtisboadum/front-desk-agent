// FD-02 controller API surface stub.
// This file fixes the shape the FD-02 red tests exercise. It contains no
// behaviour and no fake successes: every operation returns an empty shaped
// result until FD-03 implements the controller (part A stub, following the
// intake-relay IR-02 precedent).
import type { FrontDeskCommand } from './contract.ts';

export interface SlotInput {
  slot_id: string;
  service: string;
  start_at_utc: string;
  end_at_utc: string;
  timezone: string;
}

export interface ActionResult {
  ok: boolean;
  code: string;
  conversation_id: string;
  state: string;
  version: number;
  duplicate: boolean;
  appointment_id: string;
  handoff_id: string;
}

export interface ConversationRecord {
  conversation_id: string;
  channel: string;
  state: string;
  version: number;
  service: string;
  intent: string;
  locale: string;
  handoff_reason: string;
}

export interface OutboxRecord {
  outbox_id: string;
  conversation_id: string;
  template_id: string;
  // Rendered allowlisted template text. All v1 outbound messages are test mode.
  body: string;
  mode: 'test';
  status: string;
  attempts: number;
}

export interface AppointmentRecord {
  appointment_id: string;
  conversation_id: string;
  slot_id: string;
  service: string;
  status: string;
  booking_key: string;
}

export interface HandoffRecord {
  handoff_id: string;
  conversation_id: string;
  reason: string;
  priority: string;
  summary_redacted: string;
  status: string;
}

export interface ReminderRecord {
  reminder_id: string;
  appointment_id: string;
  kind: string;
  due_at_utc: string;
  status: string;
  idempotency_key: string;
}

export interface AuditRecord {
  audit_id: number;
  conversation_id: string;
  event: string;
  created_at: string;
}

export interface FrontDeskOptions {
  filename?: string;
  now?: () => number;
}

export interface FrontDesk {
  handle(command: FrontDeskCommand): ActionResult;
  addSlot(slot: SlotInput): void;
  getConversation(conversationId: string): ConversationRecord | undefined;
  listOutbox(conversationId?: string): OutboxRecord[];
  listAppointments(conversationId?: string): AppointmentRecord[];
  listHandoffs(conversationId: string): HandoffRecord[];
  listReminders(appointmentId: string): ReminderRecord[];
  listAudit(conversationId?: string): AuditRecord[];
  close(): void;
}

export function createFrontDesk(_options: FrontDeskOptions = {}): FrontDesk {
  const emptyResult = (): ActionResult => ({
    ok: false,
    code: '',
    conversation_id: '',
    state: '',
    version: 0,
    duplicate: false,
    appointment_id: '',
    handoff_id: '',
  });

  return {
    handle: () => emptyResult(),
    addSlot: () => {},
    getConversation: () => undefined,
    listOutbox: () => [],
    listAppointments: () => [],
    listHandoffs: () => [],
    listReminders: () => [],
    listAudit: () => [],
    close: () => {},
  };
}
