import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout, mockGridLayout, waitForEvent } from 'ag-test-utils';
import type { MockInstance } from 'vitest';
import { onTestFinished } from 'vitest';

import type { ColDef, ColumnResizedEvent, GridApi, GridOptions, RowNumbersOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ExternalFilterModule,
    GridStateModule,
    ROW_NUMBERS_COLUMN_ID,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import {
    CalculatedColumnsModule,
    CellSelectionModule,
    FormulaModule,
    RowGroupingModule,
    RowNumbersModule,
} from 'ag-grid-enterprise';

interface RowData {
    id: string;
}

const PX_PER_CHAR = 30;
const PADDING = 2;
const widthFor = (text: string) => text.length * PX_PER_CHAR + PADDING;

const makeRows = (count: number, start = 0): RowData[] =>
    Array.from({ length: count }, (_, i) => ({ id: String(start + i) }));

describe('Row numbers column autosize', () => {
    const gridMgr = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ExternalFilterModule,
            RowGroupingModule,
            RowNumbersModule,
            CellSelectionModule,
        ],
    });
    let measure: MockInstance<(form: HTMLFormElement) => number>;

    beforeEach(() => {
        // happy-dom has no text layout, so make the autosize container's measured width depend on its text length
        const fn = vi.fn((form: HTMLFormElement) => (form.textContent?.length ?? 0) * PX_PER_CHAR);
        measure = fn;
        Object.defineProperty(HTMLFormElement.prototype, 'offsetWidth', {
            configurable: true,
            get(this: HTMLFormElement) {
                return fn(this);
            },
        });
    });

    afterEach(() => {
        gridMgr.reset();
        Reflect.deleteProperty(HTMLFormElement.prototype, 'offsetWidth');
    });

    const createGrid = async (rowCount: number, gridOptions?: GridOptions<RowData>): Promise<GridApi<RowData>> => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: makeRows(rowCount),
            rowNumbers: true,
            getRowId: ({ data }) => data.id,
            suppressRowVirtualisation: false,
            ...gridOptions,
        });
        await waitForEvent('firstDataRendered', api);
        await pastDebounce();
        return api;
    };

    // past the rows-changed debounce (0ms here, rowNumbersService.ts), then the async flush of the events it raises
    const pastDebounce = async () => {
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
    };

    const expectWidth = (api: GridApi, text: string) => waitFor(() => expect(rowNumberWidth(api)).toBe(widthFor(text)));

    const rowNumberWidth = (api: GridApi) => api.getColumn(ROW_NUMBERS_COLUMN_ID)!.getActualWidth();
    const rowNumberHeaderWidth = (api: GridApi) =>
        getGridElement(api)!.querySelector<HTMLElement>(`.ag-header-cell[col-id="${ROW_NUMBERS_COLUMN_ID}"]`)!.style
            .width;

    test('widens when applyTransaction adds rows past a digit boundary', async () => {
        const api = await createGrid(97);
        expect(rowNumberWidth(api)).toBe(widthFor('98'));

        api.applyTransaction({ add: makeRows(3, 97) });
        await expectWidth(api, '101');

        api.applyTransaction({ add: makeRows(900, 100) });
        await expectWidth(api, '1001');
    });

    test("widening takes nothing from the next column under colResizeDefault 'shift'", async () => {
        const api = await createGrid(97, { colResizeDefault: 'shift' });
        const idWidth = api.getColumn('id')!.getActualWidth();

        api.applyTransaction({ add: makeRows(3, 97) });
        await expectWidth(api, '101');

        expect(api.getColumn('id')!.getActualWidth()).toBe(idWidth);
    });

    test('widens when immutable rowData grows past a digit boundary', async () => {
        const api = await createGrid(97);

        api.setGridOption('rowData', makeRows(100));
        await expectWidth(api, '101');
    });

    test('keeps the widest width when rows are removed below a digit boundary', async () => {
        const api = await createGrid(100);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));
        measure.mockClear();

        api.applyTransaction({ remove: makeRows(3, 97) });
        await pastDebounce();

        expect(api.getDisplayedRowCount()).toBe(97);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));
        expect(measure).not.toHaveBeenCalled();

        api.applyTransaction({ add: makeRows(3, 97) });
        await pastDebounce();

        expect(rowNumberWidth(api)).toBe(widthFor('101'));
        expect(measure).not.toHaveBeenCalled();
    });

    test('keeps the widest width when a filter drops the row count below a digit boundary', async () => {
        let filtering = false;
        const api = await createGrid(100, {
            isExternalFilterPresent: () => filtering,
            doesExternalFilterPass: (node) => Number(node.data!.id) < 97,
        });
        measure.mockClear();

        filtering = true;
        api.onFilterChanged();
        await pastDebounce();

        expect(api.getDisplayedRowCount()).toBe(97);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));

        filtering = false;
        api.onFilterChanged();
        await pastDebounce();

        expect(api.getDisplayedRowCount()).toBe(100);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));
        expect(measure).not.toHaveBeenCalled();
    });

    test('does not re-measure or resize on transactions that keep the digit count', async () => {
        const api = await createGrid(100);
        const resizes: ColumnResizedEvent[] = [];
        api.addEventListener('columnResized', (e) => {
            if (e.source === 'rowNumbersService') {
                resizes.push(e);
            }
        });
        measure.mockClear();

        api.applyTransaction({ add: makeRows(1, 100) });
        await pastDebounce();
        api.applyTransaction({ remove: makeRows(1, 100) });
        await pastDebounce();

        expect(measure).not.toHaveBeenCalled();
        expect(resizes).toEqual([]);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));
    });

    test('tolerates a valueFormatter that returns nothing for the data-less measurement row', async () => {
        const api = await createGrid(97, {
            rowNumbers: { valueFormatter: ({ data }) => data?.id as string },
        });
        expect(rowNumberWidth(api)).toBe(60);

        api.applyTransaction({ add: makeRows(3, 97) });
        await pastDebounce();
        expect(rowNumberWidth(api)).toBe(60);
    });

    test('sizes and latches on the valueFormatter output, not the bare row number', async () => {
        const api = await createGrid(97, {
            rowNumbers: { valueFormatter: ({ value }) => `Row ${value}` },
        });
        expect(rowNumberWidth(api)).toBe(widthFor('Row 98'));

        api.applyTransaction({ add: makeRows(1, 97) });
        await pastDebounce();
        expect(rowNumberWidth(api)).toBe(widthFor('Row 98'));

        api.applyTransaction({ add: makeRows(2, 98) });
        await expectWidth(api, 'Row 101');

        api.applyTransaction({ remove: makeRows(5, 95) });
        await pastDebounce();
        expect(rowNumberWidth(api)).toBe(widthFor('Row 101'));
    });

    test('a full rowData reset still re-sizes to fit, shrinking down to the minimum width', async () => {
        const api = await createGrid(100, { getRowId: undefined });

        api.setGridOption('rowData', makeRows(97));
        await expectWidth(api, '98');

        // '4' measures under the column's 60px minWidth, so the column stops there, as on a grid that opened with 3 rows
        api.setGridOption('rowData', makeRows(3));
        await waitFor(() => expect(rowNumberWidth(api)).toBe(60));
        const resizes: string[] = [];
        api.addEventListener('columnResized', (e) => resizes.push(e.source));

        api.setGridOption('rowData', makeRows(2));
        await pastDebounce();

        expect(rowNumberWidth(api)).toBe(60);
        expect(resizes).toEqual([]);
    });

    test('a user-sized column is never autosized, including on a full rowData reset', async () => {
        const api = await createGrid(97, { getRowId: undefined, rowNumbers: { resizable: true } });
        // same source the header drag and keyboard resize use
        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 70 }], true, 'uiColumnResized');
        expect(rowNumberWidth(api)).toBe(70);
        measure.mockClear();

        api.applyTransaction({ add: makeRows(3, 97) });
        await pastDebounce();
        api.setGridOption('rowData', makeRows(1000));
        await pastDebounce();

        expect(api.getDisplayedRowCount()).toBe(1000);
        expect(rowNumberWidth(api)).toBe(70);
        expect(measure).not.toHaveBeenCalled();
    });

    test('the autosize stays between the configured width and maxWidth', async () => {
        const api = await createGrid(97, { getRowId: undefined, rowNumbers: { width: 90, maxWidth: 100 } });
        // '98' measures 62
        expect(rowNumberWidth(api)).toBe(90);

        // '1001' measures 122
        api.setGridOption('rowData', makeRows(1000));
        await waitFor(() => expect(rowNumberWidth(api)).toBe(100));

        api.setGridOption('rowData', makeRows(3));
        await waitFor(() => expect(rowNumberWidth(api)).toBe(90));
    });

    test('with only minWidth lowered, the autosize fits the row numbers below the default width', async () => {
        const api = await createGrid(3, { getRowId: undefined, rowNumbers: { minWidth: 30 } });

        expect(rowNumberWidth(api)).toBe(widthFor('4'));
    });

    test('lowering minWidth at runtime fits the row numbers below the old minimum at once', async () => {
        const api = await createGrid(3, { getRowId: undefined });
        expect(rowNumberWidth(api)).toBe(60);

        api.setGridOption('rowNumbers', { minWidth: 30 });
        expect(rowNumberWidth(api)).toBe(widthFor('4'));
    });

    test('a minWidth above maxWidth settles on maxWidth, so a fresh autosize raises no resize', async () => {
        const api = await createGrid(97, { getRowId: undefined, rowNumbers: { minWidth: 120, maxWidth: 100 } });
        expect(rowNumberWidth(api)).toBe(100);
        const resizes: string[] = [];
        api.addEventListener('columnResized', (e) => resizes.push(e.source));

        api.setGridOption('rowData', makeRows(97));
        await pastDebounce();

        expect(resizes).toEqual([]);
    });

    test('changing rowNumbers options without a width keeps the column width, a user-sized one too', async () => {
        const api = await createGrid(97, { rowNumbers: { resizable: true } });
        api.setGridOption('rowNumbers', { resizable: true, minWidth: 40 });
        expect(rowNumberWidth(api)).toBe(widthFor('98'));
        api.applyTransaction({ add: makeRows(3, 97) });
        await expectWidth(api, '101');

        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 70 }], true, 'uiColumnResized');
        api.setGridOption('rowNumbers', { resizable: true, minWidth: 30 });
        expect(rowNumberWidth(api)).toBe(70);

        api.applyTransaction({ add: makeRows(900, 100) });
        await pastDebounce();
        expect(api.getDisplayedRowCount()).toBe(1000);
        expect(rowNumberWidth(api)).toBe(70);
    });

    test('a rowNumbers change without a width keeps the column width within its new minWidth and maxWidth', async () => {
        const api = await createGrid(97, { rowNumbers: { resizable: true } });
        api.setGridOption('rowNumbers', { resizable: true, maxWidth: 61 });
        expect(rowNumberWidth(api)).toBe(61);

        api.setGridOption('rowNumbers', { resizable: true });
        expect(rowNumberWidth(api)).toBe(widthFor('98'));
        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 70 }], true, 'uiColumnResized');
        api.setGridOption('rowNumbers', { resizable: true, minWidth: 100 });
        expect(rowNumberWidth(api)).toBe(100);
        expect(rowNumberHeaderWidth(api)).toBe('100px');
    });

    test('a new rowNumbers width replaces a user-sized width and still fits the rows; an unchanged, removed or below-minWidth one keeps it', async () => {
        const api = await createGrid(97, { rowNumbers: { resizable: true } });
        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 70 }], true, 'uiColumnResized');

        api.setGridOption('rowNumbers', { resizable: true, width: 80 });
        expect(rowNumberWidth(api)).toBe(80);
        api.setGridOption('rowData', makeRows(1000));
        await expectWidth(api, '1000');

        api.setGridOption('rowNumbers', { resizable: true, width: 61 });
        expect(rowNumberWidth(api)).toBe(widthFor('1000'));

        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 120 }], true, 'uiColumnResized');
        api.setGridOption('rowNumbers', { resizable: true, width: 61, minWidth: 40 });
        expect(rowNumberWidth(api)).toBe(120);
        api.setGridOption('rowNumbers', { resizable: true });
        expect(rowNumberWidth(api)).toBe(120);
        api.setGridOption('rowNumbers', { resizable: true, width: 30 });
        expect(rowNumberWidth(api)).toBe(120);

        api.setGridOption('rowData', makeRows(10000));
        await pastDebounce();
        expect(api.getDisplayedRowCount()).toBe(10000);
        expect(rowNumberWidth(api)).toBe(120);

        api.setGridOption('rowNumbers', { resizable: true, width: 60 });
        expect(rowNumberWidth(api)).toBe(widthFor('10000'));
    });

    test('a rowNumbers update keeps the widest width unless it changes what the fit reads, as a new valueFormatter does', async () => {
        let external = false;
        const api = await createGrid(100, {
            rowNumbers: { resizable: true },
            isExternalFilterPresent: () => external,
            doesExternalFilterPass: (node) => Number(node.data!.id) < 97,
        });
        external = true;
        api.onFilterChanged();
        await pastDebounce();
        expect(api.getDisplayedRowCount()).toBe(97);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));

        api.setGridOption('rowNumbers', { resizable: true });
        expect(rowNumberWidth(api)).toBe(widthFor('101'));
        api.applyTransaction({ add: makeRows(1, 200) });
        await pastDebounce();
        expect(api.getDisplayedRowCount()).toBe(97);
        expect(rowNumberWidth(api)).toBe(widthFor('101'));

        api.setGridOption('rowNumbers', { resizable: false, minWidth: 60 });
        expect(rowNumberWidth(api)).toBe(widthFor('101'));

        api.setGridOption('rowNumbers', { resizable: true, valueFormatter: (params) => `Row ${params.value}` });
        expect(rowNumberWidth(api)).toBe(widthFor('Row 98'));
    });

    // the layout and resize events a call raises, in order, the displayed columns change kept once
    const recordLayoutAndResizes = (api: GridApi) => {
        const told: string[] = [];
        api.addEventListener('columnResized', (event) => told.push(`columnResized:${event.source}`));
        api.addEventListener('gridColumnsChanged', (event) => told.push(event.type));
        api.addEventListener('displayedColumnsChanged', (event) => {
            if (!told.includes(event.type)) {
                told.push(event.type);
            }
        });
        return told;
    };

    test('turning rowNumbers off and on again fits the new column within the call, its resize after the layout events', async () => {
        const api = await createGrid(1000);
        expect(rowNumberWidth(api)).toBe(widthFor('1001'));

        api.setGridOption('rowNumbers', false);
        await pastDebounce();
        const told = recordLayoutAndResizes(api);
        api.setGridOption('rowNumbers', true);
        const width = rowNumberWidth(api);
        await pastDebounce();

        expect({ width, told }).toEqual({
            width: widthFor('1001'),
            told: ['gridColumnsChanged', 'displayedColumnsChanged', 'columnResized:rowNumbersService'],
        });
    });

    test('turning rowNumbers on in a call that also builds the columns fits the column within the call', async () => {
        const api = await createGrid(1000, { rowNumbers: false });
        const fitted = {
            width: widthFor('1001'),
            told: ['gridColumnsChanged', 'displayedColumnsChanged', 'columnResized:rowNumbersService'],
        };
        const columnDefs: ColDef<RowData>[] = [{ field: 'id', pinned: 'left' }, { colId: 'other' }];
        const turnOn = async (
            options: GridOptions<RowData>,
            rowNumbers: boolean | RowNumbersOptions | undefined = true
        ) => {
            api.setGridOption('rowNumbers', false);
            await pastDebounce();
            const told = recordLayoutAndResizes(api);
            api.updateGridOptions({ ...options, rowNumbers });
            const width = rowNumberWidth(api);
            await pastDebounce();
            return { width, told: told.filter((type) => type !== 'columnResized:api') };
        };

        const withColumnDefs = await turnOn({ columnDefs });
        const withDefaultColDef = await turnOn({ defaultColDef: { width: 150 } });
        const withFitInputs = await turnOn({ columnDefs }, { minWidth: 80 });

        const waiting = gridMgr.createGrid('waiting', {
            rowData: makeRows(1000),
            getRowId: (params) => params.data.id,
        });
        waiting.updateGridOptions({ columnDefs: [{ field: 'id' }], rowNumbers: true });
        const waitingWidth = rowNumberWidth(waiting);

        expect({ withColumnDefs, withDefaultColDef, withFitInputs, waitingWidth }).toEqual({
            withColumnDefs: fitted,
            withDefaultColDef: fitted,
            withFitInputs: fitted,
            waitingWidth: widthFor('1001'),
        });
    });

    test.each<{ option: string; update: GridOptions<RowData> }>([
        { option: 'columnDefs', update: { columnDefs: [{ field: 'id' }, { colId: 'other' }] } },
        // the column follows cellSelection in the column pass; only a rowNumbers change fits it there
        { option: 'cellSelection', update: { cellSelection: true } },
    ])('a $option update before the first fit leaves the fit to the rows refresh', async (row) => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: makeRows(1000),
            rowNumbers: true,
            getRowId: (params) => params.data.id,
        });
        api.updateGridOptions(row.update);
        const width = rowNumberWidth(api);
        await waitForEvent('firstDataRendered', api);
        await pastDebounce();

        expect({ width, fitted: rowNumberWidth(api) }).toEqual({ width: 60, fitted: widthFor('1001') });
    });

    test('a columnDefs update before the first fit leaves the fit to the rows refresh', async () => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: makeRows(1000),
            rowNumbers: true,
            getRowId: (params) => params.data.id,
        });
        api.setGridOption('columnDefs', [{ field: 'id' }, { colId: 'other' }]);
        const width = rowNumberWidth(api);
        await waitForEvent('firstDataRendered', api);
        await pastDebounce();

        expect({ width, fitted: rowNumberWidth(api) }).toEqual({ width: 60, fitted: widthFor('1001') });
    });

    test('a rowNumbers update before the first rows fit fits the column within the call, measuring it once', async () => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: makeRows(1000),
            rowNumbers: true,
            getRowId: (params) => params.data.id,
        });
        measure.mockClear();
        api.setGridOption('rowNumbers', { suppressCellSelectionIntegration: true });
        const width = rowNumberWidth(api);
        await waitForEvent('firstDataRendered', api);
        await pastDebounce();

        expect({ width, fitted: rowNumberWidth(api), measured: measure.mock.calls.length }).toEqual({
            width: widthFor('1001'),
            fitted: widthFor('1001'),
            measured: 1,
        });
    });

    test('a row numbers column created again because a restored calculated column takes its id is fitted, with no forced row refresh', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
        // no row grouping, whose refresh would force the fit
        const plainGridMgr = new TestGridsManager({
            modules: [
                ClientSideRowModelModule,
                RowNumbersModule,
                GridStateModule,
                CalculatedColumnsModule,
                FormulaModule,
            ],
        });
        onTestFinished(() => {
            plainGridMgr.reset();
            warn.mockRestore();
            enableDevValidations({ throwOn: ALL_SEVERITIES });
        });
        const api = plainGridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: makeRows(100),
            rowNumbers: true,
            calculatedColumns: true,
        });
        await waitForEvent('firstDataRendered', api);
        await pastDebounce();
        expect(rowNumberWidth(api)).toBe(widthFor('101'));

        api.setState({
            userColumns: [
                {
                    colId: ROW_NUMBERS_COLUMN_ID,
                    created: true,
                    properties: [{ property: 'calculatedExpression', value: '[id]' }],
                },
            ],
        });

        await waitFor(() =>
            expect(api.getColumn(`${ROW_NUMBERS_COLUMN_ID}_1`)?.getActualWidth()).toBe(widthFor('101'))
        );
        expect(warn.mock.calls.map((call) => String(call[0]).includes('#273'))).toEqual([true]);
    });

    test('resetting column state hands a user-sized column back to autosize', async () => {
        const api = await createGrid(97, { rowNumbers: { resizable: true } });
        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 70 }], true, 'uiColumnResized');

        expect(rowNumberHeaderWidth(api)).toBe('70px');
        const rowNumberCol = api.getColumn(ROW_NUMBERS_COLUMN_ID)!;
        const told: string[] = [];
        rowNumberCol.addEventListener('widthChanged', (event) =>
            told.push(`${rowNumberCol.getActualWidth()}:${event.source}`)
        );

        api.resetColumnState();
        const fitted = widthFor('98');
        expect(told).toEqual([`${fitted}:api`]);
        expect(rowNumberWidth(api)).toBe(fitted);
        expect(rowNumberHeaderWidth(api)).toBe(`${fitted}px`);

        api.applyTransaction({ add: makeRows(3, 97) });
        await expectWidth(api, '101');
    });

    test('resetting column state reports the row numbers resize once, with its other column events, and none when the fit keeps the width', async () => {
        const api = await createGrid(97, {
            columnDefs: [{ field: 'id' }, { field: 'id', colId: 'copy' }],
            rowNumbers: { resizable: true },
        });
        const fitted = widthFor('98');
        const told: string[] = [];
        api.addEventListener('columnResized', (event) =>
            told.push(
                `columnResized:${event.source}:${event.columns!.map((col) => `${col.getColId()}=${col.getActualWidth()}`).join()}`
            )
        );
        api.addEventListener('displayedColumnsChanged', (event) => told.push(`${event.type}:${event.source}`));
        api.addEventListener('columnsReset', (event) => told.push(`${event.type}:${event.source}`));

        api.setColumnWidths([{ key: ROW_NUMBERS_COLUMN_ID, newWidth: 70 }], true, 'uiColumnResized');
        await pastDebounce();
        told.length = 0;
        api.resetColumnState();
        await pastDebounce();
        const userSized = told.splice(0);

        api.applyColumnState({ state: [{ colId: 'copy' }, { colId: 'id' }], applyOrder: true });
        await pastDebounce();
        told.length = 0;
        api.resetColumnState();
        await pastDebounce();

        expect({ userSized, moved: told, width: rowNumberWidth(api) }).toEqual({
            userSized: [
                `columnResized:api:${ROW_NUMBERS_COLUMN_ID}=${fitted}`,
                'displayedColumnsChanged:api',
                'columnsReset:api',
            ],
            moved: ['displayedColumnsChanged:api', 'columnsReset:api'],
            width: fitted,
        });
    });

    test('resetting column state keeps the width that fits the row numbers, with no later row update', async () => {
        const api = await createGrid(1000);
        const fitted = { width: widthFor('1000'), header: `${widthFor('1000')}px` };
        expect({ width: rowNumberWidth(api), header: rowNumberHeaderWidth(api) }).toEqual(fitted);

        api.resetColumnState();

        await waitFor(() => expect({ width: rowNumberWidth(api), header: rowNumberHeaderWidth(api) }).toEqual(fitted));
    });

    test('resetting column state fits the row numbers at once, and re-measures on the next transaction within the same digit count', async () => {
        const api = await createGrid(100);

        api.resetColumnState();
        expect(rowNumberWidth(api)).toBe(widthFor('101'));

        api.applyTransaction({ add: makeRows(1, 100) });
        await expectWidth(api, '102');
    });

    test('resetting column state fits the row numbers to the rows it leaves, as a new grid with that state does', async () => {
        interface CountryRow {
            id: string;
            country: string;
        }
        // 12 group rows fit above the 60px minimum, and below the 120 leaf rows' fit
        const options: GridOptions<CountryRow> = {
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'id' }],
            rowData: Array.from({ length: 120 }, (_, i) => ({ id: String(i), country: `country ${i % 12}` })),
            rowNumbers: true,
            groupDefaultExpanded: 0,
            getRowId: (params) => params.data.id,
            suppressRowVirtualisation: false,
        };
        const create = async (id: string) => {
            const gridApi = gridMgr.createGrid(id, options);
            await waitForEvent('firstDataRendered', gridApi);
            await pastDebounce();
            return gridApi;
        };

        const fresh = await create('fresh');
        expect(fresh.getDisplayedRowCount()).toBe(12);
        const freshWidth = rowNumberWidth(fresh);
        expect(freshWidth).toBe(widthFor('13'));

        const api = await create('reset');
        expect(api.getDisplayedRowCount()).toBe(12);
        expect(rowNumberWidth(api)).toBe(freshWidth);

        api.applyColumnState({ state: [{ colId: 'country', rowGroup: false }] });
        await expectWidth(api, '121');
        expect(api.getDisplayedRowCount()).toBe(120);

        api.resetColumnState();
        expect(api.getDisplayedRowCount()).toBe(12);

        await pastDebounce();
        expect(rowNumberWidth(api)).toBe(freshWidth);
    });

    test('turning rowNumbers on with cellSelection and a defaultColDef width in one update sizes and places the column as creating the grid with those options does', async () => {
        const finalOptions: GridOptions<RowData> = {
            columnDefs: [
                { field: 'id', colId: 'pinnedA', pinned: 'left', width: 150 },
                { field: 'id', colId: 'pinnedB', pinned: 'left', width: 150 },
                { field: 'id', colId: 'body' },
            ],
            rowData: makeRows(100),
            getRowId: (params) => params.data.id,
            rowNumbers: true,
            cellSelection: true,
            defaultColDef: { width: 120 },
            suppressRowVirtualisation: false,
        };
        const layout = (api: GridApi) => {
            const col = api.getColumn(ROW_NUMBERS_COLUMN_ID)!;
            return { width: col.getActualWidth(), left: col.getLeft(), pinned: col.getPinned() };
        };
        const create = async (id: string, options: GridOptions<RowData>) => {
            const api = gridMgr.createGrid(id, options);
            await waitForEvent('firstDataRendered', api);
            await pastDebounce();
            return api;
        };

        const originalGridWidth = mockGridLayout.gridWidth;
        onTestFinished(() => {
            mockGridLayout.gridWidth = originalGridWidth;
        });
        mockGridLayout.gridWidth = 400;
        const oneUpdate = await create('oneUpdate', {
            ...finalOptions,
            rowNumbers: false,
            cellSelection: false,
            defaultColDef: {},
        });
        oneUpdate.updateGridOptions({ rowNumbers: true, cellSelection: true, defaultColDef: { width: 120 } });
        await pastDebounce();
        const updated = layout(oneUpdate);

        gridMgr.reset();
        const alone = await create('alone', finalOptions);
        const reference = layout(alone);

        expect(reference).toEqual({ width: widthFor('101'), left: 0, pinned: 'left' });
        expect(updated).toEqual(reference);
    });
});
