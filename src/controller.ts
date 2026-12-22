import { createHash, randomUUID } from 'node:crypto';
import { allowed, validateCommand } from './contract.ts';
import type {
  BookCommand,
  CancelCommand,
  CompleteCommand,
  FrontDeskCommand,
  InboundCommand,
  MissedCallCommand,
  NoShowCommand,
  RescheduleCommand,
  TickCommand,
} from './contract.ts';
import { openDatabase, transaction } from './db.ts';
import { planReminders, TEMPLATE_FOR_KIND } from './reminders.ts';
import type { ReminderKind } from './reminders.ts';
import { renderTemplate } from './templates.ts';
import { classifyRules } from './adapters/classifier.ts';
import type { Classifier } from './adapters/classifier.ts';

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

export interface CallbackTaskRecord {
  task_id: string;
  call_id: string;
  conversation_id: string;
  from_phone: string;
  service_hint: string;
  status: string;
  created_at: string;
}

export interface AppointmentEventRecord {
  event_id: string;
  event_type: string;
  conversation_id: string;
  appointment_id: string;
  payload: unknown;
  created_at: string;
}

export interface HandoffNotificationRecord {
  notification_id: string;
  handoff_id: string;
  conversation_id: string;
  status: string;
  attempts: number;
  last_error: string;
}

export interface DeadLetterRecord {
  dead_letter_id: string;
  source: string;
  message: string;
  payload: unknown;
  created_at: string;
}

export interface SlotRecord {
  slot_id: string;
  service: string;
  start_at_utc: string;
  end_at_utc: string;
  timezone: string;
  status: string;
  available: boolean;
}

export interface CalendarReservation {
  ok: boolean;
  code?: string;
}

export interface FrontDeskOptions {
  filename?: string;
  now?: () => number;
  classifier?: Classifier;
  notify?: (handoff: HandoffRecord) => void;
  calendar?: {
    reserve(slotId: string): CalendarReservation;
    release?(slotId: string): void;
  };
}

export interface FrontDesk {
  handle(command: FrontDeskCommand | unknown): ActionResult;
  addSlot(slot: SlotInput): void;
  getConversation(conversationId: string): ConversationRecord | undefined;
  listOutbox(conversationId?: string): OutboxRecord[];
  listAppointments(conversationId?: string): AppointmentRecord[];
  listHandoffs(conversationId: string): HandoffRecord[];
  listReminders(appointmentId: string): ReminderRecord[];
  listAudit(conversationId?: string): AuditRecord[];
  listCallbackTasks(conversationId?: string): CallbackTaskRecord[];
  listEvents(conversationId?: string): AppointmentEventRecord[];
  listHandoffNotifications(conversationId?: string): HandoffNotificationRecord[];
  listHandoffsAll(): HandoffRecord[];
  listSlots(service?: string): SlotRecord[];
  retryHandoffNotifications(): number;
  addDeadLetter(source: string, message: string, payload: unknown): DeadLetterRecord;
  listDeadLetters(): DeadLetterRecord[];
  close(): void;
}

type Row = Record<string, any>;

class DomainError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function makeId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

function redactSummary(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[redacted-number]')
    .slice(0, 160);
}

export function createFrontDesk(options: FrontDeskOptions = {}): FrontDesk {
  const db = openDatabase(options.filename ?? ':memory:');
  const now = options.now ?? (() => Date.now());
  const classifier = options.classifier ?? classifyRules;
  const notify = options.notify ?? (() => {});
  const calendar = options.calendar;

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

  const fail = (code: string, conv?: Row): ActionResult => ({
    ...emptyResult(),
    ok: false,
    code,
    conversation_id: conv?.conversation_id ?? '',
    state: conv?.state ?? '',
    version: conv ? Number(conv.version) : 0,
  });

  const resultFor = (
    conversationId: string,
    state: string,
    version: number,
    extra: Partial<ActionResult> = {},
  ): ActionResult => ({
    ok: true,
    code: '',
    conversation_id: conversationId,
    state,
    version,
    duplicate: false,
    appointment_id: '',
    handoff_id: '',
    ...extra,
  });

  function getConvRow(conversationId: string): Row | undefined {
    return db.prepare('SELECT * FROM conversations WHERE conversation_id = ?').get(conversationId) as Row | undefined;
  }

  function getState(conversationId: string): string {
    return (getConvRow(conversationId)?.state as string) ?? '';
  }

  function createConversation(
    conversationId: string,
    channel: string,
    fromPhone: string,
    at: string,
  ): Row {
    const contactHash = sha256(fromPhone).slice(0, 16);
    db.prepare(
      `INSERT INTO conversations (conversation_id, channel, contact_hash, state, version, service, intent, locale, handoff_reason, clarify_turns, created_at, updated_at)
       VALUES (?, ?, ?, 'NEW', 0, '', '', 'en-GB', '', 0, ?, ?)`,
    ).run(conversationId, channel, contactHash, at, at);
    return getConvRow(conversationId)!;
  }

  function move(conversationId: string, event: string, to: string, at: string): void {
    const row = getConvRow(conversationId);
    if (!row) throw new DomainError('conversation_not_found');
    if (!allowed(row.state as string, event, to)) {
      throw new DomainError('invalid_transition');
    }
    db.prepare('UPDATE conversations SET state = ?, updated_at = ? WHERE conversation_id = ?').run(to, at, conversationId);
  }

  function bumpVersion(conversationId: string, at: string): number {
    db.prepare('UPDATE conversations SET version = version + 1, updated_at = ? WHERE conversation_id = ?').run(at, conversationId);
    return Number(getConvRow(conversationId)!.version);
  }

  function recordAudit(conversationId: string, event: string, detail: string, at: string): void {
    db.prepare('INSERT INTO audit_log (conversation_id, event, detail, created_at) VALUES (?, ?, ?, ?)').run(conversationId, event, detail, at);
  }

  function insertMessage(
    messageId: string,
    conversationId: string,
    direction: string,
    templateId: string,
    text: string,
    at: string,
  ): void {
    db.prepare(
      'INSERT INTO messages (message_id, conversation_id, direction, template_id, body_hash, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(messageId, conversationId, direction, templateId, sha256(text), messageId, at);
  }

  function insertOutbox(
    conversationId: string,
    templateId: string,
    data: Record<string, string | undefined>,
    at: string,
  ): string {
    const body = renderTemplate(templateId, data);
    const outboxId = makeId('ob');
    db.prepare(
      'INSERT INTO outbox (outbox_id, conversation_id, template_id, payload_json, mode, status, attempts, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(outboxId, conversationId, templateId, JSON.stringify({ body, data }), 'test', 'queued', 0, at);
    insertMessage(makeId('msg-out'), conversationId, 'outbound', templateId, body, at);
    return outboxId;
  }

  function insertEvent(
    eventId: string,
    eventType: string,
    conversationId: string,
    appointmentId: string,
    payload: unknown,
    at: string,
  ): void {
    const existing = db.prepare('SELECT 1 AS present FROM events WHERE event_id = ?').get(eventId);
    if (existing) return;
    db.prepare(
      'INSERT INTO events (event_id, event_type, conversation_id, appointment_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(eventId, eventType, conversationId, appointmentId, JSON.stringify(payload), at);
  }

  function storeIdem(scope: string, key: string, result: ActionResult, at: string): void {
    db.prepare('INSERT OR REPLACE INTO idempotency_keys (key, scope, result_json, created_at) VALUES (?, ?, ?, ?)').run(
      key,
      scope,
      JSON.stringify(result),
      at,
    );
  }

  function loadIdem(scope: string, key: string): ActionResult | null {
    const row = db.prepare('SELECT result_json FROM idempotency_keys WHERE key = ? AND scope = ?').get(key, scope) as Row | undefined;
    if (!row) return null;
    const stored = JSON.parse(row.result_json as string) as ActionResult;
    return { ...stored, duplicate: true };
  }

  function mapConversation(row: Row): ConversationRecord {
    return {
      conversation_id: row.conversation_id,
      channel: row.channel,
      state: row.state,
      version: Number(row.version),
      service: row.service,
      intent: row.intent,
      locale: row.locale,
      handoff_reason: row.handoff_reason,
    };
  }

  function mapHandoff(row: Row): HandoffRecord {
    return {
      handoff_id: row.handoff_id,
      conversation_id: row.conversation_id,
      reason: row.reason,
      priority: row.priority,
      summary_redacted: row.summary_redacted,
      status: row.status,
    };
  }

  function attemptNotify(handoffId: string, at: string): boolean {
    const row = db.prepare('SELECT * FROM handoffs WHERE handoff_id = ?').get(handoffId) as Row | undefined;
    if (!row) return false;
    try {
      notify(mapHandoff(row));
      db.prepare("UPDATE handoff_notifications SET status = 'sent', attempts = attempts + 1, last_error = '', updated_at = ? WHERE handoff_id = ?").run(at, handoffId);
      return true;
    } catch (error) {
      const message = String((error as Error)?.message ?? error).slice(0, 200);
      db.prepare("UPDATE handoff_notifications SET status = 'failed', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE handoff_id = ?").run(message, at, handoffId);
      return false;
    }
  }

  function createHandoff(conversationId: string, reason: string, text: string, at: string): HandoffRecord {
    const handoffId = makeId('ho');
    const priority = reason === 'EMERGENCY' || reason === 'MEDICAL_QUESTION' ? 'high' : 'normal';
    const summary = redactSummary(text);
    db.prepare(
      'INSERT INTO handoffs (handoff_id, conversation_id, reason, priority, summary_redacted, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(handoffId, conversationId, reason, priority, summary, 'open', at);
    db.prepare(
      'INSERT INTO handoff_notifications (notification_id, handoff_id, conversation_id, status, attempts, last_error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(makeId('hn'), handoffId, conversationId, 'pending', 0, '', at, at);
    attemptNotify(handoffId, at);
    return mapHandoff(db.prepare('SELECT * FROM handoffs WHERE handoff_id = ?').get(handoffId) as Row);
  }

  function getSlotRow(slotId: string): Row | undefined {
    return db.prepare('SELECT * FROM slots WHERE slot_id = ?').get(slotId) as Row | undefined;
  }

  function availableSlots(service: string, at: string): Row[] {
    return db
      .prepare(
        `SELECT s.* FROM slots s
         WHERE s.service = ? AND s.status = 'available' AND s.start_at_utc > ?
           AND NOT EXISTS (
             SELECT 1 FROM appointments a WHERE a.slot_id = s.slot_id AND a.status != 'CANCELLED'
           )
         ORDER BY s.start_at_utc, s.slot_id LIMIT 5`,
      )
      .all(service, at) as Row[];
  }

  function formatSlot(row: Row): string {
    return `${row.slot_id} @ ${row.start_at_utc}`;
  }

  function activeAppointment(conversationId: string): Row | undefined {
    return db
      .prepare(
        "SELECT * FROM appointments WHERE conversation_id = ? AND status NOT IN ('CANCELLED', 'COMPLETED') ORDER BY created_at DESC, appointment_id DESC LIMIT 1",
      )
      .get(conversationId) as Row | undefined;
  }

  function addRemindersFor(appointmentId: string, startAtUtc: string, at: string): void {
    for (const planned of planReminders(appointmentId, startAtUtc, Date.parse(at))) {
      db.prepare(
        'INSERT OR IGNORE INTO reminders (reminder_id, appointment_id, kind, due_at_utc, status, idempotency_key) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(makeId('rem'), appointmentId, planned.kind, planned.due_at_utc, 'pending', planned.idempotency_key);
    }
  }

  function handleMissedCall(cmd: MissedCallCommand): ActionResult {
    const dup = loadIdem('missed_call', cmd.call_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const conversationId = `conv-call-${cmd.call_id}`;
    const existing = getConvRow(conversationId);
    if (existing) {
      if (existing.state !== 'NEW') {
        recordAudit(conversationId, 'missed_call_conflict', cmd.call_id, at);
        return fail('conversation_conflict', existing);
      }
    } else {
      createConversation(conversationId, 'sms', cmd.from, at);
    }
    move(conversationId, 'missed_call', 'ROUTING', at);
    move(conversationId, 'service_routed', 'COLLECTING', at);
    db.prepare(
      'INSERT INTO callback_tasks (task_id, call_id, conversation_id, from_phone, service_hint, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(makeId('ct'), cmd.call_id, conversationId, cmd.from, cmd.service_hint, 'open', at);
    insertOutbox(conversationId, 'MISSED_CALL_TEXTBACK', { service: cmd.service_hint, call_id: cmd.call_id }, at);
    if (cmd.service_hint === 'UNKNOWN') {
      insertOutbox(conversationId, 'ASK_SERVICE', {}, at);
      db.prepare("UPDATE conversations SET clarify_turns = 1, service = 'UNKNOWN', intent = 'ASK_SERVICE' WHERE conversation_id = ?").run(conversationId);
    } else {
      db.prepare("UPDATE conversations SET service = ?, intent = 'BOOK' WHERE conversation_id = ?").run(cmd.service_hint, conversationId);
    }
    const version = bumpVersion(conversationId, at);
    const result = resultFor(conversationId, 'COLLECTING', version);
    storeIdem('missed_call', cmd.call_id, result, at);
    recordAudit(conversationId, 'missed_call_processed', cmd.call_id, at);
    return result;
  }

  function handleInbound(cmd: InboundCommand): ActionResult {
    const dup = loadIdem('inbound', cmd.message_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    let conv = getConvRow(cmd.conversation_id);
    if (!conv) {
      conv = createConversation(cmd.conversation_id, cmd.channel, cmd.from, at);
    }
    if (conv.state === 'OPTED_OUT') {
      recordAudit(cmd.conversation_id, 'message_rejected_opted_out', '', at);
      return fail('opted_out', getConvRow(cmd.conversation_id));
    }
    if (cmd.expected_version !== Number(conv.version)) {
      recordAudit(cmd.conversation_id, 'stale_message_rejected', `expected=${cmd.expected_version} actual=${conv.version}`, at);
      return fail('stale_version', conv);
    }

    const startedAt = Date.now();
    const classification = classifier(cmd.text);
    db.prepare(
      'INSERT INTO classification_events (conversation_id, message_id, model_mode, intent, service, confidence, latency_ms) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(
      cmd.conversation_id,
      cmd.message_id,
      classification.model_mode,
      classification.intent,
      classification.service,
      classification.confidence,
      Math.max(0, Date.now() - startedAt),
    );

    const initial = conv.state as string;

    if (initial === 'HANDOFF_REQUIRED') {
      if (classification.intent === 'OPT_OUT') {
        move(cmd.conversation_id, 'opt_out', 'OPTED_OUT', at);
        insertOutbox(cmd.conversation_id, 'OPT_OUT_ACK', {}, at);
        db.prepare("UPDATE conversations SET intent = 'OPT_OUT' WHERE conversation_id = ?").run(cmd.conversation_id);
      } else {
        move(cmd.conversation_id, 'inbound_message', 'HANDOFF_REQUIRED', at);
      }
      const version = bumpVersion(cmd.conversation_id, at);
      const result = resultFor(cmd.conversation_id, getState(cmd.conversation_id), version);
      storeIdem('inbound', cmd.message_id, result, at);
      insertMessage(cmd.message_id, cmd.conversation_id, 'inbound', '', cmd.text, at);
      recordAudit(cmd.conversation_id, 'inbound_after_handoff', classification.intent, at);
      return result;
    }

    if (['CANCELLED', 'COMPLETED', 'CLOSED', 'ERROR'].includes(initial)) {
      recordAudit(cmd.conversation_id, 'message_rejected_terminal_state', initial, at);
      return fail('terminal_state', conv);
    }

    const applyInbound = (): void => {
      const st = getState(cmd.conversation_id);
      if (st === 'NEW') move(cmd.conversation_id, 'inbound_message', 'ROUTING', at);
      else if (st === 'NO_SHOW_RECOVERY') move(cmd.conversation_id, 'inbound_message', 'COLLECTING', at);
      else move(cmd.conversation_id, 'inbound_message', st, at);
    };

    if (
      classification.intent === 'MEDICAL_QUESTION' ||
      classification.intent === 'EMERGENCY' ||
      classification.intent === 'HUMAN_REQUEST'
    ) {
      applyInbound();
      move(cmd.conversation_id, 'handoff_triggered', 'HANDOFF_REQUIRED', at);
      const handoff = createHandoff(cmd.conversation_id, classification.intent, cmd.text, at);
      insertOutbox(cmd.conversation_id, 'HANDOFF_ACK', {}, at);
      db.prepare('UPDATE conversations SET intent = ?, handoff_reason = ?, service = ? WHERE conversation_id = ?').run(
        classification.intent,
        classification.intent,
        classification.service,
        cmd.conversation_id,
      );
      const version = bumpVersion(cmd.conversation_id, at);
      const result = resultFor(cmd.conversation_id, 'HANDOFF_REQUIRED', version, { handoff_id: handoff.handoff_id });
      storeIdem('inbound', cmd.message_id, result, at);
      insertMessage(cmd.message_id, cmd.conversation_id, 'inbound', '', cmd.text, at);
      recordAudit(cmd.conversation_id, 'handoff_triggered', classification.intent, at);
      return result;
    }

    if (classification.intent === 'OPT_OUT') {
      if (getState(cmd.conversation_id) === 'NEW') move(cmd.conversation_id, 'inbound_message', 'ROUTING', at);
      move(cmd.conversation_id, 'opt_out', 'OPTED_OUT', at);
      insertOutbox(cmd.conversation_id, 'OPT_OUT_ACK', {}, at);
      db.prepare("UPDATE conversations SET intent = 'OPT_OUT' WHERE conversation_id = ?").run(cmd.conversation_id);
      const version = bumpVersion(cmd.conversation_id, at);
      const result = resultFor(cmd.conversation_id, 'OPTED_OUT', version);
      storeIdem('inbound', cmd.message_id, result, at);
      insertMessage(cmd.message_id, cmd.conversation_id, 'inbound', '', cmd.text, at);
      recordAudit(cmd.conversation_id, 'opt_out', 'OPT_OUT', at);
      return result;
    }

    if (classification.service === 'UNKNOWN' && ['NEW', 'ROUTING', 'COLLECTING'].includes(initial)) {
      applyInbound();
      const rowNow = getConvRow(cmd.conversation_id)!;
      if (Number(rowNow.clarify_turns) >= 1) {
        move(cmd.conversation_id, 'handoff_triggered', 'HANDOFF_REQUIRED', at);
        const handoff = createHandoff(cmd.conversation_id, 'UNKNOWN_AFTER_TWO_TURNS', cmd.text, at);
        insertOutbox(cmd.conversation_id, 'HANDOFF_ACK', {}, at);
        db.prepare("UPDATE conversations SET intent = ?, handoff_reason = 'UNKNOWN_AFTER_TWO_TURNS', service = 'UNKNOWN' WHERE conversation_id = ?").run(
          classification.intent,
          cmd.conversation_id,
        );
        const version = bumpVersion(cmd.conversation_id, at);
        const result = resultFor(cmd.conversation_id, 'HANDOFF_REQUIRED', version, { handoff_id: handoff.handoff_id });
        storeIdem('inbound', cmd.message_id, result, at);
        insertMessage(cmd.message_id, cmd.conversation_id, 'inbound', '', cmd.text, at);
        recordAudit(cmd.conversation_id, 'handoff_triggered', 'UNKNOWN_AFTER_TWO_TURNS', at);
        return result;
      }
      if (getState(cmd.conversation_id) === 'ROUTING') move(cmd.conversation_id, 'service_routed', 'COLLECTING', at);
      db.prepare("UPDATE conversations SET clarify_turns = clarify_turns + 1, service = 'UNKNOWN', intent = ? WHERE conversation_id = ?").run(
        classification.intent,
        cmd.conversation_id,
      );
      insertOutbox(cmd.conversation_id, 'ASK_SERVICE', {}, at);
      const version = bumpVersion(cmd.conversation_id, at);
      const result = resultFor(cmd.conversation_id, 'COLLECTING', version);
      storeIdem('inbound', cmd.message_id, result, at);
      insertMessage(cmd.message_id, cmd.conversation_id, 'inbound', '', cmd.text, at);
      recordAudit(cmd.conversation_id, 'clarification_asked', classification.service, at);
      return result;
    }

    applyInbound();
    let st = getState(cmd.conversation_id);
    if (st === 'ROUTING') {
      move(cmd.conversation_id, 'service_routed', 'COLLECTING', at);
      st = 'COLLECTING';
    }
    if (st === 'COLLECTING') {
      db.prepare('UPDATE conversations SET service = ?, intent = ?, clarify_turns = 0 WHERE conversation_id = ?').run(
        classification.service,
        classification.intent,
        cmd.conversation_id,
      );
      const slots = classification.service === 'UNKNOWN' ? [] : availableSlots(classification.service, at);
      if (slots.length > 0) {
        move(cmd.conversation_id, 'slot_offered', 'SLOT_OFFERED', at);
        insertOutbox(cmd.conversation_id, 'OFFER_SLOTS', { slots: slots.map(formatSlot).join('; ') }, at);
      } else {
        insertOutbox(cmd.conversation_id, 'ACK', {}, at);
      }
    } else if (st === 'SLOT_OFFERED') {
      let service = (getConvRow(cmd.conversation_id)?.service as string) || classification.service;
      if (classification.service !== 'UNKNOWN') {
        service = classification.service;
        db.prepare('UPDATE conversations SET service = ? WHERE conversation_id = ?').run(service, cmd.conversation_id);
      }
      if (classification.intent !== 'OTHER' && classification.intent !== 'GREETING') {
        db.prepare('UPDATE conversations SET intent = ? WHERE conversation_id = ?').run(classification.intent, cmd.conversation_id);
      }
      const slots = service && service !== 'UNKNOWN' ? availableSlots(service, at) : [];
      if (slots.length > 0) {
        insertOutbox(cmd.conversation_id, 'OFFER_SLOTS', { slots: slots.map(formatSlot).join('; ') }, at);
      } else {
        insertOutbox(cmd.conversation_id, 'ACK', {}, at);
      }
    } else if (['BOOKING_PENDING', 'BOOKED', 'REMINDER_SCHEDULED', 'RESCHEDULE_PENDING'].includes(st)) {
      insertOutbox(cmd.conversation_id, 'ACK', {}, at);
    } else {
      recordAudit(cmd.conversation_id, 'inbound_rejected', st, at);
      return fail('invalid_state', getConvRow(cmd.conversation_id));
    }

    const version = bumpVersion(cmd.conversation_id, at);
    const result = resultFor(cmd.conversation_id, getState(cmd.conversation_id), version);
    storeIdem('inbound', cmd.message_id, result, at);
    insertMessage(cmd.message_id, cmd.conversation_id, 'inbound', '', cmd.text, at);
    recordAudit(cmd.conversation_id, 'inbound_processed', classification.intent, at);
    return result;
  }

  function handleBook(cmd: BookCommand): ActionResult {
    const dup = loadIdem('book', cmd.request_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const conv = getConvRow(cmd.conversation_id);
    if (!conv) return fail('conversation_not_found');
    if (conv.state === 'OPTED_OUT' || conv.state === 'HANDOFF_REQUIRED') {
      recordAudit(cmd.conversation_id, 'booking_blocked', conv.state, at);
      return fail('booking_blocked', conv);
    }
    if (cmd.expected_version !== Number(conv.version)) {
      recordAudit(cmd.conversation_id, 'stale_command_rejected', `book expected=${cmd.expected_version} actual=${conv.version}`, at);
      return fail('stale_version', conv);
    }
    if (!['SLOT_OFFERED', 'BOOKING_PENDING'].includes(conv.state as string)) {
      return fail('invalid_state', conv);
    }
    const slot = getSlotRow(cmd.slot_id);
    if (!slot) return fail('slot_not_found', conv);
    if (conv.service && conv.service !== 'UNKNOWN' && slot.service !== conv.service) {
      return fail('service_mismatch', conv);
    }
    let reservedWithCalendar = false;
    if (calendar) {
      let reservation: CalendarReservation;
      try {
        reservation = calendar.reserve(slot.slot_id);
      } catch {
        reservation = { ok: false, code: 'timeout' };
      }
      if (!reservation.ok) {
        if (reservation.code === 'timeout') {
          if (conv.state === 'SLOT_OFFERED') move(cmd.conversation_id, 'booking_requested', 'BOOKING_PENDING', at);
          const version = bumpVersion(cmd.conversation_id, at);
          recordAudit(cmd.conversation_id, 'calendar_timeout', cmd.slot_id, at);
          return { ...fail('calendar_timeout', getConvRow(cmd.conversation_id)), version };
        }
        return fail('calendar_unavailable', conv);
      }
      reservedWithCalendar = true;
    }
    try {
      return transaction(db, () => {
        const st = getState(cmd.conversation_id);
        if (st !== 'SLOT_OFFERED' && st !== 'BOOKING_PENDING') throw new DomainError('invalid_state');
        move(cmd.conversation_id, 'booking_requested', 'BOOKING_PENDING', at);
        const freshSlot = getSlotRow(cmd.slot_id);
        if (!freshSlot) throw new DomainError('slot_not_found');
        if (freshSlot.status !== 'available') throw new DomainError('slot_unavailable');
        if (freshSlot.start_at_utc <= at) throw new DomainError('slot_in_past');
        const clash = db.prepare("SELECT appointment_id FROM appointments WHERE slot_id = ? AND status != 'CANCELLED'").get(slot.slot_id);
        if (clash) throw new DomainError('slot_unavailable');
        const appointmentId = makeId('ap');
        db.prepare(
          'INSERT INTO appointments (appointment_id, conversation_id, slot_id, service, status, booking_key, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(appointmentId, cmd.conversation_id, slot.slot_id, freshSlot.service, 'BOOKED', `book:${cmd.request_id}`, 1, at, at);
        db.prepare("UPDATE slots SET status = 'booked' WHERE slot_id = ?").run(slot.slot_id);
        move(cmd.conversation_id, 'booking_confirmed', 'BOOKED', at);
        db.prepare("UPDATE conversations SET service = ?, intent = 'BOOK' WHERE conversation_id = ?").run(slot.service, cmd.conversation_id);
        const version = bumpVersion(cmd.conversation_id, at);
        addRemindersFor(appointmentId, slot.start_at_utc, at);
        insertOutbox(cmd.conversation_id, 'BOOKING_CONFIRMED', { slot_start: slot.start_at_utc, appointment_id: appointmentId }, at);
        insertEvent(
          `appointment.booked:${appointmentId}`,
          'appointment.booked',
          cmd.conversation_id,
          appointmentId,
          { appointment_id: appointmentId, conversation_id: cmd.conversation_id, slot_id: slot.slot_id, service: slot.service, start_at_utc: slot.start_at_utc },
          at,
        );
        const result = resultFor(cmd.conversation_id, 'BOOKED', version, { appointment_id: appointmentId });
        storeIdem('book', cmd.request_id, result, at);
        recordAudit(cmd.conversation_id, 'booking_confirmed', appointmentId, at);
        return result;
      });
    } catch (error) {
      if (reservedWithCalendar && calendar?.release) calendar.release(slot.slot_id);
      if (error instanceof DomainError) {
        recordAudit(cmd.conversation_id, 'booking_rejected', error.code, at);
        return fail(error.code, getConvRow(cmd.conversation_id));
      }
      if (String((error as Error)?.message ?? '').includes('UNIQUE constraint failed')) {
        recordAudit(cmd.conversation_id, 'booking_rejected', 'conflict', at);
        return fail('conflict', getConvRow(cmd.conversation_id));
      }
      throw error;
    }
  }

  function handleCancel(cmd: CancelCommand): ActionResult {
    const dup = loadIdem('cancel', cmd.request_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const conv = getConvRow(cmd.conversation_id);
    if (!conv) return fail('conversation_not_found');
    if (cmd.expected_version !== Number(conv.version)) {
      recordAudit(cmd.conversation_id, 'stale_command_rejected', `cancel expected=${cmd.expected_version} actual=${conv.version}`, at);
      return fail('stale_version', conv);
    }
    try {
      let releasedSlotId = '';
      const result = transaction(db, () => {
        if (!allowed(getState(cmd.conversation_id), 'cancel_requested', 'CANCELLED')) throw new DomainError('invalid_state');
        const appt = activeAppointment(cmd.conversation_id);
        if (appt) {
          releasedSlotId = appt.slot_id as string;
          db.prepare("UPDATE appointments SET status = 'CANCELLED', updated_at = ? WHERE appointment_id = ?").run(at, appt.appointment_id);
          db.prepare("UPDATE reminders SET status = 'cancelled' WHERE appointment_id = ? AND status = 'pending'").run(appt.appointment_id);
          db.prepare("UPDATE slots SET status = 'available' WHERE slot_id = ?").run(appt.slot_id);
        }
        move(cmd.conversation_id, 'cancel_requested', 'CANCELLED', at);
        const version = bumpVersion(cmd.conversation_id, at);
        insertOutbox(cmd.conversation_id, 'CANCEL_CONFIRMED', { appointment_id: appt?.appointment_id ?? '' }, at);
        if (appt) {
          insertEvent(
            `appointment.cancelled:${appt.appointment_id}`,
            'appointment.cancelled',
            cmd.conversation_id,
            appt.appointment_id,
            { appointment_id: appt.appointment_id, conversation_id: cmd.conversation_id, slot_id: appt.slot_id, service: appt.service },
            at,
          );
        }
        const result = resultFor(cmd.conversation_id, 'CANCELLED', version, { appointment_id: appt?.appointment_id ?? '' });
        storeIdem('cancel', cmd.request_id, result, at);
        recordAudit(cmd.conversation_id, 'cancel_confirmed', appt?.appointment_id ?? '', at);
        return result;
      });
      if (releasedSlotId && calendar?.release) calendar.release(releasedSlotId);
      return result;
    } catch (error) {
      if (error instanceof DomainError) {
        recordAudit(cmd.conversation_id, 'cancel_rejected', error.code, at);
        return fail(error.code, getConvRow(cmd.conversation_id));
      }
      throw error;
    }
  }

  function handleReschedule(cmd: RescheduleCommand): ActionResult {
    const dup = loadIdem('reschedule', cmd.request_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const conv = getConvRow(cmd.conversation_id);
    if (!conv) return fail('conversation_not_found');
    if (cmd.expected_version !== Number(conv.version)) {
      recordAudit(cmd.conversation_id, 'stale_command_rejected', `reschedule expected=${cmd.expected_version} actual=${conv.version}`, at);
      return fail('stale_version', conv);
    }
    if (!allowed(conv.state as string, 'reschedule_requested', 'RESCHEDULE_PENDING')) {
      return fail('invalid_state', conv);
    }
    const newSlot = getSlotRow(cmd.slot_id);
    if (!newSlot) return fail('slot_not_found', conv);
    if (conv.service && conv.service !== 'UNKNOWN' && newSlot.service !== conv.service) {
      return fail('service_mismatch', conv);
    }
    let reservedNewSlot = false;
    if (calendar) {
      let reservation: CalendarReservation;
      try {
        reservation = calendar.reserve(newSlot.slot_id);
      } catch {
        reservation = { ok: false, code: 'timeout' };
      }
      if (!reservation.ok) {
        return fail(reservation.code === 'timeout' ? 'calendar_timeout' : 'calendar_unavailable', conv);
      }
      reservedNewSlot = true;
    }
    try {
      let releasedOldSlotId = '';
      const result = transaction(db, () => {
        const st = getState(cmd.conversation_id);
        if (st !== 'BOOKED' && st !== 'REMINDER_SCHEDULED') throw new DomainError('invalid_state');
        const current = activeAppointment(cmd.conversation_id);
        if (!current) throw new DomainError('no_active_appointment');
        if (current.slot_id === cmd.slot_id) throw new DomainError('slot_unavailable');
        const freshNewSlot = getSlotRow(cmd.slot_id);
        if (!freshNewSlot) throw new DomainError('slot_not_found');
        if (freshNewSlot.status !== 'available') throw new DomainError('slot_unavailable');
        if (freshNewSlot.start_at_utc <= at) throw new DomainError('slot_in_past');
        const clash = db
          .prepare("SELECT appointment_id FROM appointments WHERE slot_id = ? AND status != 'CANCELLED' AND appointment_id != ?")
          .get(cmd.slot_id, current.appointment_id);
        if (clash) throw new DomainError('slot_unavailable');
        move(cmd.conversation_id, 'reschedule_requested', 'RESCHEDULE_PENDING', at);
        const newAppointmentId = makeId('ap');
        db.prepare(
          'INSERT INTO appointments (appointment_id, conversation_id, slot_id, service, status, booking_key, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(newAppointmentId, cmd.conversation_id, newSlot.slot_id, freshNewSlot.service, 'BOOKED', `reschedule:${cmd.request_id}`, 1, at, at);
        releasedOldSlotId = current.slot_id as string;
        db.prepare("UPDATE appointments SET status = 'CANCELLED', updated_at = ? WHERE appointment_id = ?").run(at, current.appointment_id);
        db.prepare("UPDATE reminders SET status = 'cancelled' WHERE appointment_id = ? AND status = 'pending'").run(current.appointment_id);
        db.prepare("UPDATE slots SET status = 'available' WHERE slot_id = ?").run(current.slot_id);
        db.prepare("UPDATE slots SET status = 'booked' WHERE slot_id = ?").run(newSlot.slot_id);
        move(cmd.conversation_id, 'booking_confirmed', 'BOOKED', at);
        db.prepare("UPDATE conversations SET service = ?, intent = 'RESCHEDULE' WHERE conversation_id = ?").run(newSlot.service, cmd.conversation_id);
        const version = bumpVersion(cmd.conversation_id, at);
        addRemindersFor(newAppointmentId, newSlot.start_at_utc, at);
        insertOutbox(cmd.conversation_id, 'RESCHEDULE_CONFIRMED', { slot_start: newSlot.start_at_utc, appointment_id: newAppointmentId }, at);
        insertEvent(
          `appointment.rescheduled:${newAppointmentId}`,
          'appointment.rescheduled',
          cmd.conversation_id,
          newAppointmentId,
          {
            appointment_id: newAppointmentId,
            previous_appointment_id: current.appointment_id,
            conversation_id: cmd.conversation_id,
            slot_id: newSlot.slot_id,
            service: newSlot.service,
            start_at_utc: newSlot.start_at_utc,
          },
          at,
        );
        const result = resultFor(cmd.conversation_id, 'BOOKED', version, { appointment_id: newAppointmentId });
        storeIdem('reschedule', cmd.request_id, result, at);
        recordAudit(cmd.conversation_id, 'reschedule_confirmed', newAppointmentId, at);
        return result;
      });
      if (reservedNewSlot && releasedOldSlotId && calendar?.release) calendar.release(releasedOldSlotId);
      return result;
    } catch (error) {
      if (reservedNewSlot && calendar?.release) calendar.release(newSlot.slot_id);
      if (error instanceof DomainError) {
        recordAudit(cmd.conversation_id, 'reschedule_rejected', error.code, at);
        return fail(error.code, getConvRow(cmd.conversation_id));
      }
      if (String((error as Error)?.message ?? '').includes('UNIQUE constraint failed')) {
        recordAudit(cmd.conversation_id, 'reschedule_rejected', 'conflict', at);
        return fail('conflict', getConvRow(cmd.conversation_id));
      }
      throw error;
    }
  }

  function handleComplete(cmd: CompleteCommand): ActionResult {
    const dup = loadIdem('complete', cmd.request_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const conv = getConvRow(cmd.conversation_id);
    if (!conv) return fail('conversation_not_found');
    if (conv.state === 'COMPLETED') {
      recordAudit(cmd.conversation_id, 'completion_replay', cmd.request_id, at);
      return { ...resultFor(cmd.conversation_id, 'COMPLETED', Number(conv.version), { duplicate: true }), code: '' };
    }
    if (cmd.expected_version !== Number(conv.version)) {
      recordAudit(cmd.conversation_id, 'stale_command_rejected', `complete expected=${cmd.expected_version} actual=${conv.version}`, at);
      return fail('stale_version', conv);
    }
    if (!allowed(conv.state as string, 'appointment_completed', 'COMPLETED')) return fail('invalid_state', conv);
    try {
      return transaction(db, () => {
        const appt = activeAppointment(cmd.conversation_id);
        if (!appt) throw new DomainError('no_active_appointment');
        move(cmd.conversation_id, 'appointment_completed', 'COMPLETED', at);
        db.prepare("UPDATE appointments SET status = 'COMPLETED', updated_at = ? WHERE appointment_id = ?").run(at, appt.appointment_id);
        db.prepare("UPDATE reminders SET status = 'cancelled' WHERE appointment_id = ? AND status = 'pending'").run(appt.appointment_id);
        const version = bumpVersion(cmd.conversation_id, at);
        insertEvent(
          `appointment.completed:${appt.appointment_id}`,
          'appointment.completed',
          cmd.conversation_id,
          appt.appointment_id,
          { appointment_id: appt.appointment_id, conversation_id: cmd.conversation_id, slot_id: appt.slot_id, service: appt.service },
          at,
        );
        const result = resultFor(cmd.conversation_id, 'COMPLETED', version, { appointment_id: appt.appointment_id });
        storeIdem('complete', cmd.request_id, result, at);
        recordAudit(cmd.conversation_id, 'appointment_completed', appt.appointment_id, at);
        return result;
      });
    } catch (error) {
      if (error instanceof DomainError) {
        recordAudit(cmd.conversation_id, 'complete_rejected', error.code, at);
        return fail(error.code, getConvRow(cmd.conversation_id));
      }
      throw error;
    }
  }

  function handleNoShow(cmd: NoShowCommand): ActionResult {
    const dup = loadIdem('no_show', cmd.request_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const conv = getConvRow(cmd.conversation_id);
    if (!conv) return fail('conversation_not_found');
    if (conv.state === 'NO_SHOW_RECOVERY') {
      recordAudit(cmd.conversation_id, 'no_show_replayed', cmd.request_id, at);
      return { ...resultFor(cmd.conversation_id, 'NO_SHOW_RECOVERY', Number(conv.version), { duplicate: true }), code: '' };
    }
    if (cmd.expected_version !== Number(conv.version)) {
      recordAudit(cmd.conversation_id, 'stale_command_rejected', `no_show expected=${cmd.expected_version} actual=${conv.version}`, at);
      return fail('stale_version', conv);
    }
    if (!allowed(conv.state as string, 'no_show_marked', 'NO_SHOW_RECOVERY')) return fail('invalid_state', conv);
    try {
      return transaction(db, () => {
        const appt = activeAppointment(cmd.conversation_id);
        if (!appt) throw new DomainError('no_active_appointment');
        move(cmd.conversation_id, 'no_show_marked', 'NO_SHOW_RECOVERY', at);
        db.prepare("UPDATE appointments SET status = 'NO_SHOW', updated_at = ? WHERE appointment_id = ?").run(at, appt.appointment_id);
        db.prepare("UPDATE reminders SET status = 'cancelled' WHERE appointment_id = ? AND status = 'pending'").run(appt.appointment_id);
        const version = bumpVersion(cmd.conversation_id, at);
        const recoveryKey = `recovery:${appt.appointment_id}`;
        const claimed = db
          .prepare("INSERT OR IGNORE INTO idempotency_keys (key, scope, result_json, created_at) VALUES (?, 'recovery', '{}', ?)")
          .run(recoveryKey, at);
        if (claimed.changes === 1) {
          insertOutbox(cmd.conversation_id, 'NO_SHOW_RECOVERY', { appointment_id: appt.appointment_id }, at);
        }
        insertEvent(
          `appointment.no_show:${appt.appointment_id}`,
          'appointment.no_show',
          cmd.conversation_id,
          appt.appointment_id,
          { appointment_id: appt.appointment_id, conversation_id: cmd.conversation_id, slot_id: appt.slot_id, service: appt.service },
          at,
        );
        const result = resultFor(cmd.conversation_id, 'NO_SHOW_RECOVERY', version, { appointment_id: appt.appointment_id });
        storeIdem('no_show', cmd.request_id, result, at);
        recordAudit(cmd.conversation_id, 'no_show_recovery_created', appt.appointment_id, at);
        return result;
      });
    } catch (error) {
      if (error instanceof DomainError) {
        recordAudit(cmd.conversation_id, 'no_show_rejected', error.code, at);
        return fail(error.code, getConvRow(cmd.conversation_id));
      }
      throw error;
    }
  }

  function handleTick(cmd: TickCommand): ActionResult {
    const dup = loadIdem('tick', cmd.request_id);
    if (dup) return dup;
    const at = cmd.occurred_at;
    const due = db
      .prepare(
        `SELECT r.*, a.conversation_id AS conversation_id, a.status AS appointment_status, a.slot_id AS slot_id, s.start_at_utc AS start_at_utc
         FROM reminders r
         JOIN appointments a ON a.appointment_id = r.appointment_id
         JOIN slots s ON s.slot_id = a.slot_id
         WHERE r.status = 'pending' AND r.due_at_utc <= ?
         ORDER BY r.due_at_utc, r.reminder_id`,
      )
      .all(at) as Row[];
    let processed = 0;
    for (const reminder of due) {
      const conv = getConvRow(reminder.conversation_id);
      if (
        !conv ||
        reminder.appointment_status !== 'BOOKED' ||
        !['BOOKED', 'REMINDER_SCHEDULED'].includes(conv.state as string)
      ) {
        db.prepare("UPDATE reminders SET status = 'cancelled' WHERE reminder_id = ? AND status = 'pending'").run(reminder.reminder_id);
        continue;
      }
      transaction(db, () => {
        const changed = db
          .prepare("UPDATE reminders SET status = 'sent' WHERE reminder_id = ? AND status = 'pending'")
          .run(reminder.reminder_id);
        if (changed.changes !== 1) return;
        const templateId = TEMPLATE_FOR_KIND[reminder.kind as ReminderKind];
        insertOutbox(reminder.conversation_id, templateId, {
          slot_start: reminder.start_at_utc,
          appointment_id: reminder.appointment_id,
        }, at);
        if (getState(reminder.conversation_id) === 'BOOKED') {
          move(reminder.conversation_id, 'reminder_scheduled', 'REMINDER_SCHEDULED', at);
        } else {
          move(reminder.conversation_id, 'reminder_due', 'REMINDER_SCHEDULED', at);
        }
        bumpVersion(reminder.conversation_id, at);
        recordAudit(reminder.conversation_id, 'reminder_sent', `${reminder.kind}:${reminder.appointment_id}`, at);
        processed += 1;
      });
    }
    const result = { ...emptyResult(), ok: true, version: processed };
    storeIdem('tick', cmd.request_id, result, at);
    return result;
  }

  return {
    handle(raw: FrontDeskCommand | unknown): ActionResult {
      const validation = validateCommand(raw);
      if (!validation.ok) return fail(validation.code);
      const cmd = validation.value;
      switch (cmd.kind) {
        case 'missed_call':
          return handleMissedCall(cmd);
        case 'inbound':
          return handleInbound(cmd);
        case 'book':
          return handleBook(cmd);
        case 'cancel':
          return handleCancel(cmd);
        case 'reschedule':
          return handleReschedule(cmd);
        case 'complete':
          return handleComplete(cmd);
        case 'no_show':
          return handleNoShow(cmd);
        case 'tick':
          return handleTick(cmd);
      }
    },

    addSlot(slot: SlotInput): void {
      db.prepare(
        "INSERT OR REPLACE INTO slots (slot_id, service, start_at_utc, end_at_utc, timezone, status) VALUES (?, ?, ?, ?, ?, 'available')",
      ).run(slot.slot_id, slot.service, slot.start_at_utc, slot.end_at_utc, slot.timezone);
    },

    getConversation(conversationId: string): ConversationRecord | undefined {
      const row = getConvRow(conversationId);
      return row ? mapConversation(row) : undefined;
    },

    listOutbox(conversationId?: string): OutboxRecord[] {
      const rows = (
        conversationId
          ? db.prepare('SELECT * FROM outbox WHERE conversation_id = ? ORDER BY rowid').all(conversationId)
          : db.prepare('SELECT * FROM outbox ORDER BY rowid').all()
      ) as Row[];
      return rows.map((row) => {
        const payload = JSON.parse(row.payload_json as string) as { body?: string };
        return {
          outbox_id: row.outbox_id,
          conversation_id: row.conversation_id,
          template_id: row.template_id,
          body: payload.body ?? '',
          mode: row.mode as 'test',
          status: row.status,
          attempts: Number(row.attempts),
        };
      });
    },

    listAppointments(conversationId?: string): AppointmentRecord[] {
      const rows = (
        conversationId
          ? db.prepare('SELECT * FROM appointments WHERE conversation_id = ? ORDER BY rowid').all(conversationId)
          : db.prepare('SELECT * FROM appointments ORDER BY rowid').all()
      ) as Row[];
      return rows.map((row) => ({
        appointment_id: row.appointment_id,
        conversation_id: row.conversation_id,
        slot_id: row.slot_id,
        service: row.service,
        status: row.status,
        booking_key: row.booking_key,
      }));
    },

    listHandoffs(conversationId: string): HandoffRecord[] {
      return (db.prepare('SELECT * FROM handoffs WHERE conversation_id = ? ORDER BY rowid').all(conversationId) as Row[]).map(
        mapHandoff,
      );
    },

    listReminders(appointmentId: string): ReminderRecord[] {
      return (db.prepare('SELECT * FROM reminders WHERE appointment_id = ? ORDER BY rowid').all(appointmentId) as Row[]).map(
        (row) => ({
          reminder_id: row.reminder_id,
          appointment_id: row.appointment_id,
          kind: row.kind,
          due_at_utc: row.due_at_utc,
          status: row.status,
          idempotency_key: row.idempotency_key,
        }),
      );
    },

    listAudit(conversationId?: string): AuditRecord[] {
      const rows = (
        conversationId
          ? db.prepare('SELECT * FROM audit_log WHERE conversation_id = ? ORDER BY audit_id').all(conversationId)
          : db.prepare('SELECT * FROM audit_log ORDER BY audit_id').all()
      ) as Row[];
      return rows.map((row) => ({
        audit_id: Number(row.audit_id),
        conversation_id: row.conversation_id,
        event: row.event,
        created_at: row.created_at,
      }));
    },

    listCallbackTasks(conversationId?: string): CallbackTaskRecord[] {
      const rows = (
        conversationId
          ? db.prepare('SELECT * FROM callback_tasks WHERE conversation_id = ? ORDER BY rowid').all(conversationId)
          : db.prepare('SELECT * FROM callback_tasks ORDER BY rowid').all()
      ) as Row[];
      return rows.map((row) => ({
        task_id: row.task_id,
        call_id: row.call_id,
        conversation_id: row.conversation_id,
        from_phone: row.from_phone,
        service_hint: row.service_hint,
        status: row.status,
        created_at: row.created_at,
      }));
    },

    listEvents(conversationId?: string): AppointmentEventRecord[] {
      const rows = (
        conversationId
          ? db.prepare('SELECT * FROM events WHERE conversation_id = ? ORDER BY rowid').all(conversationId)
          : db.prepare('SELECT * FROM events ORDER BY rowid').all()
      ) as Row[];
      return rows.map((row) => ({
        event_id: row.event_id,
        event_type: row.event_type,
        conversation_id: row.conversation_id,
        appointment_id: row.appointment_id,
        payload: JSON.parse(row.payload_json as string) as unknown,
        created_at: row.created_at,
      }));
    },

    listHandoffNotifications(conversationId?: string): HandoffNotificationRecord[] {
      const rows = (
        conversationId
          ? db.prepare('SELECT * FROM handoff_notifications WHERE conversation_id = ? ORDER BY rowid').all(conversationId)
          : db.prepare('SELECT * FROM handoff_notifications ORDER BY rowid').all()
      ) as Row[];
      return rows.map((row) => ({
        notification_id: row.notification_id,
        handoff_id: row.handoff_id,
        conversation_id: row.conversation_id,
        status: row.status,
        attempts: Number(row.attempts),
        last_error: row.last_error,
      }));
    },

    listHandoffsAll(): HandoffRecord[] {
      return (db.prepare('SELECT * FROM handoffs ORDER BY rowid').all() as Row[]).map(mapHandoff);
    },

    listSlots(service?: string): SlotRecord[] {
      const rows = (
        service
          ? db.prepare('SELECT s.*, (SELECT COUNT(*) FROM appointments a WHERE a.slot_id = s.slot_id AND a.status != \'CANCELLED\') AS active_count FROM slots s WHERE s.service = ? ORDER BY s.start_at_utc, s.slot_id').all(service)
          : db.prepare('SELECT s.*, (SELECT COUNT(*) FROM appointments a WHERE a.slot_id = s.slot_id AND a.status != \'CANCELLED\') AS active_count FROM slots s ORDER BY s.start_at_utc, s.slot_id').all()
      ) as Row[];
      return rows.map((row) => ({
        slot_id: row.slot_id,
        service: row.service,
        start_at_utc: row.start_at_utc,
        end_at_utc: row.end_at_utc,
        timezone: row.timezone,
        status: row.status,
        available: row.status === 'available' && Number(row.active_count) === 0,
      }));
    },

    retryHandoffNotifications(): number {
      const rows = db
        .prepare("SELECT handoff_id, conversation_id FROM handoff_notifications WHERE status != 'sent' ORDER BY rowid")
        .all() as Row[];
      let sent = 0;
      for (const row of rows) {
        if (attemptNotify(row.handoff_id as string, new Date(now()).toISOString())) sent += 1;
      }
      return sent;
    },

    addDeadLetter(source: string, message: string, payload: unknown): DeadLetterRecord {
      const id = makeId('dl');
      const at = new Date(now()).toISOString();
      db.prepare('INSERT INTO dead_letters (dead_letter_id, source, message, payload_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
        id,
        source,
        message,
        JSON.stringify(payload ?? null),
        at,
      );
      return { dead_letter_id: id, source, message, payload: payload ?? null, created_at: at };
    },

    listDeadLetters(): DeadLetterRecord[] {
      return (db.prepare('SELECT * FROM dead_letters ORDER BY rowid').all() as Row[]).map((row) => ({
        dead_letter_id: row.dead_letter_id,
        source: row.source,
        message: row.message,
        payload: JSON.parse(row.payload_json as string) as unknown,
        created_at: row.created_at,
      }));
    },

    close(): void {
      db.close();
    },
  };
}
