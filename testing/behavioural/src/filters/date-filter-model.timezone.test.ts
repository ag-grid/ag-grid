import { TestGridsManager } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in which rows the Date Filter passes for a model set through the API, on every date cell data type, with
 * rows holding local wall-clock values either side of local midnight. Everything is read as local time, so the
 * result is the same in every zone.
 */

type ModelName = keyof typeof MODELS;

const MODELS = {
    equalsDate: { type: 'equals', dateFrom: '2020-10-10' },
    equalsSpace: { type: 'equals', dateFrom: '2020-10-10 23:30:00' },
    equalsT: { type: 'equals', dateFrom: '2020-10-10T23:30:00' },
    equalsUtc: { type: 'equals', dateFrom: '2020-10-10T23:30:00Z' },
    notEqualDate: { type: 'notEqual', dateFrom: '2020-10-10' },
    lessThanDate: { type: 'lessThan', dateFrom: '2020-10-10' },
    greaterThanDate: { type: 'greaterThan', dateFrom: '2020-10-10' },
    lessThanTime: { type: 'lessThan', dateFrom: '2020-10-10 23:30:00' },
    greaterThanTime: { type: 'greaterThan', dateFrom: '2020-10-10 23:30:00' },
    inRangeDays: { type: 'inRange', dateFrom: '2020-10-10', dateTo: '2020-10-11' },
    inRangeTimes: { type: 'inRange', dateFrom: '2020-10-10 00:30:00', dateTo: '2020-10-10 23:30:00' },
    blank: { type: 'blank' },
    notBlank: { type: 'notBlank' },
} as const;

/** `date`, `dateTime` and `dateTimeString` compare the full local date and time. */
const PASSING_WITH_TIME: Record<ModelName, string[]> = {
    equalsDate: ['b'],
    equalsSpace: ['d'],
    equalsT: ['d'],
    // current behaviour: the `Z` is dropped and the time read as local.
    equalsUtc: ['d'],
    // current behaviour: notEqual leaves out blank rows.
    notEqualDate: ['a', 'c', 'd', 'e'],
    lessThanDate: ['a'],
    // current behaviour: a `date` column displays 2020-10-10 for c and d, yet they are after the date-only filter value.
    greaterThanDate: ['c', 'd', 'e'],
    lessThanTime: ['a', 'b', 'c'],
    greaterThanTime: ['e'],
    // inRange excludes both bounds.
    inRangeDays: ['c', 'd'],
    inRangeTimes: [],
    blank: ['n'],
    notBlank: ['a', 'b', 'c', 'd', 'e'],
};

/** `dateString` holds only a date, which parses to local midnight. */
const PASSING_DATE_STRING: Record<ModelName, string[]> = {
    equalsDate: ['b', 'c', 'd'],
    equalsSpace: [],
    equalsT: [],
    equalsUtc: [],
    notEqualDate: ['a', 'e'],
    lessThanDate: ['a'],
    greaterThanDate: ['e'],
    lessThanTime: ['a', 'b', 'c', 'd'],
    greaterThanTime: ['e'],
    inRangeDays: [],
    inRangeTimes: [],
    blank: ['n'],
    notBlank: ['a', 'b', 'c', 'd', 'e'],
};

const EXPECTED: Record<DateType, Record<ModelName, string[]>> = {
    date: PASSING_WITH_TIME,
    dateTime: PASSING_WITH_TIME,
    dateTimeString: PASSING_WITH_TIME,
    dateString: PASSING_DATE_STRING,
};

describeInTimezones('date lock-in: date filter model', () => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    function localRow(id: string, date: Date | null, dateString: string | null, dateTimeString: string | null) {
        return { id, date, dateTime: date, dateString, dateTimeString };
    }

    async function createGrid(): Promise<GridApi> {
        return gridsManager.createGridAndWait('filterModel', {
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, filter: 'agDateColumnFilter' })),
            rowData: [
                localRow('a', local(2020, 10, 9, 23, 30), '2020-10-09', '2020-10-09T23:30:00'),
                localRow('b', local(2020, 10, 10), '2020-10-10', '2020-10-10T00:00:00'),
                localRow('c', local(2020, 10, 10, 0, 30), '2020-10-10', '2020-10-10T00:30:00'),
                localRow('d', local(2020, 10, 10, 23, 30), '2020-10-10', '2020-10-10T23:30:00'),
                localRow('e', local(2020, 10, 11), '2020-10-11', '2020-10-11T00:00:00'),
                localRow('n', null, null, null),
            ],
            getRowId: (params) => params.data.id,
        });
    }

    function passingIds(api: GridApi): string[] {
        const ids: string[] = [];
        api.forEachNodeAfterFilter((node) => ids.push(node.id!));
        return ids;
    }

    test.each(DATE_TYPES)('%s column passes the rows each model selects', async (type) => {
        const api = await createGrid();

        const passing = Object.fromEntries(
            Object.entries(MODELS).map(([name, model]) => {
                api.setFilterModel({ [type]: { filterType: 'date', ...model } });
                return [name, passingIds(api)];
            })
        );

        expect(passing).toEqual(EXPECTED[type]);
    });

    test.each(DATE_TYPES)('%s column returns the model from getFilterModel as it was set', async (type) => {
        const api = await createGrid();

        for (const model of Object.values(MODELS)) {
            api.setFilterModel({ [type]: { filterType: 'date', ...model } });

            // current behaviour: the model strings, `Z` included, come back untouched; nothing is normalised.
            expect(api.getFilterModel()).toEqual({ [type]: { filterType: 'date', ...model } });
        }
    });
});
