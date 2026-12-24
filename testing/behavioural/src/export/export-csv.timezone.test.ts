import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, IRowNode } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/** Dates first, then strings, so the two Date types sit side by side. */
const COLUMNS = ['date', 'dateTime', 'dateString', 'dateTimeString'] as const;

const HEADER = '"Date","Date Time","Date String","Date Time String"';

const csv = (...rows: string[][]) => [HEADER, ...rows.map((row) => row.map((v) => `"${v}"`).join(','))].join('\r\n');

describeInTimezones('date lock-in: CSV export', () => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, RowGroupingModule],
    });

    afterEach(() => gridsManager.reset());

    function rowData() {
        return [
            {
                date: local(2020, 10, 10, 23, 30, 15),
                dateTime: local(2020, 10, 10, 23, 30, 15),
                dateString: DATE_STRINGS.dateOnly,
                dateTimeString: DATE_STRINGS.noOffset,
            },
            {
                date: local(2020, 10, 11),
                dateTime: local(2020, 10, 11),
                dateString: '2020-10-11',
                dateTimeString: DATE_STRINGS.positiveOffset,
            },
            { date: null, dateTime: null, dateString: '2020-10-12', dateTimeString: DATE_STRINGS.utc },
        ];
    }

    function createGrid(colDef: ColDef = {}): Promise<GridApi> {
        return gridsManager.createGridAndWait('csv', {
            columnDefs: COLUMNS.map((type) => ({ field: type, cellDataType: type, ...colDef })),
            rowData: rowData(),
        });
    }

    test('writes the formatted value: local date and time for Dates, strings unchanged', async () => {
        const api = await createGrid();

        expect(api.getDataAsCsv()).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    test('with useValueFormatterForExport false, writes Dates as local ISO text, date-only for date columns', async () => {
        const api = await createGrid({ useValueFormatterForExport: false });

        expect(api.getDataAsCsv()).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    test('with useValueFormatterForExport false, a type extending date is date-only and an untyped Date keeps its time', async () => {
        const api = await gridsManager.createGridAndWait('csv', {
            dataTypeDefinitions: {
                day: { baseDataType: 'date', extendsDataType: 'date', valueFormatter: () => 'F' },
            },
            columnDefs: [
                { field: 'day', cellDataType: 'day', useValueFormatterForExport: false },
                { field: 'untyped', cellDataType: false },
                { field: 'invalid', cellDataType: 'dateTime', useValueFormatterForExport: false },
            ],
            rowData: [
                {
                    day: local(2020, 10, 10, 23, 30, 15),
                    untyped: local(2020, 10, 10, 23, 30, 15),
                    invalid: new Date(NaN),
                },
            ],
        });

        expect(api.getDataAsCsv()).toBe(
            '"Day","Untyped","Invalid"\r\n"2020-10-10","2020-10-10T23:30:15","Invalid Date"'
        );
    });

    test('a Date returned by processCellCallback is written as local ISO text', async () => {
        const api = await createGrid();

        expect(api.getDataAsCsv({ processCellCallback: ({ value }) => value })).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    test('a group date average without a formatter is written as local ISO text', async () => {
        const api = await gridsManager.createGridAndWait('csv', {
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                {
                    colId: 'date',
                    field: 'v',
                    cellDataType: 'date',
                    aggFunc: 'avg',
                    useValueFormatterForExport: false,
                },
                { colId: 'untyped', field: 'v', cellDataType: false, aggFunc: 'avg' },
            ],
            rowData: [
                { g: 'x', v: local(2020, 10, 10, 10) },
                { g: 'x', v: local(2020, 10, 10, 12) },
            ],
            groupDefaultExpanded: 0,
        });
        const groupRow = '" -> x","2020-10-10","2020-10-10T11:00:00"';
        const params = { skipColumnHeaders: true, shouldRowBeSkipped: ({ node }: { node: IRowNode }) => !node.group };

        expect(api.getDataAsCsv(params)).toBe(groupRow);
        expect(api.getDataAsCsv({ ...params, processCellCallback: ({ value }) => value })).toBe(
            '"x","2020-10-10","2020-10-10T11:00:00"'
        );
    });

    test('a custom valueFormatter wins for every type', async () => {
        const api = await createGrid({ valueFormatter: () => 'F' });

        expect(api.getDataAsCsv()).toBe(csv(['F', 'F', 'F', 'F'], ['F', 'F', 'F', 'F'], ['F', 'F', 'F', 'F']));
    });

    test('processCellCallback receives the raw value, and formatValue gives the local formatted text', async () => {
        const api = await createGrid();
        const seen: Record<string, unknown[]> = {};

        const out = api.getDataAsCsv({
            processCellCallback: ({ column, value, formatValue }) => {
                (seen[column.getColId()] ??= []).push(value, formatValue(value));
                return value instanceof Date ? `ms:${value.getTime()}` : String(value);
            },
        });

        expect(seen).toEqual({
            date: [local(2020, 10, 10, 23, 30, 15), '2020-10-10', local(2020, 10, 11), '2020-10-11', null, ''],
            dateTime: [
                local(2020, 10, 10, 23, 30, 15),
                '2020-10-10T23:30:15',
                local(2020, 10, 11),
                '2020-10-11T00:00:00',
                null,
                '',
            ],
            dateString: ['2020-10-10', '2020-10-10', '2020-10-11', '2020-10-11', '2020-10-12', '2020-10-12'],
            dateTimeString: [
                '2020-10-10T23:30:00',
                '2020-10-10T23:30:00',
                '2020-10-10T23:30:00+05:00',
                '2020-10-10T23:30:00+05:00',
                '2020-10-10T23:30:00Z',
                '2020-10-10T23:30:00Z',
            ],
        });
        const first = local(2020, 10, 10, 23, 30, 15).getTime();
        const second = local(2020, 10, 11).getTime();
        expect(out).toBe(
            csv(
                [`ms:${first}`, `ms:${first}`, '2020-10-10', '2020-10-10T23:30:00'],
                [`ms:${second}`, `ms:${second}`, '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['null', 'null', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    describe('group cells with useValueFormatterForExport false write local ISO text', () => {
        const groupRows = () => [
            { day: local(2020, 10, 10), kind: 'a', at: local(2020, 10, 10, 23, 30, 15) },
            { day: local(2020, 10, 10), kind: 'b', at: local(2020, 10, 10, 8, 0) },
        ];
        const groupColumns: ColDef[] = [
            { field: 'day', cellDataType: 'date', rowGroup: true, hide: true, useValueFormatterForExport: false },
            { field: 'kind', rowGroup: true, hide: true },
            { field: 'at', cellDataType: 'dateTime', aggFunc: 'max', useValueFormatterForExport: false },
        ];

        test('single group column', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns,
                rowData: groupRows(),
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(
                [
                    '" -> 2020-10-10","2020-10-10T23:30:15"',
                    '" -> 2020-10-10 -> a","2020-10-10T23:30:15"',
                    '"","2020-10-10T23:30:15"',
                    '" -> 2020-10-10 -> b","2020-10-10T08:00:00"',
                    '"","2020-10-10T08:00:00"',
                ].join('\r\n')
            );
        });

        test('multiple group columns', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns,
                rowData: groupRows(),
                groupDisplayType: 'multipleColumns',
                showOpenedGroup: true,
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(
                [
                    '"2020-10-10","","2020-10-10T23:30:15"',
                    '"2020-10-10","a","2020-10-10T23:30:15"',
                    '"2020-10-10","a","2020-10-10T23:30:15"',
                    '"2020-10-10","b","2020-10-10T08:00:00"',
                    '"2020-10-10","b","2020-10-10T08:00:00"',
                ].join('\r\n')
            );
        });

        test.each(['singleColumn', 'multipleColumns'] as const)('a group total row (%s)', async (groupDisplayType) => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns.slice(0, 1),
                rowData: groupRows(),
                groupDisplayType,
                groupTotalRow: 'bottom',
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toContain('Total 2020-10-10');
            expect(api.getDataAsCsv()).not.toContain('GMT');
        });

        test.each(['singleColumn', 'multipleColumns'] as const)(
            'a leaf in a typed group column keeps its own type (%s)',
            async (groupDisplayType) => {
                const api = await gridsManager.createGridAndWait('group', {
                    columnDefs: groupColumns.slice(0, 1),
                    autoGroupColumnDef: { field: 'at', cellDataType: 'dateTime', useValueFormatterForExport: false },
                    rowData: groupRows(),
                    groupDisplayType,
                    groupDefaultExpanded: -1,
                });

                const groupText = groupDisplayType === 'singleColumn' ? ' -> 2020-10-10' : '2020-10-10';
                const expected = [`"${groupText}"`, '"2020-10-10T23:30:15"', '"2020-10-10T08:00:00"'].join('\r\n');
                expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(expected);
                // a Date returned by processCellCallback takes the type of the value the cell shows
                expect(api.getDataAsCsv({ skipColumnHeaders: true, processCellCallback: ({ value }) => value })).toBe(
                    expected.replace(' -> ', '')
                );
            }
        );

        test('a typed group column shows the date group on the first leaf (groupHideOpenParents)', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns.slice(0, 1),
                autoGroupColumnDef: { field: 'at', cellDataType: 'dateTime', useValueFormatterForExport: false },
                rowData: groupRows(),
                groupDisplayType: 'multipleColumns',
                groupHideOpenParents: true,
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe('"2020-10-10"\r\n"2020-10-10T08:00:00"');
        });

        test('a leaf in the group column shows its date group (showOpenedGroup)', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns.slice(0, 1),
                rowData: groupRows(),
                showOpenedGroup: true,
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(
                ['" -> 2020-10-10"', '"2020-10-10"', '"2020-10-10"'].join('\r\n')
            );
        });

        test('a Date returned by processRowGroupCallback is written as local ISO text', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns.slice(0, 1),
                rowData: groupRows(),
            });

            expect(
                api.getDataAsCsv({
                    skipColumnHeaders: true,
                    processRowGroupCallback: ({ node }) => node.allLeafChildren![0].data.day,
                })
            ).toBe('"2020-10-10"\r\n""\r\n""');
        });

        test.each([
            { grouped: 'at', first: 'day', expected: '"2020-10-10T23:30:15",""\r\n"2020-10-10",""' },
            { grouped: 'day', first: 'at', expected: '"2020-10-10",""\r\n"2020-10-10T23:30:15",""' },
        ])(
            'a Date returned by processRowGroupCallback for a full width group takes the type of the grouped column ($grouped)',
            async ({ grouped, first, expected }) => {
                const types: Record<string, string> = { day: 'date', at: 'dateTime' };
                const api = await gridsManager.createGridAndWait('group', {
                    columnDefs: [
                        { field: grouped, cellDataType: types[grouped], rowGroup: true, hide: true },
                        { field: first, cellDataType: types[first] },
                        { field: 'kind' },
                    ],
                    rowData: [{ day: local(2020, 10, 10), at: local(2020, 10, 10, 23, 30, 15) }],
                    groupDisplayType: 'groupRows',
                    groupDefaultExpanded: -1,
                });

                expect(
                    api.getDataAsCsv({
                        skipColumnHeaders: true,
                        processRowGroupCallback: ({ node }) => node.allLeafChildren![0].data[grouped],
                    })
                ).toBe(expected);
            }
        );
    });
});
