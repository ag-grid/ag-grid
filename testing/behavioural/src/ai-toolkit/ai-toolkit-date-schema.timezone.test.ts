import { AdvancedFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule, AiToolkitModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in the date formats the AI toolkit's structured schema asks for today, and whether the models the grid writes
 * match them. Nothing here depends on the zone; it runs in every zone to show that.
 */

const SPACE_PATTERN = String.raw`^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$`;
const T_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$`;
const DATE_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}$`;

/** The single-operand Advanced Filter schema for each type. */
const ADVANCED_FILTER: Record<DateType, { pattern: string; description: string }> = {
    date: { pattern: DATE_PATTERN, description: 'Date value in YYYY-MM-DD format' },
    dateString: { pattern: DATE_PATTERN, description: 'Date value in YYYY-MM-DD format' },
    dateTime: { pattern: T_PATTERN, description: 'DateTime value in YYYY-MM-DDTHH:mm:ss format' },
    // current behaviour: `dateTimeString` asks for a space, while `dateTime` asks for a `T`
    dateTimeString: { pattern: SPACE_PATTERN, description: 'DateTime value in YYYY-MM-DD HH:mm:ss format' },
};

const COLUMN_NAMES: Record<DateType, string> = {
    date: 'Date',
    dateTime: 'Date Time',
    dateString: 'Date String',
    dateTimeString: 'Date Time String',
};

/** What an expression on each type writes to the model's `filter`. */
const WRITTEN: Record<DateType, string> = {
    date: '2020-10-10',
    dateString: '2020-10-10',
    dateTime: '2020-10-10T23:30:00',
    dateTimeString: '2020-10-10T23:30:00',
};

describeInTimezones('AI toolkit date schema', () => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, DateFilterModule, AdvancedFilterModule, AiToolkitModule, ClientSideRowModelModule],
    });
    afterEach(() => gridsManager.reset());

    const rowData = () => [
        {
            date: local(2020, 10, 10),
            dateTime: local(2020, 10, 10, 23, 30),
            dateString: '2020-10-10',
            dateTimeString: '2020-10-10T23:30:00',
        },
    ];

    function columnFilterSchema(api: GridApi, type: DateType) {
        const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
        return schema.properties.filter.properties.filterModel.properties[type].properties.conditions.items.properties;
    }

    function displayedRows(api: GridApi): number {
        let rows = 0;
        api.forEachNodeAfterFilter(() => rows++);
        return rows;
    }

    describe('column filter', () => {
        const createGrid = (filterParams?: object) =>
            gridsManager.createGridAndWait('aiDateColumnSchema', {
                columnDefs: DATE_TYPES.map((type) => ({
                    field: type,
                    cellDataType: type,
                    filter: 'agDateColumnFilter',
                    filterParams,
                })),
                rowData: rowData(),
            });

        test.each(DATE_TYPES)('%s: dateFrom and dateTo ask for date and time with a space', async (type) => {
            const api = await createGrid();
            const { dateFrom, dateTo } = columnFilterSchema(api, type);
            // current behaviour: the schema asks for a time even on `date` and `dateString` columns
            expect(dateFrom).toMatchObject({
                pattern: SPACE_PATTERN,
                description: 'Primary date filter value in YYYY-MM-DD HH:mm:ss format',
            });
            expect(dateTo).toMatchObject({
                pattern: SPACE_PATTERN,
                description: 'Secondary date filter value for range operations in YYYY-MM-DD HH:mm:ss format',
            });
        });

        test.each(DATE_TYPES)('%s: useIsoSeparator asks for a T', async (type) => {
            const api = await createGrid({ useIsoSeparator: true });
            const { dateFrom } = columnFilterSchema(api, type);
            // current behaviour: the description still says a space
            expect(dateFrom).toMatchObject({
                pattern: T_PATTERN,
                description: 'Primary date filter value in YYYY-MM-DD HH:mm:ss format',
            });
        });

        test('a dateFrom in the schema format filters every type; a T only filters the time types', async () => {
            const api = await createGrid();
            const passing = async (type: DateType, dateFrom: string) => {
                await api.setColumnFilterModel(type, { filterType: 'date', type: 'equals', dateFrom } as any);
                api.onFilterChanged();
                expect(api.getColumnFilterModel(type)).toEqual({ filterType: 'date', type: 'equals', dateFrom });
                const rows = displayedRows(api);
                await api.setColumnFilterModel(type, null);
                api.onFilterChanged();
                return rows;
            };
            expect(await passing('date', '2020-10-10')).toBe(1);
            expect(await passing('dateString', '2020-10-10')).toBe(1);
            expect(await passing('dateTime', '2020-10-10 23:30:00')).toBe(1);
            expect(await passing('dateTimeString', '2020-10-10 23:30:00')).toBe(1);

            // current behaviour: a `T` separator matches nothing on `date` and `dateString` columns
            expect(await passing('date', '2020-10-10T23:30:00')).toBe(0);
            expect(await passing('dateString', '2020-10-10T23:30:00')).toBe(0);
            expect(await passing('dateTime', '2020-10-10T23:30:00')).toBe(1);
            expect(await passing('dateTimeString', '2020-10-10T23:30:00')).toBe(1);
        });
    });

    describe('Advanced Filter', () => {
        const createGrid = () =>
            gridsManager.createGridAndWait('aiDateAdvancedSchema', {
                columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, filter: true })),
                rowData: rowData(),
                enableAdvancedFilter: true,
            });

        test.each(DATE_TYPES)('%s: the filter pattern and description', async (type) => {
            const api = await createGrid();
            const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
            expect(schema.$defs[`${type}AdvancedFilterModel`].properties.filter).toMatchObject(ADVANCED_FILTER[type]);
        });

        test.each(DATE_TYPES)('%s: whether the model the grid writes matches its own schema', async (type) => {
            const api = await createGrid();
            const operand = type === 'date' || type === 'dateString' ? '2020-10-10' : '2020-10-10T23:30:00';
            await AdvancedFilterHarness.get(api).applyExpression(`[${COLUMN_NAMES[type]}] = "${operand}"`);
            await asyncSetTimeout(0);
            const written = api.getAdvancedFilterModel() as any;
            expect(written).toEqual({ filterType: type, colId: type, type: 'equals', filter: WRITTEN[type] });
            // current behaviour: `dateTimeString` is written with a `T`, which fails its own schema's space pattern
            expect(new RegExp(ADVANCED_FILTER[type].pattern).test(written.filter)).toBe(type !== 'dateTimeString');
        });

        test.each(['dateTime', 'dateTimeString'] as const)(
            '%s: a model in the schema format is read back with a T',
            async (type) => {
                const api = await createGrid();
                api.setAdvancedFilterModel({
                    filterType: type,
                    colId: type,
                    type: 'equals',
                    filter: '2020-10-10 23:30:00',
                });
                api.onFilterChanged();
                await asyncSetTimeout(0);
                expect(displayedRows(api)).toBe(1);
                expect(api.getAdvancedFilterModel()).toEqual({
                    filterType: type,
                    colId: type,
                    type: 'equals',
                    filter: '2020-10-10T23:30:00',
                });
            }
        );
    });
});
