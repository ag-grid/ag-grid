import type { TestTimezone } from '../timezone-test-utils';

/**
 * Shared fixtures for the date lock-in tests: the behaviour of date values in every grid feature today, run in every
 * `TEST_TIMEZONES` zone. Build local `Date`s inside a test, never at module load: the zone is set per test.
 */

/** The four built-in date cell data types. */
export const DATE_TYPES = ['date', 'dateString', 'dateTime', 'dateTimeString'] as const;
export type DateType = (typeof DATE_TYPES)[number];

/** Date-time strings as data may hold them: date only, both separators, a `Z`, positive and negative offsets. */
export const DATE_STRINGS = {
    dateOnly: '2020-10-10',
    noOffset: '2020-10-10T23:30:00',
    spaceSeparator: '2020-10-10 23:30:00',
    utc: '2020-10-10T23:30:00Z',
    milliseconds: '2020-10-10T23:30:00.123Z',
    positiveOffset: '2020-10-10T23:30:00+05:00',
    negativeOffset: '2020-10-10T23:30:00-07:00',
    shortOffset: '2020-10-10T23:30:00+05',
} as const;

/** A local `Date`, months counted from 1. */
export function local(year: number, month: number, day: number, hours = 0, minutes = 0, seconds = 0): Date {
    return new Date(year, month - 1, day, hours, minutes, seconds);
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Local `yyyy-MM-dd`, or `yyyy-MM-ddTHH:mm:ss` with `includeTime`. */
export function localIso(date: Date, includeTime = false): string {
    const day = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return includeTime ? `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

/**
 * Local wall-clock times next to each zone's DST changes in 2020, as data without an offset holds them. `gap` does not
 * exist locally (clocks jump past it); `overlap` happens twice (clocks go back over it). Zones without DST have none.
 */
export const DST_TIMES: Record<TestTimezone, { gap: string; overlap: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T02:30:00', overlap: '2020-11-01T01:30:00' },
    'Europe/London': { gap: '2020-03-29T01:30:00', overlap: '2020-10-25T01:30:00' },
    'Pacific/Auckland': { gap: '2020-09-27T02:30:00', overlap: '2020-04-05T02:30:00' },
    // Clocks go forward at midnight: 2020-09-06T00:00 is skipped.
    'America/Santiago': { gap: '2020-09-06T00:30:00', overlap: '2020-04-04T23:30:00' },
};

/** What `Date.prototype.toString` appends to a local time in October 2020 in each zone. */
export const TO_STRING_ZONE: Record<TestTimezone, string> = {
    UTC: 'GMT+0000 (Coordinated Universal Time)',
    'America/New_York': 'GMT-0400 (Eastern Daylight Time)',
    'Europe/London': 'GMT+0100 (British Summer Time)',
    'Asia/Kolkata': 'GMT+0530 (India Standard Time)',
    'Pacific/Auckland': 'GMT+1300 (New Zealand Daylight Time)',
    'America/Santiago': 'GMT-0300 (Chile Summer Time)',
};
