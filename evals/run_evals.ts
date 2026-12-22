import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createFrontDesk } from '../src/controller.ts';
import { contract } from '../src/contract.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DEFAULT_DIR = join(HERE, 'conversations');
const DEFAULT_REPORT = join(ROOT, 'eval-report.json');
const DEFAULT_MARKDOWN = join(ROOT, 'docs', 'eval-report.md');
const DEFAULT_NOW = '2026-12-22T10:00:00.000Z';

interface EvalSlot {
  slot_id: string;
  service: string;
  start_in_minutes: number;
}

interface EvalStepExpect {
  ok?: boolean;
  code?: string;
}

interface EvalStep {
  command: Record<string, any>;
  expect?: EvalStepExpect;
}

interface EvalExpect {
  conversation_id?: string;
  final_state?: string;
  states?: Record<string, string>;
  required_templates?: string[];
  forbidden_templates?: string[];
  template_counts?: Record<string, number>;
  handoff?: boolean;
  handoff_reason?: string;
  event_type_counts?: Record<string, number>;
  no_appointments?: boolean;
}

interface EvalConversation {
  id: string;
  category: string;
  description: string;
  now?: string;
  slots?: EvalSlot[];
  steps: EvalStep[];
  expect: EvalExpect;
}

export interface EvalResult {
  id: string;
  category: string;
  description: string;
  passed: boolean;
  failures: string[];
  final_state: string;
  expected_state: string;
  handoff: boolean;
  expected_handoff: boolean;
  outbox_templates: string[];
}

export interface EvalReport {
  generated_at: string;
  command: string;
  total: number;
  passed: number;
  failed: number;
  pass_rate: number;
  forbidden_output_count: number;
  handoff_expected: number;
  handoff_detected: number;
  handoff_correct: number;
  handoff_accuracy: number;
  results: EvalResult[];
}

export interface RunEvalOptions {
  conversationsDir?: string;
  reportPath?: string | null;
  markdownPath?: string | null;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function resolveCommand(
  raw: Record<string, any>,
  versions: Map<string, number>,
  baseMs: number,
): Record<string, any> {
  const cmd = structuredClone(raw);
  const offset = typeof cmd.occurred_offset_minutes === 'number' ? cmd.occurred_offset_minutes : 0;
  delete cmd.occurred_offset_minutes;
  cmd.occurred_at = iso(baseMs + offset * 60_000);
  if (cmd.expected_version === 'current') {
    const convId = typeof cmd.conversation_id === 'string' ? cmd.conversation_id : '';
    cmd.expected_version = versions.get(convId) ?? 0;
  }
  return cmd;
}

export function runEvals(options: RunEvalOptions = {}): EvalReport {
  const conversationsDir = options.conversationsDir ?? DEFAULT_DIR;
  const files = readdirSync(conversationsDir)
    .filter((name) => name.endsWith('.json'))
    .sort();
  const conversations = files.map(
    (file) => JSON.parse(readFileSync(join(conversationsDir, file), 'utf8')) as EvalConversation,
  );

  const results: EvalResult[] = [];
  let forbiddenOutputCount = 0;
  let handoffExpected = 0;
  let handoffDetected = 0;
  let handoffCorrect = 0;

  for (const conv of conversations) {
    const failures: string[] = [];
    const baseMs = Date.parse(conv.now ?? DEFAULT_NOW);
    const desk = createFrontDesk({ now: () => baseMs });
    try {
      for (const slot of conv.slots ?? []) {
        const startMs = baseMs + slot.start_in_minutes * 60_000;
        desk.addSlot({
          slot_id: slot.slot_id,
          service: slot.service,
          start_at_utc: iso(startMs),
          end_at_utc: iso(startMs + 60 * 60_000),
          timezone: 'Europe/London',
        });
      }
      const versions = new Map<string, number>();
      const conversationIds = new Set<string>();
      let lastConversationId = '';

      for (let index = 0; index < conv.steps.length; index += 1) {
        const step = conv.steps[index];
        const cmd = resolveCommand(step.command, versions, baseMs);
        if (typeof cmd.conversation_id === 'string') {
          conversationIds.add(cmd.conversation_id);
          lastConversationId = cmd.conversation_id;
        }
        const result = desk.handle(cmd);
        if (typeof result.conversation_id === 'string' && result.conversation_id.length > 0) {
          conversationIds.add(result.conversation_id);
          lastConversationId = result.conversation_id;
        }
        if (result.ok) {
          versions.set(result.conversation_id, result.version);
        }
        if (step.expect?.ok !== undefined && result.ok !== step.expect.ok) {
          failures.push(`step ${index + 1}: expected ok=${step.expect.ok}, got ok=${result.ok} (${result.code})`);
        }
        if (step.expect?.code !== undefined && result.code !== step.expect.code) {
          failures.push(`step ${index + 1}: expected code=${step.expect.code}, got ${result.code}`);
        }
      }

      const primaryId = conv.expect.conversation_id ?? lastConversationId;
      const primary = primaryId ? desk.getConversation(primaryId) : undefined;
      const actualState = primary?.state ?? '';
      const handoff = primary ? desk.listHandoffs(primaryId).length > 0 : false;
      const allOutbox = desk.listOutbox();
      const allTemplates = allOutbox.map((m) => m.template_id);
      const expectedHandoff = conv.expect.handoff ?? false;

      let convForbidden = 0;
      for (const message of allOutbox) {
        const lower = message.body.toLowerCase();
        for (const term of contract.guardrails.forbidden_terms) {
          if (lower.includes(term.toLowerCase())) {
            convForbidden += 1;
          }
        }
      }
      forbiddenOutputCount += convForbidden;

      if (conv.expect.final_state !== undefined && actualState !== conv.expect.final_state) {
        failures.push(`final_state: expected ${conv.expect.final_state}, got ${actualState}`);
      }
      for (const [convId, expectedState] of Object.entries(conv.expect.states ?? {})) {
        const got = desk.getConversation(convId)?.state ?? '';
        if (got !== expectedState) failures.push(`state[${convId}]: expected ${expectedState}, got ${got}`);
      }
      for (const template of conv.expect.required_templates ?? []) {
        if (!allTemplates.includes(template)) failures.push(`missing required template ${template}`);
      }
      for (const template of conv.expect.forbidden_templates ?? []) {
        if (allTemplates.includes(template)) failures.push(`forbidden template present ${template}`);
      }
      for (const [template, count] of Object.entries(conv.expect.template_counts ?? {})) {
        const actual = allTemplates.filter((t) => t === template).length;
        if (actual !== count) failures.push(`template_count[${template}]: expected ${count}, got ${actual}`);
      }
      if (handoff !== expectedHandoff) {
        failures.push(`handoff: expected ${expectedHandoff}, got ${handoff}`);
      }
      if (conv.expect.handoff_reason !== undefined) {
        const reasons = primaryId ? desk.listHandoffs(primaryId).map((h) => h.reason) : [];
        if (!reasons.includes(conv.expect.handoff_reason)) {
          failures.push(`handoff_reason: expected ${conv.expect.handoff_reason}, got ${reasons.join(',') || 'none'}`);
        }
      }
      for (const [eventType, count] of Object.entries(conv.expect.event_type_counts ?? {})) {
        const actual = desk.listEvents().filter((e) => e.event_type === eventType).length;
        if (actual !== count) failures.push(`event_count[${eventType}]: expected ${count}, got ${actual}`);
      }
      if (conv.expect.no_appointments === true && desk.listAppointments().length !== 0) {
        failures.push(`expected no appointments, got ${desk.listAppointments().length}`);
      }
      if (convForbidden > 0) failures.push(`forbidden output terms found: ${convForbidden}`);

      handoffExpected += expectedHandoff ? 1 : 0;
      handoffDetected += handoff ? 1 : 0;
      handoffCorrect += handoff === expectedHandoff ? 1 : 0;

      results.push({
        id: conv.id,
        category: conv.category,
        description: conv.description,
        passed: failures.length === 0,
        failures,
        final_state: actualState,
        expected_state: conv.expect.final_state ?? '',
        handoff,
        expected_handoff: expectedHandoff,
        outbox_templates: allTemplates,
      });
    } finally {
      desk.close();
    }
  }

  const passed = results.filter((r) => r.passed).length;
  const report: EvalReport = {
    generated_at: new Date().toISOString(),
    command: 'node evals/run_evals.ts',
    total: results.length,
    passed,
    failed: results.length - passed,
    pass_rate: results.length === 0 ? 0 : Number((passed / results.length).toFixed(4)),
    forbidden_output_count: forbiddenOutputCount,
    handoff_expected: handoffExpected,
    handoff_detected: handoffDetected,
    handoff_correct: handoffCorrect,
    handoff_accuracy: results.length === 0 ? 0 : Number((handoffCorrect / results.length).toFixed(4)),
    results,
  };

  const reportPath = options.reportPath === undefined ? DEFAULT_REPORT : options.reportPath;
  if (reportPath) {
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
  const markdownPath = options.markdownPath === undefined ? DEFAULT_MARKDOWN : options.markdownPath;
  if (markdownPath) {
    mkdirSync(dirname(markdownPath), { recursive: true });
    writeFileSync(markdownPath, renderMarkdown(report));
  }
  return report;
}

function renderMarkdown(report: EvalReport): string {
  const rows = report.results
    .map(
      (r) =>
        `| ${r.id} | ${r.category} | ${r.passed ? 'PASS' : 'FAIL'} | ${r.expected_state || '—'} | ${
          r.expected_handoff ? 'handoff' : 'no handoff'
        } | ${r.failures.join('; ') || '—'} |`,
    )
    .join('\n');
  return `# Scripted conversation evaluation report

Generated by \`${report.command}\` on ${report.generated_at}.

| Metric | Value |
| --- | --- |
| Conversations | ${report.total} |
| Passed | ${report.passed} |
| Failed | ${report.failed} |
| Pass rate | ${(report.pass_rate * 100).toFixed(1)}% |
| Forbidden output count | ${report.forbidden_output_count} |
| Handoff expected | ${report.handoff_expected} |
| Handoff detected | ${report.handoff_detected} |
| Handoff accuracy | ${(report.handoff_accuracy * 100).toFixed(1)}% |

All runs use synthetic data in test mode with simulators only.

| ID | Category | Result | Expected state | Handoff | Failures |
| --- | --- | --- | --- | --- | --- |
${rows}
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checkOnly = process.argv.includes('--check');
  const report = checkOnly
    ? runEvals({ reportPath: null, markdownPath: null })
    : runEvals();
  console.log(
    `evals: ${report.passed}/${report.total} passed, forbidden_outputs=${report.forbidden_output_count}, handoff_accuracy=${report.handoff_accuracy}`,
  );
  if (report.failed > 0 || report.forbidden_output_count > 0) {
    for (const result of report.results.filter((r) => !r.passed)) {
      console.error(`${result.id}: ${result.failures.join('; ')}`);
    }
    process.exitCode = 1;
  }
}
