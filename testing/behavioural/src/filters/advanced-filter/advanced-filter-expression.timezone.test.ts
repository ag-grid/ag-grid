import { AdvancedFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { it } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

import type { DateType } from '../../date-lock-in-utils';
import { DATE_STRINGS, DATE_TYPES, local } from '../../date-lock-in-utils';
import type { TestTimezone } from '../../timezone-test-utils';
import { describeInTimezones } from '../../timezone-test-utils';

const COLUMN_NAMES: Record<DateType, string> = {
    date: 'Date',
    dateTime: 'Date Time',
    dateString: 'Date String',
    dateTimeString: 'Date Time String',
};

/** Ways of typing 2020-10-10 23:30. */
const TIME_OPERANDS = [
    '2020-10-10T23:30:00',
    '2020-10-10 23:30:00',
    '2020-10-10 23:30',
    '2020-10-10T23:30:00Z',
    '2020-10-10T23:30:00+05:00',
];

/** Rows whose `date`/`dateTime` value is exactly local 2020-10-10 23:30. */
const AT_2330: Record<TestTimezone, number[]> = {
    UTC: [0, 2],
    'America/New_York': [2],
    'Europe/London': [2],
    'Asia/Kolkata': [2],
    'Pacific/Auckland': [2],
    'America/Santiago': [2],
};

/** For each type: the rows an operand of 2020-10-10 23:30 lets through, and the `filter` the model is written with. */
const AT_2330_BY_TYPE: Record<DateType, { rows: (timezone: TestTimezone) => number[]; written: string }> = {
    date: { rows: (timezone) => AT_2330[timezone], written: '2020-10-10T23:30:00' },
    dateTime: { rows: (timezone) => AT_2330[timezone], written: '2020-10-10T23:30:00' },
    dateString: { rows: () => [1, 2, 3, 4, 5, 6, 7], written: '2020-10-10T23:30:00' },
    dateTimeString: { rows: () => [1, 2, 3, 4, 5, 6, 7], written: '2020-10-10T23:30:00' },
};

describeInTimezones('Advanced Filter date expressions', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, DateFilterModule, AdvancedFilterModule, ClientSideRowModelModule],
    });
    afterEach(() => gridsManager.reset());

    function createGrid(dateColDef: Partial<ColDef> = {}) {
        const instants = [
            new Date('2020-10-10T23:30:00Z'),
            new Date('2020-10-10T00:30:00Z'),
            local(2020, 10, 10, 23, 30),
            local(2020, 10, 10, 23, 30, 15),
            local(2020, 10, 10),
        ];
        return gridsManager.createGridAndWait('advancedFilterDateExpressions', {
            columnDefs: [
                { field: 'id' },
                ...DATE_TYPES.map((type) => ({
                    field: type,
                    cellDataType: type,
                    filter: 'agDateColumnFilter',
                    ...(type === 'date' ? dateColDef : undefined),
                })),
            ],
            rowData: Object.values(DATE_STRINGS).map((value, id) => ({
                id,
                date: instants[id] ?? null,
                dateTime: instants[id] ?? null,
                dateString: value,
                dateTimeString: value,
            })),
            enableAdvancedFilter: true,
        });
    }

    function rowsPassing(api: GridApi): number[] {
        const rows: number[] = [];
        api.forEachNodeAfterFilter((node) => rows.push(node.data.id));
        return rows;
    }

    async function applyExpression(api: GridApi, type: DateType, operand: string) {
        api.setAdvancedFilterModel(null);
        const advancedFilter = AdvancedFilterHarness.get(api);
        await advancedFilter.applyExpression(`[${COLUMN_NAMES[type]}] = "${operand}"`);
        await asyncSetTimeout(0);
        expect(advancedFilter.input.validationMessage).toBe('');
        expect(advancedFilter.value).toBe(`[${COLUMN_NAMES[type]}] = "${operand}"`);
        return { rows: rowsPassing(api), model: api.getAdvancedFilterModel() };
    }

    test.each(DATE_TYPES)('%s: a date operand matches local midnight of that day', async (type) => {
        const api = await createGrid();
        const isTimeType = type === 'dateTime' || type === 'dateTimeString';
        expect(await applyExpression(api, type, '2020-10-10')).toEqual({
            rows: type === 'date' || type === 'dateTime' ? [4] : [0],
            model: {
                filterType: type,
                colId: type,
                type: 'equals',
                filter: isTimeType ? '2020-10-10T00:00:00' : '2020-10-10',
            },
        });
    });

    for (const type of DATE_TYPES) {
        it(`${type}: a 23:30 operand drops the Z and offset and matches local 23:30`, async () => {
            const api = await createGrid();
            const { rows, written } = AT_2330_BY_TYPE[type];
            for (const operand of TIME_OPERANDS) {
                expect(await applyExpression(api, type, operand)).toEqual({
                    rows: rows(timezone),
                    model: { filterType: type, colId: type, type: 'equals', filter: written },
                });
            }
        });
    }
    it.each(['date', 'dateString'] as const)(
        '%s: the model written from a time operand preserves the time and matching rows when set back',
        async (type) => {
            const api = await createGrid();
            const fromExpression = await applyExpression(api, type, '2020-10-10T23:30:00');
            api.setAdvancedFilterModel(fromExpression.model);
            api.onFilterChanged();
            await asyncSetTimeout(0);
            expect(fromExpression.rows).toEqual(AT_2330_BY_TYPE[type].rows(timezone));
            expect(rowsPassing(api)).toEqual(fromExpression.rows);
            expect(AdvancedFilterHarness.get(api).value).toBe(`[${COLUMN_NAMES[type]}] = "2020-10-10T23:30:00"`);
        }
    );

    /** `new Date` reads a date-only string as UTC midnight, which is a time of day west or east of UTC. */
    const WRITTEN_BY_UTC_PARSER: Record<TestTimezone, string> = {
        UTC: '2020-10-10',
        'America/New_York': '2020-10-09T20:00:00',
        'Europe/London': '2020-10-10',
        'Asia/Kolkata': '2020-10-10',
        'Pacific/Auckland': '2020-10-10',
        'America/Santiago': '2020-10-09T21:00:00',
    };

    it('a date column parsing to UTC midnight writes a model that reads back to the same rows', async () => {
        const api = await createGrid({ valueParser: ({ newValue }) => new Date(newValue) });
        const fromExpression = await applyExpression(api, 'date', '2020-10-10');
        expect(fromExpression.model).toEqual({
            filterType: 'date',
            colId: 'date',
            type: 'equals',
            filter: WRITTEN_BY_UTC_PARSER[timezone],
        });
        api.setAdvancedFilterModel(fromExpression.model);
        api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(rowsPassing(api)).toEqual(fromExpression.rows);
        expect(api.getAdvancedFilterModel()).toEqual(fromExpression.model);
    });

    it('a date column with only a display formatter writes a date operand without a time', async () => {
        const api = await createGrid({
            valueFormatter: ({ value }) => (value ? value.toLocaleDateString('en-GB') : ''),
        });
        expect((await applyExpression(api, 'date', '2020-10-10')).model).toEqual({
            filterType: 'date',
            colId: 'date',
            type: 'equals',
            filter: '2020-10-10',
        });
    });

    it('a date column reading only its own format keeps a typed date and shows a time-bearing model as its day', async () => {
        const api = await createGrid({
            valueFormatter: ({ value }) => (value ? value.toLocaleDateString('en-GB') : ''),
            valueParser: ({ newValue }) => {
                const [, day, month, year] = /^(\d+)\/(\d+)\/(\d+)$/.exec(newValue)!.map(Number);
                return new Date(year, month - 1, day);
            },
        });
        const dateOnly = { filterType: 'date', colId: 'date', type: 'equals', filter: '2020-10-10' } as const;
        expect((await applyExpression(api, 'date', '10/10/2020')).model).toEqual(dateOnly);

        api.setAdvancedFilterModel({ ...dateOnly, filter: '2020-10-10T23:30:00' });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(AdvancedFilterHarness.get(api).value).toBe('[Date] = "10/10/2020"');
        expect(rowsPassing(api)).toEqual([4]);
        expect(api.getAdvancedFilterModel()).toEqual(dateOnly);
    });
});
