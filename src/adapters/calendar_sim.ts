import type { SlotInput } from '../controller.ts';

export interface CalendarReservationResult {
  ok: boolean;
  code?: string;
}

export interface SimulatedCalendar {
  addSlot(slot: SlotInput): void;
  reserve(slotId: string): CalendarReservationResult;
  release(slotId: string): void;
  failNextTimeout(): void;
  availability(service: string): SlotInput[];
  slots(): SlotInput[];
  reset(): void;
}

// In-memory calendar simulator used as the default calendar adapter.
export function createCalendarSim(initial: SlotInput[] = []): SimulatedCalendar {
  const slots = new Map<string, SlotInput>();
  const booked = new Set<string>();
  let timeoutNext = false;

  for (const slot of initial) {
    slots.set(slot.slot_id, { ...slot });
  }

  return {
    addSlot(slot: SlotInput): void {
      slots.set(slot.slot_id, { ...slot });
      booked.delete(slot.slot_id);
    },
    reserve(slotId: string): CalendarReservationResult {
      if (timeoutNext) {
        timeoutNext = false;
        return { ok: false, code: 'timeout' };
      }
      const slot = slots.get(slotId);
      if (!slot) return { ok: false, code: 'slot_not_found' };
      if (booked.has(slotId)) return { ok: false, code: 'slot_unavailable' };
      booked.add(slotId);
      return { ok: true };
    },
    release(slotId: string): void {
      booked.delete(slotId);
    },
    failNextTimeout(): void {
      timeoutNext = true;
    },
    availability(service: string): SlotInput[] {
      return [...slots.values()]
        .filter((slot) => slot.service === service && !booked.has(slot.slot_id))
        .sort((a, b) => a.start_at_utc.localeCompare(b.start_at_utc));
    },
    slots(): SlotInput[] {
      return [...slots.values()].map((slot) => ({ ...slot }));
    },
    reset(): void {
      booked.clear();
      timeoutNext = false;
    },
  };
}
