import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createFrontDesk } from './controller.ts';
import type { FrontDesk, FrontDeskOptions } from './controller.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const VALIDATION_CODES = new Set([
  'invalid_shape',
  'unknown_field',
  'missing_field',
  'invalid_kind',
  'invalid_type',
  'invalid_identifier',
  'invalid_phone',
  'invalid_channel',
  'invalid_locale',
  'invalid_text',
  'invalid_version',
  'invalid_timestamp',
  'invalid_test_mode',
  'invalid_service_hint',
]);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export interface FrontDeskServerOptions extends FrontDeskOptions {
  host?: string;
  port?: number;
  demoDir?: string;
  seedDemo?: boolean;
}

export interface FrontDeskServer {
  server: Server;
  desk: FrontDesk;
  listen(port?: number): Promise<{ port: number; url: string }>;
  close(): Promise<void>;
}

export function seedDemoSlots(desk: FrontDesk, nowMs: number): void {
  const HOUR = 60 * 60 * 1000;
  const templates: Array<[string, string, number]> = [
    ['slot-botox-1', 'BOTOX_FILLER', 26],
    ['slot-botox-2', 'BOTOX_FILLER', 50],
    ['slot-laser-1', 'LASER_FACIAL', 28],
    ['slot-laser-2', 'LASER_FACIAL', 52],
    ['slot-skin-1', 'SKIN_CONSULT', 30],
    ['slot-skin-2', 'SKIN_CONSULT', 54],
  ];
  for (const [slotId, service, hours] of templates) {
    const startMs = nowMs + hours * HOUR;
    desk.addSlot({
      slot_id: slotId,
      service,
      start_at_utc: new Date(startMs).toISOString(),
      end_at_utc: new Date(startMs + HOUR).toISOString(),
      timezone: 'Europe/London',
    });
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJson(req: IncomingMessage): Promise<{ ok: true; value: any } | { ok: false; code: string }> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > 1_000_000) return { ok: false, code: 'payload_too_large' };
    chunks.push(buffer);
  }
  if (total === 0) return { ok: false, code: 'empty_body' };
  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return { ok: false, code: 'invalid_json' };
  }
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function createFrontDeskServer(options: FrontDeskServerOptions = {}): FrontDeskServer {
  const host = options.host ?? '127.0.0.1';
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error('Front Desk Agent server must bind to a loopback host (127.0.0.1, localhost or ::1)');
  }
  const desk = createFrontDesk(options);
  const demoDir = resolve(options.demoDir ?? join(ROOT, 'demo'));
  if (options.seedDemo) {
    seedDemoSlots(desk, options.now ? options.now() : Date.now());
  }

  const handleCommandResponse = (res: ServerResponse, result: ReturnType<FrontDesk['handle']>): void => {
    const status = !result.ok && VALIDATION_CODES.has(result.code) ? 400 : 200;
    sendJson(res, status, result);
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const method = req.method ?? 'GET';
      const pathname = url.pathname;

      if (method === 'GET' && pathname === '/') {
        res.writeHead(302, { location: '/demo/' });
        res.end();
        return;
      }
      if (method === 'GET' && pathname === '/healthz') {
        sendJson(res, 200, { status: 'ok', mode: 'test', service: 'front-desk-agent' });
        return;
      }
      if (method === 'GET' && (pathname === '/demo' || pathname.startsWith('/demo/'))) {
        const rel = pathname === '/demo' || pathname === '/demo/' ? 'chat.html' : pathname.slice('/demo/'.length);
        const target = resolve(demoDir, normalize(rel));
        const relToDemo = relative(demoDir, target);
        if (relToDemo.startsWith('..') || isAbsolute(relToDemo) || !existsSync(target)) {
          sendJson(res, 404, { ok: false, code: 'not_found' });
          return;
        }
        const content = readFileSync(target);
        res.writeHead(200, {
          'content-type': MIME[extname(target)] ?? 'application/octet-stream',
          'cache-control': 'no-store',
        });
        res.end(content);
        return;
      }
      if (method === 'POST' && (pathname === '/webhook/inbound' || pathname === '/webhook/missed-call' || pathname === '/webhook/tick')) {
        const body = await readJson(req);
        if (!body.ok) {
          sendJson(res, 400, { ok: false, code: body.code });
          return;
        }
        const payload = body.value && typeof body.value === 'object' ? { ...body.value } : body.value;
        if (payload && typeof payload === 'object' && payload.kind === undefined) {
          payload.kind = pathname.endsWith('inbound') ? 'inbound' : pathname.endsWith('missed-call') ? 'missed_call' : 'tick';
        }
        handleCommandResponse(res, desk.handle(payload));
        return;
      }
      if (method === 'POST' && pathname === '/api/command') {
        const body = await readJson(req);
        if (!body.ok) {
          sendJson(res, 400, { ok: false, code: body.code });
          return;
        }
        handleCommandResponse(res, desk.handle(body.value));
        return;
      }
      if (method === 'GET' && pathname === '/api/slots') {
        const service = url.searchParams.get('service') ?? undefined;
        sendJson(res, 200, { slots: desk.listSlots(service) });
        return;
      }
      if (method === 'GET' && pathname === '/api/overview') {
        const handoffs = desk.listHandoffsAll();
        sendJson(res, 200, {
          mode: 'test',
          slots: desk.listSlots(),
          appointments: desk.listAppointments(),
          outboxCount: desk.listOutbox().length,
          events: desk.listEvents(),
          handoffs,
          deadLetters: desk.listDeadLetters(),
        });
        return;
      }
      if (method === 'GET' && pathname === '/api/state') {
        const conversationId = url.searchParams.get('conversation_id') ?? '';
        if (!conversationId) {
          sendJson(res, 400, { ok: false, code: 'missing_conversation_id' });
          return;
        }
        const conversation = desk.getConversation(conversationId);
        const appointments = desk.listAppointments(conversationId);
        const reminders = appointments.flatMap((a) => desk.listReminders(a.appointment_id));
        sendJson(res, 200, {
          mode: 'test',
          conversation: conversation ?? null,
          outbox: desk.listOutbox(conversationId),
          appointments,
          reminders,
          handoffs: desk.listHandoffs(conversationId),
          audit: desk.listAudit(conversationId),
          events: desk.listEvents(conversationId),
        });
        return;
      }
      if (method === 'GET' && pathname === '/api/handoffs') {
        sendJson(res, 200, {
          handoffs: desk.listHandoffsAll().map((handoff) => ({
            ...handoff,
            notifications: desk.listHandoffNotifications(handoff.conversation_id),
          })),
        });
        return;
      }
      if (method === 'POST' && pathname === '/api/handoffs/notify') {
        const sent = desk.retryHandoffNotifications();
        sendJson(res, 200, { ok: true, sent });
        return;
      }
      if (method === 'GET' && pathname === '/api/dead-letters') {
        sendJson(res, 200, { deadLetters: desk.listDeadLetters() });
        return;
      }
      if (method === 'POST' && pathname === '/api/dead-letter') {
        const body = await readJson(req);
        if (!body.ok) {
          sendJson(res, 400, { ok: false, code: body.code });
          return;
        }
        const value = body.value ?? {};
        const source = typeof value.source === 'string' ? value.source.trim() : '';
        const message = typeof value.message === 'string' ? value.message.trim() : '';
        if (!source || source.length > 64 || !message || message.length > 500) {
          sendJson(res, 400, { ok: false, code: 'invalid_dead_letter' });
          return;
        }
        const payload = value.payload ?? null;
        if (JSON.stringify(payload).length > 10_000) {
          sendJson(res, 400, { ok: false, code: 'dead_letter_payload_too_large' });
          return;
        }
        if (desk.listDeadLetters().length >= 500) {
          sendJson(res, 429, { ok: false, code: 'dead_letter_cap_reached' });
          return;
        }
        const record = desk.addDeadLetter(source, message, payload);
        sendJson(res, 201, { ok: true, deadLetter: record });
        return;
      }
      sendJson(res, 404, { ok: false, code: 'not_found' });
    } catch (error) {
      console.error('front-desk server error:', error);
      sendJson(res, 500, { ok: false, code: 'internal_error' });
    }
  });

  return {
    server,
    desk,
    listen(port?: number): Promise<{ port: number; url: string }> {
      return new Promise((resolveListen, rejectListen) => {
        server.once('error', rejectListen);
        server.listen(port ?? options.port ?? 0, host, () => {
          const address = server.address() as AddressInfo;
          resolveListen({ port: address.port, url: `http://127.0.0.1:${address.port}` });
        });
      });
    },
    close(): Promise<void> {
      return new Promise((resolveClose) => {
        server.closeAllConnections?.();
        server.close(() => {
          desk.close();
          resolveClose();
        });
      });
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FD_PORT ?? 15900);
  const app = createFrontDeskServer({
    filename: process.env.FD_DB && process.env.FD_DB.length > 0 ? process.env.FD_DB : ':memory:',
    seedDemo: process.env.FD_SEED_DEMO !== '0',
  });
  const info = await app.listen(port);
  console.log(`front-desk-agent test-mode server listening at ${info.url} (demo: ${info.url}/demo/)`);
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
