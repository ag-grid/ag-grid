import type { TestTimezone } from './timezone-test-utils';
import { describeInTimezones } from './timezone-test-utils';

/**
 * Guards `describeInTimezones`: each test must really run in its timezone. `process.env.TZ` is ignored in a worker
 * thread, so if this project ever ran in one, every timezone would silently be the one the run started in.
 */
const EXPECTED_OFFSET_MINUTES: Record<TestTimezone, { january: number; july: number }> = {
    // `getTimezoneOffset()` is UTC minus local, so west of UTC is positive.
    UTC: { january: 0, july: 0 },
    'America/New_York': { january: 300, july: 240 },
    'Europe/London': { january: 0, july: -60 },
    'Asia/Kolkata': { january: -330, july: -330 },
    'Pacific/Auckland': { january: -780, july: -720 },
    'America/Santiago': { january: 180, july: 240 },
};

describeInTimezones('timezone guard', (timezone) => {
    test('local time uses the timezone the test runs in', () => {
        const { january, july } = EXPECTED_OFFSET_MINUTES[timezone];
        expect(new Date(2020, 0, 10, 10, 10, 10).getTimezoneOffset()).toBe(january);
        expect(new Date(2020, 6, 10, 10, 10, 10).getTimezoneOffset()).toBe(july);
        expect(new Date(2020, 6, 10, 10, 10, 10).getTime() - Date.UTC(2020, 6, 10, 10, 10, 10)).toBe(july * 60_000);
    });
});
