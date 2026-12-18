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
 * Runs each test of the enclosing `describe` with `process.env.TZ` set to `timezone`, and restores the previous value
 * afterwards, including when the test fails. Node reads `TZ` on assignment, so local-time `Date`s built inside the test
 * use it. Build them in the test or a `beforeEach` registered after this call, never at module load.
 *
 * Works only on a process's main thread: name the file `*.timezone.test.ts` so it runs in the `behavioural-timezone`
 * project, whose `forks` pool gives it one. In a worker thread, `process.env.TZ` is ignored.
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
