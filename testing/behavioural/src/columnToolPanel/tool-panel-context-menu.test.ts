import { findByText, fireEvent, queryByText, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type {
    ColDef,
    ColGroupDef,
    ColumnEventType,
    GetColumnMenuItemsParams,
    GridApi,
    GridOptions,
} from 'ag-grid-community';
import { ScrollApiModule, getGridElement } from 'ag-grid-community';
import {
    CalculatedColumnsModule,
    ColumnHeaderEditModule,
    ColumnMenuModule,
    ColumnsToolPanelModule,
    FormulaModule,
    PivotModule,
    RowGroupingModule,
} from 'ag-grid-enterprise';

import {
    clickDialogButton,
    closeDialog,
    getCalculatedColumnDialog,
    setExpression,
    setTitle,
} from '../formulas/calculatedColumnDialog';
import { getColumnEntry, openToolPanelContextMenu as openContextMenu } from './toolPanelContextMenuHarness';

describe('ToolPanelContextMenu', () => {
    const gridMgr = new TestGridsManager({
        modules: [
            ColumnsToolPanelModule,
            ColumnMenuModule,
            RowGroupingModule,
            PivotModule,
            CalculatedColumnsModule,
            FormulaModule,
            ColumnHeaderEditModule,
            ScrollApiModule,
        ],
    });

    const rowDataFactory = () => [
        { athlete: 'Michael Phelps', age: 23, country: 'United States', year: 2008 },
        { athlete: 'Michael Phelps', age: 19, country: 'United States', year: 2004 },
        { athlete: 'Michael Phelps', age: 27, country: 'United States', year: 2012 },
    ];

    const columnDefs: ColDef[] = [
        { field: 'athlete', minWidth: 200 },
        { field: 'age' },
        { field: 'country', minWidth: 180 },
        { field: 'year' },
    ];
    let rowData: any[];

    beforeEach(() => {
        rowData = rowDataFactory();
    });

    afterEach(() => {
        // Ends the process-wide keyboard mode a key press left on, in which every drop-zone refresh scans the grid.
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        gridMgr.reset();
        vi.resetAllMocks();
        vi.clearAllMocks();
    });

    async function clickMenuItem(gridDiv: HTMLElement, label: string): Promise<void> {
        const menuItem = await findByText(gridDiv, label);
        await userEvent.click(menuItem);
    }

    describe('non-deferred mode', () => {
        let gridApi: GridApi;
        let gridDiv: HTMLElement;
        let toolPanel: any;

        beforeEach(async () => {
            gridApi = await gridMgr.createGridAndWait('myGrid', {
                columnDefs,
                rowData,
                defaultColDef: {
                    flex: 1,
                    minWidth: 100,
                    enableValue: true,
                    enableRowGroup: true,
                },
                sideBar: {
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
                },
            });

            gridDiv = getGridElement(gridApi)! as HTMLElement;
            toolPanel = gridApi.getToolPanelInstance('columns') as any;
        });

        const getGroupedRowIds = () => gridApi.getRowGroupColumns().map((col) => col.getId());
        const getToolPanelRowGroupLabels = () =>
            Array.from(toolPanel.rowGroupDropZonePanel.getGui().querySelectorAll('.ag-column-drop-cell-text')).map(
                (element: HTMLElement) => element.textContent?.trim()
            );

        test('user can add a row group by clicking the tool panel context menu item', async () => {
            expect(getGroupedRowIds()).toStrictEqual([]);

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Group by Athlete');

            await waitFor(() => expect(getGroupedRowIds()).toStrictEqual(['athlete']));
        });

        test("stock actions invoked from the tool panel emit column events with source 'toolPanelUi'", async () => {
            const rowGroupSources: ColumnEventType[] = [];
            gridApi.addEventListener('columnRowGroupChanged', (e) => rowGroupSources.push(e.source));

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Group by Athlete');

            await waitFor(() => expect(getGroupedRowIds()).toStrictEqual(['athlete']));
            expect(rowGroupSources).toContain<ColumnEventType>('toolPanelUi');
            expect(rowGroupSources).not.toContain<ColumnEventType>('columnMenu');
        });

        test('user can remove a row group by clicking the tool panel context menu item', async () => {
            gridApi.addRowGroupColumns(['athlete', 'age']);
            expect(getGroupedRowIds()).toStrictEqual(['athlete', 'age']);

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Un-Group by Athlete');

            await waitFor(() => expect(getGroupedRowIds()).toStrictEqual(['age']));
        });

        test('group and ungroup context menu actions update the tool panel row group pills', async () => {
            expect(getToolPanelRowGroupLabels()).toStrictEqual([]);

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Group by Athlete');

            await waitFor(() => expect(getToolPanelRowGroupLabels()).toStrictEqual(['Athlete']));
            expect(getGroupedRowIds()).toStrictEqual(['athlete']);

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Un-Group by Athlete');

            await waitFor(() => expect(getToolPanelRowGroupLabels()).toStrictEqual([]));
            expect(getGroupedRowIds()).toStrictEqual([]);
        });

        test('add-to-values context menu action adds the column as an aggregation', async () => {
            expect(gridApi.getValueColumns().map((c) => c.getColId())).toStrictEqual([]);

            await openContextMenu(toolPanel, gridDiv, 'Age');
            await clickMenuItem(gridDiv, 'Add Age to values');

            await waitFor(() => expect(gridApi.getValueColumns().map((c) => c.getColId())).toStrictEqual(['age']));
        });

        // happy-dom, like WebKit, does not turn these keys into a contextmenu event, so the grid must handle them.
        test.each([
            ['Shift+F10', { key: 'F10', shiftKey: true }],
            ['the context menu key', { key: 'ContextMenu' }],
        ])('%s opens the menu and Escape restores focus', async (_name, keyInit) => {
            const entry = await getColumnEntry(toolPanel, gridDiv, 'Athlete');
            entry.focus();

            expect(fireEvent.keyDown(entry, keyInit)).toBe(false);
            await findByText(gridDiv, 'Group by Athlete');

            await userEvent.keyboard('{Escape}');
            expect(queryByText(gridDiv, 'Group by Athlete')).toBeNull();
            expect(document.activeElement).toBe(entry);
        });
    });

    describe('deferred mode', () => {
        function getDeferredActionButton(toolPanel: any, action: 'Apply' | 'Cancel'): HTMLButtonElement {
            const button = Array.from(toolPanel.getGui().querySelectorAll('.ag-column-panel-buttons-button')).find(
                (candidate: HTMLButtonElement) => candidate.textContent?.trim() === action
            ) as HTMLButtonElement;
            expect(button).toBeTruthy();
            return button!;
        }

        function getToolPanelRowGroupLabels(toolPanel: any): Array<string | undefined> {
            return Array.from(
                toolPanel.rowGroupDropZonePanel.getGui().querySelectorAll('.ag-column-drop-cell-text')
            ).map((element: HTMLElement) => element.textContent?.trim());
        }

        function getToolPanelDropZoneText(panel: any): string {
            return panel.getGui().textContent ?? '';
        }

        async function createDeferredGrid(
            cols: ColDef[],
            defaultColDef: ColDef,
            extra: Partial<{ pivotMode: boolean }> = {}
        ): Promise<{ gridApi: GridApi; gridDiv: HTMLElement; toolPanel: any }> {
            const gridApi = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: cols,
                rowData,
                defaultColDef: { flex: 1, minWidth: 100, ...defaultColDef },
                ...extra,
                sideBar: {
                    toolPanels: [
                        {
                            id: 'columns',
                            labelDefault: 'Columns',
                            labelKey: 'columns',
                            iconKey: 'columns',
                            toolPanel: 'agColumnsToolPanel',
                            toolPanelParams: { buttons: ['apply', 'cancel'] as const },
                        },
                    ],
                    defaultToolPanel: 'columns',
                },
            });
            return {
                gridApi,
                gridDiv: getGridElement(gridApi)! as HTMLElement,
                toolPanel: gridApi.getToolPanelInstance('columns') as any,
            };
        }

        test('row group context menu action in deferred mode applies only after clicking Apply', async () => {
            const { gridApi, gridDiv, toolPanel } = await createDeferredGrid(columnDefs, { enableRowGroup: true });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Group by Athlete');

            // Deferred mode schedules no apply of its own — the Apply button is the only path — so the
            // pill landing is the full extent of the change until it is clicked.
            await waitFor(() => expect(getToolPanelRowGroupLabels(toolPanel)).toStrictEqual(['Athlete']));
            expect(gridApi.getRowGroupColumns()).toEqual([]);

            getDeferredActionButton(toolPanel, 'Apply').click();

            await waitFor(() => expect(gridApi.getRowGroupColumns().map((col) => col.getColId())).toEqual(['athlete']));
        });

        test('row group context menu actions in deferred mode update the tool panel pills immediately', async () => {
            const { gridApi, gridDiv, toolPanel } = await createDeferredGrid(columnDefs, { enableRowGroup: true });

            expect(getToolPanelRowGroupLabels(toolPanel)).toStrictEqual([]);

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Group by Athlete');

            await waitFor(() => expect(getToolPanelRowGroupLabels(toolPanel)).toStrictEqual(['Athlete']));
            expect(gridApi.getRowGroupColumns()).toEqual([]);

            getDeferredActionButton(toolPanel, 'Cancel').click();

            await waitFor(() => expect(getToolPanelRowGroupLabels(toolPanel)).toStrictEqual([]));
            expect(gridApi.getRowGroupColumns()).toEqual([]);
        });

        test('value context menu action in deferred mode is discarded by Cancel', async () => {
            const { gridApi, gridDiv, toolPanel } = await createDeferredGrid(columnDefs, { enableValue: true });

            await openContextMenu(toolPanel, gridDiv, 'Age');
            await clickMenuItem(gridDiv, 'Add Age to values');

            await waitFor(() => expect(getToolPanelDropZoneText(toolPanel.valuesDropZonePanel)).toContain('Age'));
            expect(gridApi.getValueColumns()).toEqual([]);

            getDeferredActionButton(toolPanel, 'Cancel').click();

            await waitFor(() => expect(getToolPanelDropZoneText(toolPanel.valuesDropZonePanel)).not.toContain('Age'));
            expect(gridApi.getValueColumns()).toEqual([]);
        });

        test('value context menu actions in deferred mode update the tool panel pills immediately', async () => {
            const { gridApi, gridDiv, toolPanel } = await createDeferredGrid(columnDefs, { enableValue: true });

            expect(getToolPanelDropZoneText(toolPanel.valuesDropZonePanel)).not.toContain('Age');

            await openContextMenu(toolPanel, gridDiv, 'Age');
            await clickMenuItem(gridDiv, 'Add Age to values');

            await waitFor(() => expect(getToolPanelDropZoneText(toolPanel.valuesDropZonePanel)).toContain('Age'));
            expect(gridApi.getValueColumns()).toEqual([]);

            getDeferredActionButton(toolPanel, 'Cancel').click();

            await waitFor(() => expect(getToolPanelDropZoneText(toolPanel.valuesDropZonePanel)).not.toContain('Age'));
            expect(gridApi.getValueColumns()).toEqual([]);
        });

        test('pivot context menu action in deferred pivot mode applies only after clicking Apply', async () => {
            const { gridApi, gridDiv, toolPanel } = await createDeferredGrid(
                [
                    { field: 'athlete', enableRowGroup: true, enablePivot: true, rowGroup: true },
                    { field: 'country', enableRowGroup: true, enablePivot: true },
                    { field: 'year', enableRowGroup: true, enablePivot: true, pivot: true },
                    { field: 'age', enableValue: true, aggFunc: 'sum' },
                ],
                {},
                { pivotMode: true }
            );

            expect(gridApi.getPivotColumns().map((col) => col.getColId())).toEqual(['year']);

            await openContextMenu(toolPanel, gridDiv, 'Country');
            await clickMenuItem(gridDiv, 'Add Country to labels');

            await waitFor(() => expect(getToolPanelDropZoneText(toolPanel.pivotDropZonePanel)).toContain('Country'));
            expect(gridApi.getPivotColumns().map((col) => col.getColId())).toEqual(['year']);

            getDeferredActionButton(toolPanel, 'Apply').click();

            await waitFor(() =>
                expect(gridApi.getPivotColumns().map((col) => col.getColId())).toEqual(['year', 'country'])
            );
        });

        test('pivot context menu actions in deferred pivot mode update the tool panel pills immediately', async () => {
            const { gridApi, gridDiv, toolPanel } = await createDeferredGrid(
                [
                    { field: 'athlete', enableRowGroup: true, enablePivot: true, rowGroup: true },
                    { field: 'country', enableRowGroup: true, enablePivot: true },
                    { field: 'year', enableRowGroup: true, enablePivot: true, pivot: true },
                    { field: 'age', enableValue: true, aggFunc: 'sum' },
                ],
                {},
                { pivotMode: true }
            );

            expect(getToolPanelDropZoneText(toolPanel.pivotDropZonePanel)).not.toContain('Country');

            await openContextMenu(toolPanel, gridDiv, 'Country');
            await clickMenuItem(gridDiv, 'Add Country to labels');

            await waitFor(() => expect(getToolPanelDropZoneText(toolPanel.pivotDropZonePanel)).toContain('Country'));
            expect(gridApi.getPivotColumns().map((col) => col.getColId())).toEqual(['year']);

            getDeferredActionButton(toolPanel, 'Cancel').click();

            await waitFor(() =>
                expect(getToolPanelDropZoneText(toolPanel.pivotDropZonePanel)).not.toContain('Country')
            );
            expect(gridApi.getPivotColumns().map((col) => col.getColId())).toEqual(['year']);
        });
    });

    describe('customisation via columnMenuItems / getColumnMenuItems', () => {
        async function createGrid(
            cols: (ColDef | ColGroupDef)[],
            gridOptions: Partial<GridOptions>
        ): Promise<{ gridApi: GridApi; gridDiv: HTMLElement; toolPanel: any }> {
            const gridApi = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: cols,
                rowData,
                defaultColDef: { flex: 1, minWidth: 100, enableValue: true, enableRowGroup: true },
                sideBar: {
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
                },
                ...gridOptions,
            });
            return {
                gridApi,
                gridDiv: getGridElement(gridApi)! as HTMLElement,
                toolPanel: gridApi.getToolPanelInstance('columns') as any,
            };
        }

        test('col-level columnMenuItems adds a custom item to the tool panel menu and runs its action', async () => {
            const action = vi.fn();
            const { gridDiv, toolPanel } = await createGrid(
                [
                    { field: 'athlete', minWidth: 200, columnMenuItems: [{ name: 'Highlight column', action }] },
                    { field: 'age' },
                ],
                {}
            );

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Highlight column');

            expect(action).toHaveBeenCalled();
        });

        test('custom item actions receive the column the menu was opened for', async () => {
            const action = vi.fn();
            const { gridApi, gridDiv, toolPanel } = await createGrid(columnDefs, {
                getColumnMenuItems: () => [{ name: 'Highlight column', action }],
            });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'Highlight column');

            expect(action).toHaveBeenCalledWith(
                expect.objectContaining({ column: gridApi.getColumn('athlete'), columnGroup: null })
            );
        });

        test('custom item actions receive the column group the menu was opened for', async () => {
            const action = vi.fn();
            const getColumnMenuItems = vi.fn((_params: GetColumnMenuItemsParams) => [
                { name: 'Highlight group', action },
            ]);
            const { gridDiv, toolPanel } = await createGrid(
                [
                    { headerName: 'Athlete Details', groupId: 'details', children: [{ field: 'athlete' }] },
                    { field: 'age' },
                ],
                { getColumnMenuItems }
            );

            await openContextMenu(toolPanel, gridDiv, 'Athlete Details');
            await clickMenuItem(gridDiv, 'Highlight group');

            const { columnGroup } = getColumnMenuItems.mock.calls[0][0];
            expect(columnGroup?.getGroupId()).toBe('details');
            expect(action).toHaveBeenCalledWith(expect.objectContaining({ column: null, columnGroup }));
        });

        test('Shift+F10 opens the menu for a column group', async () => {
            const { gridDiv, toolPanel } = await createGrid(
                [{ headerName: 'Athlete Details', groupId: 'details', children: [{ field: 'athlete' }] }],
                { getColumnMenuItems: () => [{ name: 'Highlight group' }] }
            );

            const entry = await getColumnEntry(toolPanel, gridDiv, 'Athlete Details');
            entry.focus();
            fireEvent.keyDown(entry, { key: 'F10', shiftKey: true });

            await findByText(gridDiv, 'Highlight group');
        });

        test('custom sub menu item actions receive the column the menu was opened for', async () => {
            const action = vi.fn();
            const { gridApi, gridDiv, toolPanel } = await createGrid(columnDefs, {
                getColumnMenuItems: () => [{ name: 'More', subMenu: [{ name: 'Highlight column', action }] }],
            });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'More');
            await clickMenuItem(gridDiv, 'Highlight column');

            expect(action).toHaveBeenCalledWith(expect.objectContaining({ column: gridApi.getColumn('athlete') }));
        });

        test('postProcessPopup receives the column for sub menus', async () => {
            const postProcessPopup = vi.fn();
            const { gridApi, gridDiv, toolPanel } = await createGrid(columnDefs, {
                getColumnMenuItems: () => [{ name: 'More', subMenu: [{ name: 'Highlight column', action: vi.fn() }] }],
                postProcessPopup,
            });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await clickMenuItem(gridDiv, 'More');

            await waitFor(() =>
                expect(postProcessPopup).toHaveBeenCalledWith(
                    expect.objectContaining({ type: 'subMenu', column: gridApi.getColumn('athlete') })
                )
            );
        });

        test('getColumnMenuItems fires with source "columnsToolPanel" and the built-in default items', async () => {
            const getColumnMenuItems = vi.fn((params: GetColumnMenuItemsParams) => [
                ...params.defaultItems,
                { name: 'Custom' },
            ]);
            const { gridDiv, toolPanel } = await createGrid(columnDefs, { getColumnMenuItems });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            // built-in item is still present, and the custom item is appended
            await findByText(gridDiv, 'Group by Athlete');
            await findByText(gridDiv, 'Custom');

            expect(getColumnMenuItems).toHaveBeenCalledWith(expect.objectContaining({ source: 'columnsToolPanel' }));
            const { defaultItems } = getColumnMenuItems.mock.calls[0][0];
            expect(defaultItems).toContain('rowGroup');
            expect(defaultItems.every((item) => typeof item === 'string')).toBe(true);
        });

        test('col-level columnMenuItems takes precedence over grid getColumnMenuItems', async () => {
            const getColumnMenuItems = vi.fn(() => [{ name: 'FromGrid' }]);
            const { gridDiv, toolPanel } = await createGrid(
                [{ field: 'athlete', minWidth: 200, columnMenuItems: [{ name: 'FromColumn' }] }, { field: 'age' }],
                { getColumnMenuItems }
            );

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            await findByText(gridDiv, 'FromColumn');
            expect(queryByText(gridDiv, 'FromGrid')).toBeNull();
            expect(getColumnMenuItems).not.toHaveBeenCalled();
        });

        test("returning 'pinSubMenu' renders the pin item in the tool panel menu", async () => {
            const { gridDiv, toolPanel } = await createGrid(
                [
                    {
                        field: 'athlete',
                        minWidth: 200,
                        columnMenuItems: (params) => [...params.defaultItems, 'pinSubMenu'],
                    },
                    { field: 'age' },
                ],
                {}
            );

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            await findByText(gridDiv, 'Pin Column');
        });

        test('under functionsReadOnly a callback receives navigation and movement defaults', async () => {
            const getColumnMenuItems = vi.fn((params: GetColumnMenuItemsParams) => [
                ...params.defaultItems,
                { name: 'Read-only custom' },
            ]);
            const { gridDiv, toolPanel } = await createGrid(columnDefs, {
                functionsReadOnly: true,
                getColumnMenuItems,
            });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            await findByText(gridDiv, 'Read-only custom');
            expect(queryByText(gridDiv, 'Group by Athlete')).toBeNull();
            expect(getColumnMenuItems.mock.calls[0][0].defaultItems).toEqual([
                'scrollIntoView',
                'separator',
                'moveUp',
                'moveDown',
            ]);
        });

        test('under functionsReadOnly with no callback the menu still offers scroll into view', async () => {
            const { gridDiv, toolPanel } = await createGrid(columnDefs, { functionsReadOnly: true });

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            // Navigation stays available; grouping and aggregation functions are read-only.
            const scrollItem = await findByText(gridDiv, 'Scroll Athlete into View');
            expect(scrollItem.closest('.ag-menu-option')!.classList.contains('ag-menu-option-disabled')).toBe(false);
            expect(queryByText(gridDiv, 'Group by Athlete')).toBeNull();
            expect(queryByText(gridDiv, 'Add Athlete to values')).toBeNull();

            // The item is actionable — clicking it runs the scroll handler without error.
            await clickMenuItem(gridDiv, 'Scroll Athlete into View');
        });

        test('under functionsReadOnly a pinned column still offers movement', async () => {
            const { gridDiv, toolPanel } = await createGrid(
                [{ field: 'athlete', minWidth: 200, pinned: 'left' }, { field: 'age' }],
                { functionsReadOnly: true }
            );

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            // Pinning removes scroll-into-view; read-only functions remove grouping actions.
            expect(await findByText(gridDiv, 'Move Up')).toBeTruthy();
            expect(await findByText(gridDiv, 'Move Down')).toBeTruthy();
            expect(queryByText(gridDiv, 'Scroll Athlete into View')).toBeNull();
            expect(queryByText(gridDiv, 'Group by Athlete')).toBeNull();
        });

        test('a separator stranded by empty default items is collapsed (matches the column menu)', async () => {
            const getColumnMenuItems = vi.fn((params: GetColumnMenuItemsParams) => [
                ...params.defaultItems,
                'separator' as const,
                { name: 'Lonely Item' },
            ]);
            // Disable movement and functions on a pinned column to leave no default items.
            const { gridDiv, toolPanel } = await createGrid(
                [{ field: 'athlete', minWidth: 200, pinned: 'left' }, { field: 'age' }],
                {
                    functionsReadOnly: true,
                    suppressMovableColumns: true,
                    getColumnMenuItems,
                }
            );

            await openContextMenu(toolPanel, gridDiv, 'Athlete');

            await findByText(gridDiv, 'Lonely Item');
            expect(gridDiv.querySelectorAll('.ag-menu-separator')).toHaveLength(0);
        });

        test('suppresses the native context menu when a configured menu resolves to empty', async () => {
            const { gridDiv, toolPanel } = await createGrid(
                [{ field: 'athlete', minWidth: 200, columnMenuItems: [] }, { field: 'age' }],
                {}
            );

            const entry = await getColumnEntry(toolPanel, gridDiv, 'Athlete');
            const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
            entry.dispatchEvent(event);

            // AG Grid handled the gesture (columnMenuItems is configured) so the browser menu is suppressed,
            // even though the resolved menu is empty and nothing opens.
            expect(event.defaultPrevented).toBe(true);
            expect(queryByText(gridDiv, 'Group by Athlete')).toBeNull();
        });

        test('a grid-level getColumnMenuItems resolving to empty does not suppress the native menu', async () => {
            const getColumnMenuItems = vi.fn(() => []);
            const { gridDiv, toolPanel } = await createGrid(columnDefs, { getColumnMenuItems });

            const entry = await getColumnEntry(toolPanel, gridDiv, 'Athlete');
            const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
            entry.dispatchEvent(event);

            // Unlike a per-column columnMenuItems, a grid-level callback that returns nothing for this column
            // does not claim the gesture, so the browser's native menu is left to show.
            expect(event.defaultPrevented).toBe(false);
            expect(queryByText(gridDiv, 'Group by Athlete')).toBeNull();
        });

        test('under functionsReadOnly an explicitly-returned state-changing token is shown disabled', async () => {
            const getColumnMenuItems = vi.fn((_params: GetColumnMenuItemsParams) => ['value' as const]);
            const { gridApi, gridDiv, toolPanel } = await createGrid(columnDefs, {
                functionsReadOnly: true,
                getColumnMenuItems,
            });

            await openContextMenu(toolPanel, gridDiv, 'Age');

            const option = await findByText(gridDiv, 'Add Age to values');
            expect(option.closest('.ag-menu-option')!.classList.contains('ag-menu-option-disabled')).toBe(true);

            // The disabled item must not mutate value state when clicked.
            await userEvent.click(option);
            // eslint-disable-next-line no-restricted-syntax -- negative assertion: needs a real settling window to observe a mutation a disabled item must never make
            await asyncSetTimeout(1);
            expect(gridApi.getValueColumns().map((col) => col.getColId())).not.toContain('age');
        });
    });

    describe('calculated columns', () => {
        async function createGrid(
            cols: ColDef[],
            extraOptions?: Partial<GridOptions>
        ): Promise<{ gridApi: GridApi; gridDiv: HTMLElement; toolPanel: any }> {
            const gridApi = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: cols,
                rowData,
                calculatedColumns: true,
                defaultColDef: { flex: 1, minWidth: 100, enableRowGroup: true, headerNameEditable: true },
                ...extraOptions,
                sideBar: {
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
                },
            });
            return {
                gridApi,
                gridDiv: getGridElement(gridApi)! as HTMLElement,
                toolPanel: gridApi.getToolPanelInstance('columns') as any,
            };
        }

        const calculatedCols: ColDef[] = [
            { field: 'athlete', minWidth: 200 },
            { colId: 'ageDoubled', headerName: 'Age Doubled', calculatedExpression: '[age] * 2' },
        ];

        test('tool panel context menu omits Edit Column Name on a calculated column but keeps it elsewhere', async () => {
            const { gridDiv, toolPanel } = await createGrid([
                { field: 'athlete', minWidth: 200 },
                { colId: 'ageDoubled', headerName: 'Age Doubled', calculatedExpression: '[age] * 2' },
            ]);

            // Calculated column: the menu still opens (Group by is offered) but the inline rename is gone.
            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await findByText(gridDiv, 'Group by Age Doubled');
            expect(queryByText(gridDiv, 'Edit Column Name')).toBeNull();

            // Non-calculated column with the same headerNameEditable keeps the inline rename item.
            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await findByText(gridDiv, 'Edit Column Name');
        });

        test('the tool panel context menu offers Edit Calculated Column above Remove Column on a calculated column only', async () => {
            const { gridDiv, toolPanel } = await createGrid(calculatedCols);

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await findByText(gridDiv, 'Group by Age Doubled');
            const edit = await findByText(gridDiv, 'Edit Calculated Column');
            const remove = await findByText(gridDiv, 'Remove Column');
            expect(edit.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            expect(queryByText(gridDiv, 'Create Calculated Column')).toBeNull();

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            await findByText(gridDiv, 'Group by Athlete');
            expect(queryByText(gridDiv, 'Edit Calculated Column')).toBeNull();
            expect(queryByText(gridDiv, 'Remove Column')).toBeNull();
        });

        test('Edit Column Name follows the grouping items and precedes Move Up on a column that is neither a copy nor calculated', async () => {
            const { gridDiv, toolPanel } = await createGrid([
                { field: 'athlete', minWidth: 200, headerNameEditable: true },
                { field: 'age' },
            ]);

            await openContextMenu(toolPanel, gridDiv, 'Athlete');
            const groupBy = await findByText(gridDiv, 'Group by Athlete');
            const edit = await findByText(gridDiv, 'Edit Column Name');
            const moveUp = await findByText(gridDiv, 'Move Up');
            expect(groupBy.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            expect(edit.compareDocumentPosition(moveUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        test('getColumnMenuItems can remove Edit Calculated Column from the tool panel menu', async () => {
            const { gridDiv, toolPanel } = await createGrid(calculatedCols, {
                getColumnMenuItems: ({ defaultItems }) =>
                    defaultItems.filter((item) => item !== 'editCalculatedColumn'),
            });

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await findByText(gridDiv, 'Remove Column');
            expect(queryByText(gridDiv, 'Edit Calculated Column')).toBeNull();
        });

        test('a read-only calculated column offers View Calculated Column in the tool panel menu', async () => {
            const { gridDiv, toolPanel } = await createGrid([
                { field: 'athlete', minWidth: 200 },
                {
                    colId: 'ageDoubled',
                    headerName: 'Age Doubled',
                    calculatedExpression: '[age] * 2',
                    calculatedColumnReadOnly: true,
                },
            ]);

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await findByText(gridDiv, 'View Calculated Column');
            expect(queryByText(gridDiv, 'Edit Calculated Column')).toBeNull();
        });

        test('Remove Column removes the column from the grid and the tool panel', async () => {
            const { gridApi, gridDiv, toolPanel } = await createGrid(calculatedCols);

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await clickMenuItem(gridDiv, 'Remove Column');

            expect(gridApi.getColumn('ageDoubled')).toBeNull();
            expect(
                toolPanel.primaryColsPanel.primaryColsListPanel
                    .getDisplayedColsList()
                    .map((item: any) => item.displayName)
            ).not.toContain('Age Doubled');
        });

        test('Edit Calculated Column opens the calculated column dialog for that column', async () => {
            const { gridDiv, toolPanel } = await createGrid(calculatedCols);

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await clickMenuItem(gridDiv, 'Edit Calculated Column');

            const dialog = document.querySelector('.ag-calculated-column-form');
            expect(dialog).not.toBeNull();
            expect(dialog!.querySelector<HTMLInputElement>('input')!.value).toBe('Age Doubled');
            expect(dialog!.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('[age] * 2');
        });

        test('Edit Calculated Column focuses the first input of the dialog it opens', async () => {
            const { gridDiv, toolPanel } = await createGrid(calculatedCols);

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await clickMenuItem(gridDiv, 'Edit Calculated Column');
            await asyncSetTimeout(0);

            const dialog = document.querySelector<HTMLElement>('.ag-calculated-column-form')!;
            expect(document.activeElement).toBe(dialog.querySelector('input'));
        });

        test('closing the calculated column dialog returns focus to its Columns Tool Panel row', async () => {
            const { gridDiv, toolPanel } = await createGrid(calculatedCols);

            await openContextMenu(toolPanel, gridDiv, 'Age Doubled');
            await clickMenuItem(gridDiv, 'Edit Calculated Column');
            const dialog = document.querySelector<HTMLElement>('.ag-calculated-column-form')!;
            const entry = await getColumnEntry(toolPanel, gridDiv, 'Age Doubled');
            dialog.querySelector<HTMLElement>('input')!.focus();
            expect(entry.contains(document.activeElement)).toBe(false);

            // a click on the close button focuses it first
            document.querySelector<HTMLElement>('.ag-dialog .ag-panel-title-bar-button')!.focus();
            closeDialog();

            await waitFor(() => expect(entry.contains(document.activeElement)).toBe(true));
        });

        test('a calculated column added with the dialog returns focus to its Columns Tool Panel row when Escape closes its edit dialog', async () => {
            const { gridApi, gridDiv, toolPanel } = await createGrid([
                { field: 'athlete', minWidth: 200 },
                { field: 'age' },
            ]);
            gridApi.openAddCalculatedColumnDialog(gridApi.getColumn('age')!);
            await waitFor(() => getCalculatedColumnDialog());
            setTitle('Doubled');
            setExpression('[age] * 2');
            clickDialogButton('Apply');
            closeDialog();

            await openContextMenu(toolPanel, gridDiv, 'Doubled');
            await clickMenuItem(gridDiv, 'Edit Calculated Column');
            const dialog = await waitFor(() => getCalculatedColumnDialog());
            const entry = await getColumnEntry(toolPanel, gridDiv, 'Doubled');
            expect(document.activeElement).toBe(dialog.querySelector('input'));

            fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

            await waitFor(() => expect(entry.contains(document.activeElement)).toBe(true));
        });

        test('renaming the calculated column in its edit dialog still returns focus to the rebuilt Columns Tool Panel row on close', async () => {
            const { gridApi, gridDiv, toolPanel } = await createGrid([
                { field: 'athlete', minWidth: 200 },
                { field: 'age' },
            ]);
            gridApi.openAddCalculatedColumnDialog(gridApi.getColumn('age')!);
            await waitFor(() => getCalculatedColumnDialog());
            setTitle('Doubled');
            setExpression('[age] * 2');
            clickDialogButton('Apply');
            closeDialog();

            await openContextMenu(toolPanel, gridDiv, 'Doubled');
            await clickMenuItem(gridDiv, 'Edit Calculated Column');
            await waitFor(() => getCalculatedColumnDialog());
            const oldEntry = await getColumnEntry(toolPanel, gridDiv, 'Doubled');
            setTitle('Tripled');
            await waitFor(() => expect(oldEntry.isConnected).toBe(false));

            closeDialog();

            await waitFor(async () => {
                const entry = await getColumnEntry(toolPanel, gridDiv, 'Tripled');
                expect(entry.contains(document.activeElement)).toBe(true);
            });
        });
    });
    describe('one menu per item', () => {
        const groupedDefs: (ColDef | ColGroupDef)[] = [
            { headerName: 'Group A', children: [{ field: 'athlete' }, { field: 'age' }] },
            { field: 'year' },
        ];

        async function createGrid() {
            const gridApi = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: groupedDefs,
                rowData,
                defaultColDef: { enableRowGroup: true },
                sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
                getColumnMenuItems: (params) => [
                    ...params.defaultItems,
                    'pinSubMenu',
                    {
                        name: 'Move Age First',
                        suppressCloseOnSelect: true,
                        action: () => params.api.moveColumns(['age'], 0),
                    },
                ],
            });
            const gridDiv = getGridElement(gridApi);
            if (!(gridDiv instanceof HTMLElement)) {
                throw new Error('the grid has no element');
            }
            return { gridApi, gridDiv, toolPanel: gridApi.getToolPanelInstance('columns') };
        }

        /** The context menu popups in the document, sub menus left out. */
        const openMenus = () =>
            Array.from(document.querySelectorAll('.ag-popup .ag-menu')).filter(
                (menu) => !menu.parentElement!.closest('.ag-menu')
            );

        async function pressContextMenuKey(entry: HTMLElement): Promise<void> {
            entry.focus();
            fireEvent.keyDown(entry, { key: 'ContextMenu' });
            await asyncSetTimeout(0);
        }

        test('the context menu key pressed again on an item leaves only the menu it opened', async () => {
            const { gridDiv, toolPanel } = await createGrid();
            const runs: [string, number, number, boolean][] = [];
            for (const label of ['Year', 'Group A']) {
                const entry = await getColumnEntry(toolPanel, gridDiv, label);
                await pressContextMenuKey(entry);
                const first = openMenus();
                await pressContextMenuKey(entry);
                const second = openMenus();
                runs.push([label, first.length, second.length, second.includes(first[0])]);
                document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            }

            expect(runs).toEqual([
                ['Year', 1, 1, false],
                ['Group A', 1, 1, false],
            ]);
        });

        test('a context menu stays open and working while the column list redraws', async () => {
            const { gridApi, gridDiv, toolPanel } = await createGrid();
            await pressContextMenuKey(await getColumnEntry(toolPanel, gridDiv, 'Year'));
            const menu = openMenus();

            // the move redraws the tool panel's column list, destroying the item the menu was opened from
            await clickMenuItem(gridDiv, 'Move Age First');
            const afterMove = { order: gridApi.getColumnState().map((col) => col.colId), menus: openMenus() };
            await clickMenuItem(gridDiv, 'Group by Year');

            expect({
                menus: menu.length,
                afterMove: {
                    order: afterMove.order,
                    menuKept: afterMove.menus.length === 1 && afterMove.menus[0] === menu[0],
                },
                rowGroups: gridApi.getRowGroupColumns().map((col) => col.getColId()),
                menusAfterGroup: openMenus().length,
            }).toEqual({
                menus: 1,
                afterMove: { order: ['age', 'athlete', 'year'], menuKept: true },
                rowGroups: ['year'],
                menusAfterGroup: 0,
            });
        });

        test('a closed context menu leaves no menu in the document, whatever closes it', async () => {
            const { gridApi, gridDiv, toolPanel } = await createGrid();
            const menuCount = () => document.querySelectorAll('.ag-menu').length;
            const pressOutside = () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            const openWithSubMenu = async () => {
                await pressContextMenuKey(await getColumnEntry(toolPanel, gridDiv, 'Year'));
                await clickMenuItem(gridDiv, 'Pin Column');
            };
            const paths: [string, () => Promise<void>][] = [
                [
                    'Escape',
                    async () => {
                        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
                    },
                ],
                [
                    'outside mousedown',
                    async () => {
                        pressOutside();
                    },
                ],
                ['menu action', () => clickMenuItem(gridDiv, 'Group by Year')],
                [
                    'reopened, then outside mousedown',
                    async () => {
                        await pressContextMenuKey(await getColumnEntry(toolPanel, gridDiv, 'Year'));
                        pressOutside();
                    },
                ],
                [
                    'list redrawn, then outside mousedown',
                    async () => {
                        gridApi.moveColumns(['age'], 0);
                        pressOutside();
                    },
                ],
                [
                    'item removed, then outside mousedown',
                    async () => {
                        gridApi.setGridOption('columnDefs', [groupedDefs[0]]);
                        pressOutside();
                        gridApi.setGridOption('columnDefs', groupedDefs);
                    },
                ],
                ['grid destroyed', async () => gridApi.destroy()],
            ];
            const runs: [string, number, number][] = [];
            for (const [path, close] of paths) {
                if (path === 'Escape') {
                    await pressContextMenuKey(await getColumnEntry(toolPanel, gridDiv, 'Year'));
                } else {
                    await openWithSubMenu();
                }
                const whileOpen = menuCount();
                await close();
                await asyncSetTimeout(0);
                runs.push([path, whileOpen, menuCount()]);
            }

            expect(runs).toEqual([
                ['Escape', 1, 0],
                ['outside mousedown', 2, 0],
                ['menu action', 2, 0],
                ['reopened, then outside mousedown', 2, 0],
                ['list redrawn, then outside mousedown', 2, 0],
                ['item removed, then outside mousedown', 2, 0],
                ['grid destroyed', 2, 0],
            ]);
        });
    });
});
