import { ColumnFilterHarness, asyncSetTimeout, firePointerLikeClick } from 'ag-test-utils';

import type { GridApi, SetFilterHandler } from 'ag-grid-community';

import type { TestTimezone } from './timezone-test-utils';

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

/** The instant `2020-10-10T23:30:00Z` written six ways. */
export const SAME_INSTANT_STRINGS = [
    DATE_STRINGS.utc,
    '2020-10-10T23:30:00.000Z',
    '2020-10-11T04:30:00+05:00',
    '2020-10-11T00:30:00+01:00',
    '2020-10-10T16:30:00-07:00',
    '2020-10-11T08:30:00+09:00',
];

/** Local times in October 2020, written without an offset, as the UTC instant each is in the zone. */
export const LOCAL_TIME_INSTANTS: Record<
    TestTimezone,
    Record<'2020-10-10T00:00:00' | '2020-10-10T23:30:00' | '2020-10-11T00:00:00', string>
> = {
    UTC: {
        '2020-10-10T00:00:00': '2020-10-10T00:00:00.000Z',
        '2020-10-10T23:30:00': '2020-10-10T23:30:00.000Z',
        '2020-10-11T00:00:00': '2020-10-11T00:00:00.000Z',
    },
    'America/New_York': {
        '2020-10-10T00:00:00': '2020-10-10T04:00:00.000Z',
        '2020-10-10T23:30:00': '2020-10-11T03:30:00.000Z',
        '2020-10-11T00:00:00': '2020-10-11T04:00:00.000Z',
    },
    'Europe/London': {
        '2020-10-10T00:00:00': '2020-10-09T23:00:00.000Z',
        '2020-10-10T23:30:00': '2020-10-10T22:30:00.000Z',
        '2020-10-11T00:00:00': '2020-10-10T23:00:00.000Z',
    },
    'Asia/Kolkata': {
        '2020-10-10T00:00:00': '2020-10-09T18:30:00.000Z',
        '2020-10-10T23:30:00': '2020-10-10T18:00:00.000Z',
        '2020-10-11T00:00:00': '2020-10-10T18:30:00.000Z',
    },
    'Pacific/Auckland': {
        '2020-10-10T00:00:00': '2020-10-09T11:00:00.000Z',
        '2020-10-10T23:30:00': '2020-10-10T10:30:00.000Z',
        '2020-10-11T00:00:00': '2020-10-10T11:00:00.000Z',
    },
    'America/Santiago': {
        '2020-10-10T00:00:00': '2020-10-10T03:00:00.000Z',
        '2020-10-10T23:30:00': '2020-10-11T02:30:00.000Z',
        '2020-10-11T00:00:00': '2020-10-11T03:00:00.000Z',
    },
};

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

/**
 * The UTC instants of `DST_TIMES`, read as local time. A time in the gap moves forward by the hour skipped; a
 * time in the overlap resolves to its first occurrence, still on the offset before the change.
 */
export const DST_INSTANTS: Record<TestTimezone, { gap: string; overlap: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T07:30:00.000Z', overlap: '2020-11-01T05:30:00.000Z' },
    'Europe/London': { gap: '2020-03-29T01:30:00.000Z', overlap: '2020-10-25T00:30:00.000Z' },
    'Pacific/Auckland': { gap: '2020-09-26T14:30:00.000Z', overlap: '2020-04-04T13:30:00.000Z' },
    'America/Santiago': { gap: '2020-09-06T04:30:00.000Z', overlap: '2020-04-05T02:30:00.000Z' },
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

/**
 * Opens the tree list Set Filter of `colId` from its header, expands every group and maps each rendered leaf, as the
 * `/`-joined labels of its path, to the keys, sorted, that selecting it alone puts in the model. Needs
 * `setupAgTestIds()` and `installFilterLayoutMock()`, tall enough to draw every item.
 */
export async function setFilterTreeLeaves(api: GridApi, colId: string): Promise<Record<string, string[]>> {
    const filter = await ColumnFilterHarness.open(api, colId);
    const popup = document.querySelector<HTMLElement>('.ag-filter-menu')!;
    // The (Select All) row's icon expands every group.
    popup.querySelector<HTMLElement>('.ag-set-filter-group-closed-icon')!.click();
    await asyncSetTimeout(0);

    const items = () =>
        Array.from(popup.querySelectorAll<HTMLElement>('.ag-filter-virtual-list-item')).sort(
            (a, b) => Number(a.getAttribute('aria-posinset')) - Number(b.getAttribute('aria-posinset'))
        );
    const label = (item: HTMLElement) => item.querySelector('.ag-checkbox-label')!.textContent!.trim();
    const level = (item: HTMLElement) =>
        Number((item.closest('[aria-level]') ?? item.querySelector('[aria-level]'))?.getAttribute('aria-level') ?? 1);
    const toggle = async (index: number) => {
        await firePointerLikeClick(items()[index].querySelector<HTMLElement>('input[type="checkbox"]')!);
        await asyncSetTimeout(0);
    };

    const allKeys = (api.getColumnFilterHandler(colId) as SetFilterHandler).getFilterKeys() as string[];
    const rendered = items();
    expect(label(rendered[0])).toBe('(Select All)');
    await toggle(0);

    const leaves: Record<string, string[]> = {};
    const path: string[] = [];
    for (let index = 1; index < rendered.length; index++) {
        const depth = level(rendered[index]);
        path.length = depth - 1;
        path.push(label(rendered[index]));
        if (index + 1 < rendered.length && level(rendered[index + 1]) > depth) {
            continue;
        }
        await toggle(index);
        // Selecting every key leaves no model.
        leaves[path.join('/')] = [...(filter.getModel()?.values ?? allKeys)].sort();
        await toggle(index);
    }
    return leaves;
}
