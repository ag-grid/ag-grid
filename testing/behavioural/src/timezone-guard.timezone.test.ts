import type { TestTimezone } from './timezone-test-utils';
import { describeInTimezones } from './timezone-test-utils';

/**
 * Guards `describeInTimezones`: each test must really run in its timezone. `process.env.TZ` is ignored in a worker
 * thread, so if this project ever ran in one, every timezone would silently be the one the run started in.
 */
const EXPECTED_OFFSET_MINUTES: Record<TestTimezone, { summer: number; winter: number }> = {
    // `getTimezoneOffset()` is UTC minus local, so west of UTC is positive.
    'America/New_York': { summer: 240, winter: 300 },
    'Asia/Tokyo': { summer: -540, winter: -540 },
    UTC: { summer: 0, winter: 0 },
};

describeInTimezones('timezone guard', (timezone) => {
    test('local time uses the timezone the test runs in', () => {
        const { summer, winter } = EXPECTED_OFFSET_MINUTES[timezone];
        expect(new Date(2020, 9, 10, 10, 10, 10).getTimezoneOffset()).toBe(summer);
        expect(new Date(2020, 0, 10, 10, 10, 10).getTimezoneOffset()).toBe(winter);
        expect(new Date(2020, 9, 10, 10, 10, 10).getTime() - Date.UTC(2020, 9, 10, 10, 10, 10)).toBe(summer * 60_000);
    });
});
