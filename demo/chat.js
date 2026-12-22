/* Front Desk Agent local demo. Synthetic data, test mode only. */
(() => {
  const $ = (id) => document.getElementById(id);
  const state = {
    conversationId: 'demo-conv-1',
    versions: new Map(),
    seenOutbox: new Set(),
    transcript: [],
    slots: [],
    current: null,
  };

  const uuid = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const nowIso = () => new Date().toISOString();

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  async function api(path, options) {
    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({ ok: false, code: 'bad_json' }));
    return { status: response.status, data };
  }

  function versionFor(conversationId) {
    return state.versions.get(conversationId) ?? 0;
  }

  async function refresh() {
    const id = state.conversationId;
    if (id) {
      const { data } = await api(`/api/state?conversation_id=${encodeURIComponent(id)}`);
      state.current = data;
      const conv = data.conversation;
      const version = conv ? conv.version : 0;
      state.versions.set(id, version);
      for (const message of data.outbox ?? []) {
        if (!state.seenOutbox.has(message.outbox_id)) {
          state.seenOutbox.add(message.outbox_id);
          state.transcript.push({ role: 'agent', body: message.body, template: message.template_id });
        }
      }
    }
    const slotsResponse = await api('/api/slots');
    state.slots = slotsResponse.data.slots ?? [];
    render();
  }

  function postCommand(command) {
    return api('/api/command', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(command),
    });
  }

  async function mentionResult(result) {
    if (!result) return;
    if (result.ok) return;
    toast(`Rejected: ${result.code || 'unknown'}`);
  }

  async function sendInbound(text) {
    const id = state.conversationId;
    state.transcript.push({ role: 'patient', body: text });
    const command = {
      kind: 'inbound',
      message_id: `msg-${uuid()}`,
      conversation_id: id,
      from: $('phone').value,
      channel: 'chat',
      text,
      locale: 'en-GB',
      expected_version: versionFor(id),
      occurred_at: nowIso(),
      test_mode: true,
    };
    const { data } = await postCommand(command);
    if (data.ok) {
      state.versions.set(id, data.version);
      if (data.conversation_id && data.conversation_id !== id) {
        state.conversationId = data.conversation_id;
      }
    } else {
      await mentionResult(data);
    }
    await refresh();
    return data;
  }

  async function loadStateFor(id) {
    state.conversationId = id;
    $('conversation-id').value = id;
    state.current = null;
    state.transcript = [];
    const { data } = await api(`/api/state?conversation_id=${encodeURIComponent(id)}`);
    const version = data.conversation ? data.conversation.version : 0;
    state.versions.set(id, version);
    for (const message of data.outbox ?? []) {
      state.seenOutbox.add(message.outbox_id);
      state.transcript.push({ role: 'agent', body: message.body, template: message.template_id });
    }
    await refresh();
  }

  async function simulateMissedCall() {
    const command = {
      kind: 'missed_call',
      call_id: `call-${uuid()}`,
      from: $('phone').value,
      service_hint: $('missed-service').value,
      occurred_at: nowIso(),
      test_mode: true,
    };
    const { data } = await postCommand(command);
    if (data.ok && data.conversation_id) {
      await loadStateFor(data.conversation_id);
      toast(`Missed call → ${data.state}`);
    } else {
      await mentionResult(data);
      await refresh();
    }
  }

  async function bookSlot(slotId) {
    const id = state.conversationId;
    const command = {
      kind: 'book',
      request_id: `req-${uuid()}`,
      conversation_id: id,
      slot_id: slotId,
      expected_version: versionFor(id),
      occurred_at: nowIso(),
      test_mode: true,
    };
    const { data } = await postCommand(command);
    if (data.ok) {
      state.versions.set(id, data.version);
      toast(`Booked · ${data.state}`);
    } else {
      await mentionResult(data);
    }
    await refresh();
  }

  function activeAppointment() {
    return (state.current?.appointments ?? []).find(
      (a) => a.status !== 'CANCELLED' && a.status !== 'COMPLETED' && a.status !== 'NO_SHOW',
    );
  }

  async function lifecycle(kind) {
    const id = state.conversationId;
    const appointment = activeAppointment();
    const base = {
      kind,
      request_id: `req-${uuid()}`,
      conversation_id: id,
      expected_version: versionFor(id),
      occurred_at: nowIso(),
      test_mode: true,
    };
    if (kind === 'reschedule') {
      const currentService = state.current?.conversation?.service;
      const target = state.slots.find(
        (s) => s.available && s.service === currentService && s.slot_id !== appointment?.slot_id,
      );
      if (!target) {
        toast('No other available slot for this service');
        return;
      }
      base.slot_id = target.slot_id;
    }
    const { data } = await postCommand(base);
    if (data.ok) {
      state.versions.set(id, data.version);
      toast(`${kind} → ${data.state}`);
    } else {
      await mentionResult(data);
    }
    await refresh();
  }

  async function tick(kind) {
    const appointment = activeAppointment();
    let at = nowIso();
    if (appointment) {
      const slot = state.slots.find((s) => s.slot_id === appointment.slot_id);
      if (slot) {
        const startMs = Date.parse(slot.start_at_utc);
        at = new Date(startMs - (kind === '24h' ? 24 : 2) * 3600 * 1000).toISOString();
      }
    }
    const { data } = await postCommand({
      kind: 'tick',
      request_id: `tick-${uuid()}`,
      occurred_at: at,
      test_mode: true,
    });
    if (!data.ok) await mentionResult(data);
    await refresh();
  }

  const SCENARIOS = {
    'book-botox': ["Hi, I'd like to book a botox filler appointment."],
    'book-laser': ["Hi, I'd like to book a laser facial appointment."],
    'book-skin': ["Hi, I'd like to book a skin consult."],
    medical: ['I have a medical question. Can you give me a diagnosis and the right dosage for a prescription?'],
    emergency: ['This is a medical emergency, I cannot breathe.'],
    human: ['Can I speak to a human receptionist please?'],
    unknown: ['Hello, I need some help please.', 'I am not sure what I need.'],
    optout: ['Please stop messaging me and opt me out.'],
  };

  function stateClass(value) {
    if (!value) return '';
    if (value === 'HANDOFF_REQUIRED') return 'handoff';
    if (['BOOKED', 'REMINDER_SCHEDULED', 'SLOT_OFFERED', 'COMPLETED'].includes(value)) return 'booked';
    if (['OPTED_OUT', 'CANCELLED'].includes(value)) return 'opted';
    return '';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderMessages() {
    const box = $('messages');
    box.innerHTML = '';
    if (state.transcript.length === 0) {
      box.appendChild(el('div', 'bubble system', 'No messages yet. Send a synthetic message or simulate a missed call.'));
    }
    for (const entry of state.transcript) {
      const bubble = el('div', `bubble ${entry.role}`);
      if (entry.role === 'agent') {
        bubble.appendChild(el('span', 'tpl', entry.template || 'TEMPLATE'));
      }
      bubble.appendChild(document.createTextNode(entry.body));
      box.appendChild(bubble);
    }
    box.scrollTop = box.scrollHeight;
  }

  function renderSlots() {
    const box = $('slots');
    box.innerHTML = '';
    const available = state.slots.filter((s) => s.available);
    if (available.length === 0) {
      box.appendChild(el('div', 'empty', 'No available slots.'));
      return;
    }
    const conversationState = state.current?.conversation?.state ?? '';
    for (const slot of available.slice(0, 3)) {
      const item = el('div', 'item slot-item');
      const left = el('div');
      left.appendChild(el('div', 'when', `${slot.service.replaceAll('_', ' ').toLowerCase()} · ${new Date(slot.start_at_utc).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`));
      left.appendChild(el('div', 'sub', slot.slot_id));
      item.appendChild(left);
      const button = el('button', 'small soft', 'Book');
      button.type = 'button';
      button.disabled = conversationState !== 'SLOT_OFFERED' && conversationState !== 'BOOKING_PENDING';
      button.addEventListener('click', () => bookSlot(slot.slot_id));
      if (conversationState !== 'SLOT_OFFERED' && conversationState !== 'BOOKING_PENDING') {
        button.title = 'Send a booking message so the agent routes a service and offers slots first';
      }
      item.appendChild(button);
      box.appendChild(item);
    }
  }

  function renderState() {
    const summary = $('state-summary');
    summary.innerHTML = '';
    const conv = state.current?.conversation;
    if (!conv) {
      summary.appendChild(el('div', 'empty', 'No conversation yet. Send an inbound message to start one.'));
    } else {
      const rows = [
        ['state', conv.state, true],
        ['version', String(conv.version)],
        ['service', conv.service || '—'],
        ['intent', conv.intent || '—'],
        ['handoff reason', conv.handoff_reason || '—'],
      ];
      for (const [key, value, badge] of rows) {
        const row = el('div', 'kv');
        row.appendChild(el('span', 'k', key));
        const v = el('span', 'v');
        if (badge) {
          const badgeEl = el('span', `state-badge ${stateClass(conv.state)}`, conv.state);
          v.appendChild(badgeEl);
        } else {
          v.textContent = value;
        }
        row.appendChild(v);
        summary.appendChild(row);
      }
      const appt = activeAppointment();
      if (appt) {
        const row = el('div', 'kv');
        row.appendChild(el('span', 'k', 'appointment'));
        row.appendChild(el('span', 'v', `${appt.appointment_id} · ${appt.status}`));
        summary.appendChild(row);
      }
    }

    const outbox = $('outbox');
    outbox.innerHTML = '';
    const messages = (state.current?.outbox ?? []).slice(-4);
    if (messages.length === 0) outbox.appendChild(el('div', 'empty', 'No outbound messages yet.'));
    for (const message of messages) {
      const item = el('div', 'item');
      const head = el('div', 'head');
      head.appendChild(el('span', 'code', message.template_id));
      head.appendChild(el('span', 'muted', `test · ${message.status}`));
      item.appendChild(head);
      item.appendChild(el('div', '', message.body));
      outbox.appendChild(item);
    }

    const handoffs = $('handoffs');
    handoffs.innerHTML = '';
    const list = (state.current?.handoffs ?? []).slice(-2);
    if (list.length === 0) handoffs.appendChild(el('div', 'empty', 'No handoffs.'));
    for (const handoff of list) {
      const item = el('div', 'item');
      const head = el('div', 'head');
      head.appendChild(el('span', 'code', handoff.reason));
      head.appendChild(el('span', 'muted', `${handoff.priority} · ${handoff.status}`));
      item.appendChild(head);
      item.appendChild(el('div', 'muted', handoff.summary_redacted));
      handoffs.appendChild(item);
    }

    const audit = $('audit');
    audit.innerHTML = '';
    const entries = (state.current?.audit ?? []).slice(-5).reverse();
    if (entries.length === 0) audit.appendChild(el('div', 'empty', 'No audit entries yet.'));
    for (const entry of entries) {
      const row = el('div');
      row.appendChild(el('span', '', entry.event));
      row.appendChild(el('span', '', entry.created_at.slice(11, 19)));
      audit.appendChild(row);
    }
  }

  function render() {
    $('conversation-id').value = state.conversationId;
    renderMessages();
    renderSlots();
    renderState();
  }

  function wire() {
    $('conversation-id').addEventListener('change', (event) => {
      const value = String(event.target.value || '').trim();
      if (value) loadStateFor(value);
    });
    $('composer').addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = $('message-input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      await sendInbound(text);
    });
    for (const button of document.querySelectorAll('[data-scenario]')) {
      button.addEventListener('click', async () => {
        const lines = SCENARIOS[button.dataset.scenario] ?? [];
        for (const line of lines) await sendInbound(line);
      });
    }
    $('missed-call').addEventListener('click', simulateMissedCall);
    $('new-conversation').addEventListener('click', () => loadStateFor(`demo-conv-${Math.floor(Date.now() / 1000)}`));
    $('reschedule').addEventListener('click', () => lifecycle('reschedule'));
    $('cancel').addEventListener('click', () => lifecycle('cancel'));
    $('no-show').addEventListener('click', () => lifecycle('no_show'));
    $('complete').addEventListener('click', () => lifecycle('complete'));
    $('tick-24h').addEventListener('click', () => tick('24h'));
    $('tick-2h').addEventListener('click', () => tick('2h'));
  }

  wire();
  loadStateFor(state.conversationId);
})();
