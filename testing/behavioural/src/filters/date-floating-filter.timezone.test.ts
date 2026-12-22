import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import {
    AllCommunityModule,
    ClientSideRowModelModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in the Date Filter floating filter: the model it writes when a date is typed into it, and what it shows for a
 * model set through the API. Both are the same in every zone.
 */

/** What each floating filter input takes, and the `dateFrom` it writes for it with `enableFilterHandlers: true`. */
const TYPED: Record<DateType, { inputType: string; value: string; dateFrom: string }> = {
    // current behaviour: with filter handlers, the floating filter writes a `T` and a time, even for date-only columns.
    date: { inputType: 'date', value: '2020-10-10', dateFrom: '2020-10-10T00:00:00' },
    dateString: { inputType: 'date', value: '2020-10-10', dateFrom: '2020-10-10T00:00:00' },
    dateTime: { inputType: 'datetime-local', value: '2020-10-10T23:30:00', dateFrom: '2020-10-10T23:30:00' },
    dateTimeString: { inputType: 'datetime-local', value: '2020-10-10T23:30:00', dateFrom: '2020-10-10T23:30:00' },
};

/** The model written by default (no filter handlers): the same as the popup writes. */
const TYPED_LEGACY_DATE_FROM: Record<DateType, string> = {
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
    // current behaviour: the range text has no separator spaces and drops the time.
    inRange: { date: '', text: '2020-10-10-2020-10-11' },
    blank: { date: '', text: 'blank' },
};
const SHOWN_WITH_TIME: Record<ModelName, { date: string; text: string }> = {
    equalsDate: { date: '2020-10-10T00:00', text: '' },
    // current behaviour: the seconds are dropped from the shown time.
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
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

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

    async function typeIntoFloatingFilter(api: GridApi, type: DateType): Promise<void> {
        const { inputType, value } = TYPED[type];
        const { date } = floatingInputs(api, type);

        expect(date.type).toBe(inputType);
        date.value = value;
        date.dispatchEvent(new Event('input', { bubbles: true }));
        date.dispatchEvent(new Event('change', { bubbles: true }));
        await asyncSetTimeout(0);
    }

    test.each(DATE_TYPES)('%s floating filter by default writes the same model as the popup', async (type) => {
        const api = await createGrid(type);

        await typeIntoFloatingFilter(api, type);

        expect(api.getFilterModel()).toEqual({
            [type]: { filterType: 'date', type: 'equals', dateFrom: TYPED_LEGACY_DATE_FROM[type], dateTo: null },
        });
        expect(api.getDisplayedRowCount()).toBe(1);
    });

    test.each(DATE_TYPES)('%s floating filter with filter handlers writes a T and a time', async (type) => {
        const api = await createGrid(type, true);

        await typeIntoFloatingFilter(api, type);

        expect(api.getFilterModel()).toEqual({
            [type]: { filterType: 'date', type: 'equals', dateFrom: TYPED[type].dateFrom },
        });
        expect(api.getDisplayedRowCount()).toBe(1);
    });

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
