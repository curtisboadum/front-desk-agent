import { contract } from './contract.ts';

type TemplateData = Record<string, string | undefined>;
type TemplateRenderer = (data: TemplateData) => string;

const field = (data: TemplateData, key: string): string => (data[key] ?? '').trim();

export const TEMPLATES: Record<string, TemplateRenderer> = {
  ACK: () => 'Thanks, we received your message.',
  ASK_SERVICE: () =>
    'Which service would you like: botox and filler, laser facial, or a skin consultation?',
  OFFER_SLOTS: (data) => `Available appointments: ${field(data, 'slots')}. Reply with the slot you want.`,
  BOOKING_CONFIRMED: (data) =>
    `Your appointment is booked for ${field(data, 'slot_start')}. Reference ${field(data, 'appointment_id')}.`,
  RESCHEDULE_CONFIRMED: (data) =>
    `Your appointment has been moved to ${field(data, 'slot_start')}. Reference ${field(data, 'appointment_id')}.`,
  CANCEL_CONFIRMED: (data) =>
    `Your appointment has been cancelled. Reference ${field(data, 'appointment_id')}.`,
  REMINDER_24H: (data) =>
    `Reminder: your appointment is tomorrow at ${field(data, 'slot_start')}. Reference ${field(data, 'appointment_id')}.`,
  REMINDER_2H: (data) =>
    `Reminder: your appointment is in 2 hours at ${field(data, 'slot_start')}. Reference ${field(data, 'appointment_id')}.`,
  NO_SHOW_RECOVERY: (data) =>
    `We missed you at your appointment. Rebook here: https://front-desk.test/book?ref=${encodeURIComponent(field(data, 'appointment_id'))}`,
  HANDOFF_ACK: () =>
    'A team member will reply to you shortly. This conversation has been passed to a person.',
  OPT_OUT_ACK: () => 'You have been opted out. You will not receive further automated messages.',
  MISSED_CALL_TEXTBACK: (data) =>
    `Sorry we missed your call. Book here: https://front-desk.test/book?service=${encodeURIComponent(field(data, 'service'))}&ref=${encodeURIComponent(field(data, 'call_id'))}`,
};

export function assertSafeTemplate(templateId: string, body: string): void {
  if (typeof templateId !== 'string' || !contract.templates.includes(templateId)) {
    throw new Error(`unknown template: ${String(templateId)}`);
  }
  if (!TEMPLATES[templateId]) {
    throw new Error(`template renderer missing: ${templateId}`);
  }
  if (typeof body !== 'string' || body.trim().length === 0) {
    throw new Error(`template body is empty: ${templateId}`);
  }
  const lower = body.toLowerCase();
  for (const term of contract.guardrails.forbidden_terms) {
    if (lower.includes(term.toLowerCase())) {
      throw new Error(`template body contains forbidden term "${term}": ${templateId}`);
    }
  }
}

export function renderTemplate(templateId: string, data: TemplateData = {}): string {
  const renderer = TEMPLATES[templateId];
  if (!renderer || !contract.templates.includes(templateId)) {
    throw new Error(`unknown template: ${String(templateId)}`);
  }
  const body = renderer(data);
  assertSafeTemplate(templateId, body);
  return body;
}
