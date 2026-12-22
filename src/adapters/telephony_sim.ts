import type { ActionResult, FrontDesk } from '../controller.ts';
import type { MissedCallCommand } from '../contract.ts';

export interface SimulatedCall {
  call_id: string;
  from: string;
  service_hint: string;
  occurred_at: string;
}

// Telephony is simulated only. test_mode is always true; nothing dials or sends.
export function missedCallCommand(call: SimulatedCall): MissedCallCommand {
  return {
    kind: 'missed_call',
    call_id: call.call_id,
    from: call.from,
    service_hint: call.service_hint,
    occurred_at: call.occurred_at,
    test_mode: true,
  };
}

export function simulateMissedCall(desk: FrontDesk, call: SimulatedCall): ActionResult {
  return desk.handle(missedCallCommand(call));
}
