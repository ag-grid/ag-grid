/**
 * Timezones a timezone-sensitive test runs in:
 * - `UTC`: the zone every other test project is pinned to.
 * - `America/New_York`: west of UTC, northern DST.
 * - `Europe/London`: offset 0 in winter, so it looks like UTC for half the year.
 * - `Asia/Kolkata`: a half-hour offset, no DST.
 * - `Pacific/Auckland`: far east of UTC, southern DST; its calendar date differs from UTC's for half of every day.
 * - `America/Santiago`: DST starts at midnight, so one local midnight a year does not exist.
 */
export const TEST_TIMEZONES = [
    'UTC',
    'America/New_York',
    'Europe/London',
    'Asia/Kolkata',
    'Pacific/Auckland',
    'America/Santiago',
] as const;

export type TestTimezone = (typeof TEST_TIMEZONES)[number];

/**
 * Sets `process.env.TZ` to `timezone` for each test of the enclosing `describe`. Build local `Date`s inside the test,
 * never at module load, and name the file `*.timezone.test.ts`: worker threads ignore `TZ`, the forks pool does not.
 */
export function useTimezone(timezone: string): void {
    let saved: string | undefined;
    beforeEach(() => {
        saved = process.env.TZ;
        process.env.TZ = timezone;
    });
    afterEach(() => {
        if (saved === undefined) {
            delete process.env.TZ;
        } else {
            process.env.TZ = saved;
        }
    });
}

/** `describe` once per `TEST_TIMEZONES` entry, with `useTimezone` applied, so every test runs in each timezone. */
export function describeInTimezones(name: string, fn: (timezone: TestTimezone) => void): void {
    describe.each(TEST_TIMEZONES)(`${name} (TZ=%s)`, (timezone) => {
        useTimezone(timezone);
        fn(timezone);
    });
}
