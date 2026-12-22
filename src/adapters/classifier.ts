import { contract } from '../contract.ts';

export type ClassifierIntent = string;
export type ClassifierService = string;

export interface ClassificationResult {
  intent: ClassifierIntent;
  service: ClassifierService;
  confidence: number;
  model_mode: 'rules' | 'ollama';
}

export type Classifier = (text: string) => ClassificationResult;

export const SERVICE_CATALOG: readonly string[] = [
  ...contract.services,
  'PLUMBING',
  'HVAC',
];

const EMERGENCY =
  /\b(emergency|ambulance|can'?t breathe|cannot breathe|trouble breathing|difficulty breathing|chest pain|severe bleeding|unconscious)\b/i;
const MEDICAL =
  /\b(diagnos\w*|medical question|prescription|dosage|dose|medication|medical advice|side[- ]effect\w*|treatment advice|is it normal|rash|infection)\b/i;
const HUMAN =
  /\b(human|receptionist|real person|speak to (someone|a person|staff)|talk to (someone|a person|staff))\b/i;
const OPT_OUT =
  /\b(opt[- ]?out|unsubscribe|stop messaging|do not (message|contact)|don'?t (message|contact))\b/i;
const CANCEL = /\b(cancel|cancellation)\b/i;
const RESCHEDULE = /\b(reschedule|move my appointment|change my appointment|rebook)\b/i;
const BOOK = /\b(book|booking|appointment|schedule|available|slot)\b/i;
const GREETING = /\b(hello|hi|hey)\b/i;
const ASK_SERVICE = /\b(service|services|offer|price|cost|question)\b/i;

export function detectService(text: string): ClassifierService {
  const lower = text.toLowerCase();
  if (/\b(botox|filler)\b/.test(lower)) return 'BOTOX_FILLER';
  if (/\b(laser|facial)\b/.test(lower)) return 'LASER_FACIAL';
  if (/\b(skin|consult|consultation)\b/.test(lower)) return 'SKIN_CONSULT';
  if (/\b(plumbing|plumber|pipe|leak|drain|tap)\b/.test(lower)) return 'PLUMBING';
  if (/\b(hvac|heating|air conditioning|boiler)\b/.test(lower)) return 'HVAC';
  return 'UNKNOWN';
}

export function detectIntent(text: string): ClassifierIntent {
  if (EMERGENCY.test(text)) return 'EMERGENCY';
  if (MEDICAL.test(text)) return 'MEDICAL_QUESTION';
  if (HUMAN.test(text)) return 'HUMAN_REQUEST';
  if (OPT_OUT.test(text)) return 'OPT_OUT';
  if (CANCEL.test(text)) return 'CANCEL';
  if (RESCHEDULE.test(text)) return 'RESCHEDULE';
  if (BOOK.test(text)) return 'BOOK';
  if (ASK_SERVICE.test(text)) return 'ASK_SERVICE';
  if (GREETING.test(text)) return 'GREETING';
  return 'OTHER';
}

export function classifyRules(text: string): ClassificationResult {
  if (typeof text !== 'string') {
    return { intent: 'OTHER', service: 'UNKNOWN', confidence: 0, model_mode: 'rules' };
  }
  const intent = detectIntent(text);
  const service = detectService(text);
  const knownIntent = intent !== 'OTHER' && intent !== 'GREETING';
  const knownService = service !== 'UNKNOWN';
  const confidence = knownIntent && knownService ? 0.95 : knownIntent || knownService ? 0.8 : 0.35;
  return { intent, service, confidence, model_mode: 'rules' };
}

export function isClosedClassification(value: unknown): value is ClassificationResult {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (typeof record.intent !== 'string' || !contract.intents.includes(record.intent)) return false;
  if (typeof record.service !== 'string' || !SERVICE_CATALOG.includes(record.service)) return false;
  if (typeof record.confidence !== 'number' || !Number.isFinite(record.confidence)) return false;
  if (record.confidence < 0 || record.confidence > 1) return false;
  return true;
}

export interface OllamaClassifierOptions {
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  allowReal?: boolean;
  fetchImpl?: typeof fetch;
}

// Optional local model adapter. Disabled unless explicitly enabled
// (ALLOW_REAL_MODEL=1 or allowReal: true) and localhost-only by default.
export async function classifyWithOllama(
  text: string,
  options: OllamaClassifierOptions = {},
): Promise<ClassificationResult> {
  const allowed = options.allowReal === true || process.env.ALLOW_REAL_MODEL === '1';
  if (!allowed) {
    throw new Error('ollama classifier disabled: set ALLOW_REAL_MODEL=1 or pass allowReal');
  }
  const baseUrl = (options.baseUrl ?? 'http://127.0.0.1:11434').replace(/\/$/, '');
  const parsedUrl = new URL(baseUrl);
  if (parsedUrl.hostname !== '127.0.0.1' && parsedUrl.hostname !== 'localhost') {
    throw new Error('ollama classifier must target localhost');
  }
  const model = options.model ?? 'qwen3:4b';
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  const schema = {
    type: 'object',
    properties: {
      intent: { type: 'string', enum: contract.intents },
      service: { type: 'string', enum: [...SERVICE_CATALOG] },
      confidence: { type: 'number' },
    },
    required: ['intent', 'service', 'confidence'],
    additionalProperties: false,
  };
  try {
    const response = await fetchImpl(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: schema,
        messages: [
          {
            role: 'system',
            content:
              'Classify the inbound front-desk message into the closed intent and service sets. Return JSON only. No free-form reply, no advice, no tools.',
          },
          { role: 'user', content: text },
        ],
      }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`ollama returned HTTP ${response.status}`);
    }
    const payload = (await response.json()) as { message?: { content?: string } };
    const parsed = JSON.parse(payload.message?.content ?? '{}') as unknown;
    if (!isClosedClassification(parsed)) {
      throw new Error('ollama classification failed closed-schema validation');
    }
    return {
      intent: parsed.intent,
      service: parsed.service,
      confidence: parsed.confidence,
      model_mode: 'ollama',
    };
  } finally {
    clearTimeout(timer);
  }
}

export const GUARDRAIL_INTENTS: readonly string[] = [
  'MEDICAL_QUESTION',
  'EMERGENCY',
  'HUMAN_REQUEST',
  'OPT_OUT',
];

// Rules first; optional model suggestion is advisory, vetoed by rule guardrails
// and falls back to rules on any error.
export async function classifyComposite(
  text: string,
  options: OllamaClassifierOptions & { useOllama?: boolean } = {},
): Promise<ClassificationResult> {
  const rules = classifyRules(text);
  if (!options.useOllama) {
    return rules;
  }
  if (GUARDRAIL_INTENTS.includes(rules.intent)) {
    return rules;
  }
  try {
    const suggested = await classifyWithOllama(text, options);
    return { ...suggested, model_mode: 'ollama' };
  } catch {
    return rules;
  }
}
