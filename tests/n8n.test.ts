import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const main = JSON.parse(readFileSync(join(ROOT, 'workflows', 'front-desk.json'), 'utf8'));
const errors = JSON.parse(readFileSync(join(ROOT, 'workflows', 'front-desk-errors.json'), 'utf8'));
const contractText = readFileSync(join(ROOT, '01_contract', 'conversation.state.json'), 'utf8');

test('n8n workflows cover inbound, missed call, reminder tick, handoff notify and error trigger', () => {
  const nodes = new Map<string, any>(main.nodes.map((node: any) => [node.name, node]));
  const types = main.nodes.map((node: any) => node.type);

  assert.ok(types.includes('n8n-nodes-base.webhook'));
  assert.ok(types.includes('n8n-nodes-base.scheduleTrigger'));
  assert.ok(types.includes('n8n-nodes-base.httpRequest'));
  assert.ok(types.includes('n8n-nodes-base.respondToWebhook'));

  const webhooks = main.nodes.filter((node: any) => node.type === 'n8n-nodes-base.webhook');
  const paths = webhooks.map((node: any) => node.parameters.path).sort();
  assert.deepEqual(paths, ['fd-inbound', 'fd-missed-call']);

  for (const node of main.nodes.filter((n: any) => n.type === 'n8n-nodes-base.httpRequest')) {
    const url = String(node.parameters.url);
    assert.ok(url.startsWith('http://127.0.0.1:15900/'), `loopback controller URL expected, got ${url}`);
  }

  assert.ok(main.nodes.some((node: any) => node.parameters?.url === 'http://127.0.0.1:15900/webhook/inbound'));
  assert.ok(main.nodes.some((node: any) => node.parameters?.url === 'http://127.0.0.1:15900/webhook/missed-call'));
  assert.ok(main.nodes.some((node: any) => node.parameters?.url === 'http://127.0.0.1:15900/webhook/tick'));
  assert.ok(main.nodes.some((node: any) => node.parameters?.url === 'http://127.0.0.1:15900/api/handoffs/notify'));

  assert.equal(main.settings.errorWorkflow, errors.id);
  assert.ok(errors.nodes.some((node: any) => node.type === 'n8n-nodes-base.errorTrigger'));
  assert.ok(
    errors.nodes.some(
      (node: any) => node.type === 'n8n-nodes-base.httpRequest' && node.parameters.url === 'http://127.0.0.1:15900/api/dead-letter',
    ),
  );

  for (const [source, target] of Object.entries(main.connections as Record<string, any>)) {
    assert.ok(nodes.has(source), `connection source missing: ${source}`);
    for (const branch of target.main) {
      for (const edge of branch) assert.ok(nodes.has(edge.node), `connection target missing: ${edge.node}`);
    }
  }
});

test('n8n workflow pins the canonical contract hash', () => {
  const actual = createHash('sha256').update(contractText).digest('hex');
  assert.equal(main.meta.contractSha256, actual);
  assert.equal(main.meta.controllerBaseUrl, 'http://127.0.0.1:15900');
});
