import type { ISimpleFilterModelPresetType } from '../iSimpleFilter';
import {
    RelativeDateRangeCache,
    presetDateFilterTypeRelativeFromToMap,
    relativeDateHelperFns,
} from './relativeDateRanges';

type PresetKey = keyof typeof presetDateFilterTypeRelativeFromToMap;
type HelperKey = keyof typeof relativeDateHelperFns;

describe('relative date ranges', () => {
    beforeAll(() => {
        if (typeof navigator === 'undefined') {
            return;
        }

        Object.defineProperty(navigator, 'language', { configurable: true, value: 'en-GB' });
        Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-GB'] });
    });

    const BASE = 'Wed Apr 08 2020 12:34:56 GMT+0000 (Coordinated Universal Time)';

    const ANSWERS = {
        startOfTodayMinus24months: 'Sun Apr 08 2018 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfPreviousYear: 'Tue Jan 01 2019 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfTodayMinus12months: 'Mon Apr 08 2019 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfTodayMinus6months: 'Tue Oct 08 2019 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfCurrentYear: 'Wed Jan 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfPreviousQuarter: 'Wed Jan 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfTodayMinus90days: 'Thu Jan 09 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfPreviousMonth: 'Sun Mar 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfTodayMinus30days: 'Mon Mar 09 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfPreviousWeek: 'Mon Mar 30 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        previousMonth: 'Tue Mar 31 2020',
        previousQuarter: 'Tue Mar 31 2020',
        startOfCurrentQuarter: 'Wed Apr 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfCurrentMonth: 'Wed Apr 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfTodayMinus7days: 'Wed Apr 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        previousWeek: 'Sun Apr 05 2020',
        startOfCurrentWeek: 'Mon Apr 06 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfYesterday: 'Tue Apr 07 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        previousDay: 'Tue Apr 07 2020',
        startOfToday: 'Wed Apr 08 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfTomorrow: 'Thu Apr 09 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfDayAfterTomorrow: 'Fri Apr 10 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfNextWeek: 'Mon Apr 13 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfWeekAfterNext: 'Mon Apr 20 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfNextMonth: 'Fri May 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfMonthAfterNext: 'Mon Jun 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfNextQuarter: 'Wed Jul 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfQuarterAfterNext: 'Thu Oct 01 2020 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfNextYear: 'Fri Jan 01 2021 00:00:00 GMT+0000 (Coordinated Universal Time)',
        startOfYearAfterNext: 'Sat Jan 01 2022 00:00:00 GMT+0000 (Coordinated Universal Time)',
    };

    let FROM: Date;
    let TO: Date;

    beforeEach(() => {
        [FROM, TO] = [new Date(BASE), new Date(BASE)];
    });

    it('validate answers', () =>
        Object.values(ANSWERS).forEach((date, index, arr) => {
            if (arr[index + 1] && new Date(date) > new Date(arr[index + 1])) {
                expect(''.toString()).toBe(`${date.toString()} <= ${arr[index + 1].toString()}`);
            }
        }));

    describe.each<[PresetKey, string[]]>([
        ['today', [ANSWERS.startOfToday, ANSWERS.startOfTomorrow]],
        ['yesterday', [ANSWERS.startOfYesterday, ANSWERS.startOfToday]],
        ['tomorrow', [ANSWERS.startOfTomorrow, ANSWERS.startOfDayAfterTomorrow]],
        ['thisWeek', [ANSWERS.startOfCurrentWeek, ANSWERS.startOfNextWeek]],
        ['lastWeek', [ANSWERS.startOfPreviousWeek, ANSWERS.startOfCurrentWeek]],
        ['nextWeek', [ANSWERS.startOfNextWeek, ANSWERS.startOfWeekAfterNext]],
        ['thisMonth', [ANSWERS.startOfCurrentMonth, ANSWERS.startOfNextMonth]],
        ['lastMonth', [ANSWERS.startOfPreviousMonth, ANSWERS.startOfCurrentMonth]],
        ['nextMonth', [ANSWERS.startOfNextMonth, ANSWERS.startOfMonthAfterNext]],
        ['thisQuarter', [ANSWERS.startOfCurrentQuarter, ANSWERS.startOfNextQuarter]],
        ['lastQuarter', [ANSWERS.startOfPreviousQuarter, ANSWERS.startOfCurrentQuarter]],
        ['nextQuarter', [ANSWERS.startOfNextQuarter, ANSWERS.startOfQuarterAfterNext]],
        ['thisYear', [ANSWERS.startOfCurrentYear, ANSWERS.startOfNextYear]],
        ['lastYear', [ANSWERS.startOfPreviousYear, ANSWERS.startOfCurrentYear]],
        ['nextYear', [ANSWERS.startOfNextYear, ANSWERS.startOfYearAfterNext]],
        ['yearToDate', [ANSWERS.startOfCurrentYear, ANSWERS.startOfTomorrow]],
        ['last7Days', [ANSWERS.startOfTodayMinus7days, ANSWERS.startOfTomorrow]],
        ['last30Days', [ANSWERS.startOfTodayMinus30days, ANSWERS.startOfTomorrow]],
        ['last90Days', [ANSWERS.startOfTodayMinus90days, ANSWERS.startOfTomorrow]],
        ['last6Months', [ANSWERS.startOfTodayMinus6months, ANSWERS.startOfTomorrow]],
        ['last12Months', [ANSWERS.startOfTodayMinus12months, ANSWERS.startOfTomorrow]],
        ['last24Months', [ANSWERS.startOfTodayMinus24months, ANSWERS.startOfTomorrow]],
    ])('%s', (fnName, expected) =>
        it('returns correct from/to', () =>
            expect(
                presetDateFilterTypeRelativeFromToMap[fnName](FROM, TO).map((d: Date) => d.toString())
            ).toStrictEqual(expected))
    );
    describe.each<[HelperKey, string]>([
        ['setStartOfDay', ANSWERS.startOfToday],
        ['setStartOfWeek', ANSWERS.startOfCurrentWeek],
        ['setStartOfNextDay', ANSWERS.startOfTomorrow],
        ['setStartOfNextWeek', ANSWERS.startOfNextWeek],
        ['setStartOfMonth', ANSWERS.startOfCurrentMonth],
        ['setStartOfNextMonth', ANSWERS.startOfNextMonth],
        ['setStartOfQuarter', ANSWERS.startOfCurrentQuarter],
        ['setStartOfNextQuarter', ANSWERS.startOfNextQuarter],
        ['setStartOfYear', ANSWERS.startOfCurrentYear],
        ['setStartOfNextYear', ANSWERS.startOfNextYear],
        ['setPreviousDay', ANSWERS.previousDay],
        ['setPreviousWeek', ANSWERS.previousWeek],
        ['setPreviousMonth', ANSWERS.previousMonth],
        ['setPreviousQuarter', ANSWERS.previousQuarter],
    ])('%s', (fnName, expected) =>
        it('works', () => expect(relativeDateHelperFns[fnName](FROM).toString()).toContain(expected))
    );
});

describe('relative date ranges at the end of a month', () => {
    it('resolves month-based presets to the right range on the 29th-31st', () => {
        // [today, preset, expected from, expected to]; the range is [from, to)
        const cases: [Date, PresetKey, Date, Date][] = [
            // 31 May 2026 (TC1)
            [new Date(2026, 4, 31, 12), 'thisQuarter', new Date(2026, 3, 1), new Date(2026, 6, 1)],
            [new Date(2026, 4, 31, 12), 'lastQuarter', new Date(2026, 0, 1), new Date(2026, 3, 1)],
            [new Date(2026, 4, 31, 12), 'nextQuarter', new Date(2026, 6, 1), new Date(2026, 9, 1)],
            [new Date(2026, 4, 31, 12), 'nextMonth', new Date(2026, 5, 1), new Date(2026, 6, 1)],
            // 31 Aug 2026 (TC2): six months back, clamped to the end of February
            [new Date(2026, 7, 31, 12), 'last6Months', new Date(2026, 1, 28), new Date(2026, 8, 1)],
            // Other days named in the ticket
            [new Date(2026, 6, 31, 12), 'thisQuarter', new Date(2026, 6, 1), new Date(2026, 9, 1)],
            [new Date(2026, 2, 31, 12), 'nextQuarter', new Date(2026, 3, 1), new Date(2026, 6, 1)],
            [new Date(2026, 0, 30, 12), 'nextMonth', new Date(2026, 1, 1), new Date(2026, 2, 1)],
            [new Date(2026, 9, 31, 12), 'nextMonth', new Date(2026, 10, 1), new Date(2026, 11, 1)],
            [new Date(2026, 11, 31, 12), 'last6Months', new Date(2026, 5, 30), new Date(2027, 0, 1)],
            // 29 Feb of a leap year: N years back clamps to 28 Feb; whole-year presets keep the right year
            [new Date(2028, 1, 29, 12), 'last12Months', new Date(2027, 1, 28), new Date(2028, 2, 1)],
            [new Date(2028, 1, 29, 12), 'last24Months', new Date(2026, 1, 28), new Date(2028, 2, 1)],
            [new Date(2028, 1, 29, 12), 'lastYear', new Date(2027, 0, 1), new Date(2028, 0, 1)],
            [new Date(2028, 1, 29, 12), 'nextYear', new Date(2029, 0, 1), new Date(2030, 0, 1)],
        ];

        const toRow = ([now, preset, from, to]: [Date, PresetKey, Date, Date]) =>
            `${now.toDateString()} ${preset}: ${from.toString()} - ${to.toString()}`;
        const actual = cases.map(([now, preset]) => {
            const [from, to] = presetDateFilterTypeRelativeFromToMap[preset](new Date(now), new Date(now));
            return toRow([now, preset, from, to]);
        });

        expect(actual).toEqual(cases.map(toRow));
    });
});

describe('relative date ranges on every day of 2026-2028', () => {
    const originalLocale = (Intl as any).Locale;

    afterEach(() => {
        (Intl as any).Locale = originalLocale;
    });

    /** The ranges documented on `presetDateFilterTypeRelativeFromToMap`, built only from `new Date(y, m, d)`. */
    const referenceRange = (preset: PresetKey, now: Date, firstDayOfWeek: number): [Date, Date] => {
        const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
        const day = (dd: number, mm = m, yy = y) => new Date(yy, mm, dd);
        const weekStart = d - ((now.getDay() - firstDayOfWeek + 7) % 7);
        const quarterStart = Math.floor(m / 3) * 3;
        const monthsAgo = (n: number) => day(Math.min(d, new Date(y, m - n + 1, 0).getDate()), m - n);
        const ranges: Record<PresetKey, () => [Date, Date]> = {
            today: () => [day(d), day(d + 1)],
            yesterday: () => [day(d - 1), day(d)],
            tomorrow: () => [day(d + 1), day(d + 2)],
            thisWeek: () => [day(weekStart), day(weekStart + 7)],
            lastWeek: () => [day(weekStart - 7), day(weekStart)],
            nextWeek: () => [day(weekStart + 7), day(weekStart + 14)],
            thisMonth: () => [day(1), day(1, m + 1)],
            lastMonth: () => [day(1, m - 1), day(1)],
            nextMonth: () => [day(1, m + 1), day(1, m + 2)],
            thisQuarter: () => [day(1, quarterStart), day(1, quarterStart + 3)],
            lastQuarter: () => [day(1, quarterStart - 3), day(1, quarterStart)],
            nextQuarter: () => [day(1, quarterStart + 3), day(1, quarterStart + 6)],
            thisYear: () => [day(1, 0), day(1, 0, y + 1)],
            lastYear: () => [day(1, 0, y - 1), day(1, 0)],
            nextYear: () => [day(1, 0, y + 1), day(1, 0, y + 2)],
            yearToDate: () => [day(1, 0), day(d + 1)],
            last7Days: () => [day(d - 7), day(d + 1)],
            last30Days: () => [day(d - 30), day(d + 1)],
            last90Days: () => [day(d - 90), day(d + 1)],
            last6Months: () => [monthsAgo(6), day(d + 1)],
            last12Months: () => [monthsAgo(12), day(d + 1)],
            last24Months: () => [monthsAgo(24), day(d + 1)],
        };
        return ranges[preset]();
    };

    it.each([0, 1, 6])('match the reference with %i as the first day of the week', async (firstDayOfWeek) => {
        (Intl as any).Locale = class {
            getWeekInfo() {
                return { firstDay: firstDayOfWeek };
            }
        };
        vi.resetModules();
        const { presetDateFilterTypeRelativeFromToMap: rangeFns } = await import('./relativeDateRanges');

        const mismatches: string[] = [];
        for (let now = new Date(2026, 0, 1, 12); now.getFullYear() < 2029; now.setDate(now.getDate() + 1)) {
            for (const preset of Object.keys(rangeFns) as PresetKey[]) {
                const actual = rangeFns[preset](new Date(now), new Date(now)).map((date) => date.toString());
                const expected = referenceRange(preset, now, firstDayOfWeek).map((date) => date.toString());
                if (actual.join() !== expected.join()) {
                    mismatches.push(
                        `${now.toDateString()} ${preset}: ${actual.join(' - ')} != ${expected.join(' - ')}`
                    );
                }
            }
        }

        expect(mismatches).toEqual([]);
    });
});

describe('getFirstDayOfWeek', () => {
    const base = new Date('2020-04-08T12:34:56.000Z');
    const originalLocale = (Intl as any).Locale;
    const originalNavigator = typeof navigator === 'undefined' ? undefined : navigator;

    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        (Intl as any).Locale = originalLocale;
        if (originalNavigator) {
            Object.defineProperty(globalThis, 'navigator', { configurable: true, value: originalNavigator });
        } else {
            delete (globalThis as any).navigator;
        }
    });

    it('uses Intl.Locale.getWeekInfo when available', async () => {
        const getWeekInfo = vi.fn(() => ({ firstDay: 0 }));
        class MockLocale {
            getWeekInfo() {
                return getWeekInfo();
            }
        }

        (Intl as any).Locale = MockLocale;
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: { language: 'en-US', languages: ['en-US'] },
        });

        const { relativeDateHelperFns: helpers } = await import('./relativeDateRanges');
        const result = helpers.setStartOfWeek(new Date(base));
        expect(result.toUTCString()).toContain('Sun, 05 Apr 2020');

        expect(getWeekInfo).toHaveBeenCalledTimes(1);
    });
});

describe('RelativeDateRangeCache', () => {
    const key = 'today' as ISimpleFilterModelPresetType;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(0));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // Start the clock away from midnight: at the epoch an expiry timestamp and an elapsed time are the same
    // number, so a cache that never hits still looks like one that does.
    it.each([
        ['at the epoch', new Date(0), new Date(1000)],
        ['later the same day', new Date('2026-08-10T09:00:00Z'), new Date('2026-08-10T09:00:01Z')],
    ])('returns cached range for the same key before expiry, %s', (_name, start, next) => {
        vi.setSystemTime(start);
        const cache = new RelativeDateRangeCache();
        const rangeFn = vi.fn(() => [new Date(1), new Date(2)] as [Date, Date]);

        const first = cache.getRange(key, rangeFn);
        vi.setSystemTime(next);
        const second = cache.getRange(key, rangeFn);

        expect(rangeFn).toHaveBeenCalledTimes(1);
        expect([first.fromTime, first.toTime]).toStrictEqual([1, 2]);
        expect([second.fromTime, second.toTime]).toStrictEqual([1, 2]);
    });

    // The range reaches a user `comparator` as dates it is free to normalise, so the cache keeps times:
    // there is nothing in it a caller holds a reference to.
    it('caches times rather than the dates the range function built', () => {
        const cache = new RelativeDateRangeCache();
        const built: Date[] = [];
        const rangeFn = vi.fn(() => {
            const range: [Date, Date] = [new Date(1_000), new Date(2_000)];
            built.push(...range);
            return range;
        });

        const cached = cache.getRange(key, rangeFn);
        for (const date of built) {
            date.setTime(999_999);
        }

        expect(Object.values(cached).every((value) => typeof value === 'number')).toBe(true);
        expect([cached.fromTime, cached.toTime]).toStrictEqual([1_000, 2_000]);
    });

    // Built from local parts, since the expiry is the next *local* midnight: pinning the clock to a UTC
    // offset would put the boundary an hour out in any zone the suite is not run in.
    const MIDMORNING = new Date(2026, 7, 10, 9, 0, 0);
    const NEXT_MIDNIGHT = new Date(2026, 7, 11, 0, 0, 0);

    // The ranges are half-open, so the expiry instant already belongs to the day the cached range excludes.
    it('refreshes the cache at the instant it expires', () => {
        vi.setSystemTime(MIDMORNING);
        const cache = new RelativeDateRangeCache();
        const rangeFn = vi.fn(() => [new Date(1), new Date(2)] as [Date, Date]);

        cache.getRange(key, rangeFn);
        vi.setSystemTime(NEXT_MIDNIGHT);
        cache.getRange(key, rangeFn);

        expect(rangeFn).toHaveBeenCalledTimes(2);
    });

    it('refreshes the cache when expired', () => {
        vi.setSystemTime(MIDMORNING);
        const cache = new RelativeDateRangeCache();
        const rangeFn = vi
            .fn()
            .mockImplementationOnce(() => [new Date(1), new Date(2)] as [Date, Date])
            .mockImplementationOnce(() => [new Date(3), new Date(4)] as [Date, Date]);

        const first = cache.getRange(key, rangeFn);

        vi.setSystemTime(new Date(NEXT_MIDNIGHT.getTime() + 1));

        const second = cache.getRange(key, rangeFn);

        expect(rangeFn).toHaveBeenCalledTimes(2);
        expect([first.fromTime, first.toTime]).toStrictEqual([1, 2]);
        expect([second.fromTime, second.toTime]).toStrictEqual([3, 4]);
    });

    it('keeps separate caches per key', () => {
        const cache = new RelativeDateRangeCache();
        const rangeFnToday = vi.fn(() => [new Date(10), new Date(20)] as [Date, Date]);
        const rangeFnYesterday = vi.fn(() => [new Date(30), new Date(40)] as [Date, Date]);

        const today = cache.getRange('today', rangeFnToday);
        const yesterday = cache.getRange('yesterday', rangeFnYesterday);

        expect(rangeFnToday).toHaveBeenCalledTimes(1);
        expect(rangeFnYesterday).toHaveBeenCalledTimes(1);
        expect([today.fromTime, today.toTime]).toStrictEqual([10, 20]);
        expect([yesterday.fromTime, yesterday.toTime]).toStrictEqual([30, 40]);
    });
});
