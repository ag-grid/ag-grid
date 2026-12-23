import { AdvancedFilterHarness, ColumnFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { it } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, TextFilterModule, setupAgTestIds } from 'ag-grid-community';
import { AdvancedFilterModule, AiToolkitModule, MultiFilterModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const SPACE_PATTERN = String.raw`^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$`;
const T_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$`;
const DATE_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}$`;
const OPTIONAL_TIME_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$`;

const DATE_DESCRIPTION = 'Date value in YYYY-MM-DD format, or YYYY-MM-DDTHH:mm:ss when it has a time';

/** The single-operand Advanced Filter schema for each type. */
const ADVANCED_FILTER: Record<DateType, { pattern: string; description: string }> = {
    date: { pattern: OPTIONAL_TIME_PATTERN, description: DATE_DESCRIPTION },
    dateString: { pattern: OPTIONAL_TIME_PATTERN, description: DATE_DESCRIPTION },
    dateTime: { pattern: T_PATTERN, description: 'DateTime value in YYYY-MM-DDTHH:mm:ss format' },
    dateTimeString: { pattern: T_PATTERN, description: 'DateTime value in YYYY-MM-DDTHH:mm:ss format' },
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
        modules: [
            TextFilterModule,
            DateFilterModule,
            MultiFilterModule,
            AdvancedFilterModule,
            AiToolkitModule,
            ClientSideRowModelModule,
        ],
    });
    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    const rowData = () => [
        {
            date: local(2020, 10, 10),
            dateTime: local(2020, 10, 10, 23, 30),
            dateString: '2020-10-10',
            dateTimeString: '2020-10-10T23:30:00',
        },
    ];

    function columnFilterSchema(api: GridApi, colId: string) {
        const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
        return schema.properties.filter.properties.filterModel.properties[colId].properties.conditions.items.properties;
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

        // AG-19890
        for (const type of DATE_TYPES) {
            const dateOnly = type === 'date' || type === 'dateString';
            for (const useIsoSeparator of [false, true]) {
                it(type + ': column filter schema with useIsoSeparator=' + useIsoSeparator, async () => {
                    const api = await createGrid({ useIsoSeparator });
                    const { dateFrom, dateTo } = columnFilterSchema(api, type);
                    const pattern = dateOnly ? DATE_PATTERN : useIsoSeparator ? T_PATTERN : SPACE_PATTERN;
                    const format = dateOnly
                        ? 'YYYY-MM-DD'
                        : useIsoSeparator
                          ? 'YYYY-MM-DDTHH:mm:ss'
                          : 'YYYY-MM-DD HH:mm:ss';
                    expect(dateFrom).toMatchObject({
                        pattern,
                        description: 'Primary date filter value in ' + format + ' format',
                    });
                    expect(dateTo).toMatchObject({
                        pattern,
                        description: 'Secondary date filter value for range operations in ' + format + ' format',
                    });
                });
            }
        }

        for (const type of DATE_TYPES) {
            const isTime = type === 'dateTime' || type === 'dateTimeString';
            for (const useIsoSeparator of [false, true]) {
                test(
                    type +
                        ': the model the filter popup writes passes the schema with useIsoSeparator=' +
                        useIsoSeparator,
                    async () => {
                        const api = await createGrid({ useIsoSeparator });
                        const { pattern } = columnFilterSchema(api, type).dateFrom;

                        const harness = await ColumnFilterHarness.open(api, type);
                        await harness.setDate(isTime ? '2020-10-10T23:30:00' : '2020-10-10');

                        expect(api.getColumnFilterModel(type)).toMatchObject({
                            dateFrom: expect.stringMatching(pattern),
                        });
                    }
                );
            }
        }

        test.each<[string, ColDef, string, string]>([
            [
                'includeTime: true on a date column',
                { field: 'date', cellDataType: 'date', filterParams: { includeTime: true } },
                SPACE_PATTERN,
                'YYYY-MM-DD HH:mm:ss',
            ],
            [
                'includeTime: false on a dateTime column',
                {
                    field: 'dateTime',
                    cellDataType: 'dateTime',
                    filterParams: { includeTime: false, useIsoSeparator: true },
                },
                DATE_PATTERN,
                'YYYY-MM-DD',
            ],
            ['an inferred cell data type', { field: 'date' }, DATE_PATTERN, 'YYYY-MM-DD'],
            ['cellDataType: false', { field: 'dateTime', cellDataType: false }, DATE_PATTERN, 'YYYY-MM-DD'],
        ])('%s: the schema follows the filter includeTime rule', async (_, colDef, pattern, format) => {
            const api = await gridsManager.createGridAndWait('aiDateColumnSchema', {
                columnDefs: [{ colId: 'col', filter: 'agDateColumnFilter', ...colDef }],
                rowData: rowData(),
            });
            expect(columnFilterSchema(api, 'col').dateFrom).toMatchObject({
                pattern,
                description: 'Primary date filter value in ' + format + ' format',
            });
        });

        test('a Date Filter inside a Multi Filter follows the column type', async () => {
            const api = await gridsManager.createGridAndWait('aiDateColumnSchema', {
                columnDefs: DATE_TYPES.map((type) => ({
                    field: type,
                    cellDataType: type,
                    filter: 'agMultiColumnFilter',
                    filterParams: { filters: [{ filter: 'agDateColumnFilter' }] },
                })),
                rowData: rowData(),
            });
            const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
            const childDateFrom = (type: DateType) =>
                schema.properties.filter.properties.filterModel.properties[type].properties.filterModels.items.anyOf[0]
                    .properties.conditions.items.properties.dateFrom;

            expect(childDateFrom('date')).toMatchObject({ pattern: DATE_PATTERN });
            expect(childDateFrom('dateTime')).toMatchObject({ pattern: SPACE_PATTERN });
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

        for (const type of DATE_TYPES) {
            it(type + ': the filter pattern and description', async () => {
                const api = await createGrid();
                const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
                expect(schema.$defs[`${type}AdvancedFilterModel`].properties.filter).toMatchObject(
                    ADVANCED_FILTER[type]
                );
            });

            it(type + ': written model matches its own schema', async () => {
                const api = await createGrid();
                const operand = type === 'date' || type === 'dateString' ? '2020-10-10' : '2020-10-10T23:30:00';
                await AdvancedFilterHarness.get(api).applyExpression(`[${COLUMN_NAMES[type]}] = "${operand}"`);
                await asyncSetTimeout(0);
                const written = api.getAdvancedFilterModel() as any;
                expect(written).toEqual({ filterType: type, colId: type, type: 'equals', filter: WRITTEN[type] });
                const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
                const { pattern } = schema.$defs[type + 'AdvancedFilterModel'].properties.filter;
                expect(written.filter).toMatch(new RegExp(pattern));
            });
        }

        test.each(['date', 'dateString'] as const)(
            '%s: a model written with a time matches its own schema',
            async (type) => {
                const api = await createGrid();
                await AdvancedFilterHarness.get(api).applyExpression(`[${COLUMN_NAMES[type]}] = "2020-10-10T23:30:00"`);
                await asyncSetTimeout(0);
                const written = api.getAdvancedFilterModel() as any;
                expect(written.filter).toBe('2020-10-10T23:30:00');
                const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
                const { pattern } = schema.$defs[type + 'AdvancedFilterModel'].properties.filter;
                expect(written.filter).toMatch(new RegExp(pattern));
            }
        );

        test.each(['dateTime', 'dateTimeString'] as const)(
            '%s: a model with a space separator is read back with a T',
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

        test.each(['dateTime', 'dateTimeString'] as const)(
            '%s: a model in the schema format is read back unchanged',
            async (type) => {
                const api = await createGrid();
                const model = { filterType: type, colId: type, type: 'equals', filter: '2020-10-10T23:30:00' } as const;
                api.setAdvancedFilterModel(model);
                api.onFilterChanged();
                await asyncSetTimeout(0);
                expect(displayedRows(api)).toBe(1);
                expect(api.getAdvancedFilterModel()).toEqual(model);
                const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
                const { pattern } = schema.$defs[type + 'AdvancedFilterModel'].properties.filter;
                expect(model.filter).toMatch(new RegExp(pattern));
            }
        );
    });
});
