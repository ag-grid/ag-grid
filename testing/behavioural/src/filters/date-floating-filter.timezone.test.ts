import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GridApi } from 'ag-grid-community';
import {
    AllCommunityModule,
    ClientSideRowModelModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { MultiFilterModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const TYPED: Record<DateType, { inputType: string; value: string }> = {
    date: { inputType: 'date', value: '2020-10-10' },
    dateString: { inputType: 'date', value: '2020-10-10' },
    dateTime: { inputType: 'datetime-local', value: '2020-10-10T23:30:00' },
    dateTimeString: { inputType: 'datetime-local', value: '2020-10-10T23:30:00' },
};

/** The model written by default (no filter handlers): the same as the popup writes. */
const EXPECTED_DATE_FROM: Record<DateType, string> = {
    date: '2020-10-10',
    dateString: '2020-10-10',
    dateTime: '2020-10-10 23:30:00',
    dateTimeString: '2020-10-10 23:30:00',
};

const MODELS = {
    equalsDate: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10' },
    equalsTime: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10 23:30:00' },
    inRange: { filterType: 'date', type: 'inRange', dateFrom: '2020-10-10 00:30:00', dateTo: '2020-10-11' },
    blank: { filterType: 'date', type: 'blank' },
} as const;

type ModelName = keyof typeof MODELS;

/** The floating filter's date input value and read-only text for each model. */
const SHOWN_DATE_ONLY: Record<ModelName, { date: string; text: string }> = {
    equalsDate: { date: '2020-10-10', text: '' },
    equalsTime: { date: '2020-10-10', text: '' },
    inRange: { date: '', text: '2020-10-10-2020-10-11' },
    blank: { date: '', text: 'blank' },
};
const SHOWN_WITH_TIME: Record<ModelName, { date: string; text: string }> = {
    equalsDate: { date: '2020-10-10T00:00', text: '' },
    equalsTime: { date: '2020-10-10T23:30', text: '' },
    inRange: { date: '', text: '2020-10-10-2020-10-11' },
    blank: { date: '', text: 'blank' },
};
const SHOWN: Record<DateType, Record<ModelName, { date: string; text: string }>> = {
    date: SHOWN_DATE_ONLY,
    dateString: SHOWN_DATE_ONLY,
    dateTime: SHOWN_WITH_TIME,
    dateTimeString: SHOWN_WITH_TIME,
};

describeInTimezones('date lock-in: date floating filter', () => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, MultiFilterModule],
    });

    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    async function createGrid(type: DateType, enableFilterHandlers?: boolean): Promise<GridApi> {
        const dates: Partial<Record<DateType, Date>> = {
            date: local(2020, 10, 10),
            dateTime: local(2020, 10, 10, 23, 30),
        };
        const value = dates[type] ?? TYPED[type].value;
        const api = await gridsManager.createGridAndWait('floating', {
            enableFilterHandlers,
            columnDefs: [{ field: type, cellDataType: type, filter: 'agDateColumnFilter', floatingFilter: true }],
            rowData: [{ [type]: value }],
        });
        await asyncSetTimeout(0);
        return api;
    }

    function floatingInputs(api: GridApi, colId: string): { date: HTMLInputElement; text: HTMLInputElement } {
        const cell = (getGridElement(api) as HTMLElement).querySelector(
            `[data-testid="${agTestIdFor.floatingFilter(colId)}"]`
        )!;
        return {
            date: cell.querySelector('.ag-date-floating-filter-wrapper input')!,
            text: cell.querySelector('input')!,
        };
    }

    async function typeIntoFloatingFilter(
        api: GridApi,
        colId: string,
        { inputType, value }: { inputType: string; value: string }
    ): Promise<void> {
        const { date } = floatingInputs(api, colId);

        expect(date.type).toBe(inputType);
        date.value = value;
        date.dispatchEvent(new Event('input', { bubbles: true }));
        date.dispatchEvent(new Event('change', { bubbles: true }));
        await asyncSetTimeout(0);
    }

    test.each(DATE_TYPES)('%s floating filter by default writes the same model as the popup', async (type) => {
        const api = await createGrid(type);

        await typeIntoFloatingFilter(api, type, TYPED[type]);

        expect(api.getFilterModel()).toEqual({
            [type]: { filterType: 'date', type: 'equals', dateFrom: EXPECTED_DATE_FROM[type], dateTo: null },
        });
        expect(api.getDisplayedRowCount()).toBe(1);
    });

    test.each(DATE_TYPES)(
        '%s floating filter with filter handlers writes the same model as the popup',
        async (type) => {
            const api = await createGrid(type, true);

            await typeIntoFloatingFilter(api, type, TYPED[type]);

            expect(api.getFilterModel()).toEqual({
                [type]: { filterType: 'date', type: 'equals', dateFrom: EXPECTED_DATE_FROM[type], dateTo: null },
            });
            expect(api.getDisplayedRowCount()).toBe(1);
        }
    );

    async function modelAfterTyping(
        colDef: ColDef,
        value: unknown,
        typed: { inputType: string; value: string },
        enableFilterHandlers?: boolean
    ): Promise<unknown> {
        const api = await gridsManager.createGridAndWait('floating', {
            enableFilterHandlers,
            columnDefs: [{ field: 'value', floatingFilter: true, ...colDef }],
            rowData: [{ value }],
        });
        await asyncSetTimeout(0);
        await typeIntoFloatingFilter(api, 'value', typed);
        const model = api.getFilterModel();
        gridsManager.reset();
        return model;
    }

    const DATE_TYPED = TYPED.date;
    const DATE_TIME_TYPED = TYPED.dateTime;
    const PARITY_CASES: [string, ColDef, unknown, { inputType: string; value: string }, string][] = [
        [
            'dateTime with useIsoSeparator',
            { cellDataType: 'dateTime', filter: 'agDateColumnFilter', filterParams: { useIsoSeparator: true } },
            local(2020, 10, 10, 23, 30),
            DATE_TIME_TYPED,
            '2020-10-10T23:30:00',
        ],
        [
            'date with includeTime: true',
            { cellDataType: 'date', filter: 'agDateColumnFilter', filterParams: { includeTime: true } },
            local(2020, 10, 10),
            DATE_TIME_TYPED,
            '2020-10-10 23:30:00',
        ],
        [
            'dateTime with includeTime: false',
            { cellDataType: 'dateTime', filter: 'agDateColumnFilter', filterParams: { includeTime: false } },
            local(2020, 10, 10, 23, 30),
            DATE_TYPED,
            '2020-10-10',
        ],
        [
            'cellDataType: false',
            { cellDataType: false, filter: 'agDateColumnFilter' },
            local(2020, 10, 10),
            DATE_TYPED,
            '2020-10-10',
        ],
        ['inferred date', { filter: 'agDateColumnFilter' }, local(2020, 10, 10), DATE_TYPED, '2020-10-10'],
        ['inferred dateString', { filter: 'agDateColumnFilter' }, '2020-10-10', DATE_TYPED, '2020-10-10'],
    ];

    test.each(PARITY_CASES)(
        '%s: floating filter writes the same model with and without filter handlers',
        async (_name, colDef, value, typed, dateFrom) => {
            const expected = { value: { filterType: 'date', type: 'equals', dateFrom, dateTo: null } };

            expect(await modelAfterTyping(colDef, value, typed)).toEqual(expected);
            expect(await modelAfterTyping(colDef, value, typed, true)).toEqual(expected);
        }
    );

    test.each(DATE_TYPES)(
        '%s date child of a multi filter writes the same model with and without filter handlers',
        async (type) => {
            const colDef: ColDef = {
                cellDataType: type,
                filter: 'agMultiColumnFilter',
                filterParams: { filters: [{ filter: 'agDateColumnFilter' }] },
            };
            const value =
                type === 'date'
                    ? local(2020, 10, 10)
                    : type === 'dateTime'
                      ? local(2020, 10, 10, 23, 30)
                      : TYPED[type].value;

            const withoutHandlers = await modelAfterTyping(colDef, value, TYPED[type]);
            const withHandlers = await modelAfterTyping(colDef, value, TYPED[type], true);

            expect(withHandlers).toEqual(withoutHandlers);
            expect(JSON.stringify(withHandlers)).toContain(`"dateFrom":"${EXPECTED_DATE_FROM[type]}"`);
        }
    );

    test.each(DATE_TYPES)(
        '%s floating filter with filter handlers replaces dateTo when typing over an API-set model',
        async (type) => {
            const api = await createGrid(type, true);
            api.setFilterModel({ [type]: { ...MODELS.inRange, type: 'equals' } });
            await asyncSetTimeout(0);

            await typeIntoFloatingFilter(api, type, TYPED[type]);

            expect(api.getFilterModel()).toEqual({
                [type]: { filterType: 'date', type: 'equals', dateFrom: EXPECTED_DATE_FROM[type], dateTo: null },
            });
        }
    );

    test.each([
        ['date', '2020-10-10T00:00:00', '2020-10-10'],
        ['dateString', '2020-10-10T00:00:00', '2020-10-10'],
        ['dateTime', '2020-10-10T23:30:00', '2020-10-10T23:30'],
        ['dateTimeString', '2020-10-10T23:30:00', '2020-10-10T23:30'],
    ] as [DateType, string, string][])(
        '%s with filter handlers still applies an old T-separated model',
        async (type, dateFrom, shown) => {
            const api = await createGrid(type, true);

            api.setFilterModel({ [type]: { filterType: 'date', type: 'equals', dateFrom } });
            await asyncSetTimeout(0);

            expect(api.getDisplayedRowCount()).toBe(1);
            expect(floatingInputs(api, type).date.value).toBe(shown);
        }
    );

    test.each(
        DATE_TYPES.flatMap((type): [DateType, boolean | undefined][] => [
            [type, undefined],
            [type, true],
        ])
    )(
        '%s floating filter shows a model set through the API (enableFilterHandlers %s)',
        async (type, enableFilterHandlers) => {
            const api = await createGrid(type, enableFilterHandlers);

            for (const name of Object.keys(MODELS) as ModelName[]) {
                api.setFilterModel({ [type]: MODELS[name] });
                await asyncSetTimeout(0);
                const { date, text } = floatingInputs(api, type);

                expect({ name, date: date.value, text: text.value }).toEqual({ name, ...SHOWN[type][name] });
            }
        }
    );
});
