import { TestGridsManager } from 'ag-test-utils';

import {
    CellStyleModule,
    ClientSideRowModelModule,
    PinnedRowModule,
    RowStyleModule,
    TextFilterModule,
} from 'ag-grid-community';
import type { RowPinnedType } from 'ag-grid-community';
import { PdfExportModule, RowGroupingModule } from 'ag-grid-enterprise';

describe('PDF export', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            CellStyleModule,
            ClientSideRowModelModule,
            PdfExportModule,
            PinnedRowModule,
            RowGroupingModule,
            RowStyleModule,
            TextFilterModule,
        ],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test.each([false, true])('extends row styling independently of cell styling (enableRtl: %s)', async (enableRtl) => {
        const api = await gridsManager.createGridAndWait('pdf-row-extension', {
            columnDefs: [
                {
                    field: 'name',
                    width: 100,
                    cellStyle: { backgroundColor: '#ff0000' },
                    headerStyle: { backgroundColor: '#ff0000' },
                },
            ],
            rowData: [{ name: 'Body' }],
            pinnedTopRowData: [{ name: 'Top' }],
            pinnedBottomRowData: [{ name: 'Bottom' }],
            enableRtl,
            rowStyle: { backgroundColor: '#00ff00' },
            getRowStyle: ({ node }) => (node.rowPinned === 'top' ? { backgroundColor: '#0000ff' } : undefined),
            defaultPdfExportParams: {
                page: { size: { width: 300, height: 200 }, margin: 10 },
                rowHeight: 20,
                headerRowHeight: 20,
                colors: { headerBackgroundColor: '#cccccc' },
                processStyleCallback: (params) =>
                    params.type === 'row' && params.node?.rowPinned === 'bottom'
                        ? { backgroundColor: '#ffff00' }
                        : undefined,
            },
        });
        const pdf = await readBlobAsText(api.getDataAsPdf()!);
        const x = enableRtl ? 10 : 110;
        expect(pdf).toContain(`0.800 0.800 0.800 rg\n${x} 170 180 20 re f`);
        expect(pdf).toContain(`0.000 0.000 1.000 rg\n${x} 150 180 20 re f`);
        expect(pdf).toContain(`0.000 1.000 0.000 rg\n${x} 130 180 20 re f`);
        expect(pdf).toContain(`1.000 1.000 0.000 rg\n${x} 110 180 20 re f`);
        expect(pdf).not.toContain(`1.000 0.000 0.000 rg\n${x} `);
        const outerX = enableRtl ? 10 : 290;
        const innerX = enableRtl ? 190 : 110;
        for (const bottom of [170, 150, 130, 110]) {
            expect(pdf).toContain(`${outerX} ${bottom} l ${innerX} ${bottom} l S`);
        }
        expect(api.getColumn('name')!.getActualWidth()).toBe(100);
    });

    test('exports filtered and sorted rows with pinned-row duplicate suppression', async () => {
        const api = await gridsManager.createGridAndWait('pdf-filter-sort-pinned', {
            columnDefs: [{ field: 'athlete' }, { field: 'country', filter: 'agTextColumnFilter' }, { field: 'score' }],
            rowData: [
                { id: '1', athlete: 'Zoe', country: 'UK', score: 80 },
                { id: '2', athlete: 'Amy', country: 'UK', score: 90 },
                { id: '3', athlete: 'Ben', country: 'UK', score: 70 },
                { id: '4', athlete: 'Cara', country: 'US', score: 95 },
            ],
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.id === '1' ? 'top' : null),
        });
        api.setFilterModel({ country: { type: 'equals', filter: 'UK' } });
        api.applyColumnState({ state: [{ colId: 'athlete', sort: 'asc' }] });
        const exportedAthletes: Array<{ athlete: string; pinned: RowPinnedType }> = [];

        const pdf = api.getDataAsPdf({
            skipPinnedRowDuplicates: true,
            processCellCallback: (params) => {
                if (params.column.getColId() === 'athlete') {
                    exportedAthletes.push({
                        athlete: String(params.value),
                        pinned: params.node?.rowPinned,
                    });
                }
                return String(params.value ?? '');
            },
        });

        expect(exportedAthletes).toEqual([
            { athlete: 'Zoe', pinned: 'top' },
            { athlete: 'Amy', pinned: undefined },
            { athlete: 'Ben', pinned: undefined },
        ]);
        await expectPdf(pdf);
    });

    test('exports expanded row groups and their sorted children', async () => {
        const api = await gridsManager.createGridAndWait('pdf-row-groups', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'athlete', sort: 'asc' },
                { field: 'score', aggFunc: 'sum' },
            ],
            rowData: [
                { athlete: 'Zoe', country: 'UK', score: 80 },
                { athlete: 'Amy', country: 'UK', score: 90 },
                { athlete: 'Cara', country: 'US', score: 95 },
            ],
            groupDefaultExpanded: -1,
        });
        const exportedGroups: string[] = [];
        const exportedAthletes: string[] = [];

        const pdf = api.getDataAsPdf({
            processRowGroupCallback: (params) => {
                const group = String(params.node.key ?? '');
                exportedGroups.push(group);
                return group;
            },
            processCellCallback: (params) => {
                if (params.node && !params.node.group && params.column.getColId() === 'athlete') {
                    exportedAthletes.push(String(params.value));
                }
                return String(params.value ?? '');
            },
        });

        expect(exportedGroups).toEqual(['UK', 'US']);
        expect(exportedAthletes).toEqual(['Amy', 'Zoe', 'Cara']);
        await expectPdf(pdf);
    });

    test('with useValueFormatterForExport false, writes Dates in group and body cells as local ISO text', async () => {
        const api = await gridsManager.createGridAndWait('pdf-dates', {
            columnDefs: [
                { field: 'day', cellDataType: 'date', rowGroup: true, hide: true, useValueFormatterForExport: false },
                { field: 'at', cellDataType: 'dateTime', useValueFormatterForExport: false },
            ],
            rowData: [{ day: new Date(2020, 9, 10), at: new Date(2020, 9, 10, 23, 30, 15) }],
            groupDefaultExpanded: -1,
        });

        const pdf = await readBlobAsText(api.getDataAsPdf()!);

        expect(pdf).toContain('(2020-10-10) Tj');
        expect(pdf).toContain('(2020-10-10T23:30:15) Tj');
        expect(pdf).not.toContain('GMT');
    });

    test('a Date returned by processRowGroupCallback for a full width group takes the type of the grouped column', async () => {
        const api = await gridsManager.createGridAndWait('pdf-dates', {
            columnDefs: [
                { field: 'at', cellDataType: 'dateTime', rowGroup: true, hide: true },
                { field: 'day', cellDataType: 'date' },
            ],
            rowData: [{ day: new Date(2020, 9, 10), at: new Date(2020, 9, 10, 23, 30, 15) }],
            groupDisplayType: 'groupRows',
            groupDefaultExpanded: -1,
        });

        const pdf = await readBlobAsText(
            api.getDataAsPdf({ processRowGroupCallback: ({ node }) => node.allLeafChildren![0].data.at })!
        );

        expect(pdf).toContain('(2020-10-10T23:30:15) Tj');
        expect(pdf).toContain('(2020-10-10) Tj');
    });

    test('exports default and suppressed column header height spanning', async () => {
        const createHeaderGrid = (id: string, suppressSpanHeaderHeight: boolean) =>
            gridsManager.createGrid(id, {
                columnDefs: [
                    {
                        headerName: 'Athlete Details',
                        children: [{ field: 'athlete' }, { field: 'country' }],
                    },
                    { field: 'age', suppressSpanHeaderHeight },
                ],
                rowData: [],
            });

        const spanningApi = createHeaderGrid('pdf-spanning-header', false);
        const spanningPdf = await readBlobAsText(spanningApi.getDataAsPdf({ headerRowHeight: 20 })!);
        expect(spanningPdf).toMatch(/436 -?\d+(?:\.\d+)? 200 40 re S/);

        const paddedApi = createHeaderGrid('pdf-padded-header', true);
        const paddedPdf = await readBlobAsText(paddedApi.getDataAsPdf({ headerRowHeight: 20 })!);
        expect(paddedPdf).not.toMatch(/436 -?\d+(?:\.\d+)? 200 40 re S/);
        expect(paddedPdf).toMatch(/436 -?\d+(?:\.\d+)? 200 20 re S/);
    });

    test('omits header rows containing only padding groups when configured', async () => {
        const createHeaderGrid = (id: string, hidePaddedHeaderRows: boolean) =>
            gridsManager.createGrid(id, {
                columnDefs: [
                    {
                        headerName: 'Athlete Details',
                        children: [
                            { field: 'athlete' },
                            {
                                headerName: 'Meta Data',
                                columnGroupShow: 'open',
                                children: [{ field: 'country' }],
                            },
                        ],
                    },
                    { field: 'gold' },
                ],
                hidePaddedHeaderRows,
                rowData: [],
            });

        const paddedApi = createHeaderGrid('pdf-visible-padding-rows', false);
        const paddedPdf = await readBlobAsText(paddedApi.getDataAsPdf({ headerRowHeight: 20 })!);
        expect(paddedPdf).toMatch(/236 -?\d+(?:\.\d+)? 200 60 re S/);

        const compactApi = createHeaderGrid('pdf-hidden-padding-rows', true);
        const compactPdf = await readBlobAsText(compactApi.getDataAsPdf({ headerRowHeight: 20 })!);
        expect(compactPdf).not.toMatch(/236 -?\d+(?:\.\d+)? 200 60 re S/);
        expect(compactPdf).toMatch(/236 -?\d+(?:\.\d+)? 200 40 re S/);
    });

    test('a span merges only as the grid draws it: up to its pinned lane, over no column left out of the export, and not from a hidden column', async () => {
        const exportSpan = async (pinned: 'left' | null, columnKeys?: string[]) => {
            const api = await gridsManager.createGridAndWait('pdf-col-span', {
                columnDefs: [
                    { field: 'h', hide: true, colSpan: () => 2 },
                    { field: 'a', pinned, colSpan: () => 3 },
                    { field: 'b', pinned },
                    { field: 'c' },
                    { field: 'd' },
                ],
                rowData: [{ h: 'h0', a: 'a0', b: 'b0', c: 'c0', d: 'd0' }],
            });
            const cells: string[] = [];
            const pdf = api.getDataAsPdf({
                columnKeys,
                processCellCallback: (params) => {
                    cells.push(String(params.value));
                    return String(params.value);
                },
            });
            await expectPdf(pdf);
            // body rows are 18 high, so this reads the drawn width of each body cell
            const widths = Array.from((await readBlobAsText(pdf!)).matchAll(/([\d.]+) 18 re S/g), (match) => match[1]);
            gridsManager.reset();
            return { cells, widths };
        };

        expect({
            pinned: await exportSpan('left'),
            columnKeys: await exportSpan(null, ['a', 'c', 'd']),
            hidden: await exportSpan(null, ['h', 'a', 'b', 'c', 'd']),
        }).toEqual({
            pinned: { cells: ['a0', 'c0', 'd0'], widths: ['384.94', '192.47', '192.47'] },
            columnKeys: { cells: ['a0', 'c0', 'd0'], widths: ['200', '200', '200'] },
            hidden: { cells: ['h0', 'a0', 'd0'], widths: ['153.98', '461.93', '153.98'] },
        });
    });
});

async function expectPdf(pdf: Blob | undefined): Promise<void> {
    expect(pdf).toBeInstanceOf(Blob);
    const content = await readBlobAsText(pdf!);
    expect(content.startsWith('%PDF-1.4')).toBe(true);
    expect(content.endsWith('%%EOF')).toBe(true);
}

function readBlobAsText(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
    });
}
