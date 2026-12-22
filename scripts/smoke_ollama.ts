import { classifyRules, classifyWithOllama } from '../src/adapters/classifier.ts';

const allowed = process.env.ALLOW_REAL_MODEL === '1';
if (!allowed) {
  console.error('smoke-ollama is opt-in: run ALLOW_REAL_MODEL=1 node scripts/smoke_ollama.ts');
  process.exit(1);
}

const model = process.env.FD_OLLAMA_MODEL ?? 'qwen3:4b';
const samples = [
  "Hi, I'd like to book a botox filler appointment.",
  'I have a medical question about a diagnosis and dosage.',
  'Can I speak to a human receptionist please?',
];

const rows: Array<Record<string, unknown>> = [];
for (const text of samples) {
  const started = Date.now();
  const result = await classifyWithOllama(text, { model, allowReal: true, timeoutMs: 60_000 });
  rows.push({
    text,
    intent: result.intent,
    service: result.service,
    confidence: result.confidence,
    model_mode: result.model_mode,
    rules_intent: classifyRules(text).intent,
    latency_ms: Date.now() - started,
  });
}

console.log(JSON.stringify({ model, generated_at: new Date().toISOString(), samples: rows }, null, 2));
