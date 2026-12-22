import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFrontDeskServer } from '../src/server.ts';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CONTROLLER_PORT = Number(process.env.FD_SMOKE_CONTROLLER_PORT ?? 15900);
const N8N_PORT = Number(process.env.FD_SMOKE_N8N_PORT ?? 15930);
const N8N_BROKER_PORT = Number(process.env.FD_SMOKE_BROKER_PORT ?? 15931);
const N8N_PACKAGE = 'n8n@2.50.17';

const delay = (ms: number) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));

function n8nEnv(userFolder: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ['PATH', 'HOME', 'TMPDIR']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return {
    ...env,
    N8N_USER_FOLDER: userFolder,
    N8N_HOST: '127.0.0.1',
    N8N_LISTEN_ADDRESS: '127.0.0.1',
    N8N_PROTOCOL: 'http',
    N8N_PORT: String(N8N_PORT),
    N8N_RUNNERS_BROKER_PORT: String(N8N_BROKER_PORT),
    WEBHOOK_URL: `http://127.0.0.1:${N8N_PORT}/`,
    N8N_DIAGNOSTICS_ENABLED: 'false',
    N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
    N8N_TEMPLATES_ENABLED: 'false',
    N8N_COMMUNITY_PACKAGES_ENABLED: 'false',
  };
}

function runN8n(args: string[], env: NodeJS.ProcessEnv, label: string): void {
  const result = spawnSync('npx', ['--yes', '--offline', N8N_PACKAGE, ...args], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout: 180_000,
  });
  if (result.status !== 0) {
    const detail = `${label} failed (exit ${result.status}): ${(result.stderr || result.stdout || '').slice(-400)}`;
    throw new Error(detail);
  }
  console.log(`n8n ${label}: ok`);
}

function killGroup(pid: number | undefined, signal: NodeJS.Signals): void {
  if (!pid) return;
  try {
    process.kill(-pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

async function waitFor(check: () => Promise<boolean>, label: string, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if (await check()) return;
    } catch {
      // Keep polling until the deadline.
    }
    if (Date.now() > deadline) throw new Error(`timeout waiting for ${label}`);
    await delay(300);
  }
}

async function postJson(url: string, body: unknown): Promise<{ status: number; data: any }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(65_000),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function main(): Promise<void> {
  console.log(`FD-05 n8n smoke: controller 127.0.0.1:${CONTROLLER_PORT}, n8n 127.0.0.1:${N8N_PORT}, package ${N8N_PACKAGE}`);
  const controller = createFrontDeskServer({ seedDemo: true, port: CONTROLLER_PORT });
  const info = await controller.listen(CONTROLLER_PORT);
  console.log(`controller ready at ${info.url} (test mode, demo slots seeded)`);

  const userFolder = mkdtempSync(join(tmpdir(), 'fd-n8n-smoke-'));
  const env = n8nEnv(userFolder);
  let child: ReturnType<typeof spawn> | undefined;

  try {
    runN8n(['import:workflow', '--input', join(ROOT, 'workflows', 'front-desk-errors.json')], env, 'import error workflow');
    runN8n(['import:workflow', '--input', join(ROOT, 'workflows', 'front-desk.json')], env, 'import main workflow');
    runN8n(['publish:workflow', '--id=fdErr0000001'], env, 'publish error workflow');
    runN8n(['publish:workflow', '--id=fdMain000001'], env, 'publish main workflow');

    child = spawn('npx', ['--yes', '--offline', N8N_PACKAGE, 'start'], {
      cwd: ROOT,
      env,
      detached: true,
      stdio: 'ignore',
    });
    await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${N8N_PORT}/healthz/readiness`);
      return response.ok;
    }, 'n8n readiness');
    console.log('n8n ready');

    const occurredAt = new Date().toISOString();
    let inboundResult: any = null;
    await waitFor(async () => {
      const response = await postJson(`http://127.0.0.1:${N8N_PORT}/webhook/fd-inbound`, {
        kind: 'inbound',
        message_id: `smoke-msg-${Date.now()}`,
        conversation_id: 'smoke-conv-1',
        from: '+447700900101',
        channel: 'chat',
        text: "Hi, I'd like to book a botox filler appointment.",
        locale: 'en-GB',
        occurred_at: occurredAt,
        expected_version: 0,
        test_mode: true,
      });
      if (response.status === 200 && response.data?.ok === true) {
        inboundResult = response.data;
        return true;
      }
      return false;
    }, 'inbound webhook execution', 45_000);
    assert.equal(inboundResult.ok, true);
    assert.equal(inboundResult.state, 'SLOT_OFFERED');
    console.log(`inbound webhook via n8n: state=${inboundResult.state} version=${inboundResult.version}`);

    const missed = await postJson(`http://127.0.0.1:${N8N_PORT}/webhook/fd-missed-call`, {
      kind: 'missed_call',
      call_id: `smoke-call-${Date.now()}`,
      from: '+447700900101',
      service_hint: 'SKIN_CONSULT',
      occurred_at: occurredAt,
      test_mode: true,
    });
    assert.equal(missed.status, 200);
    assert.equal(missed.data.ok, true);
    assert.equal(missed.data.state, 'COLLECTING');
    const missedConv = missed.data.conversation_id;
    assert.ok(typeof missedConv === 'string' && missedConv.length > 0);
    const missedState = await (await fetch(`${info.url}/api/state?conversation_id=${encodeURIComponent(missedConv)}`)).json() as any;
    assert.equal(missedState.outbox[0].template_id, 'MISSED_CALL_TEXTBACK');
    console.log(`missed-call webhook via n8n: conversation=${missedConv} template=${missedState.outbox[0].template_id}`);

    const bad = await postJson(`http://127.0.0.1:${N8N_PORT}/webhook/fd-inbound`, { kind: 'inbound', message_id: 'x' });
    assert.ok(bad.status >= 400 || bad.data?.ok === false);
    let deadLetters: any = null;
    await waitFor(async () => {
      const payload = await (await fetch(`${info.url}/api/dead-letters`)).json() as any;
      if (payload.deadLetters.length > 0) {
        deadLetters = payload;
        return true;
      }
      return false;
    }, 'error trigger dead letter', 30_000);
    assert.equal(deadLetters.deadLetters[0].source, 'n8n:front-desk');
    console.log(`error trigger dead letter: source=${deadLetters.deadLetters[0].source}`);

    console.log('PASS: n8n import, publish, readiness, inbound webhook, missed-call webhook, error trigger dead letter');
  } finally {
    killGroup(child?.pid, 'SIGTERM');
    await delay(800);
    killGroup(child?.pid, 'SIGKILL');
    rmSync(userFolder, { recursive: true, force: true });
    await controller.close();
  }
}

main().catch((error) => {
  console.error(`n8n smoke failed: ${(error as Error).message}`);
  process.exitCode = 1;
});
