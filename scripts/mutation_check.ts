import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface Edit {
  file: string;
  find: string;
  replace: string;
}

interface Mutation {
  id: string;
  name: string;
  test: string;
  edits: Edit[];
}

const MUTATIONS: Mutation[] = [
  {
    id: 'M1',
    name: 'remove handoff guardrail',
    test: 'tests/guardrails.test.ts',
    edits: [
      {
        file: 'src/controller.ts',
        find: `    if (
      classification.intent === 'MEDICAL_QUESTION' ||
      classification.intent === 'EMERGENCY' ||
      classification.intent === 'HUMAN_REQUEST'
    ) {`,
        replace: '    if (false) {',
      },
    ],
  },
  {
    id: 'M2',
    name: 'remove slot uniqueness',
    test: 'tests/adversarial.test.ts',
    edits: [
      {
        file: 'src/db.ts',
        find: 'CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_active_slot',
        replace: 'CREATE INDEX IF NOT EXISTS idx_appointments_active_slot',
      },
      {
        file: 'src/controller.ts',
        find: "        if (clash) throw new DomainError('slot_unavailable');",
        replace: "        if (clash) { /* mutation: slot uniqueness removed */ }",
      },
      {
        file: 'src/controller.ts',
        find: "        if (freshSlot.status !== 'available') throw new DomainError('slot_unavailable');",
        replace: "        if (freshSlot.status !== 'available') { /* mutation: slot status guard removed */ }",
      },
    ],
  },
  {
    id: 'M3',
    name: 'remove reminder dedupe',
    test: 'tests/reminders.test.ts',
    edits: [
      {
        file: 'src/controller.ts',
        find: "WHERE r.status = 'pending' AND r.due_at_utc <= ?",
        replace: "WHERE r.status IN ('pending', 'sent') AND r.due_at_utc <= ?",
      },
      {
        file: 'src/controller.ts',
        find: "UPDATE reminders SET status = 'sent' WHERE reminder_id = ? AND status = 'pending'",
        replace: "UPDATE reminders SET status = 'sent' WHERE reminder_id = ?",
      },
    ],
  },
];

function copyRepo(target: string): void {
  for (const entry of ['src', 'tests', '01_contract', 'fixtures', 'evals', 'scripts', 'workflows']) {
    cpSync(join(ROOT, entry), join(target, entry), { recursive: true });
  }
}

let survived = 0;

for (const mutation of MUTATIONS) {
  const dir = mkdtempSync(join(tmpdir(), `fd-mutation-${mutation.id}-`));
  try {
    copyRepo(dir);
    for (const edit of mutation.edits) {
      const path = join(dir, edit.file);
      const original = readFileSync(path, 'utf8');
      if (!original.includes(edit.find)) {
        throw new Error(`${mutation.id}: mutation target not found in ${edit.file}`);
      }
      const mutated = original.split(edit.find).join(edit.replace);
      writeFileSync(path, mutated);
    }
    const result = spawnSync(process.execPath, ['--test', mutation.test], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 120_000,
    });
    if (result.status === 0) {
      survived += 1;
      console.log(`FAIL ${mutation.id} ${mutation.name}: SURVIVED (${mutation.test} still passed)`);
    } else {
      console.log(`KILLED ${mutation.id} ${mutation.name}: ${mutation.test} failed as required (exit ${result.status})`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (survived > 0) {
  console.error(`mutation check failed: ${survived} mutation(s) survived`);
  process.exitCode = 1;
} else {
  console.log(`mutation check passed: ${MUTATIONS.length}/${MUTATIONS.length} mutations killed`);
}
