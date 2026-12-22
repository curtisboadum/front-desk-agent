import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createFrontDesk } from '../src/controller.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ITERATIONS = Number(process.env.FD_BENCH_ITERATIONS ?? 200);
const WARMUP = 10;
const T0 = Date.parse('2026-12-22T10:00:00.000Z');
const HOUR = 60 * 60 * 1000;

const desk = createFrontDesk({ now: () => T0 });
const samples = new Map<string, number[]>();

function record(name: string, ms: number, active: boolean): void {
  if (!active) return;
  const list = samples.get(name) ?? [];
  list.push(ms);
  samples.set(name, list);
}

function timed<T>(name: string, active: boolean, fn: () => T): T {
  const started = performance.now();
  const result = fn();
  record(name, performance.now() - started, active);
  return result;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

let completed = 0;
let failedChecks = 0;

for (let i = 0; i < ITERATIONS + WARMUP; i += 1) {
  const active = i >= WARMUP;
  const slotId = `bench-slot-${i}`;
  const convId = `bench-conv-${i}`;
  const startMs = T0 + 48 * HOUR;
  desk.addSlot({
    slot_id: slotId,
    service: 'BOTOX_FILLER',
    start_at_utc: iso(startMs),
    end_at_utc: iso(startMs + HOUR),
    timezone: 'Europe/London',
  });

  const routed = timed('route_and_offer', active, () =>
    desk.handle({
      kind: 'inbound',
      message_id: `bench-msg-${i}-1`,
      conversation_id: convId,
      from: '+447700900101',
      channel: 'chat',
      text: "Hi, I'd like to book a botox filler appointment.",
      locale: 'en-GB',
      occurred_at: iso(T0),
      expected_version: 0,
      test_mode: true,
    }),
  );
  if (!routed.ok || routed.state !== 'SLOT_OFFERED') failedChecks += 1;

  const booked = timed('book', active, () =>
    desk.handle({
      kind: 'book',
      request_id: `bench-book-${i}`,
      conversation_id: convId,
      slot_id: slotId,
      expected_version: routed.version,
      occurred_at: iso(T0),
      test_mode: true,
    }),
  );
  if (!booked.ok || booked.state !== 'BOOKED') failedChecks += 1;

  const tick24 = timed('reminder_tick_24h', active, () =>
    desk.handle({
      kind: 'tick',
      request_id: `bench-tick24-${i}`,
      occurred_at: iso(startMs - 24 * HOUR),
      test_mode: true,
    }),
  );
  if (!tick24.ok) failedChecks += 1;

  const tick2 = timed('reminder_tick_2h', active, () =>
    desk.handle({
      kind: 'tick',
      request_id: `bench-tick2-${i}`,
      occurred_at: iso(startMs - 2 * HOUR),
      test_mode: true,
    }),
  );
  if (!tick2.ok) failedChecks += 1;

  const versionAfterTicks = desk.getConversation(convId)?.version ?? 0;
  const completedResult = timed('complete', active, () =>
    desk.handle({
      kind: 'complete',
      request_id: `bench-complete-${i}`,
      conversation_id: convId,
      expected_version: versionAfterTicks,
      occurred_at: iso(startMs - HOUR),
      test_mode: true,
    }),
  );
  if (!completedResult.ok || completedResult.state !== 'COMPLETED') failedChecks += 1;
  else if (active) completed += 1;
}

desk.close();

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  return {
    count: sorted.length,
    mean_ms: Number(mean.toFixed(3)),
    median_ms: Number(at(50).toFixed(3)),
    p95_ms: Number(at(95).toFixed(3)),
    max_ms: Number(sorted[sorted.length - 1].toFixed(3)),
  };
}

const operations: Record<string, ReturnType<typeof stats>> = {};
for (const [name, values] of samples) {
  operations[name] = stats(values);
}

const report = {
  generated_at: new Date().toISOString(),
  command: 'node scripts/benchmark.ts',
  mode: 'rules',
  storage: 'SQLite in-memory (node:sqlite)',
  iterations: ITERATIONS,
  warmup: WARMUP,
  completed_iterations: completed,
  failed_checks: failedChecks,
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu_model: cpus()[0]?.model ?? 'unknown',
    cpu_count: cpus().length,
    total_memory_gb: Number((totalmem() / 1e9).toFixed(1)),
    date: new Date().toISOString().slice(0, 10),
  },
  operations,
};

const outPath = join(ROOT, 'docs', 'eval-benchmark.json');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

if (failedChecks > 0) {
  console.error(`benchmark failed: ${failedChecks} scenario checks failed`);
  process.exitCode = 1;
} else {
  console.log(`benchmark: ${ITERATIONS} iterations, ${completed} completed flows, 0 failed checks`);
  for (const [name, values] of Object.entries(operations)) {
    console.log(`${name}: median ${values.median_ms} ms, p95 ${values.p95_ms} ms, max ${values.max_ms} ms`);
  }
  console.log(`wrote ${outPath}`);
}
