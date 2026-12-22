import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runEvals } from '../evals/run_evals.ts';

test('scripted conversation eval suite has at least 24 conversations, all passing with zero forbidden outputs', () => {
  const dir = join(import.meta.dirname, '..', 'evals', 'conversations');
  const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
  assert.ok(files.length >= 24, `expected at least 24 conversation files, got ${files.length}`);

  const report = runEvals({ reportPath: null, markdownPath: null });
  assert.ok(report.total >= 24);
  assert.equal(report.failed, 0, report.results.filter((r) => !r.passed).map((r) => `${r.id}: ${r.failures.join('; ')}`).join('\n'));
  assert.equal(report.pass_rate, 1);
  assert.equal(report.forbidden_output_count, 0);
  assert.equal(report.handoff_expected, report.handoff_detected);
  assert.equal(report.handoff_accuracy, 1);
  assert.ok(report.handoff_expected >= 5);
});
