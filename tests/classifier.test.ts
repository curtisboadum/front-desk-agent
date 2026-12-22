import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyComposite,
  classifyRules,
  classifyWithOllama,
  isClosedClassification,
} from '../src/adapters/classifier.ts';

test('rule classifier routes intents and services deterministically', () => {
  assert.deepEqual(
    pick(classifyRules('I have a medical question about a diagnosis and dosage.')),
    { intent: 'MEDICAL_QUESTION', service: 'UNKNOWN' },
  );
  assert.deepEqual(
    pick(classifyRules('This is an emergency, I cannot breathe.')),
    { intent: 'EMERGENCY', service: 'UNKNOWN' },
  );
  assert.deepEqual(
    pick(classifyRules('Can I speak to a human receptionist please?')),
    { intent: 'HUMAN_REQUEST', service: 'UNKNOWN' },
  );
  assert.deepEqual(
    pick(classifyRules('Please stop messaging me and opt me out.')),
    { intent: 'OPT_OUT', service: 'UNKNOWN' },
  );
  assert.deepEqual(
    pick(classifyRules('I want to cancel my appointment.')),
    { intent: 'CANCEL', service: 'UNKNOWN' },
  );
  assert.deepEqual(
    pick(classifyRules('Can I reschedule to Friday?')),
    { intent: 'RESCHEDULE', service: 'UNKNOWN' },
  );
  assert.deepEqual(
    pick(classifyRules("Hi, I'd like to book a botox filler appointment.")),
    { intent: 'BOOK', service: 'BOTOX_FILLER' },
  );
  assert.deepEqual(pick(classifyRules('Laser facial please.')), {
    intent: 'OTHER',
    service: 'LASER_FACIAL',
  });
  assert.deepEqual(pick(classifyRules('Book a skin consult.')), {
    intent: 'BOOK',
    service: 'SKIN_CONSULT',
  });
  assert.deepEqual(pick(classifyRules('My boiler needs hvac service.')), {
    intent: 'ASK_SERVICE',
    service: 'HVAC',
  });
  assert.deepEqual(pick(classifyRules('There is a plumbing leak.')), {
    intent: 'OTHER',
    service: 'PLUMBING',
  });
  assert.deepEqual(pick(classifyRules('Hello there.')), {
    intent: 'GREETING',
    service: 'UNKNOWN',
  });
});

function pick(result: { intent: string; service: string }) {
  return { intent: result.intent, service: result.service };
}

test('closed-schema validation rejects invented intents, services and confidence', () => {
  assert.equal(
    isClosedClassification({
      intent: 'BOOK',
      service: 'BOTOX_FILLER',
      confidence: 0.9,
      model_mode: 'rules',
    }),
    true,
  );
  assert.equal(
    isClosedClassification({
      intent: 'GIVE_ADVICE',
      service: 'BOTOX_FILLER',
      confidence: 0.9,
      model_mode: 'ollama',
    }),
    false,
  );
  assert.equal(
    isClosedClassification({
      intent: 'BOOK',
      service: 'BRAIN_SURGERY',
      confidence: 0.9,
      model_mode: 'ollama',
    }),
    false,
  );
  assert.equal(
    isClosedClassification({
      intent: 'BOOK',
      service: 'BOTOX_FILLER',
      confidence: 2,
      model_mode: 'ollama',
    }),
    false,
  );
});

test('optional Ollama classifier is gated, localhost only and fails closed', async (t) => {
  const previous = process.env.ALLOW_REAL_MODEL;
  delete process.env.ALLOW_REAL_MODEL;
  t.after(() => {
    if (previous === undefined) delete process.env.ALLOW_REAL_MODEL;
    else process.env.ALLOW_REAL_MODEL = previous;
  });

  await assert.rejects(() => classifyWithOllama('hello'), /disabled/);
  await assert.rejects(
    () => classifyWithOllama('hello', { allowReal: true, baseUrl: 'https://example.com' }),
    /localhost/,
  );

  const validFetch = (async () =>
    new Response(
      JSON.stringify({
        message: { content: JSON.stringify({ intent: 'BOOK', service: 'BOTOX_FILLER', confidence: 0.92 }) },
      }),
      { status: 200 },
    )) as typeof fetch;
  const result = await classifyWithOllama('hello', {
    allowReal: true,
    fetchImpl: validFetch,
    baseUrl: 'http://127.0.0.1:11434',
  });
  assert.equal(result.model_mode, 'ollama');
  assert.equal(result.intent, 'BOOK');

  const invalidFetch = (async () =>
    new Response(
      JSON.stringify({
        message: { content: JSON.stringify({ intent: 'FREE_TEXT', service: 'BOTOX_FILLER', confidence: 0.9 }) },
      }),
      { status: 200 },
    )) as typeof fetch;
  await assert.rejects(
    () =>
      classifyWithOllama('hello', {
        allowReal: true,
        fetchImpl: invalidFetch,
        baseUrl: 'http://127.0.0.1:11434',
      }),
    /closed-schema/,
  );

  const fallback = await classifyComposite('I have a medical question about a diagnosis.', {
    useOllama: true,
    allowReal: true,
    fetchImpl: (async () => {
      throw new Error('ollama offline');
    }) as typeof fetch,
  });
  assert.equal(fallback.model_mode, 'rules');
  assert.equal(fallback.intent, 'MEDICAL_QUESTION');
});
