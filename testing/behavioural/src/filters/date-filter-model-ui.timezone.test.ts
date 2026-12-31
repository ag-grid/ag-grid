import { ColumnFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, IDateFilterParams } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/** What each popup input takes, and the `dateFrom` it writes for it. */
const TYPED: Record<DateType, { inputType: string; value: string; dateFrom: string }> = {
    date: { inputType: 'date', value: '2020-10-10', dateFrom: '2020-10-10' },
    dateString: { inputType: 'date', value: '2020-10-10', dateFrom: '2020-10-10' },
    dateTime: { inputType: 'datetime-local', value: '2020-10-10T23:30:00', dateFrom: '2020-10-10 23:30:00' },
    dateTimeString: { inputType: 'datetime-local', value: '2020-10-10T23:30:00', dateFrom: '2020-10-10 23:30:00' },
};

describeInTimezones('date lock-in: date filter popup model', () => {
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

    // AG-19881
    test.each([
        ['date', '2021-01-01', '2021-01-01'],
        ['dateTime', '2021-01-01T00:30:00', '2021-01-01 00:30:00'],
    ] as const)('minValidYear 2021 on a %s column judges %s by its local year', async (type, value, dateFrom) => {
        const api = await createGrid(type, { minValidYear: 2021 });

        const input = await typeIntoPopup(api, type, value);

        expect(api.getFilterModel()).toEqual({
            [type]: { filterType: 'date', type: 'equals', dateFrom, dateTo: null },
        });
        expect(input.validity.valid).toBe(true);
    });

    // AG-19881
    test("maxValidYear 2020 judges a New Year's Eve time by its local year", async () => {
        const api = await createGrid('dateTime', { maxValidYear: 2020 });

        await typeIntoPopup(api, 'dateTime', '2020-12-31T23:30:00');

        expect(api.getFilterModel()).toEqual({
            dateTime: { filterType: 'date', type: 'equals', dateFrom: '2020-12-31 23:30:00', dateTo: null },
        });
    });

    test('maxValidYear 2020 rejects 2021-01-01 on a date column in every zone', async () => {
        const api = await createGrid('date', { maxValidYear: 2020 });

        await typeIntoPopup(api, 'date', '2021-01-01');

        expect(api.getFilterModel()).toEqual({});
    });

    test("minValidYear 2021 rejects a New Year's Eve 2020 time on a dateTime column in every zone", async () => {
        const api = await createGrid('dateTime', { minValidYear: 2021 });

        await typeIntoPopup(api, 'dateTime', '2020-12-31T23:30:00');

        expect(api.getFilterModel()).toEqual({});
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
