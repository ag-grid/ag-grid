import { TestGridsManager } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ExcelExportParams, GridOptions } from 'ag-grid-community';
import {
    CellStyleModule,
    ClientSideRowModelModule,
    NumberFilterModule,
    QuickFilterModule,
    RowSelectionModule,
    TextFilterModule,
    enableDevValidations,
} from 'ag-grid-community';
import { ExcelExportModule, PivotModule, ShowValuesAsModule } from 'ag-grid-enterprise';

import { readExcelWorkbook } from './excelWorkbookTestUtils';

const pivot = { exportAsExcelPivotTable: true };
const table = '/xl/pivotTables/pivotTable1.xml';
const cache = '/xl/pivotCache/pivotCacheDefinition1.xml';
const records = '/xl/pivotCache/pivotCacheRecords1.xml';
const currency = '[$$-409]#,##0';

describe('Excel native PivotTable', () => {
    const grids = new TestGridsManager({
        modules: [
            CellStyleModule,
            ClientSideRowModelModule,
            PivotModule,
            ExcelExportModule,
            NumberFilterModule,
            QuickFilterModule,
            RowSelectionModule,
            TextFilterModule,
            ShowValuesAsModule,
        ],
    });
    afterEach(() => {
        grids.reset();
        vi.restoreAllMocks();
    });
    const create = (options: GridOptions = {}) =>
        grids.createGrid('medals', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'athlete' },
            ],
            rowData: [
                { country: 'A & B', year: 2024, gold: 3, athlete: 'Private' },
                { country: 'A & B', year: 2024, gold: 4 },
                { country: 'A & B', year: 2020, gold: 2 },
                { country: 'Canada', year: 2020, gold: 1 },
            ],
            ...options,
        });
    const read = async (blob: Blob | string | undefined) => {
        const { data, readXml, zip } = await readExcelWorkbook(blob);
        const book = XLSX.read(data, { type: 'array' });
        const rows = (index: number) =>
            XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[index]], { header: 1, defval: null });
        return { names: book.SheetNames, rows, readXml, zip };
    };

    const expectSnapshotFallback = async (api: ReturnType<typeof create>, reason: string) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getDataAsExcel(pivot)).toBeUndefined();
        const snapshot = await read(api.getDataAsExcel({ exportAsExcelPivotTable: { fallback: 'snapshot' } }));
        expect(snapshot.names).toHaveLength(1);
        expect(snapshot.rows(0)).toEqual((await read(api.getDataAsExcel())).rows(0));
        expect(snapshot.zip.FullPaths.some((path: string) => path.includes('/pivot'))).toBe(false);
        expect(warn.mock.calls[1][0]).toBe('AG Grid: warning #367');
        expect(warn.mock.calls[1][1]).toContain(`(${reason}). Exporting a static snapshot.`);
    };

    test('creates an editable report with a named Table, a complete local cache and no unrelated data', async () => {
        const api = create({
            pivotRowTotals: 'before',
            grandTotalRow: 'pinnedBottom',
            defaultExcelExportParams: { ...pivot, sheetName: 'Report', exportAsExcelTable: { name: 'Results' } },
        });
        const state = api.getColumnState();
        const { names, rows, readXml } = await read(api.getDataAsExcel());
        expect(names).toEqual(['Report', 'Data']);
        expect(rows(0)).toEqual([
            ['Sum of Gold', 'Year', null, null],
            ['Country', '2020', '2024', 'Grand Total'],
            ['A & B', 2, 7, 9],
            ['Canada', 1, null, 1],
            ['Grand Total', 3, 7, 10],
        ]);
        expect(rows(1)).toEqual([
            ['Country', 'Year', 'Gold'],
            ['A & B', 2024, 3],
            ['A & B', 2024, 4],
            ['A & B', 2020, 2],
            ['Canada', 2020, 1],
        ]);
        expect(readXml('/xl/sharedStrings.xml').documentElement.textContent).not.toContain('Private');
        const xml = readXml(table);
        expect(xml.querySelector('location')?.getAttribute('ref')).toBe('A1:D5');
        expect(xml.querySelector('rowFields field')?.getAttribute('x')).toBe('0');
        expect(xml.querySelector('colFields field')?.getAttribute('x')).toBe('1');
        expect(xml.querySelector('dataField')?.getAttribute('fld')).toBe('2');
        expect(readXml(cache).querySelector('worksheetSource')?.getAttribute('name')).toBe('Results');
        const [countries, years, gold] = readXml(cache).querySelectorAll('sharedItems');
        expect(countries.hasAttribute('containsInteger')).toBe(false);
        expect(years.getAttribute('minValue')).toBe('2020');
        expect(years.getAttribute('maxValue')).toBe('2024');
        expect(gold.hasAttribute('minValue')).toBe(false);
        expect(gold.hasAttribute('maxValue')).toBe(false);
        expect(readXml('/xl/tables/table1.xml').documentElement.getAttribute('ref')).toBe('A1:C5');
        expect(readXml(records).querySelectorAll('r')).toHaveLength(4);
        expect(readXml(records).querySelectorAll('r')[0].children[1].getAttribute('v')).toBe('1');
        const id = readXml('/xl/workbook.xml').querySelector('pivotCache')!.getAttribute('r:id');
        expect(readXml('/xl/_rels/workbook.xml.rels').querySelector(`[Id="${id}"]`)?.getAttribute('Target')).toBe(
            'pivotCache/pivotCacheDefinition1.xml'
        );
        for (const [path, target] of [
            ['worksheets/_rels/sheet1.xml.rels', '../pivotTables/pivotTable1.xml'],
            ['worksheets/_rels/sheet2.xml.rels', '../tables/table1.xml'],
            ['pivotTables/_rels/pivotTable1.xml.rels', '../pivotCache/pivotCacheDefinition1.xml'],
            ['pivotCache/_rels/pivotCacheDefinition1.xml.rels', 'pivotCacheRecords1.xml'],
        ]) {
            expect(
                readXml('/xl/' + path)
                    .querySelector('Relationship')
                    ?.getAttribute('Target')
            ).toBe(target);
        }
        expect(api.isPivotMode()).toBe(true);
        expect(api.getColumnState()).toEqual(state);
    });

    test.each([
        { headerRowHeight: 40, rowHeight: 24, expectedHeader: '30', expectedRow: '18' },
        { headerRowHeight: undefined, rowHeight: 32, expectedHeader: '24', expectedRow: '24' },
        { headerRowHeight: 44, rowHeight: undefined, expectedHeader: '33', expectedRow: null },
    ])(
        'sets row heights on both worksheets without images: %j',
        async ({ headerRowHeight, rowHeight, expectedHeader, expectedRow }) => {
            const { readXml } = await read(create().getDataAsExcel({ ...pivot, headerRowHeight, rowHeight }));
            const heights = (sheet: number) =>
                Array.from(readXml(`/xl/worksheets/sheet${sheet}.xml`).querySelectorAll('sheetData row'), (row) =>
                    row.getAttribute('ht')
                );
            expect(heights(1)).toEqual([expectedHeader, expectedHeader, expectedRow, expectedRow]);
            expect(heights(2)).toEqual([expectedHeader, expectedRow, expectedRow, expectedRow, expectedRow]);
        }
    );

    test('uses the requested column width on both worksheets, including the record count field', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'athlete', aggFunc: 'count' },
            ],
        });
        const { readXml } = await read(api.getDataAsExcel({ ...pivot, columnWidth: 110 }));
        for (const sheet of [1, 2]) {
            const columns = readXml(`/xl/worksheets/sheet${sheet}.xml`).querySelectorAll('cols col');
            expect(Array.from(columns, (column) => column.getAttribute('width'))).toEqual(['15', '15', '15']);
        }
    });

    test('does not change the default snapshot or force pivot mode', async () => {
        const api = create();
        const snapshot = await read(api.getDataAsExcel());
        expect(snapshot.names).toHaveLength(1);
        expect(snapshot.zip.FullPaths.some((p: string) => p.includes('/pivot'))).toBe(false);
        api.setGridOption('pivotMode', false);
        expect((await read(api.getDataAsExcel(pivot))).names).toEqual(['ag-grid']);
    });

    test('orders repeated items under each parent without changing shared cache indices', async () => {
        const api = create({
            groupDefaultExpanded: -1,
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'product', rowGroup: true },
                { field: 'sales', aggFunc: 'sum', sort: 'desc' },
            ],
            rowData: [
                { region: 'North', product: 'B', sales: 2 },
                { region: 'North', product: 'A', sales: 8 },
                { region: 'South', product: 'A', sales: 1 },
                { region: 'South', product: 'B', sales: 5 },
            ],
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0).slice(1)).toEqual([
            ['North', 10],
            ['A', 8],
            ['B', 2],
            ['South', 6],
            ['B', 5],
            ['A', 1],
        ]);
        const children = readXml(table).querySelectorAll('rowItems i[r="1"] x');
        expect(Array.from(children, (item) => item.getAttribute('v'))).toEqual(['0', '1', '1', '0']);
        expect(rows(1)[1]).toEqual(['North', 'B', 2]);
    });

    test.each([true, false])('uses row reference captions only when formatting is enabled (%s)', async (format) => {
        const api = create({
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    refData: { US: 'United States' },
                    useValueFormatterForExport: format,
                },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [{ country: 'US', gold: 7 }],
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[1]).toEqual([format ? 'United States' : 'US', 7]);
        expect(rows(1)[1]).toEqual(['US', 7]);
        expect(readXml(cache).querySelector('sharedItems s')?.getAttribute('v')).toBe('US');
        const item = readXml(table).querySelector('pivotField[axis="axisRow"] item')!;
        expect(item.getAttribute('n')).toBe(format ? 'United States' : null);
    });

    test('styles report fields, pivot column labels and measure captions as headers', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true, headerClass: 'period', cellClass: 'body' },
                { field: 'gold', aggFunc: 'sum', headerClass: 'medals' },
            ],
            excelStyles: [
                { id: 'header', interior: { pattern: 'Solid', color: '#112233' } },
                { id: 'period', interior: { pattern: 'Solid', color: '#445566' } },
                { id: 'medals', interior: { pattern: 'Solid', color: '#778899' } },
                { id: 'body', interior: { pattern: 'Solid', color: '#ABCDEF' } },
            ],
        });
        const { data } = await readExcelWorkbook(api.getDataAsExcel(pivot));
        const book = XLSX.read(data, { type: 'array', cellStyles: true });
        const report = book.Sheets[book.SheetNames[0]];
        const source = book.Sheets.Data;
        expect(report.A1).toMatchObject({ v: 'Sum of Gold', s: { fgColor: { rgb: '778899' } } });
        expect(report.B1).toMatchObject({ v: 'Year', s: { fgColor: { rgb: '445566' } } });
        expect(report.A2).toMatchObject({ v: 'Country', s: { fgColor: { rgb: '112233' } } });
        expect(report.B2).toMatchObject({ v: '2020', s: { fgColor: { rgb: '445566' } } });
        expect(source.A1.s).toEqual(report.A2.s);
        expect(source.B1.s).toEqual(report.B1.s);
        expect(source.C1.s).toEqual(report.A1.s);
        expect(source.B2.s.fgColor.rgb).toBe('ABCDEF');
    });

    test('matches each measure header to its value column and uses the default header for combined fields', async () => {
        const api = create({
            columnDefs: [
                { field: 'region', rowGroup: true, headerClass: 'region' },
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum', headerClass: 'gold' },
                { field: 'silver', aggFunc: 'count', headerClass: 'silver' },
            ],
            rowData: [{ region: 'North', country: 'Canada', year: 2024, gold: 2, silver: 3 }],
            excelStyles: [
                { id: 'header', interior: { pattern: 'Solid', color: '#112233' } },
                { id: 'region', interior: { pattern: 'Solid', color: '#445566' } },
                { id: 'gold', interior: { pattern: 'Solid', color: '#FFD700' } },
                { id: 'silver', interior: { pattern: 'Solid', color: '#C0C0C0' } },
            ],
        });
        const { data } = await readExcelWorkbook(api.getDataAsExcel(pivot));
        const book = XLSX.read(data, { type: 'array', cellStyles: true });
        const report = book.Sheets[book.SheetNames[0]];
        expect(report.A3).toMatchObject({ v: 'Row Labels', s: { fgColor: { rgb: '112233' } } });
        expect(report.B3).toMatchObject({ v: 'Sum of Gold', s: { fgColor: { rgb: 'FFD700' } } });
        expect(report.C3).toMatchObject({ v: 'Count of Silver', s: { fgColor: { rgb: 'C0C0C0' } } });
    });

    test('respects live order and explicit false, supports multiple measures and disambiguates names', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'gold', colId: 'mean', aggFunc: 'avg', valueIndex: 0 },
            ],
            pivotRowTotals: 'after',
        });
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        const { rows, names, readXml } = await read(
            api.getDataAsExcel({
                sheetName: 'Data',
                exportAsExcelPivotTable: {
                    showRowGrandTotals: false,
                    showColumnGrandTotals: true,
                    layout: 'tabular',
                    name: 'Medals',
                },
            })
        );
        expect(names).toEqual(['Data', 'Data_1']);
        expect(rows(0)[3]).toEqual(['A & B', 3.5, 7, 2, 2]);
        const xml = readXml(table);
        expect(xml.documentElement.getAttribute('rowGrandTotals')).toBe('1');
        expect(xml.documentElement.getAttribute('colGrandTotals')).toBe('0');
        expect(xml.documentElement.getAttribute('name')).toBe('Medals');
        expect(xml.querySelectorAll('colFields field')[1].getAttribute('x')).toBe('-2');
        expect(xml.querySelector('dataField')?.getAttribute('subtotal')).toBe('average');
    });

    test.each([
        [true, false],
        [false, true],
        [true, true],
        [false, false],
    ])('keeps grid row totals %s and column totals %s on the same axes when refreshed', async (across, down) => {
        const api = create({
            pivotRowTotals: across ? 'after' : undefined,
            grandTotalRow: down ? 'bottom' : undefined,
        });
        const { rows, readXml } = await read(
            api.getDataAsExcel({
                exportAsExcelPivotTable: {
                    layout: 'auto',
                    showRowGrandTotals: 'match',
                    showColumnGrandTotals: 'match',
                    showRowSubtotals: 'match',
                    showColumnSubtotals: 'match',
                    showAggregationFunctionInHeader: 'match',
                    showExpandCollapseButtons: 'match',
                    columnGroupExpandState: 'match',
                },
            })
        );
        const xml = readXml(table);
        const report = rows(0);
        expect(report[1]).toEqual(across ? ['Country', '2020', '2024', 'Grand Total'] : ['Country', '2020', '2024']);
        expect(report).toHaveLength(down ? 5 : 4);
        if (down) {
            expect(report.at(-1)).toEqual(across ? ['Grand Total', 3, 7, 10] : ['Grand Total', 3, 7]);
        }
        expect(xml.documentElement.getAttribute('rowHeaderCaption')).toBe('Country');
        expect(xml.documentElement.getAttribute('colHeaderCaption')).toBe('Year');
        for (const [axis, enabled] of [
            ['row', down],
            ['col', across],
        ] as const) {
            expect(xml.documentElement.getAttribute(axis + 'GrandTotals')).toBe(enabled ? '1' : '0');
            expect(xml.querySelectorAll(axis + 'Items i[t="grand"]')).toHaveLength(Number(enabled));
        }
    });

    test.each([
        { layout: 'compact', subtotals: true, bottom: false, expected: [null, null, null, null] },
        { layout: 'compact', subtotals: false, bottom: false, expected: [null, null, null, null] },
        { layout: 'outline', subtotals: true, bottom: true, expected: [null, null, null, null, 'default', 'default'] },
        { layout: 'tabular', subtotals: true, bottom: true, expected: [null, null, 'default', 'default'] },
    ] as const)(
        'marks only separate subtotal rows as default items: %j',
        async ({ layout, subtotals, bottom, expected }) => {
            const api = create({
                columnDefs: [
                    { field: 'region', rowGroup: true },
                    { field: 'country', rowGroup: true },
                    { field: 'city', rowGroup: true },
                    { field: 'year', pivot: true },
                    { field: 'gold', aggFunc: 'max' },
                ],
                groupTotalRow: bottom ? 'bottom' : undefined,
                rowData: [
                    { region: 'Europe', country: 'France', city: 'Paris', year: 2024, gold: 2 },
                    { region: 'Europe', country: 'France', city: 'Lyon', year: 2024, gold: 5 },
                ],
            });
            const { rows, readXml } = await read(
                api.getDataAsExcel({
                    rowGroupExpandState: 'expanded',
                    exportAsExcelPivotTable: { layout, showRowSubtotals: subtotals },
                })
            );
            const xml = readXml(table);
            expect(Array.from(xml.querySelectorAll('rowItems i'), (item) => item.getAttribute('t'))).toEqual(expected);
            expect(xml.querySelectorAll('pivotField item[t="default"]')).toHaveLength(subtotals ? 2 : 0);
            expect(xml.querySelector('dataField')?.getAttribute('subtotal')).toBe('max');
            if (layout === 'compact') {
                expect(rows(0)[2]).toEqual(['Europe', subtotals ? 5 : null]);
                expect(xml.documentElement.getAttribute('rowHeaderCaption')).toBe('Row Labels');
            } else {
                expect(rows(0).at(-1)).toEqual(['Europe Total', null, null, 5]);
                expect(xml.documentElement.getAttribute('rowHeaderCaption')).toBe('Region');
            }
        }
    );

    test('escapes control characters and preserves line breaks in member captions', async () => {
        const api = create({
            processPivotResultColGroupDef: (group) => {
                group.headerName = 'A\u0001 & B\n' + group.headerName;
            },
        });
        const { readXml } = await read(api.getDataAsExcel(pivot));
        const labels = readXml(table).querySelectorAll('pivotField[axis="axisCol"] item');
        expect(Array.from(labels, (item) => item.getAttribute('n'))).toEqual([
            'A_x0001_ & B\n2020',
            'A_x0001_ & B\n2024',
        ]);
    });

    test.each(['shared', 'conflicting', 'default and custom'])(
        'handles %s captions for the same quarter under different years',
        async (captions) => {
            enableDevValidations({ suppress: [367] });
            const api = create({
                pivotDefaultExpanded: -1,
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'year', pivot: true },
                    { field: 'quarter', pivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'Canada', year: 2024, quarter: 'Q1', gold: 2 },
                    { country: 'Canada', year: 2025, quarter: 'Q1', gold: 3 },
                ],
                processPivotResultColGroupDef: (group) => {
                    const [year, quarter] = group.pivotKeys ?? [];
                    if (!quarter || (captions === 'default and custom' && year === '2024')) {
                        return;
                    }
                    group.headerName = captions === 'shared' ? 'First quarter' : `${year} ${quarter}`;
                },
            });
            if (captions !== 'shared') {
                await expectSnapshotFallback(api, 'conflicting pivot column captions');
                return;
            }
            const { rows, readXml } = await read(api.getDataAsExcel(pivot));
            expect(rows(0)[2]).toEqual(['Country', 'First quarter', 'First quarter']);
            const items = readXml(table).querySelectorAll('pivotField[axis="axisCol"] item[n]');
            expect(Array.from(items, (item) => item.getAttribute('n'))).toEqual(['First quarter']);
        }
    );

    test('does not assign the same caption to two distinct items of a field', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            processPivotResultColGroupDef: (group) => {
                group.headerName = 'Recent';
            },
        });
        await expectSnapshotFallback(api, 'duplicate pivot captions');
    });

    test('rejects explicit captions that differ only by case within a pivot field', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true, refData: { US: 'USA', 'United States': 'usa' } },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'US', gold: 1 },
                { country: 'United States', gold: 2 },
            ],
        });
        await expectSnapshotFallback(api, 'duplicate pivot captions');
    });

    test('uses compact pivot result headers as member captions', async () => {
        const api = create({
            removePivotHeaderRowWhenSingleValueColumn: true,
            processPivotResultColDef: (column) => {
                column.headerName = 'FY ' + column.headerName;
            },
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[1]).toEqual(['Country', 'FY 2020', 'FY 2024']);
        const items = readXml(table).querySelectorAll('pivotField[axis="axisCol"] item');
        expect(Array.from(items, (item) => item.getAttribute('n'))).toEqual(['FY 2020', 'FY 2024']);
    });

    test('orders quarters within each year even if the earliest year has missing quarters', async () => {
        const api = create({
            pivotDefaultExpanded: -1,
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'quarter', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'Canada', year: 2024, quarter: 'Q2', gold: 2 },
                { country: 'Canada', year: 2025, quarter: 'Q2', gold: 4 },
                { country: 'Canada', year: 2025, quarter: 'Q1', gold: 3 },
            ],
        });
        const { rows } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[2]).toEqual(['Country', 'Q2', 'Q1', 'Q2']);
        expect(rows(0)[3]).toEqual(['Canada', 2, 3, 4]);
    });

    test('keeps the blank pivot group when groupAllowUnbalanced is enabled', async () => {
        const api = create({
            groupAllowUnbalanced: true,
            rowData: [
                { country: null, year: 2024, gold: 2 },
                { country: 'Canada', year: 2024, gold: 3 },
            ],
        });
        const groups: string[] = [];
        api.forEachNode((node) => {
            if (node.group) {
                groups.push(node.key!);
            }
        });
        expect(groups).toContain('');
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)).toContainEqual(['(blank)', 2]);
        expect(readXml(cache).querySelectorAll('sharedItems m')).toHaveLength(1);
    });

    test('filters records before caching and includes all leaves only on explicit request', async () => {
        const api = create({
            defaultColDef: { filter: 'agTextColumnFilter' },
            processPivotResultColGroupDef: (group) => {
                group.headerName = 'FY ' + group.headerName;
            },
        });
        await api.setColumnFilterModel('country', { filterType: 'text', type: 'equals', filter: 'Canada' });
        api.onFilterChanged();
        const filtered = await read(api.getDataAsExcel(pivot));
        expect(filtered.rows(1)).toEqual([
            ['Country', 'Year', 'Gold'],
            ['Canada', 2020, 1],
        ]);
        expect(filtered.readXml(cache).querySelectorAll('sharedItems s, sharedItems n')).toHaveLength(2);
        expect(filtered.rows(0)[1]).toEqual(['Country', 'FY 2020']);
        expect((await read(api.getDataAsExcel({ ...pivot, exportedRows: 'all' }))).rows(1)).toHaveLength(5);
    });

    test('limits both the table and cache to explicitly selected leaves', async () => {
        const api = create({ rowSelection: { mode: 'multiRow' } });
        api.getRowNode('2')!.setSelected(true);
        const { rows, readXml } = await read(api.getDataAsExcel({ ...pivot, onlySelected: true }));
        expect(rows(1)).toEqual([
            ['Country', 'Year', 'Gold'],
            ['A & B', 2020, 2],
        ]);
        expect(readXml(records).querySelectorAll('r')).toHaveLength(1);
    });

    test('does not restore measures removed from generated pivot groups', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'cost', aggFunc: 'sum' },
            ],
            rowData: [{ country: 'A', year: 2024, gold: 1, cost: 42 }],
            processPivotResultColGroupDef: (group) => {
                group.children = group.children.slice(0, 1);
            },
        });
        expect(api.getPivotResultColumns()).toHaveLength(1);
        await expectSnapshotFallback(api, 'incomplete pivot results');
    });

    test('does not restore an entire subgroup removed from a generated pivot', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'quarter', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'A', year: 2024, quarter: 'Q1', gold: 10 },
                { country: 'A', year: 2024, quarter: 'Q2', gold: 90 },
                { country: 'B', year: 2025, quarter: 'Q2', gold: 15 },
            ],
            processPivotResultColGroupDef: (group) => {
                if (group.pivotKeys?.[0] === '2024') {
                    group.children = group.children.filter((column) => column.pivotKeys?.[1] !== 'Q2');
                }
            },
        });
        expect(api.getPivotResultColumn(['2024', 'Q2'], 'gold')).toBeNull();
        await expectSnapshotFallback(api, 'incomplete pivot results');
    });

    test('does not recompute unfiltered group totals from a filtered subset', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            groupAggFiltering: true,
            isExternalFilterPresent: () => true,
            doesExternalFilterPass: (node) => node.data?.gold === 3,
        });
        expect(api.getDisplayedRowAtIndex(0)?.aggData?.gold).toBe(9);
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getDataAsExcel(pivot)).toBeUndefined();
        const all = await read(api.getDataAsExcel({ ...pivot, exportedRows: 'all' }));
        expect(all.rows(1)).toHaveLength(5);
    });

    test('does not infer a record-level filter from a filtered result', () => {
        enableDevValidations({ suppress: [367] });
        const api = create({ quickFilterText: 'Canada' });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getDataAsExcel({ exportAsExcelPivotTable: { fallback: 'snapshot' } })).toBeUndefined();
    });

    test('keeps the measure index in the Values field when an intermediate column field is collapsed', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'quarter', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'silver', aggFunc: 'sum' },
            ],
            rowData: [{ country: 'A', year: 2024, quarter: 'Q1', gold: 2, silver: 4 }],
        });
        const { readXml, rows } = await read(
            api.getDataAsExcel({ exportAsExcelPivotTable: { columnGroupExpandState: 'collapsed' } })
        );
        expect(rows(0).at(-1)).toEqual(['A', 2, 4]);
        const [first, second] = readXml(table).querySelectorAll('colItems i');
        expect(Array.from(first.children, (field) => field.getAttribute('v'))).toEqual(['0', '1048832', '0']);
        expect(second.getAttribute('r')).toBe('2');
        expect(second.querySelector('x')?.getAttribute('v')).toBe('1');
    });

    test('derives nested column groups and resolves expansion without changing the source', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'period', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'A', year: 2020, period: 'H1', gold: 2 },
                { country: 'A', year: 2020, period: 'H2', gold: 3 },
            ],
        });
        const collapsed = await read(
            api.getDataAsExcel({ exportAsExcelPivotTable: { columnGroupExpandState: 'collapsed' } })
        );
        expect(collapsed.rows(0).at(-1)).toEqual(['A', 5]);
        const expanded = await read(
            api.getDataAsExcel({
                exportAsExcelPivotTable: {
                    columnGroupExpandState: 'expanded',
                    showColumnSubtotals: true,
                    showFieldHeaders: false,
                    showExpandCollapseButtons: false,
                    style: 'PivotStyleMedium9',
                },
            })
        );
        expect(expanded.rows(0).at(-1)).toEqual(['A', 2, 3, 5]);
        expect(expanded.rows(1)).toEqual(collapsed.rows(1));
        const xml = expanded.readXml(table);
        expect(xml.documentElement.getAttribute('showHeaders')).toBe('0');
        expect(xml.documentElement.hasAttribute('rowHeaderCaption')).toBe(false);
        expect(xml.documentElement.hasAttribute('colHeaderCaption')).toBe(false);
        expect(xml.documentElement.getAttribute('showDrill')).toBe('0');
        expect(xml.querySelector('pivotTableStyleInfo')?.getAttribute('name')).toBe('PivotStyleMedium9');
    });

    test('counts blank inputs via a calculated Table column without exporting the counted values', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'athlete', aggFunc: 'count' },
            ],
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[1]).toEqual(['A & B', 3]);
        expect(rows(1)[0]).toEqual(['Country', 'RecordCount']);
        expect(readXml('/xl/tables/table1.xml').querySelector('calculatedColumnFormula')?.textContent).toBe('1');
        expect(readXml(table).querySelector('dataField')?.getAttribute('subtotal')).toBe('sum');
        expect(readXml(table).querySelector('colItems i')!.childElementCount).toBe(0);
        expect(rows(1).slice(1)).toEqual([
            ['A & B', 1],
            ['A & B', 1],
            ['A & B', 1],
            ['Canada', 1],
        ]);
    });

    test.each([
        { mode: 'sum', value: 7, format: currency },
        { mode: 'percentage', value: 0.7, format: '0.00%' },
        { mode: 'count', value: 2, format: 'General' },
    ])('keeps source currency separate from the $mode format', async ({ mode, value, format }) => {
        const api = create({
            columnTypes: {
                currency: {
                    cellClass: ['ag-right-aligned-cell', 'currency-cell'],
                    valueFormatter: ({ value }) => '$' + value,
                    useValueFormatterForExport: false,
                },
            },
            excelStyles: [{ id: 'currency-cell', numberFormat: { format: currency } }],
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                {
                    field: 'gold',
                    type: 'currency',
                    aggFunc: mode === 'count' ? 'count' : 'sum',
                    showValuesAs: mode === 'percentage' ? 'percentOfGrandTotal' : undefined,
                },
            ],
        });
        const { data, readXml } = await readExcelWorkbook(
            api.getDataAsExcel({ ...pivot, columnKeys: ['country', 'year', 'gold'] })
        );
        const book = XLSX.read(data, { type: 'array', cellNF: true });
        const report = book.Sheets[book.SheetNames[0]];
        const source = book.Sheets[book.SheetNames[1]];
        expect(source.C2).toMatchObject({ t: 'n', v: 3, z: currency });
        expect(report.C3).toMatchObject({ t: 'n', v: value, z: format });

        const currencyId = readXml('/xl/styles.xml')
            .querySelector(`numFmt[formatCode="${currency}"]`)!
            .getAttribute('numFmtId');
        const cacheFields = readXml(cache).querySelectorAll('cacheField');
        expect(cacheFields[2].getAttribute('numFmtId')).toBe(currencyId);
        const reportId = readXml(table).querySelector('dataField')!.getAttribute('numFmtId');
        expect(reportId).toBe(mode === 'sum' ? currencyId : mode === 'percentage' ? '10' : null);
    });

    test('uses local calendar dates in both sheets and cache, with grid values for style rules', async () => {
        const format = 'dd mmmm yyyy';
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                {
                    field: 'start',
                    cellDataType: 'dateString',
                    aggFunc: 'min',
                    cellClassRules: { highlight: ({ value }) => typeof value === 'string' && value.startsWith('2024') },
                },
                { field: 'end', cellDataType: 'dateTime', aggFunc: 'max' },
            ],
            excelStyles: [
                { id: 'highlight', interior: { pattern: 'Solid', color: '#FFC7CE' }, numberFormat: { format } },
            ],
            rowData: [{ country: 'A', start: '2024-01-01', end: new Date(2024, 6, 1, 12) }],
        });
        const imageValues: string[] = [];
        const { data, readXml } = await readExcelWorkbook(
            api.getDataAsExcel({
                ...pivot,
                addImageToCell: (_, column, value) => {
                    if (column.getColId() === 'start') {
                        imageValues.push(value);
                    }
                    return undefined;
                },
            })
        );
        expect(imageValues).toEqual(['2024-01-01', '2024-01-01']);
        const book = XLSX.read(data, { type: 'array', cellStyles: true, cellNF: true });
        for (const name of book.SheetNames) {
            const sheet = book.Sheets[name];
            expect(sheet.B2.v).toBe(45292);
            expect(sheet.C2.v).toBe(45474.5);
            expect(sheet.B2.s.fgColor?.rgb).toBe('FFC7CE');
            expect(sheet.B2.z).toBe(format);
        }
        const formatId = readXml('/xl/styles.xml')
            .querySelector(`numFmt[formatCode="${format}"]`)!
            .getAttribute('numFmtId');
        expect(readXml(cache).querySelectorAll('cacheField')[1].getAttribute('numFmtId')).toBe(formatId);
        expect(readXml(table).querySelector('dataField')!.getAttribute('numFmtId')).toBe(formatId);
        expect(readXml(cache).querySelector('[minDate], [maxDate]')).toBeNull();
        const dates = readXml(records).querySelectorAll('r > d');
        expect(Array.from(dates, (date) => date.getAttribute('v'))).toEqual([
            '2024-01-01T00:00:00.000',
            '2024-07-01T12:00:00.000',
        ]);
    });

    test('does not reinstate a primary number format cleared on a pivot result', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum', cellClass: 'money' },
            ],
            processPivotResultColDef: (column) => {
                if (column.pivotKeys?.[0] === '2020') {
                    column.cellClass = undefined;
                }
            },
            excelStyles: [{ id: 'money', numberFormat: { format: currency } }],
        });
        const { data, readXml } = await readExcelWorkbook(api.getDataAsExcel(pivot));
        const book = XLSX.read(data, { type: 'array', cellNF: true });
        const report = book.Sheets[book.SheetNames[0]];
        expect(report.C3.z).toBe(currency);
        expect(report.B3.z).toBe('General');
        expect(book.Sheets[book.SheetNames[1]].C2.z).toBe(currency);
        expect(readXml(table).querySelector('dataField')!.hasAttribute('numFmtId')).toBe(false);
    });

    test('matches regular export styles on records and evaluates rules again on aggregated values', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                {
                    field: 'gold',
                    aggFunc: 'sum',
                    cellClass: ({ node }) => (node.group ? 'aggregate' : 'record'),
                    cellClassRules: {
                        low: ({ value }) => typeof value === 'number' && value < 5,
                        high: ({ value }) => typeof value === 'number' && value >= 5,
                    },
                },
            ],
            excelStyles: [
                { id: 'record', font: { italic: true } },
                { id: 'aggregate', font: { bold: true } },
                { id: 'low', interior: { pattern: 'Solid', color: '#FFC7CE' }, numberFormat: { format: currency } },
                { id: 'high', interior: { pattern: 'Solid', color: '#C6EFCE' }, numberFormat: { format: currency } },
            ],
        });
        const { data, readXml } = await readExcelWorkbook(api.getDataAsExcel(pivot));
        const options = { type: 'array', cellStyles: true, cellNF: true } as const;
        const book = XLSX.read(data, options);
        const report = book.Sheets[book.SheetNames[0]];
        const source = book.Sheets[book.SheetNames[1]];
        expect(source.C2).toMatchObject({ v: 3, z: currency, s: { fgColor: { rgb: 'FFC7CE' } } });
        expect(report.C3).toMatchObject({ v: 7, z: currency, s: { fgColor: { rgb: 'C6EFCE' } } });
        expect(report.B3).toMatchObject({ v: 2, z: currency, s: { fgColor: { rgb: 'FFC7CE' } } });
        const styles = readXml('/xl/styles.xml');
        const formatId = styles.querySelector(`numFmt[formatCode="${currency}"]`)!.getAttribute('numFmtId');
        expect(readXml(table).querySelector('dataField')!.getAttribute('numFmtId')).toBe(formatId);
        expect(readXml(cache).querySelectorAll('cacheField')[2].getAttribute('numFmtId')).toBe(formatId);
        const font = (sheet: number, ref: string) => {
            const cell = readXml(`/xl/worksheets/sheet${sheet}.xml`).querySelector(`c[r="${ref}"]`)!;
            const xf = styles.querySelectorAll('cellXfs > xf')[Number(cell.getAttribute('s'))];
            return styles.querySelectorAll('fonts > font')[Number(xf.getAttribute('fontId'))];
        };
        expect(font(1, 'C3').querySelector('b')).not.toBeNull();
        expect(font(2, 'C2').querySelector('i')).not.toBeNull();

        api.setGridOption('pivotMode', false);
        api.applyColumnState({ defaultState: { rowGroup: false, pivot: false, aggFunc: null } });
        const regular = XLSX.read((await readExcelWorkbook(api.getDataAsExcel())).data, options);
        expect(source.C2).toEqual(regular.Sheets[regular.SheetNames[0]].C2);
    });

    test('keeps mixed formats local to cells and resolves repeated group keys by their full path', async () => {
        const api = create({
            groupDefaultExpanded: -1,
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', rowGroup: true },
                {
                    field: 'gold',
                    aggFunc: 'sum',
                    cellClassRules: {
                        currency: ({ node, data }) => (node.group ? node.parent?.key : data.region) === 'North',
                    },
                },
            ],
            excelStyles: [{ id: 'currency', numberFormat: { format: currency } }],
            rowData: [
                { region: 'North', country: 'Canada', gold: 1 },
                { region: 'South', country: 'Canada', gold: 2 },
            ],
        });
        const { data, readXml } = await readExcelWorkbook(
            api.getDataAsExcel({ exportAsExcelPivotTable: { layout: 'tabular', showRowSubtotals: false } })
        );
        const book = XLSX.read(data, { type: 'array', cellNF: true });
        for (const name of book.SheetNames) {
            expect(book.Sheets[name].C2).toMatchObject({ v: 1, z: currency });
            expect(book.Sheets[name].C3).toMatchObject({ v: 2, z: 'General' });
        }
        expect(readXml(table).querySelector('dataField')!.hasAttribute('numFmtId')).toBe(false);
        expect(readXml(cache).querySelectorAll('cacheField')[2].getAttribute('numFmtId')).toBe('0');
    });

    test.each([
        { mode: 'percentOfGrandTotal', calculation: 'percentOfTotal', expected: [10 / 100, 10 / 100, 20 / 100] },
        { mode: 'percentOfColumnTotal', calculation: 'percentOfCol', expected: [10 / 30, 1, 20 / 60] },
        { mode: 'percentOfRowTotal', calculation: 'percentOfRow', expected: [10 / 40, 10 / 40, 20 / 40] },
        { mode: 'percentOfParentRowTotal', calculation: 'percentOfParentRow', expected: [10 / 25, 1, 1] },
        { mode: 'percentOfParentColumnTotal', calculation: 'percentOfParentCol', expected: [10 / 20, 10 / 20, 1] },
    ])('exports $mode as a native PivotTable calculation', async ({ mode, calculation, expected }) => {
        const api = create({
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'quarter', pivot: true },
                { field: 'sales', aggFunc: 'sum', showValuesAs: mode },
            ],
            rowData: [
                { region: 'Americas', country: 'Brazil', year: 2024, quarter: 'Q1', sales: 10 },
                { region: 'Americas', country: 'Brazil', year: 2024, quarter: 'Q2', sales: 10 },
                { region: 'Americas', country: 'Brazil', year: 2025, quarter: 'Q1', sales: 20 },
                { region: 'Americas', country: 'Canada', year: 2024, quarter: 'Q1', sales: 15 },
                { region: 'Europe', country: 'France', year: 2024, quarter: 'Q1', sales: 5 },
                { region: 'Europe', country: 'France', year: 2025, quarter: 'Q1', sales: 40 },
            ],
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[4]).toEqual(['Brazil', ...expected]);
        expect(rows(1)[1]).toEqual(['Americas', 'Brazil', 2024, 'Q1', 10]);
        expect(readXml(records).querySelector('r > n')?.getAttribute('v')).toBe('10');
        const field = readXml(table).querySelector('dataField')!;
        if (calculation.startsWith('percentOfParent')) {
            expect(field.querySelector('ext')?.firstElementChild?.getAttribute('pivotShowAs')).toBe(calculation);
        } else {
            expect(field.getAttribute('showDataAs')).toBe(calculation);
        }
    });

    test.each([true, false])('rejects a per-year calculation mismatch (cleared: %s)', async (cleared) => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum', showValuesAs: cleared ? 'percentOfGrandTotal' : null },
            ],
            processPivotResultColDef: (column) => {
                if (column.pivotKeys?.[0] === '2024') {
                    column.showValuesAs = cleared ? null : 'percentOfGrandTotal';
                }
            },
        });
        await expectSnapshotFallback(api, 'per-item showValuesAs');
        const { rows, readXml } = await read(api.getDataAsExcel({ ...pivot, transformValues: false }));
        expect(rows(0)[2]).toEqual(['A & B', 2, 7]);
        expect(readXml(table).querySelector('dataField')!.hasAttribute('showDataAs')).toBe(false);
    });

    test.each([
        { name: 'custom transform', override: { transform: () => 0.25 } },
        { name: 'disabled calculation', override: { applicability: () => false } },
        { name: 'unready calculation', override: { ready: () => false } },
        { name: 'custom total', override: { transform: () => 0.5 }, total: true },
    ])('rejects a result-specific $name with the same mode name', async ({ override, total }) => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            pivotRowTotals: total ? 'after' : undefined,
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' },
            ],
            processPivotResultColDef: (column) => {
                if (total ? column.pivotTotalColumnIds : column.pivotKeys?.[0] === '2024') {
                    column.showValuesAsDef = { modes: { percentOfGrandTotal: override } };
                }
            },
        });
        await expectSnapshotFallback(api, 'per-item showValuesAs');
        const { rows, readXml } = await read(api.getDataAsExcel({ ...pivot, transformValues: false }));
        expect(rows(0)[2]).toEqual(total ? ['A & B', 2, 7, 9] : ['A & B', 2, 7]);
        expect(readXml(table).querySelector('dataField')!.hasAttribute('showDataAs')).toBe(false);
    });

    test('caches raw inputs rather than the Show Values As percentages', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' },
            ],
            processPivotResultColDef: (column) => {
                if (column.pivotKeys?.[0] === '2024') {
                    column.showValuesAsDef = { modes: { percentOfGrandTotal: { applicability: () => true } } };
                }
            },
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[2]).toEqual(['A & B', 0.2, 0.7]);
        expect(rows(1)[1]).toEqual(['A & B', 2024, 3]);
        expect(readXml(table).querySelector('dataField')?.getAttribute('showDataAs')).toBe('percentOfTotal');
        expect((await read(api.getDataAsExcel({ ...pivot, transformValues: false }))).rows(0)[2]).toEqual([
            'A & B',
            2,
            7,
        ]);
    });

    test('keeps the native parent calculation and uses the parent total on the grand total row', async () => {
        const api = create({
            grandTotalRow: 'bottom',
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfParentRowTotal' },
            ],
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[2]).toEqual(['A & B', 2 / 3, 1]);
        expect(rows(0).at(-1)).toEqual(['Grand Total', 1, 1]);
        const xml = readXml(table);
        expect(xml.querySelector('dataField ext')?.getAttribute('uri')).toBe('{E15A36E0-9728-4e99-A89B-3F7291B0FE68}');
        expect(xml.querySelector('dataField ext')?.firstElementChild?.getAttribute('pivotShowAs')).toBe(
            'percentOfParentRow'
        );
    });

    test('sparse intersections stay in their original columns and grouped records survive collapse', async () => {
        const api = create({
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { region: 'North', country: 'Canada', year: 2024, gold: 3 },
                { region: 'South', country: 'Brazil', year: 2020, gold: 4 },
            ],
        });
        const collapsed = await read(api.getDataAsExcel(pivot));
        expect(collapsed.rows(0).slice(2)).toEqual([
            ['North', null, 3],
            ['South', 4, null],
        ]);
        const expanded = await read(
            api.getDataAsExcel({
                rowGroupExpandState: 'expanded',
                exportAsExcelPivotTable: { layout: 'tabular', showRowSubtotals: false },
            })
        );
        expect(expanded.rows(0).slice(2)).toEqual([
            ['North', 'Canada', null, 3],
            ['South', 'Brazil', 4, null],
        ]);
        expect(expanded.rows(1)).toEqual(collapsed.rows(1));
    });

    test('distinguishes member labels from generated subtotals and skips synthetic source fields', async () => {
        const api = create({
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', rowGroup: true },
                { field: 'athlete', aggFunc: 'count' },
            ],
            rowData: [{ region: 'North Total', country: 'Canada', athlete: 'A' }],
        });
        const calls: string[] = [];
        const exportWithImages = (layout: 'compact' | 'tabular') =>
            read(
                api.getDataAsExcel({
                    rowGroupExpandState: 'expanded',
                    exportAsExcelPivotTable: { layout },
                    addImageToCell: (row, column, value) => {
                        calls.push(`${row}:${column.getColId()}:${value}`);
                        return undefined;
                    },
                })
            );
        const { names, zip } = await exportWithImages('compact');
        expect(names).toHaveLength(2);
        expect(zip.FullPaths.some((path: string) => path.includes('/drawings/'))).toBe(false);
        expect(calls).toEqual([
            '2:region:North Total',
            '2:athlete:1',
            '3:country:Canada',
            '3:athlete:1',
            '2:region:North Total',
            '2:country:Canada',
        ]);
        calls.length = 0;
        await exportWithImages('tabular');
        expect(calls.filter((call) => call.includes(':region:'))).toEqual([
            '2:region:North Total',
            '2:region:North Total',
        ]);
    });

    test('does not leak a value hidden by a column type formatter into the cache', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnTypes: { masked: { valueFormatter: () => '***' } },
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum', type: 'masked' },
            ],
        });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const end = vi.fn();
        api.addEventListener('exportEnd', end);
        await api.exportDataAsExcel(pivot);
        expect(end.mock.calls[0][0]).toMatchObject({ success: false, format: 'excel' });
        expect(api.getDataAsExcel(pivot)).toBeUndefined();
    });

    test('exports calculated leaf values and explicit fields in source order', async () => {
        const api = create({
            columnDefs: [
                { field: 'year', pivot: true },
                { field: 'country' },
                { colId: 'profit', headerName: 'Profit', aggFunc: 'sum', valueGetter: ({ data }) => data?.gold * 2 },
            ],
        });
        const { rows, readXml } = await read(
            api.getDataAsExcel({ ...pivot, columnKeys: ['profit', 'year', 'country'] })
        );
        expect(rows(1)[1]).toEqual([6, 2024, 'A & B']);
        expect(rows(0).at(-1)).toEqual(['Sum of Profit', 6, 14]);
        expect(readXml(table).querySelector('rowFields')).toBeNull();
        expect(readXml(table).querySelector('rowItems i')!.childElementCount).toBe(0);
    });

    test('represents missing Count intersections without changing other measures', async () => {
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'count' },
            ],
        });
        const { rows, readXml } = await read(api.getDataAsExcel(pivot));
        expect(rows(0)[3]).toEqual(['Canada', 1, 0]);
        expect(readXml(table).documentElement.getAttribute('missingCaption')).toBe('0');
        enableDevValidations({ suppress: [367] });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true },
            { field: 'year', pivot: true },
            { field: 'gold', aggFunc: 'count' },
            { field: 'gold', colId: 'sum', aggFunc: 'sum' },
        ]);
        expect(api.getDataAsExcel(pivot)).toBeUndefined();
        const snapshot = await read(api.getDataAsExcel({ exportAsExcelPivotTable: { fallback: 'snapshot' } }));
        expect(snapshot.names).toHaveLength(1);
        expect(snapshot.rows(0)).toEqual((await read(api.getDataAsExcel())).rows(0));
    });

    test('checks sparse Count intersections even under collapsed groups', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'count' },
                { field: 'silver', aggFunc: 'sum' },
            ],
            rowData: [
                { region: 'Europe', country: 'France', year: 2020, gold: 1, silver: 2 },
                { region: 'Europe', country: 'Italy', year: 2024, gold: 1, silver: 3 },
            ],
        });
        expect(api.getDisplayedRowCount()).toBe(1);
        await expectSnapshotFallback(api, 'sparse count');
    });

    test('rejects weighted count inputs instead of substituting a row count', () => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'count', valueGetter: () => ({ value: 2 }) },
            ],
        });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getDataAsExcel(pivot)).toBeUndefined();
    });

    test.each([
        { reason: 'mixed field types', second: { country: 'Canada', gold: 'text' } },
        { reason: 'case-sensitive keys', second: { country: 'canada', gold: 1 } },
        { reason: 'non-numeric measure', second: { country: 'Canada', gold: 'text' }, first: 'text' },
    ])('only falls back on request for $reason', async ({ first, second, reason }) => {
        enableDevValidations({ suppress: [367] });
        const api = create({
            rowData: [
                { year: 2024, country: 'Canada', gold: first ?? 2 },
                { year: 2024, ...second },
            ],
            rowSelection: { mode: 'multiRow' },
        });
        await expectSnapshotFallback(api, reason);
        const fallback = { exportAsExcelPivotTable: { fallback: 'snapshot' } } as const;
        expect(api.getDataAsExcel({ ...fallback, columnKeys: ['country', 'year', 'gold'] })).toBeUndefined();
        api.getRowNode('0')!.setSelected(true);
        api.getRowNode('1')!.setSelected(true);
        expect(api.getDataAsExcel({ ...fallback, onlySelected: true })).toBeUndefined();
    });

    test('declines a custom implementation registered as sum and permits an explicit static fallback', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({ aggFuncs: { sum: () => 99 } });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getDataAsExcel(pivot)).toBeUndefined();
        expect(warn.mock.calls[0][0]).toBe('AG Grid: warning #367');
        const snapshot = await read(api.getDataAsExcel({ exportAsExcelPivotTable: { fallback: 'snapshot' } }));
        expect(snapshot.names).toHaveLength(1);
        expect(snapshot.rows(0).flat()).toContain(99);
    });

    test.each<ExcelExportParams>([
        { columnKeys: ['country'] },
        { allColumns: true },
        { rowPositions: [] },
        { onlySelected: true },
    ])('never widens an ambiguous or empty projection: %j', (params) => {
        enableDevValidations({ suppress: [367] });
        const api = create();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getDataAsExcel({ ...params, exportAsExcelPivotTable: { fallback: 'snapshot' } })).toBeUndefined();
    });

    test('a rejected legacy request neither creates a session nor destroys prepared sheets', async () => {
        enableDevValidations({ suppress: [367] });
        const api = create({ defaultExcelExportParams: pivot });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(api.getSheetDataForExcel()).toBeUndefined();
        expect(api.getDataAsExcel()).toBeInstanceOf(Blob);
        const sheet = api.getSheetDataForExcel({ exportAsExcelPivotTable: false })!;
        expect(api.getSheetDataForExcel()).toBeUndefined();
        expect((await read(api.getMultipleSheetsAsExcel({ data: [sheet] }))).names).toHaveLength(1);
        expect(api.getDataAsExcel()).toBeInstanceOf(Blob);
    });
});
