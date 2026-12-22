import { TestGridsManager } from 'ag-test-utils';
import { it } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import { DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/** Rows `i0` to `i4`, each an instant. */
const INSTANTS = [
    '2020-10-09T23:30:00Z',
    '2020-10-10T00:30:00Z',
    '2020-10-10T12:00:00Z',
    '2020-10-10T23:30:00Z',
    '2020-10-11T00:30:00Z',
];

/** Now, for the presets: still 10 October in every zone but Auckland, where it is already 01:00 on the 11th. */
const NOW = '2020-10-10T12:00:00Z';

const PRESETS = ['today', 'yesterday', 'tomorrow'] as const;
type Passing = Record<(typeof PRESETS)[number], string[]>;

const PASSING_DATE_COLUMN: Record<TestTimezone, Passing> = {
    UTC: { today: ['i1', 'i2', 'i3'], yesterday: ['i0'], tomorrow: ['i4'] },
    'America/New_York': { today: ['i2', 'i3', 'i4'], yesterday: ['i0', 'i1'], tomorrow: [] },
    'Europe/London': { today: ['i0', 'i1', 'i2'], yesterday: [], tomorrow: ['i3', 'i4'] },
    'Asia/Kolkata': { today: ['i0', 'i1', 'i2'], yesterday: [], tomorrow: ['i3', 'i4'] },
    'Pacific/Auckland': { today: ['i2', 'i3', 'i4'], yesterday: ['i0', 'i1'], tomorrow: [] },
    'America/Santiago': { today: ['i2', 'i3', 'i4'], yesterday: ['i0', 'i1'], tomorrow: [] },
};

/** String columns read the `Z` away, so only the local date of now moves the result. */
const PASSING_STRING_COLUMN: Record<TestTimezone, Passing> = {
    UTC: { today: ['i1', 'i2', 'i3'], yesterday: ['i0'], tomorrow: ['i4'] },
    'America/New_York': { today: ['i1', 'i2', 'i3'], yesterday: ['i0'], tomorrow: ['i4'] },
    'Europe/London': { today: ['i1', 'i2', 'i3'], yesterday: ['i0'], tomorrow: ['i4'] },
    'Asia/Kolkata': { today: ['i1', 'i2', 'i3'], yesterday: ['i0'], tomorrow: ['i4'] },
    'Pacific/Auckland': { today: ['i4'], yesterday: ['i1', 'i2', 'i3'], tomorrow: [] },
    'America/Santiago': { today: ['i1', 'i2', 'i3'], yesterday: ['i0'], tomorrow: ['i4'] },
};

describeInTimezones('date lock-in: date filter presets and DST', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => {
        vi.useRealTimers();
        gridsManager.reset();
    });

    function passingIds(api: GridApi): string[] {
        const ids: string[] = [];
        api.forEachNodeAfterFilter((node) => ids.push(node.id!));
        return ids;
    }

    async function createPresetGrid(): Promise<GridApi> {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(NOW));
        const filterParams = { filterOptions: [...PRESETS] };
        return gridsManager.createGridAndWait('presets', {
            columnDefs: (['date', 'dateString', 'dateTimeString'] as const).map((type) => ({
                field: type,
                cellDataType: type,
                filter: 'agDateColumnFilter',
                filterParams,
            })),
            rowData: INSTANTS.map((iso, i) => ({
                id: `i${i}`,
                date: new Date(iso),
                dateString: iso.slice(0, 10),
                dateTimeString: iso,
            })),
            getRowId: (params) => params.data.id,
        });
    }

    function passingPerPreset(api: GridApi, colId: string): Passing {
        return Object.fromEntries(
            PRESETS.map((type) => {
                api.setFilterModel({ [colId]: { filterType: 'date', type } });
                expect(api.getFilterModel()).toEqual({ [colId]: { filterType: 'date', type } });
                return [type, passingIds(api)];
            })
        ) as Passing;
    }

    test('presets on a date column run from local midnight to local midnight', async () => {
        const api = await createPresetGrid();

        expect(passingPerPreset(api, 'date')).toEqual(PASSING_DATE_COLUMN[timezone]);
    });

    test.each(['dateString', 'dateTimeString'])('presets on a %s column follow the local date of now', async (type) => {
        const api = await createPresetGrid();

        expect(passingPerPreset(api, type)).toEqual(PASSING_STRING_COLUMN[timezone]);
    });

    // AG-19882
    const dst = DST_TIMES[timezone];
    if (dst) {
        for (const colId of ['dateTime', 'dateTimeString']) {
            const check = colId === 'dateTime' ? it.fails : it;
            check(colId + ': models across the DST changes are read as local wall-clock times', async () => {
                const [gapDay, gapTime] = dst.gap.split('T');
                const [overlapDay, overlapTime] = dst.overlap.split('T');
                const [gapYear, gapMonth, gapDate] = gapDay.split('-').map(Number);
                const [overlapYear, overlapMonth, overlapDate] = overlapDay.split('-').map(Number);
                const overlapFirst = local(overlapYear, overlapMonth, overlapDate, Number(overlapTime.slice(0, 2)), 30);
                const rows = [
                    // In Santiago local midnight on the gap day does not exist and this lands on 01:00.
                    {
                        id: 'gapMidnight',
                        dateTime: local(gapYear, gapMonth, gapDate),
                        dateTimeString: `${gapDay}T00:00:00`,
                    },
                    {
                        id: 'gap',
                        dateTime: local(gapYear, gapMonth, gapDate, Number(gapTime.slice(0, 2)), 30),
                        dateTimeString: dst.gap,
                    },
                    {
                        id: 'nextDay',
                        dateTime: local(gapYear, gapMonth, gapDate + 1),
                        dateTimeString: `${gapDay}T23:59:59`,
                    },
                    { id: 'overlap', dateTime: overlapFirst, dateTimeString: dst.overlap },
                    // The same wall-clock time an hour later, after the clocks go back.
                    {
                        id: 'overlapRepeat',
                        dateTime: new Date(overlapFirst.getTime() + 3_600_000),
                        dateTimeString: null,
                    },
                ];
                const api = await gridsManager.createGridAndWait('dst', {
                    columnDefs: (['dateTime', 'dateTimeString'] as const).map((type) => ({
                        field: type,
                        cellDataType: type,
                        filter: 'agDateColumnFilter',
                    })),
                    rowData: rows,
                    getRowId: (params) => params.data.id,
                });
                const models = {
                    equalsGap: { type: 'equals', dateFrom: dst.gap },
                    equalsOverlap: { type: 'equals', dateFrom: dst.overlap },
                    equalsGapDay: { type: 'equals', dateFrom: gapDay },
                    inRangeGapDay: { type: 'inRange', dateFrom: gapDay, dateTo: `${gapDay} 23:59:59` },
                };

                const passing = Object.fromEntries(
                    Object.entries(models).map(([name, model]) => {
                        api.setFilterModel({ [colId]: { filterType: 'date', ...model } });
                        return [name, passingIds(api)];
                    })
                );

                expect(passing).toEqual({
                    // The gap time in the model moves forward by the hour skipped, as the data does.
                    equalsGap: ['gap'],
                    equalsOverlap: colId === 'dateTime' ? ['overlap', 'overlapRepeat'] : ['overlap'],
                    equalsGapDay: ['gapMidnight'],
                    inRangeGapDay: ['gap'],
                });
            });
        }
    }
});
