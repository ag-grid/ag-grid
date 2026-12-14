import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    GridColumns,
    TestGridsManager,
    asyncSetTimeout,
    clickMenuOption,
    openMenuEntries,
} from 'ag-test-utils';
import { vi } from 'vitest';

import type {
    ColDef,
    ColGroupDef,
    Column,
    GridApi,
    GridOptions,
    IAggFuncParams,
    ToolPanelDef,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    ScrollApiModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import {
    AllEnterpriseModule,
    CalculatedColumnsModule,
    ColumnMenuModule,
    ColumnsToolPanelModule,
    DuplicateColumnsModule,
    FormulaModule,
} from 'ag-grid-enterprise';

import { clickDialogButton } from '../formulas/calculatedColumnDialog';

const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule, ScrollApiModule] });

const order = (api: GridApi): string[] => api.getAllGridColumns().map((col) => col.getColId());

const rowData = [
    { id: 'r1', country: 'IT', gold: 1, silver: 2 },
    { id: 'r2', country: 'IT', gold: 3, silver: 4 },
    { id: 'r3', country: 'UK', gold: 5, silver: 6 },
];

const createGrid = (id: string, opts: Partial<GridOptions>): GridApi =>
    gridsManager.createGrid(id, { getRowId: (params) => params.data.id, rowData, ...opts });

const sideBar: GridOptions['sideBar'] = {
    toolPanels: [
        {
            id: 'columns',
            labelDefault: 'Columns',
            labelKey: 'columns',
            iconKey: 'columns',
            toolPanel: 'agColumnsToolPanel',
        },
    ],
    defaultToolPanel: 'columns',
};

/** Right-clicks the Columns Tool Panel entry labelled `label`. */
async function openToolPanelMenu(api: GridApi, label: string): Promise<void> {
    const gridDiv = getGridElement(api)!;
    const entry = await waitFor(() => {
        const viewport = gridDiv.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport');
        if (viewport) {
            Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
            viewport.dispatchEvent(new Event('scroll'));
        }
        const rows = Array.from(gridDiv.querySelectorAll<HTMLElement>('.ag-column-select-list .ag-virtual-list-item'));
        const labelOf = (row: HTMLElement) =>
            row.querySelector('.ag-column-select-column-label, .ag-column-select-column-group-label')?.textContent;
        const found = rows.find((row) => labelOf(row) === label);
        if (found === undefined) {
            throw new Error(`Tool-panel entry "${label}" not rendered; rendered: ${JSON.stringify(rows.map(labelOf))}`);
        }
        return found;
    });
    entry.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
}

async function closeMenu(api: GridApi): Promise<void> {
    api.hidePopupMenu();
    await waitFor(() => expect(document.querySelector('.ag-menu')).toBeNull());
}

/** The column menu's entries for `colKey`, the menu closed again. */
async function columnMenuEntries(api: GridApi, colKey: string, expectedEntry: string): Promise<string[]> {
    api.showColumnMenu(colKey);
    const entries = await waitFor(() => {
        const result = openMenuEntries();
        expect(result).toContain(expectedEntry);
        return result;
    });
    await closeMenu(api);
    return entries;
}

describe('duplicate columns - Duplicate Column menu item', () => {
    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test('the column menu duplicates a column right of its source, in its group, with its header, and saves it', async () => {
        const api = createGrid('dup-menu-basic', {
            calculatedColumns: true,
            columnDefs: [
                {
                    groupId: 'g',
                    headerName: 'G',
                    children: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
                },
                { field: 'country' },
            ],
        });
        api.showColumnMenu('gold');
        const entries = await waitFor(() => {
            const result = openMenuEntries();
            expect(result).toContain('Duplicate Column');
            return result;
        });
        expect(entries).toEqual([
            'Sort Ascending',
            'Sort Descending',
            'separator',
            'Pin Column',
            'separator',
            'Create Calculated Column',
            'Duplicate Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        await closeMenu(api);
        api.showColumnMenu('gold');

        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver', 'country']));
        await new GridColumns(api, 'copy after its source in its group').checkColumns(`
            CENTER
            ├─┬ "G" GROUP
            │ ├── gold "Gold" width:200
            │ ├── duplicate_1 "Gold" width:200
            │ └── silver "Silver" width:200
            └── country "Country" width:200
        `);
        expect(api.getCellValue({ rowNode: api.getRowNode('r3')!, colKey: 'duplicate_1' })).toBe(5);
        expect(api.getColumn('duplicate_1')!.getColDef().headerNameEditable).toBe(true);
        expect(api.getState().userColumns).toEqual([
            { colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold', parentGroupId: 'g' },
        ]);
    });

    test('the opt-in comes from the column or defaultColDef; without it no menu offers the item', async () => {
        const api = createGrid('dup-menu-opt-in', {
            defaultColDef: { enableDuplicate: true },
            columnDefs: [{ field: 'gold' }, { field: 'silver', enableDuplicate: false }, { field: 'country' }],
        });
        expect(await columnMenuEntries(api, 'gold', 'Pin Column')).toContain('Duplicate Column');
        expect(await columnMenuEntries(api, 'silver', 'Pin Column')).not.toContain('Duplicate Column');
    });

    test('scrolls the copy into view', async () => {
        const api = createGrid('dup-menu-scroll', {
            suppressColumnVirtualisation: false,
            defaultColDef: { width: 400 },
            columnDefs: [
                { field: 'country' },
                { field: 'silver' },
                { field: 'id' },
                { field: 'gold', enableDuplicate: true },
            ],
        });
        api.ensureColumnVisible('gold', 'end');
        await waitFor(() => expect(api.getHorizontalPixelRange().right).toBe(1600));
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getHorizontalPixelRange().right).toBe(2000));
    });

    test('grid-owned and group display columns offer no Duplicate Column', async () => {
        const api = createGrid('dup-menu-grid-owned', {
            defaultColDef: { enableDuplicate: true },
            autoGroupColumnDef: { enableDuplicate: true },
            rowSelection: { mode: 'multiRow' },
            rowNumbers: true,
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'gold' }],
        });
        expect(await columnMenuEntries(api, 'gold', 'Pin Column')).toContain('Duplicate Column');
        expect(await columnMenuEntries(api, 'ag-Grid-AutoColumn', 'Pin Column')).not.toContain('Duplicate Column');
    });

    test('the copy takes the source live state: pin, width, aggregation, Show Values As and header', async () => {
        const api = createGrid('dup-menu-live-state', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
                { field: 'silver' },
            ],
        });
        api.applyColumnState({
            state: [
                {
                    colId: 'gold',
                    pinned: 'left',
                    width: 150,
                    aggFunc: 'max',
                    showValuesAs: 'percentOfGrandTotal',
                    headerName: 'Medals',
                },
            ],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_1')?.getColId()).toBe('duplicate_1'));
        const state = api.getColumnState().find((col) => col.colId === 'duplicate_1')!;
        expect({
            pinned: state.pinned,
            width: state.width,
            aggFunc: state.aggFunc,
            showValuesAs: state.showValuesAs,
            headerName: state.headerName,
            hide: state.hide,
        }).toEqual({
            pinned: 'left',
            width: 150,
            aggFunc: 'max',
            showValuesAs: 'percentOfGrandTotal',
            headerName: 'Medals',
            hide: false,
        });
        expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['gold', 'duplicate_1']);
    });

    test('the copy keeps the aggregation the user gave it when the definitions are set again', async () => {
        const makeDefs = (): ColDef[] => [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
            { field: 'silver' },
        ];
        const api = createGrid('dup-menu-aggregation-kept', { columnDefs: makeDefs() });
        api.applyColumnState({ state: [{ colId: 'gold', aggFunc: 'max', showValuesAs: 'percentOfGrandTotal' }] });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_1')?.getColId()).toBe('duplicate_1'));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', aggFunc: 'min', showValuesAs: null }] });

        api.setGridOption('columnDefs', makeDefs());

        const state = api.getColumnState().find((col) => col.colId === 'duplicate_1')!;
        expect({ aggFunc: state.aggFunc, showValuesAs: state.showValuesAs }).toEqual({
            aggFunc: 'min',
            showValuesAs: null,
        });
    });

    test('a copy and a calculated copy keep the width, pin and visibility the user gave them when defaultColDef changes', async () => {
        const api = createGrid('dup-menu-default-col-def', {
            calculatedColumns: true,
            defaultColDef: { sortable: true },
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
                { colId: 'total', calculatedExpression: '[gold] + [silver]', enableDuplicate: true },
            ],
        });
        api.applyColumnState({
            state: [
                { colId: 'gold', width: 150, pinned: 'left' },
                { colId: 'total', width: 150, pinned: 'left' },
            ],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('total');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(api.getColumn('calculated_1')).not.toBeNull());
        const read = (colId: string) => {
            const column = api.getColumn(colId)!;
            return { width: column.getActualWidth(), pinned: column.getPinned(), visible: column.isVisible() };
        };
        const made = { copy: read('duplicate_1'), calculated: read('calculated_1') };
        api.applyColumnState({
            state: [
                { colId: 'duplicate_1', width: 300, pinned: null, hide: true },
                { colId: 'calculated_1', width: 300, pinned: null, hide: true },
            ],
        });
        api.setGridOption('defaultColDef', { sortable: false });
        const userGave = { width: 300, pinned: null, visible: false };
        expect({ made, later: { copy: read('duplicate_1'), calculated: read('calculated_1') } }).toEqual({
            made: {
                copy: { width: 150, pinned: 'left', visible: true },
                calculated: { width: 150, pinned: 'left', visible: true },
            },
            later: { copy: userGave, calculated: userGave },
        });
    });

    test('the copy starts unsorted, unfiltered and ungrouped', async () => {
        const api = createGrid('dup-menu-dropped-state', {
            columnDefs: [
                { field: 'country', enableDuplicate: true, rowGroup: true, sort: 'desc', filter: 'agTextColumnFilter' },
                { field: 'gold', aggFunc: 'sum' },
            ],
        });
        api.setFilterModel({ country: { filterType: 'text', type: 'equals', filter: 'IT' } });
        await waitFor(() => expect(Object.keys(api.getFilterModel())).toEqual(['country']));
        api.showColumnMenu('country');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_1')?.getColId()).toBe('duplicate_1'));
        const state = api.getColumnState().find((col) => col.colId === 'duplicate_1')!;
        expect({ sort: state.sort, rowGroup: state.rowGroup, pivot: state.pivot }).toEqual({
            sort: null,
            rowGroup: false,
            pivot: false,
        });
        expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['country']);
        expect(Object.keys(api.getFilterModel())).toEqual(['country']);
        expect(api.getColumn('duplicate_1')!.getColDef().filter).toBe('agTextColumnFilter');
    });

    test('one Duplicate Column is one column update: the copy is made at its width, with one displayed columns change', async () => {
        const api = createGrid('dup-menu-one-update', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true, width: 200 },
                { field: 'silver' },
            ],
        });
        api.applyColumnState({ state: [{ colId: 'gold', width: 150 }] });
        await waitFor(() => expect(api.getColumn('gold')!.getActualWidth()).toBe(150));
        // the events the menu raises, until those of a later API call show every one of them has arrived
        const events: string[] = [];
        let apiCallSeen = false;
        for (const type of ['displayedColumnsChanged', 'columnResized', 'newColumnsLoaded'] as const) {
            api.addEventListener(type, (event) => {
                apiCallSeen ||= event.source === 'api';
                if (event.source === 'columnMenu') {
                    const column = 'column' in event ? event.column : null;
                    events.push(column ? `${type} ${column.getColId()}` : type);
                }
            });
        }
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.applyColumnState({ state: [{ colId: 'silver', width: 99 }] });
        await waitFor(() => expect(apiCallSeen).toBe(true));
        expect({ events, width: api.getColumn('duplicate_1')!.getActualWidth() }).toEqual({
            events: ['newColumnsLoaded', 'displayedColumnsChanged'],
            width: 150,
        });
    });

    test('a copy takes no sort, grouping, pivot, selection checkbox or drag from its column type or defaultColDef', async () => {
        // warning 306: checkboxSelection and headerCheckboxSelection are deprecated, still read from a definition
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
        const api = createGrid('dup-menu-dropped-defaults', {
            rowSelection: 'multiple',
            defaultColDef: { sort: 'asc', checkboxSelection: true, rowDrag: true },
            columnTypes: {
                stateful: { rowGroup: true, pivot: true, headerCheckboxSelection: true, dndSource: true },
            },
            columnDefs: [
                { field: 'country', type: 'stateful', enableDuplicate: true, enableRowGroup: true, enablePivot: true },
                { field: 'gold' },
            ],
            initialState: {
                userColumns: [
                    {
                        colId: 'duplicate_1',
                        type: 'duplicate',
                        created: true,
                        sourceColId: 'country',
                        parentGroupId: null,
                    },
                ],
            },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        api.showColumnMenu('country');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        const stateOf = (colId: string) => {
            const column = api.getColumn(colId)!;
            const colDef = column.getColDef();
            return {
                sort: column.getSort() ?? null,
                rowGroup: column.isRowGroupActive(),
                pivot: column.isPivotActive(),
                checkboxSelection: colDef.checkboxSelection ?? null,
                headerCheckboxSelection: colDef.headerCheckboxSelection ?? null,
                rowDrag: colDef.rowDrag ?? null,
                dndSource: colDef.dndSource ?? null,
            };
        };
        const none = {
            sort: null,
            rowGroup: false,
            pivot: false,
            checkboxSelection: null,
            headerCheckboxSelection: null,
            rowDrag: null,
            dndSource: null,
        };
        expect({ source: stateOf('country'), restored: stateOf('duplicate_1'), menu: stateOf('duplicate_2') }).toEqual({
            source: {
                sort: 'asc',
                rowGroup: true,
                pivot: true,
                checkboxSelection: true,
                headerCheckboxSelection: true,
                rowDrag: true,
                dndSource: true,
            },
            restored: none,
            menu: none,
        });
    });

    test('a copy can be duplicated: the new copy goes right of it and its entry names the original', async () => {
        const api = createGrid('dup-menu-copy-of-copy', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', headerName: 'Copy' }] });
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver']));
        expect(api.getDisplayNameForColumn(api.getColumn('duplicate_2')!, 'header')).toBe('Copy');
        expect(api.getState().userColumns).toEqual([
            { colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold', parentGroupId: null },
            { colId: 'duplicate_2', type: 'duplicate', created: true, sourceColId: 'gold', parentGroupId: null },
        ]);
    });

    test('a copy of a #REF! copy is a #REF! copy of the same source, resolved when the source arrives', async () => {
        const api = createGrid('dup-menu-ref-copy', {
            columnDefs: [{ field: 'silver' }],
            defaultColDef: { enableDuplicate: true },
        });
        api.setState({
            userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')?.getColId()).toBe('duplicate_1'));
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['silver', 'duplicate_1', 'duplicate_2']));
        expect(api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'duplicate_2' })).toBe('#REF!');
        api.setGridOption('columnDefs', [{ field: 'silver' }, { field: 'gold' }]);
        await waitFor(() =>
            expect(
                ['duplicate_1', 'duplicate_2'].map((colKey) =>
                    api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey })
                )
            ).toEqual([1, 1])
        );
    });

    test('a calculated column is duplicated as a calculated column with its expression, without the dialog, its created event listener reading the copy with the width of its source', async () => {
        const created = vi.fn();
        const widthsSeen: (number | null | undefined)[] = [];
        const api = createGrid('dup-menu-calculated', {
            calculatedColumns: true,
            onCalculatedColumnCreated: (event) => {
                created(event);
                widthsSeen.push(api.getColumnState().find((col) => col.colId === 'calculated_1')?.width);
            },
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                {
                    colId: 'total',
                    headerName: 'Total',
                    calculatedExpression: '[gold] + [silver]',
                    enableDuplicate: true,
                },
            ],
        });
        api.applyColumnState({ state: [{ colId: 'total', width: 150 }] });
        expect(await columnMenuEntries(api, 'total', 'Edit Calculated Column')).toEqual([
            'Sort Ascending',
            'Sort Descending',
            'separator',
            'Pin Column',
            'separator',
            'Create Calculated Column',
            'Duplicate Calculated Column',
            'separator',
            'Edit Calculated Column',
            'Remove Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        api.showColumnMenu('total');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'total', 'calculated_1']));
        expect(document.querySelector('.ag-calculated-column-dialog, .ag-dialog')).toBeNull();
        const copy = api.getColumn('calculated_1')!;
        expect({ expression: copy.getColDef().calculatedExpression, header: copy.getColDef().headerName }).toEqual({
            expression: '[gold] + [silver]',
            header: 'Total',
        });
        expect(api.getCellValue({ rowNode: api.getRowNode('r3')!, colKey: 'calculated_1' })).toBe(11);
        await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
        expect(widthsSeen).toEqual([150]);
        expect(await columnMenuEntries(api, 'calculated_1', 'Edit Calculated Column')).toEqual([
            'Sort Ascending',
            'Sort Descending',
            'separator',
            'Pin Column',
            'separator',
            'Create Calculated Column',
            'separator',
            'Edit Calculated Column',
            'Remove Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        expect(api.getState().userColumns).toEqual([
            expect.objectContaining({ colId: 'calculated_1', type: 'calculated', created: true }),
        ]);
    });

    test('with calculated columns off, a calculated column offers no Duplicate Column', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [319] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const api = createGrid('dup-menu-calculated-off', {
            calculatedColumns: false,
            defaultColDef: { enableDuplicate: true },
            columnDefs: [{ field: 'gold' }, { colId: 'total', calculatedExpression: '[gold] + 1' }],
        });
        expect(await columnMenuEntries(api, 'gold', 'Pin Column')).toEqual([
            'Sort Ascending',
            'Sort Descending',
            'separator',
            'Pin Column',
            'separator',
            'Duplicate Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        expect(await columnMenuEntries(api, 'total', 'Pin Column')).toEqual([
            'Sort Ascending',
            'Sort Descending',
            'separator',
            'Pin Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        expect(warnSpy).toHaveBeenCalledWith(
            'AG Grid: warning #319',
            expect.stringContaining('calculatedExpression'),
            expect.anything()
        );
    });

    test('the Columns Tool Panel menu duplicates a column, hidden ones staying hidden, in its own section before Move Up', async () => {
        const api = createGrid('dup-menu-ctp', {
            sideBar,
            columnDefs: [
                { field: 'gold', enableDuplicate: true, hide: true },
                { field: 'silver' },
                { field: 'country' },
            ],
        });
        await openToolPanelMenu(api, 'Gold');
        const entries = await waitFor(() => {
            const result = openMenuEntries();
            expect(result).toContain('Duplicate Column');
            return result;
        });
        expect(entries).toEqual(['Duplicate Column', 'separator', 'Move Up', 'Move Down']);
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver', 'country']));
        expect(api.getColumn('duplicate_1')!.isVisible()).toBe(false);
    });

    test('a Columns Tool Panel group offers no Duplicate Column', async () => {
        const api = createGrid('dup-menu-ctp-group', {
            sideBar,
            defaultColDef: { enableDuplicate: true },
            columnDefs: [{ headerName: 'Medals', children: [{ field: 'gold' }, { field: 'silver' }] }],
        });
        await openToolPanelMenu(api, 'Medals');
        await waitFor(() =>
            expect(openMenuEntries()).toEqual(['Scroll Medals into View', 'separator', 'Move Up', 'Move Down'])
        );
    });

    test('in pivot mode the Columns Tool Panel duplicates a value column, which adds its own result columns', async () => {
        const api = createGrid('dup-menu-pivot', {
            sideBar,
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(2));
        await openToolPanelMenu(api, 'sum(Gold)');
        await clickMenuOption('Duplicate Column');
        await waitFor(() =>
            expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['gold', 'duplicate_1'])
        );
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(4));
    });

    test('a pivot result column of a copy or a calculated column shows its icon and offers Remove Column, which takes the value column out under every key', async () => {
        const api = createGrid('dup-menu-pivot-result', {
            pivotMode: true,
            calculatedColumns: true,
            enableBrowserTooltips: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { colId: 'total', calculatedExpression: '[gold] * 2', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(4));
        const resultsOf = (valueColId: string) =>
            api
                .getPivotResultColumns()!
                .filter((col) => col.getColDef().pivotValueColumn?.getColId() === valueColId)
                .map((col) => col.getColId());
        api.showColumnMenu(resultsOf('gold')[0]);
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(6));

        const shownIconTitle = (colId: string, cls: string) => {
            const icon = getGridElement(api)!.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"] .${cls}`);
            return icon && !icon.classList.contains('ag-hidden') ? icon.title : null;
        };
        const headers = () =>
            api
                .getPivotResultColumns()!
                .map((col) => [
                    col.getColDef().pivotValueColumn!.getColId(),
                    col.getColDef().pivotKeys,
                    shownIconTitle(col.getColId(), 'ag-duplicate-column-icon'),
                    shownIconTitle(col.getColId(), 'ag-calculated-column-icon'),
                ]);
        const copyTooltip = `Duplicate of ${api.getDisplayNameForColumn(api.getColumn('gold')!, 'header')}`;
        // the copy shares Gold's name, so the expression names gold by its colId too
        const expressionTooltip = 'Expression: [Gold (gold)] * 2';
        await waitFor(() =>
            expect(headers()).toEqual([
                ['gold', ['IT'], null, null],
                ['duplicate_1', ['IT'], copyTooltip, null],
                ['total', ['IT'], null, expressionTooltip],
                ['gold', ['UK'], null, null],
                ['duplicate_1', ['UK'], copyTooltip, null],
                ['total', ['UK'], null, expressionTooltip],
            ])
        );

        const announcement = () =>
            getGridElement(api)!.querySelector('.ag-aria-description-container')?.textContent ?? '';
        api.setFocusedHeader(resultsOf('total')[0]);
        await waitFor(() => expect(announcement()).toContain('Calculated column'));
        const calculatedAnnouncement = announcement();
        api.setFocusedHeader(resultsOf('gold')[0]);
        await waitFor(() => {
            const text = announcement().replaceAll('\u{200B}', '').trim();
            expect(text).not.toBe('');
            expect(text).not.toBe(calculatedAnnouncement.replaceAll('\u{200B}', '').trim());
        });
        expect(announcement()).not.toContain('Calculated column');

        const columnItems = async (colId: string, duplicateItem: string) => {
            const entries = await columnMenuEntries(api, colId, duplicateItem);
            const from = entries.indexOf(duplicateItem);
            return entries.slice(from, entries.indexOf('Autosize This Column', from));
        };
        expect({
            copy: await columnItems(resultsOf('duplicate_1')[1], 'Duplicate Column'),
            source: await columnItems(resultsOf('gold')[1], 'Duplicate Column'),
            calculated: await columnItems(resultsOf('total')[1], 'Duplicate Calculated Column'),
        }).toEqual({
            copy: ['Duplicate Column', 'separator', 'Edit Column Name', 'Remove Column', 'separator'],
            source: ['Duplicate Column', 'separator'],
            calculated: ['Duplicate Calculated Column', 'separator', 'Remove Column', 'separator'],
        });

        api.showColumnMenu(resultsOf('duplicate_1')[1]);
        await clickMenuOption('Remove Column');
        await waitFor(() =>
            expect(api.getPivotResultColumns()!.map((col) => col.getColDef().pivotValueColumn!.getColId())).toEqual([
                'gold',
                'total',
                'gold',
                'total',
            ])
        );
        expect({
            values: api.getValueColumns().map((col) => col.getColId()),
            copy: api.getColumn('duplicate_1'),
        }).toEqual({ values: ['gold', 'total'], copy: null });

        api.showColumnMenu(resultsOf('total')[0]);
        await clickMenuOption('Remove Column');
        await waitFor(() =>
            expect(api.getPivotResultColumns()!.map((col) => col.getColDef().pivotValueColumn!.getColId())).toEqual([
                'gold',
                'gold',
            ])
        );
        expect(api.getColumn('total')).toBeNull();
    });

    test('a copy made from a pivot result column shows its result columns right of the source ones under every key, and one the user moves stays where it was moved', async () => {
        const api = createGrid('dup-menu-pivot-result-order', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
                { field: 'id' },
            ],
        });
        const shown = () =>
            api
                .getAllDisplayedColumns()
                .filter((col) => col.getColDef().pivotValueColumn != null)
                .map((col) => [col.getColDef().pivotValueColumn!.getColId(), col.getColDef().pivotKeys![0]]);
        await waitFor(() =>
            expect(shown()).toEqual([
                ['gold', 'IT'],
                ['silver', 'IT'],
                ['gold', 'UK'],
                ['silver', 'UK'],
            ])
        );
        api.showColumnMenu(api.getPivotResultColumns()![0].getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() =>
            expect(shown()).toEqual([
                ['gold', 'IT'],
                ['duplicate_1', 'IT'],
                ['silver', 'IT'],
                ['gold', 'UK'],
                ['duplicate_1', 'UK'],
                ['silver', 'UK'],
            ])
        );

        const copyIt = api
            .getDisplayedCenterColumns()
            .find((col) => col.getColDef().pivotValueColumn?.getColId() === 'duplicate_1')!;
        const silverIt = api
            .getDisplayedCenterColumns()
            .find((col) => col.getColDef().pivotValueColumn?.getColId() === 'silver')!;
        api.moveColumns([copyIt], api.getAllGridColumns().indexOf(silverIt));
        api.applyColumnState({ state: [{ colId: 'silver', aggFunc: 'avg' }] });
        await waitFor(() =>
            expect(api.getPivotResultColumns()!.map((col) => col.getColDef().pivotValueColumn!.getAggFunc())).toContain(
                'avg'
            )
        );
        expect(shown()).toEqual([
            ['gold', 'IT'],
            ['silver', 'IT'],
            ['duplicate_1', 'IT'],
            ['gold', 'UK'],
            ['duplicate_1', 'UK'],
            ['silver', 'UK'],
        ]);

        // a declared column joining Values between two others still goes at the end of each group
        api.applyColumnState({
            state: [
                { colId: 'gold', valueIndex: 0 },
                { colId: 'id', aggFunc: 'count', valueIndex: 1 },
                { colId: 'duplicate_1', valueIndex: 2 },
                { colId: 'silver', valueIndex: 3 },
            ],
        });
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(8));
        expect(shown()).toEqual([
            ['gold', 'IT'],
            ['silver', 'IT'],
            ['duplicate_1', 'IT'],
            ['id', 'IT'],
            ['gold', 'UK'],
            ['duplicate_1', 'UK'],
            ['silver', 'UK'],
            ['id', 'UK'],
        ]);
    });

    test('the pivot row total of a copy goes right of the total of its source, with Duplicate Column on a pivot result column or a row total, after and before, kept by a pivot mode toggle and a state restore', async () => {
        const pivotColumns = (api: GridApi) =>
            api
                .getAllDisplayedColumns()
                .map(
                    (col) =>
                        `${col.getColDef().pivotValueColumn?.getColId()} ${col.getColDef().pivotKeys?.[0] ?? 'total'}`
                );
        const columnDefs: ColDef[] = [
            { field: 'country', pivot: true },
            { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
            { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
        ];
        const keyed = ['IT', 'UK'].flatMap((key) => [`gold ${key}`, `duplicate_1 ${key}`, `silver ${key}`]);
        const totals = ['gold total', 'duplicate_1 total', 'silver total'];

        const after = createGrid('dup-menu-pivot-row-totals-after', {
            pivotMode: true,
            pivotRowTotals: 'after',
            columnDefs,
        });
        await waitFor(() =>
            expect(pivotColumns(after)).toEqual([
                'gold IT',
                'silver IT',
                'gold UK',
                'silver UK',
                'gold total',
                'silver total',
            ])
        );
        after.showColumnMenu(after.getPivotResultColumns()![0].getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(pivotColumns(after)).toEqual([...keyed, ...totals]));

        after.setGridOption('pivotMode', false);
        await waitFor(() =>
            expect(after.getAllDisplayedColumns().map((col) => col.getColId())).toEqual([
                'country',
                'gold',
                'duplicate_1',
                'silver',
            ])
        );
        after.setGridOption('pivotMode', true);
        await waitFor(() => expect(pivotColumns(after)).toEqual([...keyed, ...totals]));

        const restored = createGrid('dup-menu-pivot-row-totals-restored', {
            pivotMode: true,
            pivotRowTotals: 'after',
            columnDefs,
            initialState: after.getState(),
        });
        await waitFor(() => expect(pivotColumns(restored)).toEqual([...keyed, ...totals]));

        const fromTotal = createGrid('dup-menu-pivot-row-totals-from-total', {
            pivotMode: true,
            pivotRowTotals: 'before',
            columnDefs,
        });
        await waitFor(() =>
            expect(pivotColumns(fromTotal)).toEqual([
                'gold total',
                'silver total',
                'gold IT',
                'silver IT',
                'gold UK',
                'silver UK',
            ])
        );
        fromTotal.showColumnMenu(fromTotal.getAllDisplayedColumns()[0].getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(pivotColumns(fromTotal)).toEqual([...totals, ...keyed]));
    });

    test('a pivotColumnGroupTotals total, which sums every value column under its group, offers no Duplicate or Remove Column and shows no mark, even with a copy as its template', async () => {
        const api = createGrid('dup-menu-pivot-group-total', {
            pivotMode: true,
            pivotColumnGroupTotals: 'after',
            pivotRowTotals: 'after',
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'id', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        const resultCol = (keys: string, valueColId: string | null) =>
            api.getPivotResultColumns()?.find((col) => {
                const colDef = col.getColDef();
                return (
                    colDef.pivotKeys?.join() === keys &&
                    (valueColId === null
                        ? colDef.pivotTotalColumnIds != null
                        : colDef.pivotValueColumn?.getColId() === valueColId)
                );
            });
        const shownMark = (colId: string) => {
            const cell = getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"]`);
            const icon = cell?.querySelector('.ag-duplicate-column-icon');
            return cell ? !!icon && !icon.classList.contains('ag-hidden') : null;
        };
        await waitFor(() => expect(resultCol('IT', null)?.getColDef().pivotKeys).toEqual(['IT']));
        expect(await columnMenuEntries(api, resultCol('IT', null)!.getColId(), 'Pin Column')).not.toContain(
            'Duplicate Column'
        );

        api.showColumnMenu(resultCol('', 'gold')!.getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(resultCol('', 'duplicate_1')?.getColDef().pivotKeys).toEqual([]));
        api.setValueColumns(['duplicate_1', 'gold', 'silver']);
        await waitFor(() =>
            expect(resultCol('IT', null)!.getColDef().pivotValueColumn?.getColId()).toBe('duplicate_1')
        );
        const groupTotal = resultCol('IT', null)!.getColId();
        const copyRowTotal = resultCol('', 'duplicate_1')!.getColId();
        await waitFor(() => expect(shownMark(copyRowTotal)).toBe(true));
        expect(shownMark(groupTotal)).toBe(false);
        expect(await columnMenuEntries(api, copyRowTotal, 'Remove Column')).toContain('Remove Column');
        const totalEntries = await columnMenuEntries(api, groupTotal, 'Pin Column');
        expect(totalEntries).not.toContain('Duplicate Column');
        expect(totalEntries).not.toContain('Remove Column');

        api.setColumnGroupState((api.getColumnGroupState() ?? []).map((group) => ({ ...group, open: true })));
        const goldLeaf = api
            .getPivotResultColumns()!
            .find(
                (col) =>
                    col.getColDef().pivotKeys?.length === 2 && col.getColDef().pivotValueColumn?.getColId() === 'gold'
            )!
            .getColId();
        await waitFor(() => expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toContain(goldLeaf));
        expect(await columnMenuEntries(api, goldLeaf, 'Duplicate Column')).toContain('Duplicate Column');
    });

    test('a pivotColumnGroupTotals total with a calculated template shows no calculated mark or aria description, while its leaf shows both', async () => {
        const api = createGrid('dup-menu-pivot-group-total-calculated', {
            pivotMode: true,
            calculatedColumns: true,
            pivotColumnGroupTotals: 'after',
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold' },
                { colId: 'twice', calculatedExpression: '[gold] * 2', aggFunc: 'sum' },
                { field: 'silver', aggFunc: 'sum' },
            ],
        });
        const resultCol = (total: boolean) =>
            api.getPivotResultColumns()?.find((col) => {
                const colDef = col.getColDef();
                return (
                    colDef.pivotKeys?.join() === 'IT' &&
                    (colDef.pivotTotalColumnIds != null) === total &&
                    colDef.pivotValueColumn?.getColId() === 'twice'
                );
            });
        const shownCalculatedMark = (colId: string) => {
            const cell = getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"]`);
            const icon = cell?.querySelector('.ag-calculated-column-icon');
            return cell ? !!icon && !icon.classList.contains('ag-hidden') : null;
        };
        const announcement = () =>
            (getGridElement(api)!.querySelector('.ag-aria-description-container')?.textContent ?? '')
                .replaceAll('\u{200B}', '')
                .trim();
        await waitFor(() => expect(resultCol(true)?.getColDef().pivotKeys).toEqual(['IT']));
        const leaf = resultCol(false)!.getColId();
        const total = resultCol(true)!.getColId();
        await waitFor(() => expect(shownCalculatedMark(total)).toBe(false));
        api.setFocusedHeader(total);
        await waitFor(() => expect(announcement()).not.toBe(''));
        expect(announcement()).not.toContain('Calculated column');

        api.setColumnGroupState((api.getColumnGroupState() ?? []).map((group) => ({ ...group, open: true })));
        await waitFor(() => expect(shownCalculatedMark(leaf)).toBe(true));
        api.setFocusedHeader(leaf);
        await waitFor(() => expect(announcement()).toContain('Calculated column'));
    });

    test('an expandable pivot group subtotal of one value column offers Duplicate Column, and the copy subtotal sits right of it with its mark and Remove Column', async () => {
        const api = createGrid('dup-menu-pivot-expandable-total', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'id', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        const subtotal = (valueColId: string) =>
            api.getPivotResultColumns()?.find((col) => {
                const colDef = col.getColDef();
                return (
                    colDef.pivotKeys?.join() === 'IT' &&
                    colDef.pivotTotalColumnIds != null &&
                    colDef.pivotValueColumn?.getColId() === valueColId
                );
            });
        await waitFor(() => expect(subtotal('silver')?.getColDef().pivotKeys).toEqual(['IT']));
        const silverSubtotal = subtotal('silver')!.getColId();
        const displayed = () => api.getAllDisplayedColumns().map((col) => col.getColId());
        expect(displayed()).toContain(silverSubtotal);
        expect(await columnMenuEntries(api, silverSubtotal, 'Duplicate Column')).toContain('Duplicate Column');

        api.showColumnMenu(silverSubtotal);
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(subtotal('duplicate_1')?.getColDef().pivotKeys).toEqual(['IT']));
        const copySubtotal = subtotal('duplicate_1')!.getColId();
        expect(api.getColumn('duplicate_1')!.getColDef().field).toBe('silver');
        expect(displayed().indexOf(copySubtotal)).toBe(displayed().indexOf(silverSubtotal) + 1);
        await waitFor(() => {
            const icon = getGridElement(api)!.querySelector(
                `.ag-header-cell[col-id="${copySubtotal}"] .ag-duplicate-column-icon`
            );
            expect(!!icon && !icon.classList.contains('ag-hidden')).toBe(true);
        });
        expect(await columnMenuEntries(api, copySubtotal, 'Remove Column')).toContain('Remove Column');
    });

    test('a pivot key arriving while a copy exists shows the copy after its source under that key', async () => {
        const api = createGrid('dup-menu-pivot-new-key', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum' },
            ],
        });
        const shown = () =>
            api
                .getAllDisplayedColumns()
                .map((col) => `${col.getColDef().pivotValueColumn?.getColId()} ${col.getColDef().pivotKeys?.[0]}`);
        await waitFor(() => expect(shown()).toEqual(['gold IT', 'silver IT', 'gold UK', 'silver UK']));
        api.showColumnMenu(api.getPivotResultColumns()![0].getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(shown()).toContain('duplicate_1 UK'));

        api.setGridOption('rowData', [...rowData, { id: 'r4', country: 'US', gold: 7, silver: 8 }]);
        await waitFor(() =>
            expect(shown()).toEqual([
                'gold IT',
                'duplicate_1 IT',
                'silver IT',
                'gold UK',
                'duplicate_1 UK',
                'silver UK',
                'gold US',
                'duplicate_1 US',
                'silver US',
            ])
        );
    });

    test('Duplicate Column on a pivot result column or a row total scrolls the column of the copy under the same key into view', async () => {
        const api = createGrid('dup-menu-pivot-scroll', {
            pivotMode: true,
            pivotRowTotals: 'after',
            suppressColumnVirtualisation: false,
            defaultColDef: { width: 400 },
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        const pivotResult = (valueColId: string, key: string | undefined) =>
            api
                .getAllDisplayedColumns()
                .find(
                    (col) =>
                        col.getColDef().pivotValueColumn?.getColId() === valueColId &&
                        col.getColDef().pivotKeys?.[0] === key
                );
        const inView = (col: Column | undefined) => {
            const { left, right } = api.getHorizontalPixelRange();
            return col !== undefined && col.getLeft()! >= left && col.getLeft()! + col.getActualWidth() <= right;
        };
        await waitFor(() => expect(api.getAllDisplayedColumns().length).toBe(6));
        expect(api.getHorizontalPixelRange().left).toBe(0);
        expect(inView(pivotResult('silver', 'UK'))).toBe(false);
        api.showColumnMenu(pivotResult('silver', 'UK')!.getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(inView(pivotResult('duplicate_1', 'UK'))).toBe(true));

        api.ensureColumnVisible(pivotResult('gold', 'IT')!, 'start');
        await waitFor(() => expect(api.getHorizontalPixelRange().left).toBe(0));
        expect(inView(pivotResult('gold', undefined))).toBe(false);
        api.showColumnMenu(pivotResult('gold', undefined)!.getColId());
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(inView(pivotResult('duplicate_2', undefined))).toBe(true));
    });

    test('copies joining Values together show their pivot result columns in Values order under every key', async () => {
        const api = createGrid('dup-menu-pivot-result-batch', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum' },
                { field: 'id', enableDuplicate: true },
            ],
            initialState: {
                userColumns: [
                    { colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'id' },
                    { colId: 'duplicate_2', type: 'duplicate', created: true, sourceColId: 'id' },
                ],
            },
        });
        const shown = () =>
            api
                .getAllDisplayedColumns()
                .filter((col) => col.getColDef().pivotValueColumn != null)
                .map((col) => [col.getColDef().pivotValueColumn!.getColId(), col.getColDef().pivotKeys![0]]);
        await waitFor(() =>
            expect(shown()).toEqual([
                ['gold', 'IT'],
                ['silver', 'IT'],
                ['gold', 'UK'],
                ['silver', 'UK'],
            ])
        );
        api.applyColumnState({
            state: [
                { colId: 'gold', valueIndex: 0 },
                { colId: 'duplicate_1', aggFunc: 'count', valueIndex: 1 },
                { colId: 'duplicate_2', aggFunc: 'count', valueIndex: 2 },
                { colId: 'silver', valueIndex: 3 },
            ],
        });
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(8));
        expect(shown()).toEqual([
            ['gold', 'IT'],
            ['duplicate_1', 'IT'],
            ['duplicate_2', 'IT'],
            ['silver', 'IT'],
            ['gold', 'UK'],
            ['duplicate_1', 'UK'],
            ['duplicate_2', 'UK'],
            ['silver', 'UK'],
        ]);
    });

    test('a listed duplicateColumn is omitted on a column it cannot copy, and the cell context menu has none', async () => {
        const sentinel = { name: 'Sentinel', action: () => {} };
        const api = createGrid('dup-menu-custom-list', {
            columnDefs: [
                { field: 'gold', mainMenuItems: ['duplicateColumn', sentinel] },
                { field: 'silver', enableDuplicate: true, mainMenuItems: ['duplicateColumn', sentinel] },
            ],
        });
        expect(await columnMenuEntries(api, 'gold', 'Sentinel')).toEqual(['Sentinel']);
        expect(await columnMenuEntries(api, 'silver', 'Sentinel')).toEqual(['Duplicate Column', 'Sentinel']);
        api.showContextMenu({
            rowNode: api.getRowNode('r1')!,
            column: api.getColumn('silver')!,
            value: 2,
            source: 'api',
        });
        await waitFor(() =>
            expect(openMenuEntries()).toEqual([
                'Cut',
                'Copy',
                'Copy with Headers',
                'Copy with Group Headers',
                'Paste',
                'separator',
                'Export',
            ])
        );
    });

    test('a copy of a value column goes directly below its source in Values, a copy of a copy below that copy, in pivot mode too', async () => {
        const api = createGrid('dup-menu-values-order', {
            sideBar,
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
                { field: 'id', aggFunc: 'count' },
            ],
        });
        const values = () => api.getValueColumns().map((col) => col.getColId());
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(values()).toEqual(['gold', 'duplicate_1', 'silver', 'id']));
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(values()).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver', 'id']));
        api.setGridOption('pivotMode', true);
        await openToolPanelMenu(api, 'sum(Silver)');
        await clickMenuOption('Duplicate Column');
        await waitFor(() =>
            expect(values()).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver', 'duplicate_3', 'id'])
        );
    });

    test('a pivot result column duplicates the value column behind it, the copy adding a pivot result column per key', async () => {
        const api = createGrid('dup-menu-pivot-result', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
                { field: 'silver', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        const pivotResults = () =>
            (api.getPivotResultColumns() ?? []).map((col) => [
                col.getColDef().pivotValueColumn?.getColId(),
                col.getColDef().pivotKeys,
            ]);
        await waitFor(() =>
            expect(pivotResults()).toEqual([
                ['gold', ['IT']],
                ['silver', ['IT']],
                ['gold', ['UK']],
                ['silver', ['UK']],
            ])
        );
        const silverIt = api.getPivotResultColumns()![1].getColId();
        expect(await columnMenuEntries(api, silverIt, 'Duplicate Column')).toEqual([
            'Sort Ascending',
            'Sort Descending',
            'separator',
            'Pin Column',
            'Value Aggregation',
            'separator',
            'Duplicate Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        api.showColumnMenu(silverIt);
        await clickMenuOption('Duplicate Column');
        await waitFor(() =>
            expect(pivotResults()).toEqual([
                ['gold', ['IT']],
                ['silver', ['IT']],
                ['duplicate_1', ['IT']],
                ['gold', ['UK']],
                ['silver', ['UK']],
                ['duplicate_1', ['UK']],
            ])
        );
        expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['gold', 'silver', 'duplicate_1']);
        expect(api.getColumns()!.map((col) => col.getColId())).toEqual(['country', 'gold', 'silver', 'duplicate_1']);
    });

    test('a pivot result column of a calculated value column offers Duplicate Calculated Column, adding a calculated value column', async () => {
        const api = createGrid('dup-menu-pivot-result-calculated', {
            pivotMode: true,
            calculatedColumns: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { colId: 'total', calculatedExpression: '[gold] * 2', aggFunc: 'sum', enableDuplicate: true },
            ],
        });
        await waitFor(() =>
            expect(
                (api.getPivotResultColumns() ?? []).map((col) => col.getColDef().pivotValueColumn?.getColId())
            ).toEqual(['gold', 'total', 'gold', 'total'])
        );
        const totalIt = api.getPivotResultColumns()![1].getColId();
        api.showColumnMenu(totalIt);
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() =>
            expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['gold', 'total', 'calculated_1'])
        );
        expect(api.getColumn('calculated_1')!.getColDef().calculatedExpression).toBe('[gold] * 2');
    });

    test('a copy of a value column aggregating by a function goes directly below its source, aggregating by it', async () => {
        const total = (params: IAggFuncParams) => params.values.reduce((sum: number, value: number) => sum + value, 0);
        const api = createGrid('dup-menu-values-func', {
            calculatedColumns: true,
            defaultColDef: { enableDuplicate: true },
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: total },
                { field: 'silver' },
                { field: 'id', aggFunc: 'count' },
            ],
            initialState: {
                userColumns: [
                    {
                        colId: 'calculated_1',
                        type: 'calculated',
                        created: true,
                        parentGroupId: null,
                        properties: [{ property: 'calculatedExpression', value: '[gold] * 2' }],
                    },
                ],
            },
        });
        await waitFor(() =>
            expect(api.getColumns()!.map((col) => col.getColId())).toEqual([
                'country',
                'gold',
                'silver',
                'id',
                'calculated_1',
            ])
        );
        api.setColumnAggFunc('silver', total);
        api.setColumnAggFunc('calculated_1', total);
        const values = () => api.getValueColumns().map((col) => [col.getColId(), col.getAggFunc() === total]);
        expect(values()).toEqual([
            ['gold', true],
            ['id', false],
            ['silver', true],
            ['calculated_1', true],
        ]);
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('silver');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('calculated_1');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() =>
            expect(values()).toEqual([
                ['gold', true],
                ['duplicate_1', true],
                ['id', false],
                ['silver', true],
                ['duplicate_2', true],
                ['calculated_1', true],
                ['calculated_2', true],
            ])
        );
    });

    test('a later build redefines no copy made from the menu', async () => {
        const api = createGrid('dup-menu-no-redefinition', {
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', enableDuplicate: true, width: 200 },
                { field: 'silver', enableDuplicate: true },
                { colId: 'total', calculatedExpression: '[gold] + [silver]', enableDuplicate: true },
            ],
        });
        api.applyColumnState({
            state: [
                { colId: 'gold', width: 150, pinned: 'left', hide: false },
                { colId: 'total', width: 150, pinned: 'left' },
            ],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('total');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(api.getColumn('calculated_1')).not.toBeNull());
        const redefined: string[] = [];
        for (const colId of ['duplicate_1', 'calculated_1']) {
            api.getColumn(colId)!.addEventListener('colDefChanged', () => redefined.push(colId));
        }
        api.showColumnMenu('silver');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        expect(redefined).toEqual([]);
    });

    test.each([
        { kind: 'an aggregated', aggFunc: 'max', processed: false },
        { kind: 'an unaggregated', aggFunc: null, processed: false },
        { kind: 'an aggregated', aggFunc: 'max', processed: true },
    ] as const)(
        'applying the edit dialog unchanged on a copy of $kind calculated column builds no columns (processColDef: $processed)',
        async ({ aggFunc, processed }) => {
            const api = createGrid('dup-menu-calculated-unchanged-edit', {
                calculatedColumns: {
                    applyMode: 'deferred',
                    processColDef: processed ? (params) => ({ ...params.colDef }) : undefined,
                },
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'gold' },
                    { colId: 'total', calculatedExpression: '[gold] + 1', enableDuplicate: true, enableValue: true },
                ],
            });
            api.applyColumnState({ state: [{ colId: 'total', aggFunc }] });
            api.showColumnMenu('total');
            await clickMenuOption('Duplicate Calculated Column');
            await waitFor(() => expect(api.getColumn('calculated_1')).not.toBeNull());
            const loaded = vi.fn();
            api.addEventListener('newColumnsLoaded', loaded);
            api.openCalculatedColumnDialog('calculated_1');
            clickDialogButton('Apply');
            await asyncSetTimeout(0);
            expect(loaded).not.toHaveBeenCalled();
        }
    );

    test('a calculated copy made with processColDef starts with the aggregation of its source', async () => {
        const api = createGrid('dup-menu-calculated-processed-aggregation', {
            calculatedColumns: { processColDef: (params) => ({ ...params.colDef, headerName: 'Processed' }) },
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold' },
                { field: 'silver' },
                {
                    colId: 'total',
                    calculatedExpression: '[gold] + [silver]',
                    enableDuplicate: true,
                    enableValue: true,
                },
            ],
        });
        api.applyColumnState({ state: [{ colId: 'total', aggFunc: 'max' }] });
        api.showColumnMenu('total');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(api.getColumn('calculated_1')).not.toBeNull());
        expect(api.getValueColumns().map((col) => [col.getColId(), col.getAggFunc()])).toEqual([
            ['total', 'max'],
            ['calculated_1', 'max'],
        ]);
    });

    test('a copy and a calculated copy start with the aggregation of their source over the one defaultColDef or a column type gives, and keep the one the user gives them', async () => {
        const result: unknown[] = [];
        for (const [form, defaultColDef] of [
            ['defaultColDef', { aggFunc: 'sum', enableDuplicate: true, enableValue: true }],
            ['column type', { type: 'summed', enableDuplicate: true, enableValue: true }],
        ] as const) {
            const api = createGrid('dup-menu-default-aggregation-' + form, {
                calculatedColumns: true,
                columnTypes: { summed: { aggFunc: 'sum' } },
                defaultColDef,
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'gold' },
                    { field: 'silver' },
                    { colId: 'total', calculatedExpression: '[gold] + [silver]' },
                    { colId: 'diff', calculatedExpression: '[gold] - [silver]' },
                ],
            });
            api.applyColumnState({
                state: [
                    { colId: 'gold', aggFunc: 'max' },
                    { colId: 'silver', aggFunc: null },
                    { colId: 'total', aggFunc: 'max' },
                    { colId: 'diff', aggFunc: null },
                ],
            });
            for (const [colId, item] of [
                ['gold', 'Duplicate Column'],
                ['silver', 'Duplicate Column'],
                ['total', 'Duplicate Calculated Column'],
                ['diff', 'Duplicate Calculated Column'],
            ]) {
                api.showColumnMenu(colId);
                await clickMenuOption(item);
            }
            await waitFor(() => expect(api.getColumn('calculated_2')).not.toBeNull());
            const copies = ['duplicate_1', 'duplicate_2', 'calculated_1', 'calculated_2'];
            const aggregation = () =>
                copies.map((colId) => api.getColumnState().find((state) => state.colId === colId)!.aggFunc);
            const made = aggregation();
            api.applyColumnState({ state: copies.map((colId) => ({ colId, aggFunc: 'min' })) });
            api.setGridOption('defaultColDef', { ...defaultColDef, sortable: false });
            result.push({ form, made, later: aggregation() });
        }
        const expected = { made: ['max', null, 'max', null], later: ['min', 'min', 'min', 'min'] };
        expect(result).toEqual([
            { form: 'defaultColDef', ...expected },
            { form: 'column type', ...expected },
        ]);
    });

    test('a flexed column copy takes its flex', async () => {
        const api = createGrid('dup-menu-flex', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        api.applyColumnState({ state: [{ colId: 'gold', flex: 2 }] });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumnState().find((col) => col.colId === 'duplicate_1')?.flex).toBe(2));
    });

    test('a copy of a calculated column whose saved expression is rejected keeps the error and does not evaluate', async () => {
        const messages = ['Not allowed'];
        const calculatedExpressionError = { expression: '[silver] * 2', reason: 'customValidation' as const, messages };
        const api = createGrid('dup-menu-calculated-error', {
            calculatedColumns: true,
            defaultColDef: { enableDuplicate: true },
            columnDefs: [{ field: 'gold' }, { field: 'silver' }],
        });
        api.setState({
            userColumns: [
                {
                    colId: 'calculated_1',
                    type: 'calculated',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '[silver] * 2' }],
                    calculatedExpressionError,
                },
            ],
        });
        const read = (colKey: string) => api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey });
        await waitFor(() => expect(read('calculated_1')).toBe('#ERROR!'));
        api.showColumnMenu('calculated_1');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'calculated_1', 'calculated_2']));
        expect(read('calculated_2')).toBe('#ERROR!');
        expect(api.getState().userColumns?.find((entry) => entry.colId === 'calculated_2')).toEqual(
            expect.objectContaining({ calculatedExpressionError })
        );
    });

    test('a declared column whose colId a skipped saved entry names is duplicated like any declared column', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const api = createGrid('dup-menu-declared-entry', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        api.setState({ userColumns: [{ colId: 'gold', type: 'duplicate', created: true, sourceColId: 'silver' }] });
        expect(warnSpy).toHaveBeenCalledWith("AG Grid: userColumns: colId 'gold' is declared in columnDefs; skipping.");
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
    });

    test('ids keep counting above restored copies', async () => {
        const api = createGrid('dup-menu-ids', { columnDefs: [{ field: 'gold', enableDuplicate: true }] });
        api.setState({
            userColumns: [{ colId: 'duplicate_5', type: 'duplicate', created: true, sourceColId: 'gold' }],
        });
        await waitFor(() => expect(api.getColumn('duplicate_5')?.getColId()).toBe('duplicate_5'));
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_6', 'duplicate_5']));
    });
});

describe('duplicate columns - without DuplicateColumnsModule', () => {
    const noModuleManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, GridStateModule, ColumnMenuModule, CalculatedColumnsModule, FormulaModule],
    });

    afterEach(() => {
        noModuleManager.reset();
        vi.restoreAllMocks();
    });

    test('enableDuplicate reports the missing module and the menu offers nothing', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [200] });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const columnDefs: (ColDef | ColGroupDef)[] = [{ field: 'gold', enableDuplicate: true }];
        const api = noModuleManager.createGrid('dup-menu-no-module', { calculatedColumns: true, rowData, columnDefs });
        await waitFor(() =>
            expect(errorSpy).toHaveBeenCalledWith(
                'AG Grid: error #200',
                expect.stringContaining('`colDef.enableDuplicate` as `DuplicateColumnsModule` is not registered'),
                expect.anything()
            )
        );
        api.showColumnMenu('gold');
        const entries = await waitFor(() => {
            const result = openMenuEntries();
            expect(result).toContain('Create Calculated Column');
            return result;
        });
        expect(entries).not.toContain('Duplicate Column');
    });
});

describe('duplicate columns - Remove Column menu item', () => {
    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test('Remove Column on a duplicate takes it out of the grid, Values, sort and grid state at once, and its id is not reused while the grid lives', async () => {
        const api = createGrid('remove-dup', {
            calculatedColumns: true,
            columnDefs: [{ field: 'gold', enableDuplicate: true, aggFunc: 'sum' }, { field: 'silver' }],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', sort: 'desc' }] });
        expect(await columnMenuEntries(api, 'duplicate_1', 'Remove Column')).toEqual([
            'Sort Ascending',
            'Clear Sort',
            'separator',
            'Pin Column',
            'separator',
            'Create Calculated Column',
            'Duplicate Column',
            'separator',
            'Edit Column Name',
            'Remove Column',
            'separator',
            'Autosize This Column',
            'Autosize All Columns',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Choose Columns',
            'Reset Columns',
        ]);
        expect(await columnMenuEntries(api, 'gold', 'Duplicate Column')).not.toContain('Remove Column');
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver']));
        expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['gold']);
        const saved = api.getState();
        expect({ userColumns: saved.userColumns, sort: saved.sort }).toEqual({
            userColumns: undefined,
            sort: undefined,
        });

        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_2', 'silver']));
    });

    test('a copy made from a removed copy sits after their source once a columnDefs update stops declaring its colId', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const columnDefs: ColDef[] = [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }];
        const api = createGrid('remove-dup-anchor-declared', { columnDefs });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver']));
        api.setGridOption('columnDefs', [...columnDefs, { colId: 'duplicate_2', field: 'silver' }]);
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver', 'duplicate_2']));
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'duplicate_2']));

        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining(`userColumns: colId 'duplicate_2' is declared in columnDefs; skipping.`)
        );

        api.setGridOption('columnDefs', columnDefs);
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_2', 'silver']));
    });

    test('under functionsReadOnly a copy still joins Values with its aggregation, and Remove Column takes it out, as on a calculated column', async () => {
        const api = createGrid('dup-functions-read-only', {
            functionsReadOnly: true,
            calculatedColumns: true,
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
            columnDefs: [
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] * 2', aggFunc: 'sum' },
                { field: 'silver' },
            ],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'total', 'silver']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', headerName: 'Gold Copy' }] });
        const values = () => api.getValueColumns().map((col) => col.getColId());
        expect({ values: values(), aggFunc: api.getColumn('duplicate_1')!.getAggFunc() }).toEqual({
            values: ['gold', 'duplicate_1', 'total'],
            aggFunc: 'sum',
        });

        const removeDisabled = () =>
            Array.from(document.querySelectorAll<HTMLElement>('.ag-menu-option'))
                .find((option) => option.querySelector('.ag-menu-option-text')?.textContent?.trim() === 'Remove Column')
                ?.getAttribute('aria-disabled') ?? null;
        const menuRemove = async (colId: string) => {
            api.showColumnMenu(colId);
            const disabled = await waitFor(() => {
                expect(openMenuEntries()).toContain('Remove Column');
                return removeDisabled();
            });
            await closeMenu(api);
            return disabled;
        };
        // the panel's menu is read, then its Remove Column taken
        const toolPanelRemove = async (label: string) => {
            await openToolPanelMenu(api, label);
            const disabled = await waitFor(() => {
                expect(openMenuEntries()).toContain('Remove Column');
                return removeDisabled();
            });
            await clickMenuOption('Remove Column');
            return disabled;
        };
        const menu = { copy: await menuRemove('duplicate_1'), calculated: await menuRemove('total') };
        const toolPanel = { copy: await toolPanelRemove('Gold Copy'), calculated: await toolPanelRemove('Total') };
        expect({ menu, toolPanel }).toEqual({
            menu: { copy: null, calculated: null },
            toolPanel: { copy: null, calculated: null },
        });
        await waitFor(() => expect(values()).toEqual(['gold']));
    });

    test("an application's calculatedColumnRemove text labels Remove Column on calculated columns, its removeColumn text on duplicates and on calculated columns without it", async () => {
        const removeLabels = (entries: string[]) =>
            entries.filter(
                (entry) => entry === 'Delete Formula' || entry === 'Drop Column' || entry === 'Remove Column'
            );
        const rows: { localeText: Record<string, string>; calculated: string; duplicate: string }[] = [
            {
                localeText: { calculatedColumnRemove: 'Delete Formula', removeColumn: 'Drop Column' },
                calculated: 'Delete Formula',
                duplicate: 'Drop Column',
            },
            { localeText: { removeColumn: 'Drop Column' }, calculated: 'Drop Column', duplicate: 'Drop Column' },
            {
                localeText: { calculatedColumnRemove: 'Delete Formula' },
                calculated: 'Delete Formula',
                duplicate: 'Remove Column',
            },
        ];
        for (const row of rows) {
            gridsManager.reset();
            const api = createGrid('remove-legacy-locale', {
                calculatedColumns: true,
                localeText: row.localeText,
                columnDefs: [
                    { field: 'gold', enableDuplicate: true },
                    { colId: 'twice', headerName: 'Twice', calculatedExpression: '[gold] * 2' },
                ],
            });
            api.showColumnMenu('gold');
            await clickMenuOption('Duplicate Column');
            await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'twice']));

            expect({
                localeText: row.localeText,
                calculated: removeLabels(await columnMenuEntries(api, 'twice', row.calculated)),
                duplicate: removeLabels(await columnMenuEntries(api, 'duplicate_1', row.duplicate)),
            }).toEqual({ localeText: row.localeText, calculated: [row.calculated], duplicate: [row.duplicate] });
        }
    });

    test('a copy made from a removed copy stays after the original through a columnDefs update', async () => {
        const columnDefs = (): ColDef[] => [
            { field: 'gold', enableDuplicate: true },
            { field: 'silver' },
            { field: 'id' },
        ];
        const api = createGrid('remove-dup-chain-update', { columnDefs: columnDefs() });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver', 'id']));
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_2', 'silver', 'id']));

        api.setGridOption('columnDefs', columnDefs());
        expect(order(api)).toEqual(['gold', 'duplicate_2', 'silver', 'id']);
    });

    test('removing a duplicate leaves every other column where it is, a copy made from it included', async () => {
        const api = createGrid('remove-dup-others', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }, { field: 'id' }],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver', 'id']));
        api.moveColumns(['duplicate_2'], 4);
        expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver', 'id', 'duplicate_2']);
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'id', 'duplicate_2']));
        expect(api.getState().userColumns).toEqual([
            { colId: 'duplicate_2', type: 'duplicate', created: true, sourceColId: 'gold', parentGroupId: null },
        ]);
    });

    test('the Columns Tool Panel menu offers Remove Column in its own section after Duplicate, on duplicates and calculated columns', async () => {
        const api = createGrid('remove-ctp', {
            sideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', enableDuplicate: true, hide: true },
                { field: 'silver', hide: true },
                { field: 'country' },
            ],
            initialState: {
                userColumns: [
                    {
                        colId: 'duplicate_1',
                        type: 'duplicate',
                        created: true,
                        sourceColId: 'gold',
                        parentGroupId: null,
                    },
                    {
                        colId: 'calculated_1',
                        type: 'calculated',
                        created: true,
                        parentGroupId: null,
                        properties: [
                            { property: 'calculatedExpression', value: '[gold] * 2' },
                            { property: 'headerName', value: 'Double' },
                        ],
                    },
                ],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver', 'country', 'calculated_1']));
        api.applyColumnState({
            state: [
                { colId: 'duplicate_1', headerName: 'Gold Copy' },
                { colId: 'calculated_1', hide: true },
            ],
        });
        const toolPanelEntries = async (label: string, expected: string): Promise<string[]> => {
            await openToolPanelMenu(api, label);
            const entries = await waitFor(() => {
                const result = openMenuEntries();
                expect(result).toContain(expected);
                return result;
            });
            await asyncSetTimeout(0); // the menu listens for an outside press from the next tick
            document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            await waitFor(() => expect(document.querySelector('.ag-menu')).toBeNull());
            return entries;
        };
        expect({
            duplicate: await toolPanelEntries('Gold Copy', 'Move Up'),
            calculated: await toolPanelEntries('Double', 'Move Up'),
            declared: await toolPanelEntries('Silver', 'Move Up'),
        }).toEqual({
            duplicate: [
                'Duplicate Column',
                'separator',
                'Edit Column Name',
                'Remove Column',
                'separator',
                'Move Up',
                'Move Down',
            ],
            calculated: ['Edit Calculated Column', 'Remove Column', 'separator', 'Move Up', 'Move Down'],
            declared: ['Move Up', 'Move Down'],
        });
        await openToolPanelMenu(api, 'Gold Copy');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'country', 'calculated_1']));
    });

    test('a calculated copy made in the Columns Tool Panel offers Edit Calculated Column there, opening the dialog on the copy', async () => {
        const api = createGrid('duplicate-calculated-ctp-edit', {
            sideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                {
                    colId: 'total',
                    headerName: 'Total',
                    calculatedExpression: '[gold] + [silver]',
                    enableDuplicate: true,
                },
            ],
        });
        await openToolPanelMenu(api, 'Total');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'total', 'calculated_1']));

        api.applyColumnState({ state: [{ colId: 'calculated_1', headerName: 'Total Copy' }] });
        await openToolPanelMenu(api, 'Total Copy');
        await clickMenuOption('Edit Calculated Column');
        const dialog = await waitFor(() => {
            const found = document.querySelector('.ag-calculated-column-form');
            expect(found).not.toBeNull();
            return found!;
        });
        expect(dialog.querySelector<HTMLInputElement>('input')!.value).toBe('Total Copy');
        expect(dialog.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('[Gold] + [Silver]');
    });

    test('Reset Columns and applyColumnState bring a menu copy back as its source declares, as a restored copy, through later builds', async () => {
        const api = createGrid('remove-dup-reset-declared', {
            columnDefs: [{ field: 'gold', enableDuplicate: true, width: 200, aggFunc: 'sum' }, { field: 'silver' }],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.applyColumnState({ state: [{ colId: 'gold', width: 150, pinned: 'left', aggFunc: 'max' }] });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        const read = (colId: string) => {
            const column = api.getColumn(colId)!;
            return { width: column.getActualWidth(), pinned: column.getPinned(), aggFunc: column.getAggFunc() };
        };
        const made = read('duplicate_2');
        api.resetColumnState();
        api.applyColumnState({ state: [{ colId: 'duplicate_1' }, { colId: 'duplicate_2' }] });
        const menu = read('duplicate_2');
        api.setGridOption('defaultColDef', { minWidth: 20 });
        expect({
            made,
            restored: read('duplicate_1'),
            menu,
            startsWith: api.getColumn('duplicate_2')!.getColDef().initialAggFunc,
        }).toEqual({
            made: { width: 150, pinned: 'left', aggFunc: 'max' },
            restored: { width: 200, pinned: null, aggFunc: 'sum' },
            menu: { width: 200, pinned: null, aggFunc: 'sum' },
            startsWith: 'sum',
        });
    });

    test('Remove Column on a copy Reset Columns took out while its menu was open builds no columns', async () => {
        const api = createGrid('remove-dup-gone', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1']));
        api.showColumnMenu('duplicate_1');
        const item = await waitFor(() => {
            const option = Array.from(document.querySelectorAll<HTMLElement>('.ag-menu-option')).find(
                (element) => element.querySelector('.ag-menu-option-text')?.textContent?.trim() === 'Remove Column'
            );
            if (option === undefined) {
                throw new Error('Remove Column not shown');
            }
            return option;
        });
        api.resetColumnState();
        const loads: string[] = [];
        api.addEventListener('newColumnsLoaded', (event) => loads.push(event.source));
        item.click();
        await asyncSetTimeout(0);
        expect({ order: order(api), loads }).toEqual({ order: ['gold'], loads: [] });
    });

    test('a duplicate whose source is missing can be removed', async () => {
        const api = createGrid('remove-dup-ref', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        api.setState({
            userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'bronze' }],
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'duplicate_1']));
        expect(api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'duplicate_1' })).toBe('#REF!');
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver']));
        expect(api.getState().userColumns).toBeUndefined();
    });
});

describe('duplicate columns - icons', () => {
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    /** The classes of the icon each listed item of `colKey`'s column menu shows, the menu closed again. */
    async function menuIcons(api: GridApi, colKey: string, labels: string[]): Promise<string[]> {
        api.showColumnMenu(colKey);
        const icons = await waitFor(() => {
            const options = Array.from(document.querySelectorAll<HTMLElement>('.ag-menu-option'));
            return labels.map((label) => {
                const option = options.find((o) => o.querySelector('.ag-menu-option-text')?.textContent === label);
                if (option === undefined) {
                    throw new Error(`Menu item "${label}" not shown`);
                }
                return option.querySelector('.ag-menu-option-icon')?.firstElementChild?.className ?? '';
            });
        });
        await closeMenu(api);
        return icons;
    }

    const headerMarker = (api: GridApi, colId: string): string | null =>
        getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-duplicate-column-icon`)
            ?.firstElementChild?.className ?? null;

    test('a duplicate shows the duplicate icon before its name, its menu items too, and Remove Column a cross', async () => {
        const api = createGrid('dup-icons', {
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { colId: 'twice', headerName: 'Twice', calculatedExpression: '[gold] * 2', enableDuplicate: true },
            ],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('twice');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'twice', 'calculated_1']));

        expect(['gold', 'duplicate_1', 'twice', 'calculated_1'].map((colId) => headerMarker(api, colId))).toEqual([
            null,
            'ag-icon ag-icon-copy',
            null,
            null,
        ]);
        expect({
            gold: await menuIcons(api, 'gold', ['Duplicate Column']),
            duplicate: await menuIcons(api, 'duplicate_1', ['Duplicate Column', 'Remove Column']),
            calculated: await menuIcons(api, 'twice', ['Duplicate Calculated Column', 'Remove Column']),
        }).toEqual({
            gold: ['ag-icon ag-icon-copy'],
            duplicate: ['ag-icon ag-icon-copy', 'ag-icon ag-icon-cross'],
            calculated: ['ag-icon ag-icon-copy', 'ag-icon ag-icon-cross'],
        });
    });

    test('icons.columnDuplicate replaces the duplicate icon, and an application icon for calculatedColumnRemove marks calculated removals only', async () => {
        const api = createGrid('dup-icons-custom', {
            calculatedColumns: true,
            icons: {
                columnDuplicate: '<span class="my-duplicate"></span>',
                calculatedColumnRemove: '<span class="my-minus"></span>',
            },
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { colId: 'twice', headerName: 'Twice', calculatedExpression: '[gold] * 2' },
            ],
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'twice']));

        expect({
            header: headerMarker(api, 'duplicate_1'),
            duplicate: await menuIcons(api, 'duplicate_1', ['Duplicate Column', 'Remove Column']),
            calculated: await menuIcons(api, 'twice', ['Remove Column']),
        }).toEqual({
            header: 'my-duplicate',
            duplicate: ['my-duplicate', 'ag-icon ag-icon-cross'],
            calculated: ['my-minus'],
        });
    });

    test("a calculated column's own icons.calculatedColumnRemove marks its Remove Column", async () => {
        const api = createGrid('dup-icons-column-legacy', {
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                {
                    colId: 'twice',
                    headerName: 'Twice',
                    calculatedExpression: '[gold] * 2',
                    icons: { calculatedColumnRemove: '<span class="my-minus"></span>' },
                },
                { colId: 'thrice', headerName: 'Thrice', calculatedExpression: '[gold] * 3' },
            ],
        });
        expect({
            own: await menuIcons(api, 'twice', ['Remove Column']),
            other: await menuIcons(api, 'thrice', ['Remove Column']),
        }).toEqual({ own: ['my-minus'], other: ['ag-icon ag-icon-cross'] });
    });
});

describe('duplicate columns - deferred Columns Tool Panel', () => {
    const deferredPanel = (id: string): ToolPanelDef => ({
        id,
        labelDefault: 'Columns',
        labelKey: 'columns',
        iconKey: 'columns',
        toolPanel: 'agColumnsToolPanel',
        toolPanelParams: { buttons: ['apply', 'cancel'] },
    });
    const deferredSideBar: GridOptions['sideBar'] = {
        toolPanels: [deferredPanel('columns')],
        defaultToolPanel: 'columns',
    };
    const applyButton = (api: GridApi): HTMLButtonElement =>
        Array.from(getGridElement(api)!.querySelectorAll<HTMLButtonElement>('.ag-column-panel-buttons-button')).find(
            (button) => button.textContent?.trim() === 'Apply'
        )!;
    const toolPanelLabels = (api: GridApi): (string | null)[] =>
        Array.from(getGridElement(api)!.querySelectorAll('.ag-column-select-list .ag-column-select-column-label')).map(
            (label) => label.textContent
        );
    const ids = (cols: { getColId(): string }[]): string[] => cols.map((col) => col.getColId());

    async function clickToolPanelItem(api: GridApi, label: string, item: string): Promise<void> {
        await openToolPanelMenu(api, label);
        await clickMenuOption(item);
    }

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    /** A grid with a saved copy of Gold headed Gold Copy. */
    async function createGridWithCopy(id: string, opts: Partial<GridOptions>): Promise<GridApi> {
        const api = createGrid(id, {
            initialState: {
                userColumns: [
                    {
                        colId: 'duplicate_1',
                        type: 'duplicate',
                        created: true,
                        sourceColId: 'gold',
                        parentGroupId: null,
                    },
                ],
            },
            ...opts,
        });
        await waitFor(() => expect(order(api)).toContain('duplicate_1'));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', headerName: 'Gold Copy' }] });
        return api;
    }

    test('Remove Column on a copy and on a calculated column, and Duplicate Column, keep a staged row group pending until Apply', async () => {
        const api = await createGridWithCopy('deferred-keep', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'country', enableRowGroup: true },
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        const staged = () => ({
            order: order(api),
            grouped: ids(api.getRowGroupColumns()),
            applyDisabled: applyButton(api).disabled,
        });

        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(order(api)).not.toContain('duplicate_1'));
        expect(staged()).toEqual({ order: ['country', 'gold', 'silver', 'total'], grouped: [], applyDisabled: false });

        await clickToolPanelItem(api, 'Total', 'Remove Column');
        await waitFor(() => expect(order(api)).not.toContain('total'));
        expect(staged()).toEqual({ order: ['country', 'gold', 'silver'], grouped: [], applyDisabled: false });

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(order(api)).toContain('duplicate_2'));
        expect(staged()).toEqual({
            order: ['country', 'gold', 'duplicate_2', 'silver'],
            grouped: [],
            applyDisabled: false,
        });

        applyButton(api).click();
        await waitFor(() => expect(ids(api.getRowGroupColumns())).toEqual(['country']));
    });

    test('with two deferred Columns Tool Panels, Duplicate Column and Remove Column in one keep what is staged', async () => {
        const api = await createGridWithCopy('deferred-two-panels', {
            sideBar: {
                toolPanels: [deferredPanel('columns'), deferredPanel('columnsTwo')],
                defaultToolPanel: 'columnsTwo',
            },
            columnDefs: [
                { field: 'country', enableRowGroup: true },
                { field: 'gold', enableDuplicate: true },
            ],
        });
        // both panels are now built and listening; the menu actions below are in the open one
        api.openToolPanel('columns');
        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_2']));
        expect({ grouped: ids(api.getRowGroupColumns()), applyDisabled: applyButton(api).disabled }).toEqual({
            grouped: [],
            applyDisabled: false,
        });

        applyButton(api).click();
        await waitFor(() => expect(ids(api.getRowGroupColumns())).toEqual(['country']));
    });

    test('after Duplicate Column or Remove Column, a change made outside the panel that changes nothing still clears what is staged', async () => {
        const api = await createGridWithCopy('deferred-outside-no-op', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country', enableRowGroup: true },
                { field: 'gold', enableDuplicate: true },
            ],
        });
        const stageGrouping = async () => {
            await clickToolPanelItem(api, 'Country', 'Group by Country');
            await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        };
        const applyColumnStateAsItIs = () => api.applyColumnState({ state: api.getColumnState(), applyOrder: true });

        await stageGrouping();
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_2', 'duplicate_1']));
        expect(applyButton(api).disabled).toBe(false);
        applyColumnStateAsItIs();
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));

        await stageGrouping();
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_2']));
        expect(applyButton(api).disabled).toBe(false);
        applyColumnStateAsItIs();
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        applyButton(api).click();
        expect(ids(api.getRowGroupColumns())).toEqual([]);
    });

    test('Remove Column on a copy whose grouping alone is staged leaves nothing to apply', async () => {
        const api = createGrid('deferred-remove-staged-copy', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'gold', enableDuplicate: true, enableRowGroup: true }, { field: 'silver' }],
            initialState: {
                userColumns: [
                    {
                        colId: 'duplicate_1',
                        type: 'duplicate',
                        created: true,
                        sourceColId: 'gold',
                        parentGroupId: null,
                    },
                ],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', headerName: 'Gold Copy' }] });
        await clickToolPanelItem(api, 'Gold Copy', 'Group by Gold Copy');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));

        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'silver']));
        expect({ grouped: ids(api.getRowGroupColumns()), applyDisabled: applyButton(api).disabled }).toEqual({
            grouped: [],
            applyDisabled: true,
        });
    });

    test('Duplicate Column puts the copy after its source in a staged column order, in the panel and on Apply', async () => {
        const api = createGrid('deferred-order', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await clickToolPanelItem(api, 'Country', 'Move Down');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Gold', 'Country', 'Silver']));

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_1', 'silver']));
        expect(toolPanelLabels(api)).toEqual(['Gold', 'Gold', 'Country', 'Silver']);

        applyButton(api).click();
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'country', 'silver']));
    });

    test('Duplicate Column on an aggregated column keeps the copy in staged values, below its source', async () => {
        const api = createGrid('deferred-values', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
                { field: 'silver', enableValue: true, aggFunc: 'sum' },
            ],
        });
        await clickToolPanelItem(api, 'Silver', 'Remove Silver from values');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(ids(api.getValueColumns())).toEqual(['gold', 'duplicate_1', 'silver']));

        applyButton(api).click();
        await waitFor(() => expect(ids(api.getValueColumns())).toEqual(['gold', 'duplicate_1']));
    });

    test('Duplicate Column on a column staged out of values puts the copy where its source was in staged values', async () => {
        const api = createGrid('deferred-values-source-staged-out', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'bronze', enableValue: true, aggFunc: 'sum' },
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
                { field: 'silver', enableValue: true, aggFunc: 'sum' },
            ],
        });
        await clickToolPanelItem(api, 'Gold', 'Remove Gold from values');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(ids(api.getValueColumns())).toEqual(['bronze', 'gold', 'duplicate_1', 'silver']));

        applyButton(api).click();
        await waitFor(() => expect(ids(api.getValueColumns())).toEqual(['bronze', 'duplicate_1', 'silver']));
    });

    test('after Duplicate Column a change made outside the panel still clears what is staged', async () => {
        const api = createGrid('deferred-outside-after', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country', enableRowGroup: true },
                { field: 'gold', enableDuplicate: true },
            ],
        });
        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_1']));
        expect(applyButton(api).disabled).toBe(false);

        api.applyColumnState({ state: [{ colId: 'gold', sort: 'asc' }] });
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        applyButton(api).click();
        expect(ids(api.getRowGroupColumns())).toEqual([]);
    });

    test('listed items are omitted on a column they do not act on', async () => {
        const sentinel = { name: 'Sentinel', action: () => {} };
        const api = createGrid('deferred-listed', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                {
                    field: 'gold',
                    columnMenuItems: ['duplicateColumn', 'removeColumn', 'removeCalculatedColumn', sentinel],
                },
            ],
        });
        await openToolPanelMenu(api, 'Gold');
        await waitFor(() => expect(openMenuEntries()).toEqual(['Sentinel']));
    });
});

describe('duplicate columns - Columns Tool Panel without a menu module', () => {
    const noMenuManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            GridStateModule,
            ColumnsToolPanelModule,
            DuplicateColumnsModule,
            CalculatedColumnsModule,
        ],
    });
    const toolPanelOnlyManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnsToolPanelModule] });

    afterEach(() => {
        noMenuManager.reset();
        toolPanelOnlyManager.reset();
        vi.restoreAllMocks();
    });

    test('a listed duplicateColumn reports DuplicateColumnsModule missing', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [200] });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const sentinel = { name: 'Sentinel', action: () => {} };
        const api = toolPanelOnlyManager.createGrid('ctp-listed-no-module', {
            sideBar,
            rowData,
            columnDefs: [{ field: 'gold', columnMenuItems: ['duplicateColumn', sentinel] }],
        });
        await openToolPanelMenu(api, 'Gold');
        await waitFor(() => expect(openMenuEntries()).toEqual(['Sentinel']));
        await waitFor(() =>
            expect(errorSpy).toHaveBeenCalledWith(
                'AG Grid: error #200',
                expect.stringContaining('menu item `duplicateColumn`'),
                expect.anything()
            )
        );
    });

    test('Duplicate Column and Remove Column come with their modules and the Columns Tool Panel alone', async () => {
        const api = noMenuManager.createGrid('ctp-no-menu-module', {
            sideBar,
            calculatedColumns: true,
            rowData,
            columnDefs: [
                { field: 'gold', enableDuplicate: true, hide: true },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]', hide: true },
            ],
            initialState: {
                userColumns: [
                    {
                        colId: 'duplicate_1',
                        type: 'duplicate',
                        created: true,
                        sourceColId: 'gold',
                        parentGroupId: null,
                    },
                ],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver', 'total']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', headerName: 'Gold Copy' }] });
        const toolPanelEntries = async (label: string): Promise<string[]> => {
            await openToolPanelMenu(api, label);
            const entries = await waitFor(() => {
                const result = openMenuEntries();
                expect(result).toContain('Move Up');
                return result;
            });
            await asyncSetTimeout(0); // the menu listens for an outside press from the next tick
            document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            await waitFor(() => expect(document.querySelector('.ag-menu')).toBeNull());
            return entries;
        };
        expect({
            declared: await toolPanelEntries('Gold'),
            duplicate: await toolPanelEntries('Gold Copy'),
            calculated: await toolPanelEntries('Total'),
        }).toEqual({
            declared: ['Duplicate Column', 'separator', 'Move Up', 'Move Down'],
            duplicate: [
                'Duplicate Column',
                'separator',
                'Edit Column Name',
                'Remove Column',
                'separator',
                'Move Up',
                'Move Down',
            ],
            calculated: ['Remove Column', 'separator', 'Move Up', 'Move Down'],
        });

        await openToolPanelMenu(api, 'Gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_2', 'duplicate_1', 'silver', 'total']));
        await openToolPanelMenu(api, 'Total');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_2', 'duplicate_1', 'silver']));
    });
});

describe('duplicate columns - user column type', () => {
    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test('isCalculated and isDuplicate name each column: copies stay duplicates through restores, pivot, calculated columns turned off and a columnDefs update', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [319] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const columnDefs = (): ColDef[] => [
            { field: 'country' },
            { field: 'gold', enableDuplicate: true },
            { colId: 'total', calculatedExpression: '[gold] * 2', enableDuplicate: true },
            { field: 'silver' },
        ];
        const api = createGrid('dup-user-column-type', {
            calculatedColumns: true,
            columnDefs: columnDefs(),
            initialState: {
                userColumns: [
                    { colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'silver' },
                    { colId: 'duplicate_2', type: 'duplicate', created: true, sourceColId: 'missing' },
                    {
                        colId: 'calculated_1',
                        type: 'calculated',
                        created: true,
                        properties: [{ property: 'calculatedExpression', value: '[silver] + 1' }],
                    },
                ],
            },
        });
        const kind = (col: Column) => ({ calculated: col.isCalculated(), duplicate: col.isDuplicate() });
        const types = () => Object.fromEntries(api.getColumns()!.map((col) => [col.getColId(), kind(col)]));
        await waitFor(() => expect(api.getColumn('calculated_1')).not.toBeNull());
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_3')).not.toBeNull());
        api.showColumnMenu('total');
        await clickMenuOption('Duplicate Calculated Column');
        await waitFor(() => expect(api.getColumn('calculated_2')).not.toBeNull());
        const created = types();

        api.applyColumnState({
            state: [
                { colId: 'country', pivot: true },
                { colId: 'duplicate_3', aggFunc: 'sum' },
                { colId: 'total', aggFunc: 'sum' },
            ],
        });
        api.setGridOption('pivotMode', true);
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(4));
        const inPivotMode = types();
        const pivotResults = Object.fromEntries(
            api.getPivotResultColumns()!.map((col) => [col.getColDef().pivotValueColumn!.getColId(), kind(col)])
        );
        api.setGridOption('pivotMode', false);

        api.setGridOption('calculatedColumns', false);
        const calculatedOff = types();

        api.setGridOption('columnDefs', columnDefs());
        const afterColumnDefs = types();

        const none = { calculated: false, duplicate: false };
        const calculated = { calculated: true, duplicate: false };
        const copy = { calculated: false, duplicate: true };
        const copies = { duplicate_1: copy, duplicate_2: copy, duplicate_3: copy };
        const kinds = {
            country: none,
            gold: none,
            total: calculated,
            silver: none,
            calculated_1: calculated,
            calculated_2: calculated,
            ...copies,
        };
        expect({
            created,
            inPivotMode,
            pivotResults,
            calculatedOff,
            afterColumnDefs,
            warnings: warnSpy.mock.calls.map((args) => args[0]),
        }).toEqual({
            created: kinds,
            inPivotMode: kinds,
            pivotResults: { duplicate_3: none, total: none },
            calculatedOff: { country: none, gold: none, total: none, silver: none, ...copies },
            afterColumnDefs: { country: none, gold: none, total: none, silver: none, ...copies },
            warnings: ['AG Grid: warning #319'],
        });
    });
});

describe('duplicate columns - row models', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        gridsManager.reset();
        enableDevValidations({ throwOn: [] });
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        warnSpy.mockRestore();
        gridsManager.reset();
    });

    const ssrmOptions = (): Partial<GridOptions> => ({
        rowModelType: 'serverSide',
        serverSideDatasource: { getRows: (params) => params.success({ rowData, rowCount: rowData.length }) },
    });

    const rowModelWarnings = (): string[] =>
        warnSpy.mock.calls
            .filter((args: unknown[]) => String(args[0]).includes('warning #309'))
            .map((args: unknown[]) => String(args[1]));

    test('enableDuplicate warns and changes no menu', async () => {
        const api = gridsManager.createGrid('dup-ssrm-menus', {
            ...ssrmOptions(),
            sideBar,
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
                { field: 'country', enableDuplicate: true, mainMenuItems: ['duplicateColumn', 'pinSubMenu'] },
            ],
        });

        expect(rowModelWarnings()).toEqual([
            expect.stringContaining('`enableDuplicate` is not supported with the `serverSide` row model'),
        ]);
        expect(await columnMenuEntries(api, 'gold', 'Pin Column')).toEqual(
            await columnMenuEntries(api, 'silver', 'Pin Column')
        );
        expect(await columnMenuEntries(api, 'country', 'Pin Column')).toEqual(['Pin Column']);

        await openToolPanelMenu(api, 'Gold');
        await waitFor(() =>
            expect(openMenuEntries()).toEqual(['Scroll Gold into View', 'separator', 'Move Up', 'Move Down'])
        );
    });

    test.each<[string, Partial<GridOptions>]>([
        [
            'Infinite',
            {
                rowModelType: 'infinite',
                datasource: { getRows: (params) => params.successCallback(rowData, rowData.length) },
            },
        ],
        [
            'Viewport',
            {
                rowModelType: 'viewport',
                viewportDatasource: { init: (params) => params.setRowCount(0), setViewportRange: () => {} },
            },
        ],
    ])('the %s Row Model offers Duplicate Column with no warning', async (_name, options) => {
        const api = gridsManager.createGrid('dup-other-row-model', {
            ...options,
            processDuplicateColDef: (params) => params.colDef,
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await columnMenuEntries(api, 'gold', 'Duplicate Column');
        expect(rowModelWarnings()).toEqual([]);
    });

    test('processDuplicateColDef warns', () => {
        gridsManager.createGrid('dup-ssrm-process', {
            ...ssrmOptions(),
            processDuplicateColDef: (params) => params.colDef,
            columnDefs: [{ field: 'gold' }],
        });
        expect(rowModelWarnings()).toEqual([
            expect.stringContaining('`processDuplicateColDef` is not supported with the `serverSide` row model'),
        ]);
    });

    test('a copy in the restored state builds no column', async () => {
        const api = gridsManager.createGrid('dup-ssrm-state', {
            ...ssrmOptions(),
            columnDefs: [{ field: 'gold' }, { field: 'silver' }],
            initialState: {
                userColumns: [{ colId: 'goldCopy', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
        });
        await asyncSetTimeout(0);
        expect(order(api)).toEqual(['gold', 'silver']);

        api.setState({
            userColumns: [{ colId: 'silverCopy', type: 'duplicate', created: true, sourceColId: 'silver' }],
        });
        await asyncSetTimeout(0);
        expect(order(api)).toEqual(['gold', 'silver']);
    });
});
