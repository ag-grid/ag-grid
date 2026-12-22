import { ColumnFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, IDateFilterParams } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in the model the Date Filter popup writes when a date is typed into it, and how `minValidYear` and
 * `maxValidYear` judge the typed date: by its UTC year, so a local date near New Year counts as the next or previous
 * year in some zones.
 */

/** What each popup input takes, and the `dateFrom` it writes for it. */
const TYPED: Record<DateType, { inputType: string; value: string; dateFrom: string }> = {
    date: { inputType: 'date', value: '2020-10-10', dateFrom: '2020-10-10' },
    dateString: { inputType: 'date', value: '2020-10-10', dateFrom: '2020-10-10' },
    // current behaviour: the popup writes a space separator, the floating filter a `T`.
    dateTime: { inputType: 'datetime-local', value: '2020-10-10T23:30:00', dateFrom: '2020-10-10 23:30:00' },
    dateTimeString: { inputType: 'datetime-local', value: '2020-10-10T23:30:00', dateFrom: '2020-10-10 23:30:00' },
};

/** Zones whose UTC year differs from the local year at the date typed, so the date is rejected. */
const REJECTED_BY_MIN_VALID_YEAR: TestTimezone[] = ['Asia/Kolkata', 'Pacific/Auckland'];
const REJECTED_BY_MAX_VALID_YEAR: TestTimezone[] = ['America/New_York', 'America/Santiago'];

describeInTimezones('date lock-in: date filter popup model', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    async function createGrid(
        type: DateType,
        filterParams?: IDateFilterParams,
        enableFilterHandlers?: boolean
    ): Promise<GridApi> {
        const isDate = type === 'date' || type === 'dateTime';
        return gridsManager.createGridAndWait('popup', {
            enableFilterHandlers,
            columnDefs: [{ field: type, cellDataType: type, filter: 'agDateColumnFilter', filterParams }],
            rowData: [{ [type]: isDate ? local(2020, 10, 10, 23, 30) : TYPED[type].value }],
        });
    }

    async function typeIntoPopup(api: GridApi, colId: string, value: string): Promise<HTMLInputElement> {
        const harness = await ColumnFilterHarness.open(api, colId);
        await harness.setDate(value);
        await asyncSetTimeout(0);
        return harness.input('date');
    }

    test.each(
        DATE_TYPES.flatMap((type): [DateType, boolean | undefined][] => [
            [type, undefined],
            [type, true],
        ])
    )('%s popup writes the typed date as a local date string (enableFilterHandlers %s)', async (type, handlers) => {
        const api = await createGrid(type, undefined, handlers);
        const { inputType, value, dateFrom } = TYPED[type];

        const input = await typeIntoPopup(api, type, value);

        expect(input.type).toBe(inputType);
        expect(api.getFilterModel()).toEqual({
            [type]: { filterType: 'date', type: 'equals', dateFrom, dateTo: null },
        });
    });

    test.each([
        ['date', '2021-01-01', '2021-01-01'],
        ['dateTime', '2021-01-01T00:30:00', '2021-01-01 00:30:00'],
    ] as const)('minValidYear 2021 on a %s column judges %s by its UTC year', async (type, value, dateFrom) => {
        const api = await createGrid(type, { minValidYear: 2021 });

        const input = await typeIntoPopup(api, type, value);

        // current behaviour: east of UTC, local New Year is still the previous year in UTC, so no model is applied.
        expect(api.getFilterModel()).toEqual(
            REJECTED_BY_MIN_VALID_YEAR.includes(timezone)
                ? {}
                : { [type]: { filterType: 'date', type: 'equals', dateFrom, dateTo: null } }
        );
        // current behaviour: the rejection is silent; the input reports itself valid.
        expect(input.validity.valid).toBe(true);
    });

    test("maxValidYear 2020 judges a New Year's Eve time by its UTC year", async () => {
        const api = await createGrid('dateTime', { maxValidYear: 2020 });

        await typeIntoPopup(api, 'dateTime', '2020-12-31T23:30:00');

        // current behaviour: west of UTC, 23:30 on New Year's Eve is already the next year in UTC.
        expect(api.getFilterModel()).toEqual(
            REJECTED_BY_MAX_VALID_YEAR.includes(timezone)
                ? {}
                : { dateTime: { filterType: 'date', type: 'equals', dateFrom: '2020-12-31 23:30:00', dateTo: null } }
        );
    });

    test("maxValidYear 2020 accepts local midnight on New Year's Eve in every zone", async () => {
        const api = await createGrid('date', { maxValidYear: 2020 });

        await typeIntoPopup(api, 'date', '2020-12-31');

        expect(api.getFilterModel()).toEqual({
            date: { filterType: 'date', type: 'equals', dateFrom: '2020-12-31', dateTo: null },
        });
    });

    test('minValidDate compares the local date, so it accepts its own date in every zone', async () => {
        const api = await createGrid('date', { minValidDate: '2021-01-01' });

        await typeIntoPopup(api, 'date', '2021-01-01');

        expect(api.getFilterModel()).toEqual({
            date: { filterType: 'date', type: 'equals', dateFrom: '2021-01-01', dateTo: null },
        });
    });
});
