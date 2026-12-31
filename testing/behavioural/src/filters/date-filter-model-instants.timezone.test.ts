import { TestGridsManager } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in which rows the Date Filter passes when the rows hold fixed instants rather than local wall-clock values.
 * A `Date` column compares the instant with the model read as local time, so the passing rows depend on the zone. A
 * `dateTimeString` column drops the `Z` from both sides, so it passes the same rows in every zone.
 */

/** Rows `i0` to `i5`, each an instant. */
const INSTANTS = [
    '2020-10-09T23:30:00Z',
    '2020-10-10T00:00:00Z',
    '2020-10-10T00:30:00Z',
    '2020-10-10T12:00:00Z',
    '2020-10-10T23:30:00Z',
    '2020-10-11T00:30:00Z',
];

const MODELS = {
    equalsDate: { type: 'equals', dateFrom: '2020-10-10' },
    equalsUtc: { type: 'equals', dateFrom: '2020-10-10T23:30:00Z' },
    lessThanDate: { type: 'lessThan', dateFrom: '2020-10-10' },
    greaterThanDate: { type: 'greaterThan', dateFrom: '2020-10-10' },
    inRangeDays: { type: 'inRange', dateFrom: '2020-10-10', dateTo: '2020-10-11' },
    inRangeTimes: { type: 'inRange', dateFrom: '2020-10-10 00:30:00', dateTo: '2020-10-10 23:30:00' },
} as const;

type Passing = Record<keyof typeof MODELS, string[]>;

const ALL = ['i0', 'i1', 'i2', 'i3', 'i4', 'i5'];

/** As the instants were local wall-clock times: what UTC passes for a `Date` column, and every zone for strings. */
const PASSING_AS_WALL_CLOCK: Passing = {
    equalsDate: ['i1'],
    equalsUtc: ['i4'],
    lessThanDate: ['i0'],
    greaterThanDate: ['i2', 'i3', 'i4', 'i5'],
    inRangeDays: ['i2', 'i3', 'i4'],
    inRangeTimes: ['i3'],
};

const PASSING_DATE_COLUMN: Record<TestTimezone, Passing> = {
    UTC: PASSING_AS_WALL_CLOCK,
    'America/New_York': {
        equalsDate: [],
        // current behaviour: the `Z` is dropped, so the model names 23:30 local, not the instant i4.
        equalsUtc: [],
        lessThanDate: ['i0', 'i1', 'i2'],
        greaterThanDate: ['i3', 'i4', 'i5'],
        inRangeDays: ['i3', 'i4', 'i5'],
        inRangeTimes: ['i3', 'i4', 'i5'],
    },
    'Europe/London': {
        equalsDate: [],
        equalsUtc: [],
        lessThanDate: [],
        greaterThanDate: ALL,
        inRangeDays: ['i0', 'i1', 'i2', 'i3'],
        inRangeTimes: ['i1', 'i2', 'i3'],
    },
    'Asia/Kolkata': {
        equalsDate: [],
        equalsUtc: [],
        lessThanDate: [],
        greaterThanDate: ALL,
        inRangeDays: ['i0', 'i1', 'i2', 'i3'],
        inRangeTimes: ['i0', 'i1', 'i2', 'i3'],
    },
    'Pacific/Auckland': {
        equalsDate: [],
        equalsUtc: [],
        lessThanDate: [],
        greaterThanDate: ALL,
        inRangeDays: ['i0', 'i1', 'i2'],
        inRangeTimes: ['i0', 'i1', 'i2'],
    },
    'America/Santiago': {
        equalsDate: [],
        equalsUtc: [],
        lessThanDate: ['i0', 'i1', 'i2'],
        greaterThanDate: ['i3', 'i4', 'i5'],
        inRangeDays: ['i3', 'i4', 'i5'],
        inRangeTimes: ['i3', 'i4', 'i5'],
    },
};

describeInTimezones('date lock-in: date filter model on instants', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    async function createGrid(): Promise<GridApi> {
        return gridsManager.createGridAndWait('instants', {
            columnDefs: (['date', 'dateTime', 'dateTimeString'] as const).map((type) => ({
                field: type,
                cellDataType: type,
                filter: 'agDateColumnFilter',
            })),
            rowData: INSTANTS.map((iso, i) => ({
                id: `i${i}`,
                date: new Date(iso),
                dateTime: new Date(iso),
                dateTimeString: iso,
            })),
            getRowId: (params) => params.data.id,
        });
    }

    function passingPerModel(api: GridApi, colId: string): Passing {
        return Object.fromEntries(
            Object.entries(MODELS).map(([name, model]) => {
                api.setFilterModel({ [colId]: { filterType: 'date', ...model } });
                const ids: string[] = [];
                api.forEachNodeAfterFilter((node) => ids.push(node.id!));
                return [name, ids];
            })
        ) as Passing;
    }

    test.each(['date', 'dateTime'])(
        '%s column compares the instant with the model read as local time',
        async (type) => {
            const api = await createGrid();

            expect(passingPerModel(api, type)).toEqual(PASSING_DATE_COLUMN[timezone]);
        }
    );

    test('dateTimeString column drops the Z from the data and passes the same rows in every zone', async () => {
        const api = await createGrid();

        // current behaviour: `2020-10-10T23:30:00Z` in the data is read as 23:30 local, not as the instant.
        expect(passingPerModel(api, 'dateTimeString')).toEqual(PASSING_AS_WALL_CLOCK);
    });
});
