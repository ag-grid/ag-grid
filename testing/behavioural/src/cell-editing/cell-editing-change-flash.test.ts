import { getByTestId, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    clipboardUtils,
    fireGridPointerDown,
    waitForEvent,
    waitForInput,
} from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    HighlightChangesModule,
    NumberEditorModule,
    NumberFilterModule,
    QuickFilterModule,
    TextEditorModule,
    UndoRedoEditModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { BatchEditModule, CellSelectionModule, ClipboardModule, RowGroupingModule } from 'ag-grid-enterprise';

const FLASH_CSS_CLASS = 'ag-cell-data-changed';

describe('Cell change flashing after edit', () => {
    const gridMgr = new TestGridsManager({
        modules: [HighlightChangesModule, UndoRedoEditModule, TextEditorModule, NumberEditorModule],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('cell flashes after committing an edit', async () => {
        const api = await gridMgr.createGridAndWait('flashAfterEdit', {
            undoRedoCellEditing: true,
            cellFlashDuration: 100,
            cellFadeDuration: 100,
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [{ field: 'make' }, { field: 'model' }, { field: 'price' }],
            rowData: [
                { id: 'ROW_0', make: 'Toyota', model: 'Celica', price: 35000 },
                { id: 'ROW_1', make: 'Ford', model: 'Mondeo', price: 32000 },
            ],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `cell flashes after committing an edit setup`).checkColumns(`
            CENTER
            ├── make "Make" width:200 editable
            ├── model "Model" width:200 editable
            └── price "Price" width:200 editable
        `);
        await new GridRows(api, `cell flashes after committing an edit setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup({ skipHover: true });
        await asyncSetTimeout(0);

        const cell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));

        api.startEditingCell({ rowIndex: 0, colKey: 'make' });
        const input = await waitForInput(gridDiv, cell);
        await user.clear(input);
        await user.type(input, 'Honda');
        await user.keyboard('{Enter}');
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Honda');
        expect(cell).toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `cell flashes after committing an edit final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Honda" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);
    });
});

describe('Cell change flashing after undo and redo', () => {
    const gridMgr = new TestGridsManager({
        modules: [HighlightChangesModule, UndoRedoEditModule, TextEditorModule, NumberEditorModule],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('cell flashes after undo', async () => {
        const api = await gridMgr.createGridAndWait('flashAfterUndo', {
            undoRedoCellEditing: true,
            cellFlashDuration: 100,
            cellFadeDuration: 100,
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [{ field: 'make' }, { field: 'model' }, { field: 'price' }],
            rowData: [
                { id: 'ROW_0', make: 'Toyota', model: 'Celica', price: 35000 },
                { id: 'ROW_1', make: 'Ford', model: 'Mondeo', price: 32000 },
            ],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `cell flashes after undo setup`).checkColumns(`
            CENTER
            ├── make "Make" width:200 editable
            ├── model "Model" width:200 editable
            └── price "Price" width:200 editable
        `);
        await new GridRows(api, `cell flashes after undo setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup({ skipHover: true });
        await asyncSetTimeout(0);

        const cell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));

        // Edit the cell
        api.startEditingCell({ rowIndex: 0, colKey: 'make' });
        const input = await waitForInput(gridDiv, cell);
        await user.clear(input);
        await user.type(input, 'Honda');
        await user.keyboard('{Enter}');
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Honda');

        // Wait for flash to complete before testing undo flash
        await waitFor(() => expect(cell).not.toHaveClass(FLASH_CSS_CLASS));

        // Undo the edit
        api.undoCellEditing();
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Toyota');
        expect(cell).toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `cell flashes after undo final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);
    });

    test('cell flashes after redo', async () => {
        const api = await gridMgr.createGridAndWait('flashAfterRedo', {
            undoRedoCellEditing: true,
            cellFlashDuration: 100,
            cellFadeDuration: 100,
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [{ field: 'make' }, { field: 'model' }, { field: 'price' }],
            rowData: [
                { id: 'ROW_0', make: 'Toyota', model: 'Celica', price: 35000 },
                { id: 'ROW_1', make: 'Ford', model: 'Mondeo', price: 32000 },
            ],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `cell flashes after redo setup`).checkColumns(`
            CENTER
            ├── make "Make" width:200 editable
            ├── model "Model" width:200 editable
            └── price "Price" width:200 editable
        `);
        await new GridRows(api, `cell flashes after redo setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup({ skipHover: true });
        await asyncSetTimeout(0);

        const cell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));

        // Edit the cell
        api.startEditingCell({ rowIndex: 0, colKey: 'make' });
        const input = await waitForInput(gridDiv, cell);
        await user.clear(input);
        await user.type(input, 'Honda');
        await user.keyboard('{Enter}');
        await asyncSetTimeout(0);

        // Undo — wait for the edit flash to complete first, so it isn't conflated with the undo flash
        await waitFor(() => expect(cell).not.toHaveClass(FLASH_CSS_CLASS));
        api.undoCellEditing();
        await asyncSetTimeout(0);
        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Toyota');

        // Wait for undo flash to complete
        await waitFor(() => expect(cell).not.toHaveClass(FLASH_CSS_CLASS));

        // Redo
        api.redoCellEditing();
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Honda');
        expect(cell).toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `cell flashes after redo final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Honda" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);
    });
});

describe('Cell change flashing suppressed when value not committed', () => {
    const gridMgr = new TestGridsManager({
        modules: [HighlightChangesModule, UndoRedoEditModule, TextEditorModule],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('cell does not flash when undo valueSetter rejects the change', async () => {
        let callCount = 0;
        const api = await gridMgr.createGridAndWait('flashRejectedUndoValueSetter', {
            undoRedoCellEditing: true,
            cellFlashDuration: 100,
            cellFadeDuration: 100,
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [
                {
                    field: 'make',
                    valueSetter: ({ data, newValue }) => {
                        callCount++;
                        if (callCount <= 1) {
                            // Accept the first edit
                            data.make = newValue;
                            return true;
                        }
                        // Reject the undo write
                        return false;
                    },
                },
            ],
            rowData: [{ id: 'ROW_0', make: 'Toyota' }],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `cell does not flash when undo valueSetter rejects the change setup`).checkColumns(
            `
                CENTER
                └── make "Make" width:200 editable
            `
        );
        await new GridRows(api, `cell does not flash when undo valueSetter rejects the change setup`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:ROW_0 make:"Toyota"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup({ skipHover: true });
        await asyncSetTimeout(0);

        const cell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));

        // First edit — valueSetter accepts
        api.startEditingCell({ rowIndex: 0, colKey: 'make' });
        const input = await waitForInput(gridDiv, cell);
        await user.clear(input);
        await user.type(input, 'Honda');
        await user.keyboard('{Enter}');
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Honda');

        // Wait for edit flash to complete
        await waitFor(() => expect(cell).not.toHaveClass(FLASH_CSS_CLASS));

        // Undo — valueSetter rejects (callCount > 1)
        api.undoCellEditing();
        await asyncSetTimeout(0);

        // Value should NOT have reverted and cell should NOT flash
        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('Honda');
        expect(cell).not.toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `cell does not flash when undo valueSetter rejects the change final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:ROW_0 make:"Honda"
        `);
    });
});

describe('Cell change flashing after delete', () => {
    const gridMgr = new TestGridsManager({
        modules: [HighlightChangesModule, TextEditorModule, NumberEditorModule],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('cell flashes after pressing Delete', async () => {
        const api = await gridMgr.createGridAndWait('flashAfterDelete', {
            cellFlashDuration: 100,
            cellFadeDuration: 100,
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [{ field: 'make' }, { field: 'model' }, { field: 'price' }],
            rowData: [
                { id: 'ROW_0', make: 'Toyota', model: 'Celica', price: 35000 },
                { id: 'ROW_1', make: 'Ford', model: 'Mondeo', price: 32000 },
            ],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `cell flashes after pressing Delete setup`).checkColumns(`
            CENTER
            ├── make "Make" width:200 editable
            ├── model "Model" width:200 editable
            └── price "Price" width:200 editable
        `);
        await new GridRows(api, `cell flashes after pressing Delete setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup({ skipHover: true });
        await asyncSetTimeout(0);

        const cell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));
        await user.click(cell);
        await user.keyboard('{Delete}');
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBeNull();
        expect(cell).toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `cell flashes after pressing Delete final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:null model:"Celica" price:35000
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
        `);
    });
});

describe('Cell change flashing after fill handle', () => {
    const gridMgr = new TestGridsManager({
        modules: [HighlightChangesModule, CellSelectionModule, ClipboardModule, TextEditorModule, NumberEditorModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        clipboardUtils.init();
    });

    beforeEach(() => {
        clipboardUtils.init();
    });

    afterEach(() => {
        gridMgr.reset();
        clipboardUtils.reset();
    });

    test('target cell flashes after fill handle', async () => {
        const api = await gridMgr.createGridAndWait('flashAfterFillHandle', {
            cellFlashDuration: 100,
            cellFadeDuration: 100,
            cellSelection: {
                handle: {
                    mode: 'fill',
                },
            },
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [{ field: 'make' }, { field: 'model' }, { field: 'price' }],
            rowData: [
                { id: 'ROW_0', make: 'Toyota', model: 'Celica', price: 35000 },
                { id: 'ROW_1', make: 'Ford', model: 'Mondeo', price: 32000 },
                { id: 'ROW_2', make: 'Porsche', model: 'Boxster', price: 72000 },
            ],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `target cell flashes after fill handle setup`).checkColumns(`
            CENTER
            ├── make "Make" width:200 editable
            ├── model "Model" width:200 editable
            └── price "Price" width:200 editable
        `);
        await new GridRows(api, `target cell flashes after fill handle setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            ├── LEAF id:ROW_1 make:"Ford" model:"Mondeo" price:32000
            └── LEAF id:ROW_2 make:"Porsche" model:"Boxster" price:72000
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0);

        // Select ROW_0 make cell to set up the fill source
        const sourceCell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));
        const cellSelectionChanged = waitForEvent('cellSelectionChanged', api);
        fireGridPointerDown(sourceCell);
        await cellSelectionChanged;

        // Double-click fill handle to fill down
        let fillHandle!: HTMLElement;
        await waitFor(() => {
            fillHandle = getByTestId(gridDiv, agTestIdFor.fillHandle());
        });
        const fillEnd = waitForEvent('fillEnd', api);
        await userEvent.dblClick(fillHandle);
        await fillEnd;
        await asyncSetTimeout(0);

        // Target cells should have the source value and flash
        expect(api.getDisplayedRowAtIndex(1)?.data?.make).toBe('Toyota');
        expect(api.getDisplayedRowAtIndex(2)?.data?.make).toBe('Toyota');

        const targetCell1 = getByTestId(gridDiv, agTestIdFor.cell('ROW_1', 'make'));
        const targetCell2 = getByTestId(gridDiv, agTestIdFor.cell('ROW_2', 'make'));
        expect(targetCell1).toHaveClass(FLASH_CSS_CLASS);
        expect(targetCell2).toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `target cell flashes after fill handle final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica" price:35000
            ├── LEAF id:ROW_1 make:"Toyota" model:"Mondeo" price:32000
            └── LEAF id:ROW_2 make:"Toyota" model:"Boxster" price:72000
        `);
    });
});

describe('Cell change flashing after bulk edit (Ctrl+Enter)', () => {
    const gridMgr = new TestGridsManager({
        modules: [HighlightChangesModule, CellSelectionModule, BatchEditModule, TextEditorModule],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('all changed cells flash after bulk edit', async () => {
        const api = await gridMgr.createGridAndWait('flashAfterBulkEdit', {
            cellSelection: true,
            defaultColDef: {
                editable: true,
                enableCellChangeFlash: true,
            },
            columnDefs: [{ field: 'make' }, { field: 'model' }],
            rowData: [
                { id: 'ROW_0', make: 'Toyota', model: 'Celica' },
                { id: 'ROW_1', make: 'Ford', model: 'Mondeo' },
            ],
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(api, `all changed cells flash after bulk edit setup`).checkColumns(`
            CENTER
            ├── make "Make" width:200 editable
            └── model "Model" width:200 editable
        `);
        await new GridRows(api, `all changed cells flash after bulk edit setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"Toyota" model:"Celica"
            └── LEAF id:ROW_1 make:"Ford" model:"Mondeo"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup({ skipHover: true });
        await asyncSetTimeout(0);

        const cell = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));
        await user.click(cell);
        api.startEditingCell({ rowIndex: 0, colKey: 'make' });
        const input = await waitForInput(gridDiv, cell);
        await user.clear(input);
        await user.type(input, 'BulkValue');
        // Range last: the click selects the cell it lands on and `addCellRange` appends, and the presses
        // `user.clear`/`user.type` send into the editor collapse the selection back to the edited cell.
        api.clearCellSelection();
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['make'] });
        await user.keyboard('{Control>}{Enter}{/Control}');
        await asyncSetTimeout(0);

        expect(api.getDisplayedRowAtIndex(0)?.data?.make).toBe('BulkValue');
        expect(api.getDisplayedRowAtIndex(1)?.data?.make).toBe('BulkValue');

        const cell0 = getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'make'));
        const cell1 = getByTestId(gridDiv, agTestIdFor.cell('ROW_1', 'make'));
        expect(cell0).toHaveClass(FLASH_CSS_CLASS);
        expect(cell1).toHaveClass(FLASH_CSS_CLASS);
        await new GridRows(api, `all changed cells flash after bulk edit final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:ROW_0 make:"BulkValue" model:"Celica"
            └── LEAF id:ROW_1 make:"BulkValue" model:"Mondeo"
        `);
    });
});

describe('Cell change flashing when filtering', () => {
    const gridMgr = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            HighlightChangesModule,
            RowGroupingModule,
            NumberFilterModule,
            QuickFilterModule,
        ],
    });

    afterEach(() => {
        gridMgr.reset();
    });

    /** The group total and the flashing cells, as row id and column, after `change`. */
    const flashedByFilter = async (allowShowChangeAfterFilter: boolean, change: (api: GridApi) => void) => {
        const api = await gridMgr.createGridAndWait('flashWhenFiltering', {
            allowShowChangeAfterFilter,
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                { field: 'v', aggFunc: 'sum', filter: 'agNumberColumnFilter', enableCellChangeFlash: true },
            ],
            groupDefaultExpanded: -1,
            rowData: [
                { g: 'a', v: 1 },
                { g: 'a', v: 10 },
                { g: 'b', v: 5 },
            ],
        });
        change(api);
        await asyncSetTimeout(0);
        const flashed = Array.from(getGridElement(api)?.querySelectorAll(`.${FLASH_CSS_CLASS}`) ?? []);
        const result = {
            total: api.getRowNode('row-group-g-a')?.aggData?.v,
            flashed: flashed.map(
                (cell) => `${cell.closest('[row-id]')?.getAttribute('row-id')}:${cell.getAttribute('col-id')}`
            ),
        };
        gridMgr.reset();
        return result;
    };
    const columnFilter = (api: GridApi) =>
        api.setFilterModel({ v: { filterType: 'number', type: 'greaterThan', filter: 2 } });
    const quickFilter = (api: GridApi) => api.setGridOption('quickFilterText', '10');
    const dataChange = (api: GridApi) => api.getRowNode('0')?.setDataValue('v', 2);

    test('a group total a filter changes does not flash, unless allowShowChangeAfterFilter is set; a data change does', async () => {
        expect({
            columnFilter: await flashedByFilter(false, columnFilter),
            quickFilter: await flashedByFilter(false, quickFilter),
            allowed: await flashedByFilter(true, columnFilter),
            dataChange: await flashedByFilter(false, dataChange),
        }).toEqual({
            columnFilter: { total: 10, flashed: [] },
            quickFilter: { total: 10, flashed: [] },
            allowed: { total: 10, flashed: ['row-group-g-a:v'] },
            dataChange: { total: 12, flashed: ['row-group-g-a:v', '0:v'] },
        });
    });
});
