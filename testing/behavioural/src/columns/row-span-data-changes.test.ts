import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, GridOptions, SpanRowsParams } from 'ag-grid-community';
import {
    CellSpanModule,
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    HighlightChangesModule,
    PinnedRowModule,
    RowApiModule,
    RowSelectionModule,
    ScrollApiModule,
    TextFilterModule,
} from 'ag-grid-community';
import { FindModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

/** The spanned cells shown, each `column:value:rows`, in DOM order. */
function shownSpans(api: GridApi): string[] {
    const cells = TestGridsManager.getHTMLElement(api)!.querySelectorAll<HTMLElement>('.ag-spanned-cell');
    return Array.from(
        cells,
        (cell) => `${cell.getAttribute('col-id')}:${cell.textContent!.trim()}:${cell.getAttribute('aria-rowspan')}`
    );
}

describe('row spans follow the data that changes them', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ClientSideRowModelApiModule,
            CellSpanModule,
            PinnedRowModule,
            RowApiModule,
            RowSelectionModule,
            FindModule,
            HighlightChangesModule,
            ColumnApiModule,
        ],
    });

    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    let spanRowsCalls = 0;
    function createGrid(options: GridOptions): GridApi {
        spanRowsCalls = 0;
        const spanRows = ({ valueA, valueB }: SpanRowsParams) => {
            ++spanRowsCalls;
            return valueA === valueB;
        };
        return gridsManager.createGrid('myGrid', {
            enableCellSpan: true,
            getRowId: (p) => p.data.id,
            columnDefs: [{ field: 'a', spanRows }],
            rowData: [
                { id: '1', a: 'X' },
                { id: '2', a: 'X' },
                { id: '3', a: 'Y' },
                { id: '4', a: 'Y' },
            ],
            ...options,
        });
    }

    // fresh each time: a cell value change writes into the row's data
    const pinnedRowData = () => [
        { id: 't1', a: 'A' },
        { id: 't2', a: 'B' },
        { id: 't3', a: 'C' },
    ];

    test('a row set by a callback an options call runs re-spans the rows as the call ends', async () => {
        const api = createGrid({ rowSelection: { mode: 'multiRow' } });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));
        let setOnce = false;

        api.setGridOption('rowSelection', {
            mode: 'multiRow',
            isRowSelectable: () => {
                if (!setOnce) {
                    setOnce = true;
                    api.getRowNode('3')!.setData({ id: '3', a: 'X' });
                }
                return true;
            },
        });

        // drawn by the call, no later task needed
        expect({ setOnce, spans: shownSpans(api) }).toEqual({ setOnce: true, spans: ['a:X:3'] });
    });

    test('a pinned row set through its node re-spans the pinned rows', async () => {
        const api = createGrid({ pinnedTopRowData: pinnedRowData() });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));

        api.getPinnedTopRow(1)!.setData({ id: 't2', a: 'A' });

        await waitFor(() => expect(shownSpans(api)).toEqual(['a:A:2', 'a:X:2', 'a:Y:2']));
    });

    test('body cell values changed in one task re-span the body rows once, and again in a later task', async () => {
        const api = createGrid({ pinnedTopRowData: pinnedRowData() });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));
        spanRowsCalls = 0;

        api.getRowNode('1')!.setDataValue('a', 'Z');
        api.getRowNode('2')!.setDataValue('a', 'Y');

        await waitFor(() => expect(shownSpans(api)).toEqual(['a:Y:3']));
        await asyncSetTimeout(0);
        // one pass over the 4 body rows compares 3 neighbours; the pinned rows are not compared
        expect(spanRowsCalls).toBe(3);

        api.getRowNode('2')!.setDataValue('a', 'W');
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:Y:2']));
    });

    test.each(['top', 'bottom'] as const)(
        'a %s-pinned cell value change re-spans the pinned rows only; with a body change, both once',
        async (rowPinned) => {
            const top = rowPinned === 'top';
            const api = createGrid(
                top ? { pinnedTopRowData: pinnedRowData() } : { pinnedBottomRowData: pinnedRowData() }
            );
            const getPinnedRow = (index: number) => (top ? api.getPinnedTopRow(index) : api.getPinnedBottomRow(index))!;
            await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));
            spanRowsCalls = 0;

            getPinnedRow(1).setDataValue('a', 'C');
            await waitFor(() => expect(shownSpans(api).sort()).toEqual(['a:C:2', 'a:X:2', 'a:Y:2']));
            await asyncSetTimeout(0);
            // 2 neighbours compared among the 3 pinned rows
            expect(spanRowsCalls).toBe(2);
            spanRowsCalls = 0;

            getPinnedRow(0).setDataValue('a', 'Z');
            api.getRowNode('2')!.setDataValue('a', 'Y');
            await waitFor(() => expect(shownSpans(api).sort()).toEqual(['a:C:2', 'a:Y:3']));
            await asyncSetTimeout(0);
            expect(spanRowsCalls).toBe(2 + 3);
        }
    );

    test.each([false, true])(
        'a transaction updating a row re-spans the rows, suppressModelUpdateAfterUpdateTransaction %s',
        async (suppressModelUpdateAfterUpdateTransaction) => {
            const api = createGrid({ suppressModelUpdateAfterUpdateTransaction });
            await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));

            api.applyTransaction({ update: [{ id: '2', a: 'Y' }] });

            await waitFor(() => expect(shownSpans(api)).toEqual(['a:Y:3']));
        }
    );

    test.each([
        ['a transaction', false],
        ['a transaction', true],
        ['row data by id', false],
        ['row data by id', true],
    ] as const)(
        '%s updating several rows re-spans the body once, and the pinned copies once, pinned %s',
        async (via, pinned) => {
            const api = createGrid({
                enableRowPinning: true,
                isRowPinned: pinned
                    ? (node) => (node.data?.id === '3' || node.data?.id === '4' ? 'top' : null)
                    : undefined,
            });
            await waitFor(() =>
                expect(shownSpans(api)).toEqual(pinned ? ['a:Y:2', 'a:X:2', 'a:Y:2'] : ['a:X:2', 'a:Y:2'])
            );
            spanRowsCalls = 0;

            const updated = [
                { id: '1', a: 'X' },
                { id: '2', a: 'Z' },
                { id: '3', a: 'Z' },
                { id: '4', a: 'W' },
            ];
            if (via === 'a transaction') {
                api.applyTransaction({ update: updated.slice(1) });
            } else {
                api.setGridOption('rowData', updated);
            }

            await waitFor(() => expect(shownSpans(api)).toEqual(['a:Z:2']));
            // one pass over the 4 body rows, and one over the 2 pinned copies
            expect(spanRowsCalls).toBe(pinned ? 3 + 1 : 3);
        }
    );

    test.each(['a transaction', 'row data by id'] as const)(
        '%s updating only unpinned rows re-spans the body once, and not the pinned copies',
        async (via) => {
            const api = createGrid({
                enableRowPinning: true,
                isRowPinned: (node) => (node.data?.id === '3' || node.data?.id === '4' ? 'top' : null),
            });
            await waitFor(() => expect(shownSpans(api)).toEqual(['a:Y:2', 'a:X:2', 'a:Y:2']));
            spanRowsCalls = 0;

            const changed = { id: '2', a: 'Y' };
            if (via === 'a transaction') {
                api.applyTransaction({ update: [changed] });
            } else {
                const kept = (id: string) => api.getRowNode(id)!.data;
                api.setGridOption('rowData', [kept('1'), changed, kept('3'), kept('4')]);
            }

            await waitFor(() => expect(shownSpans(api)).toEqual(['a:Y:2', 'a:Y:3']));
            await asyncSetTimeout(0);
            // one pass over the 4 body rows
            expect(spanRowsCalls).toBe(3);
        }
    );

    test('find highlights its match inside a span a cell value change formed', async () => {
        const api = createGrid({ findSearchValue: 'Y' });
        await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

        api.getRowNode('2')!.setDataValue('a', 'Y');

        await waitFor(() => {
            expect(shownSpans(api)).toEqual(['a:Y:3']);
            const marks = TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-spanned-cell mark.ag-find-match');
            expect(marks.length).toBe(1);
        });
        expect(api.findGetTotalMatches()).toBe(1);
    });

    test.each([
        ['body', 'grows', 3, 'X', 4],
        ['body', 'shrinks', 2, 'Y', 2],
        ['top', 'grows', 3, 'X', 4],
        ['top', 'shrinks', 2, 'Y', 2],
        ['bottom', 'grows', 3, 'X', 4],
        ['bottom', 'shrinks', 2, 'Y', 2],
    ] as const)(
        'a %s span a cell value change %s keeps its cell sized over and announcing its rows',
        async (rows, _change, rowIndex, value, spanned) => {
            const data = [
                { id: '1', a: 'X' },
                { id: '2', a: 'X' },
                { id: '3', a: 'X' },
                { id: '4', a: 'Y' },
                { id: '5', a: 'Z' },
            ];
            const unspanned = data.map((row) => ({ id: row.id, a: row.id }));
            const api = createGrid({
                rowData: rows === 'body' ? data : unspanned,
                pinnedTopRowData: rows === 'top' ? data : undefined,
                pinnedBottomRowData: rows === 'bottom' ? data : undefined,
            });
            const getRow = (index: number) => {
                if (rows === 'top') {
                    return api.getPinnedTopRow(index)!;
                }
                if (rows === 'bottom') {
                    return api.getPinnedBottomRow(index)!;
                }
                return api.getDisplayedRowAtIndex(index)!;
            };
            const spannedX = () => {
                const cells = TestGridsManager.getHTMLElement(api)!.querySelectorAll<HTMLElement>('.ag-spanned-cell');
                const cell = Array.from(cells).find((c) => c.textContent!.trim() === 'X');
                return `${cell?.getAttribute('aria-rowspan')}:${cell?.style.height}`;
            };
            const rowHeight = getRow(0).rowHeight!;
            await waitFor(() => expect(spannedX()).toBe(`3:${rowHeight * 3 - 1}px`));

            getRow(rowIndex).setDataValue('a', value);

            await waitFor(() => expect(shownSpans(api)).toContain(`a:X:${spanned}`));
            await asyncSetTimeout(0);
            // the X span keeps its first row, so its cell is kept: it must be re-laid over the rows it now covers
            expect(spannedX()).toBe(`${spanned}:${rowHeight * spanned - 1}px`);
        }
    );

    test('a span kept through a body draw is sized again, though its rows stay the same', async () => {
        const api = createGrid({
            rowData: [
                { id: '1', a: 'Y' },
                { id: '2', a: 'X' },
                { id: '3', a: 'X' },
            ],
            pinnedBottomRowData: [{ id: 'b1', a: 'B' }],
        });
        const rowHeight = api.getDisplayedRowAtIndex(0)!.rowHeight!;
        const spannedHeight = () =>
            TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>('.ag-spanned-cell')?.style.height;
        // the last body row has no bottom border against the pinned-bottom rows
        await waitFor(() => expect(spannedHeight()).toBe(`${rowHeight * 2}px`));

        api.applyTransaction({ add: [{ id: '4', a: 'Z' }] });

        await waitFor(() => expect(spannedHeight()).toBe(`${rowHeight * 2 - 1}px`));
    });

    test('find counts a span a change splits or forms once the change returns, in the body and the pinned rows', async () => {
        const foo = (ids: string[], split = '') => ids.map((id) => ({ id, a: id === split ? 'foox' : 'foo' }));
        const api = createGrid({
            rowData: foo(['1', '2', '3']),
            pinnedTopRowData: foo(['t1', 't2', 't3']),
            findSearchValue: 'foo',
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:foo:3', 'a:foo:3']));
        await waitFor(() => expect(api.findGetTotalMatches()).toBe(2));

        api.applyTransaction({ update: [{ id: '2', a: 'foox' }] });
        expect(api.findGetTotalMatches()).toBe(4);

        api.setGridOption('pinnedTopRowData', foo(['t1', 't2', 't3'], 't2'));
        expect(api.findGetTotalMatches()).toBe(6);

        api.setGridOption('rowData', foo(['1', '2', '3']));
        expect(api.findGetTotalMatches()).toBe(4);
    });

    test('a pinned span kept through a pinned rows change is sized over the rows it now covers', async () => {
        const pinned = (values: string[]) => values.map((a, i) => ({ id: 't' + i, a }));
        const api = createGrid({ pinnedTopRowData: pinned(['A', 'A', 'A', 'B']) });
        const rowHeight = api.getPinnedTopRow(0)!.rowHeight!;
        const spannedA = () => {
            const cells = TestGridsManager.getHTMLElement(api)!.querySelectorAll<HTMLElement>('.ag-spanned-cell');
            const cell = Array.from(cells).find((c) => c.textContent!.trim() === 'A');
            return `${cell?.getAttribute('aria-rowspan')}:${cell?.style.height}`;
        };
        await waitFor(() => expect(spannedA()).toBe(`3:${rowHeight * 3 - 1}px`));

        api.setGridOption('pinnedTopRowData', pinned(['A', 'A', 'B', 'B']));

        expect(shownSpans(api)).toEqual(['a:A:2', 'a:B:2', 'a:X:2', 'a:Y:2']);
        expect(spannedA()).toBe(`2:${rowHeight * 2 - 1}px`);
    });

    test('a call switching to pinned row data spans the pinned rows as it returns', async () => {
        const api = createGrid({ enableRowPinning: true });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));

        api.updateGridOptions({
            enableRowPinning: false,
            pinnedTopRowData: [
                { id: 't1', a: 'A' },
                { id: 't2', a: 'A' },
                { id: 't3', a: 'B' },
            ],
        });

        expect(shownSpans(api)).toEqual(['a:A:2', 'a:X:2', 'a:Y:2']);
    });

    test('a column turning spanRows on spans the rows of the server-side row model as the call returns', async () => {
        const rows = [
            { id: '1', a: 'X' },
            { id: '2', a: 'X' },
            { id: '3', a: 'Y' },
        ];
        const api = gridsManager.createGrid(
            'myGrid',
            {
                enableCellSpan: true,
                rowModelType: 'serverSide',
                getRowId: (p) => p.data.id,
                columnDefs: [{ field: 'a' }],
                serverSideDatasource: { getRows: (p) => p.success({ rowData: rows, rowCount: rows.length }) },
            },
            { modules: [ServerSideRowModelModule] }
        );
        await waitFor(() => expect(api.getDisplayedRowAtIndex(2)?.data?.a).toBe('Y'));
        await asyncSetTimeout(0);
        expect(shownSpans(api)).toEqual([]);

        api.setGridOption('columnDefs', [{ field: 'a', spanRows: true }]);

        expect(shownSpans(api)).toEqual(['a:X:2']);
    });

    test('a column turning spanRows on spans its rows, and off unspans them', async () => {
        const api = createGrid({});
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));

        api.setGridOption('columnDefs', [{ field: 'a' }]);
        await waitFor(() => expect(shownSpans(api)).toEqual([]));

        api.setGridOption('columnDefs', [{ field: 'a', spanRows: true }]);
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2']));
    });
    // a cell a span stops covering shows a value of its own: it flashes when that differs from the span's
    test.each([
        [
            'a transaction',
            (api: GridApi, id: string, data: object) => api.applyTransaction({ update: [{ id, ...data }] }),
        ],
        [
            'setDataValue',
            (api: GridApi, id: string, data: Record<string, string>) => {
                for (const [field, value] of Object.entries(data)) {
                    api.getRowNode(id)!.setDataValue(field, value);
                }
            },
        ],
    ] as const)(
        'an update by %s splitting a span flashes the cells whose shown value changed',
        async (_name, update) => {
            const flashed = () =>
                Array.from(
                    TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                    (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
                ).sort();
            const api = gridsManager.createGrid('myGrid', {
                enableCellSpan: true,
                getRowId: (p) => p.data.id,
                cellFlashDuration: 60000,
                defaultColDef: { enableCellChangeFlash: true },
                columnDefs: [
                    { field: 'b' },
                    { field: 'a', spanRows: true, equals: (x: string, y: string) => x === y },
                    // spans as the column before it, and does not flash its changes
                    { colId: 'c', field: 'a', spanRows: true, enableCellChangeFlash: false },
                    { colId: 'd', field: 'b', hide: true },
                ],
                rowData: [
                    { id: '1', a: 'X', b: 'p' },
                    { id: '2', a: 'X', b: 'q' },
                    { id: '3', a: 'Y', b: 'r' },
                    { id: '4', a: 'Y', b: 's' },
                ],
            });
            await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'c:X:2', 'a:Y:2', 'c:Y:2']));

            // the last row of a span: its own cell flashes, the first row's own cell keeps the value the span showed
            update(api, '2', { a: 'Z', b: 'q2' });
            await waitFor(() => expect(flashed()).toEqual(['2:a', '2:b']));
            await waitFor(() => expect(shownSpans(api)).toEqual(['a:Y:2', 'c:Y:2']));

            // a cell made for another reason in a row the update split does not flash
            api.setColumnsVisible(['d'], true);
            await waitFor(() =>
                expect(TestGridsManager.getHTMLElement(api)!.querySelectorAll('[col-id="d"].ag-cell')).toHaveLength(4)
            );
            expect(flashed()).toEqual(['2:a', '2:b']);

            update(api, '4', { a: 'W', b: 's' });
            await waitFor(() => expect(flashed()).toEqual(['2:a', '2:b', '4:a']));
            await waitFor(() => expect(shownSpans(api)).toEqual([]));
        }
    );

    test('a row a kept span stops covering flashes only if its value differs from the one the span showed before', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const api = gridsManager.createGrid('myGrid', {
            enableCellSpan: true,
            getRowId: (p) => p.data.id,
            cellFlashDuration: 60000,
            columnDefs: [{ field: 'a', spanRows: true, enableCellChangeFlash: true }],
            rowData: [
                { id: '1', a: 'X' },
                { id: '2', a: 'X' },
                { id: '3', a: 'X' },
            ],
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:3']));

        // the span keeps its first row and shows the new value; the third row still shows the old one
        api.applyTransaction({
            update: [
                { id: '1', a: 'V' },
                { id: '2', a: 'V' },
            ],
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:V:2']));
        await waitFor(() =>
            expect(
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-row:not(.ag-spanned-row)[row-id="3"] [col-id="a"]'
                )
            ).not.toBeNull()
        );
        expect(flashed()).toEqual(['1:a']);
    });

    test('a cell a span stops covering flashes when its column equals says its value differs, though it is the value the span showed', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const sameValue = ({ valueA, valueB }: SpanRowsParams) => valueA === valueB;
        const api = gridsManager.createGrid('myGrid', {
            enableCellSpan: true,
            getRowId: (p) => p.data.id,
            cellFlashDuration: 60000,
            columnDefs: [
                // never equal: its cell flashes though the value it shows is the one the span showed
                { field: 'a', spanRows: sameValue, enableCellChangeFlash: true, equals: () => false },
            ],
            rowData: [
                { id: '1', a: 'X' },
                { id: '2', a: 'X' },
                { id: '3', a: 'X' },
            ],
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:3']));

        api.applyTransaction({
            update: [
                { id: '1', a: 'V' },
                { id: '2', a: 'V' },
            ],
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:V:2']));
        await waitFor(() =>
            expect(
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-row:not(.ag-spanned-row)[row-id="3"] [col-id="a"]'
                )
            ).not.toBeNull()
        );
        expect(flashed()).toEqual(['1:a', '3:a']);
    });

    test('a row a transaction moves into another span does not flash when its own cell is drawn later', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const ownCell = (id: string) =>
            TestGridsManager.getHTMLElement(api)!.querySelector(
                `.ag-row:not(.ag-spanned-row)[row-id="${id}"] [col-id="a"]`
            );
        const api = gridsManager.createGrid('myGrid', {
            enableCellSpan: true,
            getRowId: (p) => p.data.id,
            cellFlashDuration: 60000,
            columnDefs: [{ field: 'a', spanRows: true, enableCellChangeFlash: true }],
            rowData: [
                { id: '1', a: 'X' },
                { id: '2', a: 'X' },
                { id: '3', a: 'Z' },
            ],
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2']));

        api.applyTransaction({ update: [{ id: '2', a: 'Z' }] });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:Z:2']));
        await waitFor(() => expect(ownCell('1')).not.toBeNull());

        // the cells the column draws as it stops spanning show the values they hold
        api.setGridOption('columnDefs', [{ field: 'a', enableCellChangeFlash: true }]);
        await waitFor(() => expect(ownCell('2')).not.toBeNull());
        expect(shownSpans(api)).toEqual([]);
        expect(flashed()).toEqual([]);
    });

    test('a row a transaction takes out of a span while not drawn does not flash when a filter draws its own cell', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const ownCell = (id: string) =>
            TestGridsManager.getHTMLElement(api)!.querySelector(
                `.ag-row:not(.ag-spanned-row)[row-id="${id}"] [col-id="a"]`
            );
        const rendered = () => api.getRenderedNodes().map((node) => node.id);
        const api = gridsManager.createGrid(
            'myGrid',
            {
                enableCellSpan: true,
                suppressRowVirtualisation: false,
                getRowId: (p) => p.data.id,
                cellFlashDuration: 60000,
                columnDefs: [
                    { field: 'g', filter: 'agTextColumnFilter' },
                    { field: 'a', spanRows: true, enableCellChangeFlash: true },
                ],
                rowData: Array.from({ length: 100 }, (_, i) => ({
                    id: String(i),
                    g: i === 92 || i === 93 ? 'x' : 'k',
                    a: 'v' + Math.floor(i / 2),
                })),
            },
            { modules: [ScrollApiModule, TextFilterModule] }
        );
        await waitFor(() => expect(shownSpans(api)).toContain('a:v0:2'));
        expect(rendered()).not.toContain('91');

        // out of its span, then into the next one, while not drawn
        api.applyTransaction({ update: [{ id: '91', g: 'k', a: 'w' }] });
        api.applyTransaction({ update: [{ id: '91', g: 'k', a: 'v46' }] });
        api.ensureIndexVisible(93);
        await waitFor(() => expect(shownSpans(api)).toContain('a:v46:3'));

        // the filter leaves it alone, showing the value its span showed
        api.setFilterModel({ g: { filterType: 'text', type: 'equals', filter: 'k' } });
        await waitFor(() => expect(ownCell('91')).not.toBeNull());
        expect(flashed()).toEqual([]);
    });

    test('a row a filter change takes out of a span does not flash, as the filtered cells do not', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const ownCell = (id: string) =>
            TestGridsManager.getHTMLElement(api)!.querySelector(
                `.ag-row:not(.ag-spanned-row)[row-id="${id}"] [col-id="a"]`
            );
        const api = gridsManager.createGrid(
            'myGrid',
            {
                enableCellSpan: true,
                getRowId: (p) => p.data.id,
                cellFlashDuration: 60000,
                columnDefs: [
                    { field: 'g', filter: 'agTextColumnFilter' },
                    {
                        field: 'a',
                        enableCellChangeFlash: true,
                        spanRows: ({ valueA, valueB }: SpanRowsParams) => valueA[0] === valueB[0],
                    },
                ],
                rowData: [
                    { id: '1', g: 'k', a: 'A1' },
                    { id: '2', g: 'x', a: 'X' },
                    { id: '3', g: 'k', a: 'A2' },
                ],
            },
            { modules: [TextFilterModule] }
        );
        await waitFor(() => expect(ownCell('3')).not.toBeNull());
        api.setFilterModel({ g: { filterType: 'text', type: 'equals', filter: 'k' } });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:A1:2']));
        await waitFor(() => expect(ownCell('3')).toBeNull());

        // the third row shows its own value again, which the span did not
        api.setFilterModel(null);
        await waitFor(() => expect(ownCell('3')).not.toBeNull());
        expect(shownSpans(api)).toEqual([]);
        expect(flashed()).toEqual([]);

        // the same split by an update flashes
        api.setFilterModel({ g: { filterType: 'text', type: 'equals', filter: 'k' } });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:A1:2']));
        api.applyTransaction({ update: [{ id: '3', g: 'k', a: 'B2' }] });
        await waitFor(() => expect(flashed()).toEqual(['3:a']));
    });

    test('a row a transaction brings into view and takes out of a span does not flash', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const rendered = () => api.getRenderedNodes().map((node) => Number(node.id));
        const api = gridsManager.createGrid(
            'myGrid',
            {
                enableCellSpan: true,
                suppressRowVirtualisation: false,
                getRowId: (p) => p.data.id,
                cellFlashDuration: 60000,
                columnDefs: [{ field: 'a', spanRows: true, enableCellChangeFlash: true }],
                rowData: Array.from({ length: 100 }, (_, i) => ({ id: String(i), a: 'v' + Math.floor(i / 2) })),
            },
            { modules: [ScrollApiModule] }
        );
        await waitFor(() => expect(shownSpans(api)).toContain('a:v0:2'));
        // the first row out of view shares a span with the last row in view
        const outOfView = Math.max(...rendered()) + 1;
        expect(outOfView % 2).toBe(1);

        api.applyTransaction({
            remove: [{ id: '0' }, { id: '1' }, { id: '2' }],
            update: [
                { id: '5', a: 'w' },
                { id: String(outOfView), a: 'w' },
            ],
        });

        await waitFor(() => expect(rendered()).toContain(outOfView));
        // a row in view a span stops covering flashes; the one drawn new shows its value as made
        await waitFor(() => expect(flashed()).toEqual(['5:a']));
    });

    test('a row a transaction takes out of a span flashes though another build of the spans comes before its cell', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const api = gridsManager.createGrid('myGrid', {
            enableCellSpan: true,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.id === '7' ? 'top' : null),
            getRowId: (p) => p.data.id,
            cellFlashDuration: 60000,
            columnDefs: [{ field: 'a', spanRows: true, enableCellChangeFlash: true }],
            rowData: [
                { id: '1', a: 'X' },
                { id: '2', a: 'X' },
                { id: '3', a: 'Y' },
                { id: '4', a: 'Y' },
                { id: '5', a: 'V' },
                { id: '6', a: 'V' },
            ],
        });
        await waitFor(() => expect(shownSpans(api)).toEqual(['a:X:2', 'a:Y:2', 'a:V:2']));

        // the grid pins the added row as it first shows its rows, building the pinned rows' spans
        api.applyTransaction({ update: [{ id: '2', a: 'Z' }], add: [{ id: '7', a: 'T' }] });
        expect(api.getPinnedTopRowCount()).toBe(0);
        await waitFor(() => expect(api.getPinnedTopRow(0)?.data?.id).toBe('7'));
        await waitFor(() => expect(flashed()).toEqual(['2:a']));
        expect(shownSpans(api)).toEqual(['a:Y:2', 'a:V:2']);

        // the second transaction builds the body's spans again
        api.applyTransaction({ update: [{ id: '4', a: 'W' }] });
        api.applyTransaction({ update: [{ id: '6', a: 'U' }] });
        await waitFor(() => expect(flashed()).toEqual(['2:a', '4:a', '6:a']));
        expect(shownSpans(api)).toEqual([]);
    });

    test('a row drawn after the build that took it out of a span does not flash', async () => {
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('[row-id]')!.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ).sort();
        const rendered = () => api.getRenderedNodes().map((node) => node.id);
        const api = gridsManager.createGrid(
            'myGrid',
            {
                enableCellSpan: true,
                suppressRowVirtualisation: false,
                getRowId: (p) => p.data.id,
                cellFlashDuration: 60000,
                columnDefs: [{ field: 'a', spanRows: true, enableCellChangeFlash: true }],
                rowData: Array.from({ length: 100 }, (_, i) => ({ id: String(i), a: 'v' + Math.floor(i / 2) })),
            },
            { modules: [ScrollApiModule] }
        );
        await waitFor(() => expect(shownSpans(api)).toContain('a:v0:2'));
        expect(rendered()).not.toContain('91');

        // the first change splits a drawn span, the second one not drawn
        api.applyTransaction({
            update: [
                { id: '1', a: 'w' },
                { id: '91', a: 'w' },
            ],
        });
        await waitFor(() => expect(flashed()).toEqual(['1:a']));
        api.ensureIndexVisible(91);
        await waitFor(() => expect(rendered()).toContain('91'));
        await waitFor(() =>
            expect(
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-row:not(.ag-spanned-row)[row-id="91"] [col-id="a"]'
                )
            ).not.toBeNull()
        );
        // the first row scrolled out, and the row scrolled in shows its new value as made
        expect(flashed()).toEqual([]);
    });
});
