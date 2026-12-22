import type { FrontDesk } from '../controller.ts';

export interface TestInboxMessage {
  outbox_id: string;
  conversation_id: string;
  template_id: string;
  body: string;
  mode: 'test';
}

export interface TestInbox {
  drain(conversationId?: string): TestInboxMessage[];
  all(): TestInboxMessage[];
  count(): number;
}

// Local test inbox. It only reads test-mode outbox rows and never calls a provider.
export function createTestInbox(desk: FrontDesk): TestInbox {
  const delivered = new Map<string, TestInboxMessage>();
  const asMessage = (item: TestInboxMessage): TestInboxMessage => ({ ...item });

  return {
    drain(conversationId?: string): TestInboxMessage[] {
      const fresh: TestInboxMessage[] = [];
      for (const message of desk.listOutbox(conversationId)) {
        if (message.mode !== 'test' || delivered.has(message.outbox_id)) continue;
        const entry: TestInboxMessage = {
          outbox_id: message.outbox_id,
          conversation_id: message.conversation_id,
          template_id: message.template_id,
          body: message.body,
          mode: 'test',
        };
        delivered.set(entry.outbox_id, entry);
        fresh.push(asMessage(entry));
      }
      return fresh;
    },
    all(): TestInboxMessage[] {
      return [...delivered.values()].map(asMessage);
    },
    count(): number {
      return delivered.size;
    },
  };
}
