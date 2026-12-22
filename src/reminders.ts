export type ReminderKind = '24h' | '2h';
export type ReminderTemplateId = 'REMINDER_24H' | 'REMINDER_2H';

export interface PlannedReminder {
  kind: ReminderKind;
  template_id: ReminderTemplateId;
  due_at_utc: string;
  idempotency_key: string;
}

const HOUR_MS = 60 * 60 * 1000;

export const REMINDER_OFFSETS: Record<ReminderKind, number> = {
  '24h': 24 * HOUR_MS,
  '2h': 2 * HOUR_MS,
};

export const TEMPLATE_FOR_KIND: Record<ReminderKind, ReminderTemplateId> = {
  '24h': 'REMINDER_24H',
  '2h': 'REMINDER_2H',
};

export const KIND_FOR_TEMPLATE: Record<ReminderTemplateId, ReminderKind> = {
  REMINDER_24H: '24h',
  REMINDER_2H: '2h',
};

export function reminderKey(appointmentId: string, kind: ReminderKind): string {
  return `${appointmentId}:${kind}`;
}

export function planReminders(
  appointmentId: string,
  startAtUtc: string,
  createdAtMs: number,
): PlannedReminder[] {
  const startMs = Date.parse(startAtUtc);
  if (!Number.isFinite(startMs)) {
    return [];
  }
  const planned: PlannedReminder[] = [];
  for (const kind of ['24h', '2h'] as const) {
    const dueMs = startMs - REMINDER_OFFSETS[kind];
    if (dueMs <= createdAtMs) {
      continue;
    }
    planned.push({
      kind,
      template_id: TEMPLATE_FOR_KIND[kind],
      due_at_utc: new Date(dueMs).toISOString(),
      idempotency_key: reminderKey(appointmentId, kind),
    });
  }
  return planned;
}
