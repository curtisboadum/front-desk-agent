export class GoogleCalendarAdapterDisabledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleCalendarAdapterDisabledError';
  }
}

export interface GoogleTestCalendarEvent {
  summary: string;
  start_at_utc: string;
  end_at_utc: string;
}

export interface GoogleTestCalendarAdapter {
  enabled: boolean;
  calendarId: string;
  writeEvent(event: GoogleTestCalendarEvent): Promise<{ ok: boolean; dry_run: boolean }>;
}

export interface GoogleTestCalendarOptions {
  enabled?: boolean;
  calendarId?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
}

// Optional Google Calendar test adapter. Off by default. It only enables when
// ALLOW_GOOGLE_TEST_CALENDAR=1, enabled=true, an access token is present and
// the target calendar id contains "test". Production-looking ids are refused.
export function createGoogleTestCalendarAdapter(
  options: GoogleTestCalendarOptions = {},
): GoogleTestCalendarAdapter {
  const calendarId = options.calendarId ?? process.env.FD_GOOGLE_TEST_CALENDAR_ID ?? '';
  const envGate = process.env.ALLOW_GOOGLE_TEST_CALENDAR === '1';
  const eligible =
    options.enabled === true &&
    envGate &&
    Boolean(options.accessToken) &&
    calendarId.toLowerCase().includes('test');

  if (!eligible) {
    const deny = async (): Promise<never> => {
      throw new GoogleCalendarAdapterDisabledError(
        'Google Calendar test adapter is disabled: requires explicit opt-in and a dedicated test calendar',
      );
    };
    return { enabled: false, calendarId: '', writeEvent: deny };
  }

  const safeTestCalendar = /test/i.test(calendarId) && !/prod/i.test(calendarId);
  if (!safeTestCalendar) {
    const deny = async (): Promise<never> => {
      throw new GoogleCalendarAdapterDisabledError('refusing to write to a production-looking calendar');
    };
    return { enabled: false, calendarId: '', writeEvent: deny };
  }

  return {
    enabled: true,
    calendarId,
    async writeEvent(event: GoogleTestCalendarEvent): Promise<{ ok: boolean; dry_run: boolean }> {
      const fetchImpl = options.fetchImpl ?? fetch;
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          summary: event.summary,
          start: { dateTime: event.start_at_utc },
          end: { dateTime: event.end_at_utc },
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      return { ok: response.ok, dry_run: false };
    },
  };
}
