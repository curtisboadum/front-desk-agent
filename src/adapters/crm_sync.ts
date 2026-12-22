import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppointmentEventRecord } from '../controller.ts';

export type CrmEventPayload = Pick<
  AppointmentEventRecord,
  'event_id' | 'event_type' | 'conversation_id' | 'appointment_id' | 'payload' | 'created_at'
>;

export interface SignedCrmRequest {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: string;
}

export function signCrmBody(signingKey: string, body: string): string {
  return createHmac('sha256', signingKey).update(body).digest('hex');
}

export function verifyCrmSignature(signingKey: string, body: string, signature: string): boolean {
  if (typeof signature !== 'string') return false;
  const hex = signature.startsWith('sha256=') ? signature.slice('sha256='.length) : signature;
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const expected = Buffer.from(signCrmBody(signingKey, body), 'hex');
  const actual = Buffer.from(hex, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface CrmSyncOptions {
  signingKey: string;
  endpoint?: string;
  allowSend?: boolean;
  fetchImpl?: typeof fetch;
}

export interface CrmSyncResult {
  dry_run: boolean;
  prepared: number;
  delivered: number;
}

export interface CrmSync {
  prepare(event: CrmEventPayload): SignedCrmRequest;
  send(events: CrmEventPayload[]): Promise<CrmSyncResult>;
}

function isLoopbackEndpoint(endpoint: string): boolean {
  try {
    const host = new URL(endpoint).hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '::1';
  } catch {
    return false;
  }
}

// CRM sync is dry-run by default. It only sends to a loopback Follow-up Desk
// endpoint when allowSend is explicitly true, and signs the exact request body.
export function createCrmSync(options: CrmSyncOptions): CrmSync {
  if (typeof options.signingKey !== 'string' || options.signingKey.length < 8) {
    throw new Error('CRM sync requires a signing key of at least 8 characters');
  }
  const endpoint = options.endpoint ?? 'http://127.0.0.1:9/front-desk/events';
  const canSend = options.allowSend === true;

  const prepare = (event: CrmEventPayload): SignedCrmRequest => {
    const body = JSON.stringify(event);
    const signature = signCrmBody(options.signingKey, body);
    return {
      url: endpoint,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-frontdesk-signature': `sha256=${signature}`,
        'x-frontdesk-event-id': event.event_id,
      },
      body,
    };
  };

  return {
    prepare,
    async send(events: CrmEventPayload[]): Promise<CrmSyncResult> {
      const requests = events.map(prepare);
      if (!canSend) {
        return { dry_run: true, prepared: requests.length, delivered: 0 };
      }
      if (!isLoopbackEndpoint(endpoint)) {
        throw new Error('CRM sync only sends to a loopback Follow-up Desk endpoint');
      }
      const fetchImpl = options.fetchImpl ?? fetch;
      let delivered = 0;
      for (const request of requests) {
        const response = await fetchImpl(request.url, {
          method: request.method,
          headers: request.headers,
          body: request.body,
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
          throw new Error(`CRM sync failed with HTTP ${response.status}`);
        }
        delivered += 1;
      }
      return { dry_run: false, prepared: requests.length, delivered };
    },
  };
}
