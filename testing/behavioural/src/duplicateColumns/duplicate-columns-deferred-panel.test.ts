import { getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager, clickMenuOption, openMenuEntries } from 'ag-test-utils';
import { vi } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ScrollApiModule, getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { open, openSubMenu } from '../columnToolPanel/dropZoneMoveMenuHarness';
import {
    closeDialog,
    getCalculatedColumnDialog,
    getExpressionInput,
    setExpression,
    setTitle,
} from '../formulas/calculatedColumnDialog';
import {
    applyButton,
    cancelButton,
    clickToolPanelCheckbox,
    clickToolPanelItem,
    deferredPanel,
    deferredSideBar,
    openToolPanelMenu,
    order,
    renameInToolPanel,
    rowData,
    toolPanelLabels,
    toolPanelRowLabels,
} from './duplicateColumnsToolPanel';

const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule, ScrollApiModule] });

const createGrid = (id: string, opts: Partial<GridOptions>): GridApi =>
    gridsManager.createGrid(id, { getRowId: (params) => params.data.id, rowData, ...opts });

describe('duplicate columns - deferred Columns Tool Panel', () => {
    const ids = (cols: { getColId(): string }[]): string[] => cols.map((col) => col.getColId());

    /** The pills in the Columns Tool Panel's Values. */
    const toolPanelValueLabels = (api: GridApi): (string | null)[] =>
        Array.from(
            getGridElement(api)!.querySelectorAll(
                '.ag-column-panel .ag-column-drop-aggregation .ag-column-drop-cell-text'
            )
        ).map((pill) => pill.textContent);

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

    test('Remove Column on a copy and on a calculated column, Duplicate Column and a row group, staged together, all apply on Apply', async () => {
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
        const grid = () => ({ order: order(api), grouped: ids(api.getRowGroupColumns()) });
        const before = grid();

        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await clickToolPanelItem(api, 'Total', 'Remove Column');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Gold', 'Silver']));
        expect({ before, grid: grid(), applyDisabled: applyButton(api).disabled }).toEqual({
            before: { order: ['country', 'gold', 'duplicate_1', 'silver', 'total'], grouped: [] },
            grid: before,
            applyDisabled: false,
        });

        applyButton(api).click();
        await waitFor(() =>
            expect(grid()).toEqual({
                order: ['ag-Grid-AutoColumn', 'country', 'gold', 'duplicate_2', 'silver'],
                grouped: ['country'],
            })
        );
    });

    test('with two deferred Columns Tool Panels, Duplicate Column and Remove Column in one wait for Apply with what is staged', async () => {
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
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Gold']));
        expect({
            order: order(api),
            grouped: ids(api.getRowGroupColumns()),
            applyDisabled: applyButton(api).disabled,
        }).toEqual({ order: ['country', 'gold', 'duplicate_1'], grouped: [], applyDisabled: false });

        applyButton(api).click();
        await waitFor(() =>
            expect({ order: order(api), grouped: ids(api.getRowGroupColumns()) }).toEqual({
                order: ['ag-Grid-AutoColumn', 'country', 'gold', 'duplicate_2'],
                grouped: ['country'],
            })
        );
    });

    test('after Duplicate Column or Remove Column, a change made outside the panel, even one changing nothing, clears what is staged', async () => {
        const api = await createGridWithCopy('deferred-outside-no-op', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country', enableRowGroup: true },
                { field: 'gold', enableDuplicate: true },
            ],
        });
        const oldLabels = ['Country', 'Gold', 'Gold Copy'];
        const applyColumnStateAsItIs = () => api.applyColumnState({ state: api.getColumnState(), applyOrder: true });
        const expectCleared = async () => {
            await waitFor(() => expect(applyButton(api).disabled).toBe(true));
            expect(toolPanelRowLabels(api, 'column')).toEqual(oldLabels);
        };

        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() =>
            expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Gold', 'Gold Copy'])
        );
        applyColumnStateAsItIs();
        await expectCleared();

        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold']));
        applyColumnStateAsItIs();
        await expectCleared();

        await clickToolPanelItem(api, 'Country', 'Group by Country');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() =>
            expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Gold', 'Gold Copy'])
        );
        api.applyColumnState({ state: [{ colId: 'gold', sort: 'asc' }] });
        await expectCleared();
        applyButton(api).click();
        expect({ order: order(api), grouped: ids(api.getRowGroupColumns()) }).toEqual({
            order: ['country', 'gold', 'duplicate_1'],
            grouped: [],
        });
    });

    test('Remove Column on a copy whose grouping is staged removes the copy on Apply and groups nothing', async () => {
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
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver']));
        expect({ order: order(api), applyDisabled: applyButton(api).disabled }).toEqual({
            order: ['gold', 'duplicate_1', 'silver'],
            applyDisabled: false,
        });

        applyButton(api).click();
        await waitFor(() =>
            expect({ order: order(api), grouped: ids(api.getRowGroupColumns()) }).toEqual({
                order: ['gold', 'silver'],
                grouped: [],
            })
        );
    });

    test('Duplicate Column puts the copy after its source in a staged column order, in the panel and on Apply', async () => {
        const api = createGrid('deferred-order', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await clickToolPanelItem(api, 'Country', 'Move Down');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Gold', 'Country', 'Silver']));

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Gold', 'Gold', 'Country', 'Silver']));
        expect(order(api)).toEqual(['country', 'gold', 'silver']);

        applyButton(api).click();
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'country', 'silver']));
    });

    test('Apply scrolls the last staged copy into view where the staged column order puts it', async () => {
        const api = createGrid('deferred-copy-scroll', {
            sideBar: deferredSideBar,
            suppressColumnVirtualisation: false,
            defaultColDef: { width: 400 },
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { field: 'country' },
                { field: 'silver' },
                { field: 'id' },
            ],
        });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        // the later copy, second in the panel, moved down past the earlier copy, Country and Silver
        await clickToolPanelItem(api, 'Gold', 'Move Down', 1);
        await clickToolPanelItem(api, 'Gold', 'Move Down', 2);
        await clickToolPanelItem(api, 'Gold', 'Move Down', 2);
        const staged = api.getHorizontalPixelRange();

        applyButton(api).click();
        await waitFor(() =>
            expect(order(api)).toEqual(['gold', 'duplicate_1', 'country', 'silver', 'duplicate_2', 'id'])
        );
        // 400px columns: the copy spans 1600 to 2000, past the 1000px the grid shows
        expect({ staged, applied: api.getHorizontalPixelRange() }).toEqual({
            staged: { left: 0, right: 1000 },
            applied: { left: 1000, right: 2000 },
        });
    });

    test('Move Down and Move Up after Duplicate Column leave the copy where a panel without Apply puts it', async () => {
        const columnDefs = [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }];
        const immediate = createGrid('order-after-copy-immediate', { sideBar: 'columns', columnDefs });
        await clickToolPanelItem(immediate, 'Gold', 'Duplicate Column');
        await clickToolPanelItem(immediate, 'Country', 'Move Down');
        const afterMoveDown = toolPanelLabels(immediate);
        await clickToolPanelItem(immediate, 'Silver', 'Move Up');
        const expected = { labels: toolPanelLabels(immediate), order: order(immediate) };
        gridsManager.reset();

        const api = createGrid('order-after-copy', { sideBar: deferredSideBar, columnDefs });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Country', 'Gold', 'Gold', 'Silver']));
        await clickToolPanelItem(api, 'Country', 'Move Down');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(afterMoveDown));
        await clickToolPanelItem(api, 'Silver', 'Move Up');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(expected.labels));
        applyButton(api).click();
        await waitFor(() => expect({ labels: toolPanelLabels(api), order: order(api) }).toEqual(expected));
    });

    test('Duplicate Column stages the copy in Values below its source, and leaves it out of Values when its source is staged out', async () => {
        const api = createGrid('deferred-values', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
                { field: 'silver', enableValue: true, aggFunc: 'sum' },
            ],
        });
        await clickToolPanelItem(api, 'Silver', 'Remove Silver from values');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelValueLabels(api)).toEqual(['sum(Gold)', 'sum(Gold)']));
        expect(ids(api.getValueColumns())).toEqual(['gold', 'silver']);

        applyButton(api).click();
        await waitFor(() => expect(ids(api.getValueColumns())).toEqual(['gold', 'duplicate_1']));

        await clickToolPanelItem(api, 'Gold', 'Remove Gold from values');
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Country', 'Gold', 'Gold', 'Gold', 'Silver']));
        expect({ panel: toolPanelValueLabels(api), grid: ids(api.getValueColumns()) }).toEqual({
            panel: ['sum(Gold)'],
            grid: ['gold', 'duplicate_1'],
        });

        applyButton(api).click();
        await waitFor(() => expect(ids(api.getValueColumns())).toEqual(['duplicate_1']));
    });

    test('Duplicate Column gives the copy the aggregation and Show Values As its source shows, staged or live, as a panel without Apply does', async () => {
        const columnDefs = [
            { field: 'country' },
            { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum', enableShowValuesAs: true },
            { field: 'silver', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
        ];
        const choose = async (api: GridApi, subMenu: string, item: string) =>
            userEvent.click(
                getByRole(await openSubMenu(await open(api, 'aggregation', false, 'Gold'), subMenu), 'menuitemradio', {
                    name: item,
                })
            );
        const steps = async (api: GridApi) => {
            await choose(api, 'Value Aggregation', 'Average');
            await choose(api, 'Show Values As', '% of Grand Total');
            await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
            await clickToolPanelItem(api, 'Silver', 'Duplicate Column');
        };
        const values = (api: GridApi) =>
            api
                .getColumnState()
                .filter((state) => state.aggFunc != null)
                .map(({ colId, aggFunc, showValuesAs }) => ({ colId, aggFunc, showValuesAs }));

        const immediate = createGrid('staged-source-state-immediate', { sideBar: 'columns', columnDefs });
        immediate.setColumnAggFunc('silver', 'max');
        await steps(immediate);
        const expected = { values: values(immediate), valueColumns: ids(immediate.getValueColumns()) };
        gridsManager.reset();

        const api = createGrid('staged-source-state', { sideBar: deferredSideBar, columnDefs });
        api.setColumnAggFunc('silver', 'max');
        const before = { values: values(api), valueColumns: ids(api.getValueColumns()) };
        await steps(api);
        await waitFor(() =>
            expect(toolPanelValueLabels(api)).toEqual(['avg(Gold)', 'avg(Gold)', 'max(Silver)', 'max(Silver)'])
        );
        expect({ values: values(api), valueColumns: ids(api.getValueColumns()) }).toEqual(before);

        applyButton(api).click();
        await waitFor(() =>
            expect({ values: values(api), valueColumns: ids(api.getValueColumns()) }).toEqual(expected)
        );
    });

    test('Remove Column in the panel, on a copy and on a calculated column, waits for Apply and Cancel brings the columns back', async () => {
        const api = await createGridWithCopy('deferred-remove-waits', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        const all = ['country', 'gold', 'duplicate_1', 'silver', 'total'];
        const state = () => ({
            grid: order(api),
            panel: toolPanelLabels(api),
            silverVisible: api.getColumn('silver')!.isVisible(),
            applyDisabled: applyButton(api).disabled,
        });
        const stage = async () => {
            await clickToolPanelCheckbox(api, 'Silver');
            await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
            await clickToolPanelItem(api, 'Total', 'Remove Column');
            await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Country', 'Gold', 'Silver']));
        };

        await stage();
        expect(state()).toEqual({
            grid: all,
            panel: ['Country', 'Gold', 'Silver'],
            silverVisible: true,
            applyDisabled: false,
        });

        cancelButton(api).click();
        await waitFor(() => expect(toolPanelLabels(api)).toEqual(['Country', 'Gold', 'Gold Copy', 'Silver', 'Total']));
        expect(state()).toEqual({
            grid: all,
            panel: ['Country', 'Gold', 'Gold Copy', 'Silver', 'Total'],
            silverVisible: true,
            applyDisabled: true,
        });

        await stage();
        applyButton(api).click();
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'silver']));
        expect(state()).toEqual({
            grid: ['country', 'gold', 'silver'],
            panel: ['Country', 'Gold', 'Silver'],
            silverVisible: false,
            applyDisabled: true,
        });
    });

    test('Edit Calculated Column in the panel waits for Apply, reopens with what is staged, applies the last of two edits, and Cancel keeps the column as it was', async () => {
        const api = createGrid('deferred-edit-calculated-waits', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        const grid = () => ({
            name: api.getDisplayNameForColumn(api.getColumn('total')!, 'header'),
            expression: api.getColumnDef('total')!.calculatedExpression,
        });
        const before = grid();
        const titleInput = () =>
            getCalculatedColumnDialog().querySelector<HTMLInputElement>('input[type="text"], input:not([type])')!;
        const stage = async () => {
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setTitle('Sum');
            setExpression('[Gold] * 2');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum']));
            closeDialog();
        };

        await stage();
        expect({ before, grid: grid(), applyDisabled: applyButton(api).disabled }).toEqual({
            before: { name: 'Total', expression: '[gold] + [silver]' },
            grid: before,
            applyDisabled: false,
        });
        await clickToolPanelItem(api, 'Sum', 'Edit Calculated Column');
        expect({ title: titleInput().value, expression: getExpressionInput().value }).toEqual({
            title: 'Sum',
            expression: '[Gold] * 2',
        });
        closeDialog();

        cancelButton(api).click();
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total']));
        expect({ grid: grid(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: before,
            applyDisabled: true,
        });

        await stage();
        await clickToolPanelItem(api, 'Sum', 'Edit Calculated Column');
        setTitle('Twice');
        setExpression('[Gold] * 3');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Twice']));
        closeDialog();
        await clickToolPanelItem(api, 'Twice', 'Edit Calculated Column');
        expect({ title: titleInput().value, expression: getExpressionInput().value }).toEqual({
            title: 'Twice',
            expression: '[Gold] * 3',
        });
        closeDialog();
        applyButton(api).click();
        await waitFor(() => expect(grid()).toEqual({ name: 'Twice', expression: '[gold] * 3' }));
    });

    test('Duplicate Column and Duplicate Calculated Column in the panel wait for Apply, a staged copy can be renamed, and Cancel drops the copies', async () => {
        const api = createGrid('deferred-duplicate-waits', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true },
                {
                    colId: 'total',
                    headerName: 'Total',
                    calculatedExpression: '[gold] + [silver]',
                    enableDuplicate: true,
                },
                { field: 'silver' },
            ],
        });
        const gridNames = () => api.getAllGridColumns().map((col) => api.getDisplayNameForColumn(col, 'header'));
        const panelNames = () => toolPanelRowLabels(api, 'column');
        const oldNames = ['Country', 'Gold', 'Total', 'Silver'];
        const stagedNames = ['Country', 'Gold', 'Gold Copy', 'Total', 'Total', 'Silver'];
        const stage = async () => {
            await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
            await clickToolPanelItem(api, 'Total', 'Duplicate Calculated Column');
            await renameInToolPanel(api, 'Gold', 'Gold Copy', 1);
            await waitFor(() => expect(panelNames()).toEqual(stagedNames));
        };

        await waitFor(() => expect(panelNames()).toEqual(oldNames));
        await stage();
        expect({ grid: gridNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: oldNames,
            applyDisabled: false,
        });

        cancelButton(api).click();
        await waitFor(() => expect(panelNames()).toEqual(oldNames));
        expect({ grid: gridNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: oldNames,
            applyDisabled: true,
        });

        await stage();
        applyButton(api).click();
        await waitFor(() => expect(gridNames()).toEqual(stagedNames));
        const columns = api.getAllGridColumns();
        expect({
            copies: [columns[2], columns[4]].map((col) => api.getColumnDef(col)?.calculatedExpression ?? null),
            panel: panelNames(),
            applyDisabled: applyButton(api).disabled,
        }).toEqual({
            copies: [null, '[gold] + [silver]'],
            panel: stagedNames,
            applyDisabled: true,
        });
    });

    test('Duplicate Calculated Column on a column with a staged title and expression gives the copy what a panel without Apply does', async () => {
        const columnDefs = [
            { field: 'gold' },
            { field: 'silver' },
            {
                colId: 'total',
                headerName: 'Total',
                calculatedExpression: '[gold] + [silver]',
                enableDuplicate: true,
            },
        ];
        const steps = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setTitle('Sum');
            setExpression('[Gold] * 2');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum']));
            closeDialog();
            await clickToolPanelItem(api, 'Sum', 'Duplicate Calculated Column');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum', 'Sum']));
        };
        const calculated = (api: GridApi) =>
            api
                .getColumns()!
                .filter((column) => column.getColDef().calculatedExpression !== undefined)
                .map((column) => ({
                    name: api.getDisplayNameForColumn(column, 'header'),
                    expression: column.getColDef().calculatedExpression,
                    headerName: api.getColumnState().find((state) => state.colId === column.getColId())!.headerName,
                }));

        const immediate = createGrid('staged-calculated-source-immediate', {
            sideBar: 'columns',
            calculatedColumns: true,
            columnDefs,
        });
        await steps(immediate);
        const expected = calculated(immediate);
        gridsManager.reset();

        const api = createGrid('staged-calculated-source', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs,
        });
        await steps(api);
        applyButton(api).click();
        await waitFor(() => expect(calculated(api)).toEqual(expected));
    });

    test('Duplicate Column shows the copy as processDuplicateColDef makes it, copies of copies included, as a panel without Apply does', async () => {
        const options: Partial<GridOptions> = {
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }],
            processDuplicateColDef: (params) => ({
                ...params.colDef,
                headerName: `Copy of ${params.colDef.headerName ?? 'Gold'} from ${params.sourceColumn?.getColId()}`,
            }),
        };
        const copyLabel = 'Copy of Gold from gold';
        // Duplicate Column on the first row labelled copyLabel: Gold's first copy, staged or live
        const steps = async (api: GridApi, length: number) => {
            await clickToolPanelItem(api, copyLabel, 'Duplicate Column');
            await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(length));
        };
        const immediate = createGrid('processed-copy-immediate', { ...options, sideBar: 'columns' });
        await clickToolPanelItem(immediate, 'Gold', 'Duplicate Column');
        await steps(immediate, 4);
        const expectedTwo = toolPanelLabels(immediate);
        await steps(immediate, 5);
        const expectedThree = toolPanelLabels(immediate);
        gridsManager.reset();

        const api = createGrid('processed-copy', { ...options, sideBar: deferredSideBar });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await steps(api, 4);
        expect(toolPanelLabels(api)).toEqual(expectedTwo);
        applyButton(api).click();
        await waitFor(() => expect(order(api)).toHaveLength(4));
        expect(toolPanelLabels(api)).toEqual(expectedTwo);

        await steps(api, 5);
        expect(toolPanelLabels(api)).toEqual(expectedThree);
        applyButton(api).click();
        await waitFor(() => expect(order(api)).toHaveLength(5));
        expect(toolPanelLabels(api)).toEqual(expectedThree);
    });

    test('Remove Column on a staged copy that was itself duplicated keeps the later copy, made from the original column', async () => {
        const api = createGrid('deferred-remove-copied-copy', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        const panelNames = () => toolPanelRowLabels(api, 'column');

        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await renameInToolPanel(api, 'Gold', 'First Copy', 1);
        await clickToolPanelItem(api, 'First Copy', 'Duplicate Column');
        await waitFor(() => expect(panelNames()).toEqual(['Country', 'Gold', 'First Copy', 'First Copy', 'Silver']));
        await clickToolPanelItem(api, 'First Copy', 'Remove Column');
        await waitFor(() => expect(panelNames()).toEqual(['Country', 'Gold', 'First Copy', 'Silver']));

        applyButton(api).click();
        await waitFor(() => expect(api.getAllGridColumns()).toHaveLength(4));
        const copy = api.getAllGridColumns()[2];
        expect({
            order: order(api),
            copyField: api.getColumnDef(copy)?.field,
            applyDisabled: applyButton(api).disabled,
        }).toEqual({ order: ['country', 'gold', copy.getColId(), 'silver'], copyField: 'gold', applyDisabled: true });
    });

    test('Remove Column on staged copies, one moved by an earlier Remove, makes on Apply the order the panel shows', async () => {
        const api = createGrid('deferred-remove-moved-copy-order', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        const panelNames = () => toolPanelRowLabels(api, 'column');

        // P copies Gold; S copies P; A and B copy S; C copies A
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await renameInToolPanel(api, 'Gold', 'P', 1);
        await clickToolPanelItem(api, 'P', 'Duplicate Column');
        await renameInToolPanel(api, 'P', 'S', 1);
        await clickToolPanelItem(api, 'S', 'Duplicate Column');
        await renameInToolPanel(api, 'S', 'A', 1);
        await clickToolPanelItem(api, 'S', 'Duplicate Column');
        await renameInToolPanel(api, 'S', 'B', 1);
        await clickToolPanelItem(api, 'A', 'Duplicate Column');
        await renameInToolPanel(api, 'A', 'C', 1);
        // C now copies S, in the place of A; then B and C copy P, in the place of S, after P is made
        await clickToolPanelItem(api, 'A', 'Remove Column');
        await clickToolPanelItem(api, 'S', 'Remove Column');
        const staged = panelNames();

        applyButton(api).click();
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        expect({
            staged,
            applied: api.getAllGridColumns().map((col) => api.getDisplayNameForColumn(col, 'header')),
        }).toEqual({ staged: ['Gold', 'P', 'C', 'B', 'Silver'], applied: ['Gold', 'P', 'C', 'B', 'Silver'] });
    });

    test.each([
        {
            kind: 'a calculated column',
            label: 'Total',
            duplicate: 'Duplicate Calculated Column',
            expected: [
                { colId: 'gold', name: 'Gold' },
                { colId: 'duplicate_1', name: 'Gold Copy' },
                { colId: 'silver', name: 'Silver' },
                { colId: 'calculated_2', name: 'Total' },
            ],
        },
        {
            kind: 'a saved copy',
            label: 'Gold Copy',
            duplicate: 'Duplicate Column',
            expected: [
                { colId: 'gold', name: 'Gold' },
                { colId: 'duplicate_3', name: 'Gold Copy' },
                { colId: 'silver', name: 'Silver' },
                { colId: 'total', name: 'Total' },
            ],
        },
    ])(
        'Remove Column on a staged copy of $kind the panel also removed keeps the copy made from it, as a panel without Apply does',
        async ({ label, duplicate, expected }) => {
            const opts: Partial<GridOptions> = {
                calculatedColumns: true,
                // a copy of a calculated column takes no enableDuplicate of its own
                defaultColDef: { enableDuplicate: true },
                columnDefs: [
                    { field: 'gold' },
                    { field: 'silver' },
                    { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
                ],
            };
            const grid = (api: GridApi) =>
                api.getAllGridColumns().map((col) => ({
                    colId: col.getColId(),
                    name: api.getDisplayNameForColumn(col, 'header'),
                }));
            // a copy, the column it copies, a copy of the copy, then the copy: the second copy is left
            const steps = async (api: GridApi) => {
                await clickToolPanelItem(api, label, duplicate);
                await clickToolPanelItem(api, label, 'Remove Column');
                await clickToolPanelItem(api, label, duplicate);
                await clickToolPanelItem(api, label, 'Remove Column');
                await waitFor(() =>
                    expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Gold Copy', 'Silver', 'Total'])
                );
            };
            const immediate = await createGridWithCopy('remove-copy-of-removed-immediate', {
                sideBar: 'columns',
                ...opts,
            });
            await steps(immediate);
            const withoutApply = grid(immediate);
            gridsManager.reset();

            const api = await createGridWithCopy('deferred-remove-copy-of-removed', {
                sideBar: deferredSideBar,
                ...opts,
            });
            await steps(api);
            applyButton(api).click();
            await waitFor(() => expect(applyButton(api).disabled).toBe(true));
            expect({ withoutApply, withApply: grid(api) }).toEqual({ withoutApply: expected, withApply: expected });
        }
    );

    test('Edit Column Name in the panel, on a copy, a column and a group, waits for Apply and Cancel keeps the old names', async () => {
        const api = await createGridWithCopy('deferred-rename-waits', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country' },
                {
                    groupId: 'medals',
                    headerName: 'Medals',
                    headerNameEditable: true,
                    children: [{ field: 'gold', enableDuplicate: true, headerNameEditable: true }, { field: 'silver' }],
                },
            ],
        });
        const gridNames = () => ({
            columns: api.getAllDisplayedColumns().map((col) => api.getDisplayNameForColumn(col, 'header')),
            group: api.getDisplayNameForColumnGroup(api.getColumnGroup('medals')!, 'header'),
        });
        const panelNames = () => ({
            columns: toolPanelRowLabels(api, 'column'),
            group: toolPanelRowLabels(api, 'group'),
        });
        const oldGrid = { columns: ['Country', 'Gold', 'Gold Copy', 'Silver'], group: 'Medals' };
        const oldPanel = { columns: ['Country', 'Gold', 'Gold Copy', 'Silver'], group: ['Medals'] };
        const newPanel = { columns: ['Country', 'Top Gold', 'Copy of Gold', 'Silver'], group: ['Awards'] };
        const stage = async () => {
            await clickToolPanelCheckbox(api, 'Silver');
            await renameInToolPanel(api, 'Gold Copy', 'Copy of Gold');
            await renameInToolPanel(api, 'Gold', 'Top Gold');
            await renameInToolPanel(api, 'Medals', 'Awards');
            await waitFor(() => expect(panelNames()).toEqual(newPanel));
        };

        await stage();
        expect({ grid: gridNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: oldGrid,
            applyDisabled: false,
        });

        cancelButton(api).click();
        await waitFor(() => expect(panelNames()).toEqual(oldPanel));
        expect({ grid: gridNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: oldGrid,
            applyDisabled: true,
        });

        // each rename alone is a change to apply
        await renameInToolPanel(api, 'Medals', 'Awards');
        await waitFor(() => expect(panelNames().group).toEqual(['Awards']));
        expect({ grid: gridNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: oldGrid,
            applyDisabled: false,
        });
        cancelButton(api).click();
        await waitFor(() => expect(panelNames()).toEqual(oldPanel));
        await renameInToolPanel(api, 'Gold', 'Top Gold');
        await waitFor(() => expect(panelNames().columns).toEqual(['Country', 'Top Gold', 'Gold Copy', 'Silver']));
        expect({ grid: gridNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: oldGrid,
            applyDisabled: false,
        });
        cancelButton(api).click();
        await waitFor(() => expect(panelNames()).toEqual(oldPanel));

        await stage();
        applyButton(api).click();
        await waitFor(() =>
            expect(gridNames()).toEqual({ columns: ['Country', 'Top Gold', 'Copy of Gold'], group: 'Awards' })
        );
        expect({ panel: panelNames(), applyDisabled: applyButton(api).disabled }).toEqual({
            panel: newPanel,
            applyDisabled: true,
        });
    });

    test('the column menu and the calculated column dialog change the grid at once and keep what the panel staged', async () => {
        const api = await createGridWithCopy('deferred-column-menu-keeps', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelCheckbox(api, 'Silver');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        const staged = () => ({
            silverVisible: api.getColumn('silver')!.isVisible(),
            applyDisabled: applyButton(api).disabled,
        });

        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() =>
            expect(order(api)).toEqual(['country', 'gold', 'duplicate_2', 'duplicate_1', 'silver', 'total'])
        );
        expect(staged()).toEqual({ silverVisible: true, applyDisabled: false });

        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_2', 'silver', 'total']));
        expect(staged()).toEqual({ silverVisible: true, applyDisabled: false });

        api.showColumnMenu('total');
        await clickMenuOption('Edit Calculated Column');
        setExpression('[gold] + [silver] * 2');
        await waitFor(() =>
            expect(api.getColumn('total')!.getColDef().calculatedExpression).toBe('[gold] + [silver] * 2')
        );
        expect(staged()).toEqual({ silverVisible: true, applyDisabled: false });
        closeDialog();

        api.showColumnMenu('gold');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => expect(order(api)).toContain('calculated_1'));
        expect(staged()).toEqual({ silverVisible: true, applyDisabled: false });
        closeDialog();

        api.showColumnMenu('total');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).not.toContain('total'));
        expect(staged()).toEqual({ silverVisible: true, applyDisabled: false });

        applyButton(api).click();
        await waitFor(() => expect(api.getColumn('silver')!.isVisible()).toBe(false));
    });

    test('the Context Menu duplicates and removes at once and keeps what the panel staged', async () => {
        const api = createGrid('deferred-context-menu-keeps', {
            sideBar: deferredSideBar,
            getContextMenuItems: () => ['duplicateColumn', 'removeColumn'],
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await clickToolPanelCheckbox(api, 'Silver');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        const staged = () => ({
            silverVisible: api.getColumn('silver')!.isVisible(),
            applyDisabled: applyButton(api).disabled,
        });

        api.showContextMenu({ column: api.getColumn('gold'), value: null, source: 'api', x: 0, y: 0 });
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_1', 'silver']));
        const afterDuplicate = staged();

        api.showContextMenu({ column: api.getColumn('duplicate_1'), value: null, source: 'api', x: 0, y: 0 });
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'silver']));
        const afterRemove = staged();

        applyButton(api).click();
        await waitFor(() => expect(api.getColumn('silver')!.isVisible()).toBe(false));
        expect({ afterDuplicate, afterRemove }).toEqual({
            afterDuplicate: { silverVisible: true, applyDisabled: false },
            afterRemove: { silverVisible: true, applyDisabled: false },
        });
    });

    test('Remove Column in the panel closes a live calculated column dialog as the user does, keeping its pending edit and lock after Cancel', async () => {
        const api = createGrid('deferred-remove-live-dialog', {
            sideBar: deferredSideBar,
            calculatedColumns: {
                applyDebounce: 100000,
                processColDef: (params) => ({ ...params.colDef, calculatedColumnReadOnly: true }),
            },
            columnDefs: [{ field: 'gold' }, { field: 'silver' }],
        });
        api.openAddCalculatedColumnDialog('gold');
        getCalculatedColumnDialog();
        const colId = order(api).find((id) => id !== 'gold' && id !== 'silver')!;
        const title = api.getDisplayNameForColumn(api.getColumn(colId)!, 'columnToolPanel')!;
        setTitle('Sum');

        await clickToolPanelItem(api, title, 'Remove Column');
        await waitFor(() => expect(document.querySelectorAll('.ag-calculated-column-dialog')).toHaveLength(0));
        cancelButton(api).click();
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        const column = api.getColumn(colId)!;
        expect({
            order: order(api),
            title: api.getDisplayNameForColumn(column, 'header'),
            readOnly: column.getColDef().calculatedColumnReadOnly,
        }).toEqual({ order: ['gold', colId, 'silver'], title: 'Sum', readOnly: true });
    });

    test('Remove Column in the panel on a column the live calculated column dialog is creating removes it on Apply, though its close locked it', async () => {
        const api = createGrid('deferred-remove-live-creation-apply', {
            sideBar: deferredSideBar,
            calculatedColumns: {
                processColDef: (params) => ({ ...params.colDef, calculatedColumnReadOnly: true }),
            },
            columnDefs: [{ field: 'gold' }, { field: 'silver' }],
        });
        api.openAddCalculatedColumnDialog('gold');
        getCalculatedColumnDialog();
        const colId = order(api).find((id) => id !== 'gold' && id !== 'silver')!;
        const title = api.getDisplayNameForColumn(api.getColumn(colId)!, 'columnToolPanel')!;

        await clickToolPanelItem(api, title, 'Remove Column');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        const locked = api.getColumn(colId)!.getColDef().calculatedColumnReadOnly;
        applyButton(api).click();
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        expect({ locked, order: order(api) }).toEqual({ locked: true, order: ['gold', 'silver'] });
    });

    test('a calculated column dialog opened from the Grid API keeps applying at once when the panel asks to edit its column', async () => {
        const api = createGrid('deferred-dialog-keeps-mode', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelCheckbox(api, 'Silver');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        api.openCalculatedColumnDialog('total');
        getCalculatedColumnDialog();
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setTitle('Sum');
        await waitFor(() => expect(api.getDisplayNameForColumn(api.getColumn('total')!, 'header')).toBe('Sum'));
        closeDialog();
        expect({
            dialogs: document.querySelectorAll('.ag-calculated-column-dialog').length,
            silverVisible: api.getColumn('silver')!.isVisible(),
            applyDisabled: applyButton(api).disabled,
        }).toEqual({ dialogs: 0, silverVisible: true, applyDisabled: false });
    });

    test('Apply makes a staged copy, a calculated edit and a hide in one column update', async () => {
        const api = createGrid('deferred-apply-one-update', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(4));
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setTitle('Sum');
        closeDialog();
        await clickToolPanelCheckbox(api, 'Silver');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        const events: string[] = [];
        api.addEventListener('displayedColumnsChanged', () => events.push('displayedColumnsChanged'));
        api.addEventListener('filterChanged', () => events.push('filterChanged'));

        applyButton(api).click();
        // queued after every event Apply raised, so it ends the window
        api.onFilterChanged();
        await waitFor(() => expect(events).toContain('filterChanged'));
        expect({
            order: order(api),
            total: api.getDisplayNameForColumn(api.getColumn('total')!, 'header'),
            events,
        }).toEqual({
            order: ['gold', 'duplicate_1', 'silver', 'total'],
            total: 'Sum',
            events: ['displayedColumnsChanged', 'filterChanged'],
        });
    });

    test("a staged rename applies with its own event source, beside a staged hide that keeps the panel's", async () => {
        const api = createGrid('deferred-rename-source', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', headerNameEditable: true }, { field: 'silver' }],
        });
        const sources: string[] = [];
        api.addEventListener('columnVisible', (event) => sources.push(`columnVisible:${event.source}`));
        api.getColumn('gold')!.addEventListener('headerNameChanged', (event) =>
            sources.push(`headerNameChanged:${event.source}`)
        );

        await clickToolPanelCheckbox(api, 'Silver');
        await renameInToolPanel(api, 'Gold', 'Top Gold');
        applyButton(api).click();
        await waitFor(() => expect(api.getColumn('silver')!.isVisible()).toBe(false));
        await waitFor(() => expect(sources).toHaveLength(2));
        expect({
            sources: sources.sort(),
            gold: api.getDisplayNameForColumn(api.getColumn('gold')!, 'header'),
        }).toEqual({
            sources: ['columnVisible:toolPanelUi', 'headerNameChanged:uiColumnHeaderEdit'],
            gold: 'Top Gold',
        });
    });

    test('a staged copy taken out of values stays out of values on Apply', async () => {
        const api = createGrid('deferred-copy-out-of-values', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
            ],
        });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelValueLabels(api)).toEqual(['sum(Gold)', 'sum(Gold)']));
        await clickToolPanelItem(api, 'Gold', 'Remove Gold from values', 1);
        await waitFor(() => expect(toolPanelValueLabels(api)).toEqual(['sum(Gold)']));

        applyButton(api).click();
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'duplicate_1']));
        expect(ids(api.getValueColumns())).toEqual(['gold']);
    });

    test('Remove Column on a staged copy of an aggregated column leaves nothing to apply', async () => {
        const api = createGrid('deferred-copy-removed-nothing-left', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country' },
                { field: 'gold', enableDuplicate: true, enableValue: true, aggFunc: 'sum' },
            ],
        });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        await waitFor(() => expect(toolPanelValueLabels(api)).toEqual(['sum(Gold)', 'sum(Gold)']));
        expect(applyButton(api).disabled).toBe(false);

        await clickToolPanelItem(api, 'Gold', 'Remove Column', 1);
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold']));
        expect({ values: toolPanelValueLabels(api), applyDisabled: applyButton(api).disabled }).toEqual({
            values: ['sum(Gold)'],
            applyDisabled: true,
        });
    });

    test('a staged copy and a copy of it whose source the column menu removes are dropped from the panel', async () => {
        const api = await createGridWithCopy('deferred-copy-source-removed', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await clickToolPanelItem(api, 'Gold Copy', 'Duplicate Column');
        // a copy of the staged copy, dropped with it
        await clickToolPanelItem(api, 'Gold Copy', 'Duplicate Column', 1);
        await waitFor(() =>
            expect(toolPanelRowLabels(api, 'column')).toEqual([
                'Country',
                'Gold',
                'Gold Copy',
                'Gold Copy',
                'Gold Copy',
                'Silver',
            ])
        );

        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'silver']));
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Silver']));
        expect(applyButton(api).disabled).toBe(true);
    });

    test('Remove Column from the column menu on a copy the panel staged for removal leaves nothing to apply', async () => {
        const api = await createGridWithCopy('deferred-copy-removed-twice', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Silver']));
        expect(applyButton(api).disabled).toBe(false);

        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Remove Column');
        await waitFor(() => expect(order(api)).toEqual(['country', 'gold', 'silver']));
        await waitFor(() => expect(applyButton(api).disabled).toBe(true));
    });

    test("Edit Calculated Column from the column menu, while the panel's dialog for that column is open, keeps staging its edits", async () => {
        const api = createGrid('deferred-edit-calculated-reopened', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        const panelDialog = getCalculatedColumnDialog();
        api.showColumnMenu('total');
        await clickMenuOption('Edit Calculated Column');
        setExpression('[Gold] * 2');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        expect({
            dialogs: [...document.querySelectorAll('.ag-calculated-column-form')].map(
                (dialog) => dialog === panelDialog
            ),
            expression: api.getColumnDef('total')!.calculatedExpression,
        }).toEqual({ dialogs: [true], expression: '[gold] + [silver]' });
        closeDialog();
    });

    test('Edit Calculated Column staged twice applies the expression and the validation error of the last edit', async () => {
        const api = createGrid('deferred-edit-calculated-error', {
            sideBar: deferredSideBar,
            calculatedColumns: {
                getValidationErrors: (params) =>
                    params.colDef.calculatedExpression === '[silver]'
                        ? { calculatedExpression: ['Not permitted'] }
                        : null,
            },
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        const totals = () => {
            const values: unknown[] = [];
            api.forEachNode((node) => values.push(api.getCellValue({ rowNode: node, colKey: 'total' })));
            return values;
        };
        const edit = async (expression: string) => {
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setExpression(expression);
            closeDialog();
        };
        const before = totals();

        await edit('[Gold] * 3');
        await edit('[Silver]');
        expect(totals()).toEqual(before);
        applyButton(api).click();
        await waitFor(() => expect(api.getColumnDef('total')!.calculatedExpression).toBe('[silver]'));
        expect(totals()).toEqual(before.map(() => '#ERROR!'));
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
    test('Duplicate Column on a staged copy waits for Apply, and Apply keeps both copies as a panel without Apply makes them', async () => {
        const columnDefs = [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }];
        const grid = (api: GridApi) =>
            api.getAllGridColumns().map((col) => ({
                name: api.getDisplayNameForColumn(col, 'header'),
                field: api.getColumnDef(col)?.field,
            }));
        const steps = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
            await renameInToolPanel(api, 'Gold', 'First Copy', 1);
            await clickToolPanelItem(api, 'First Copy', 'Duplicate Column');
            await waitFor(() =>
                expect(toolPanelRowLabels(api, 'column')).toEqual([
                    'Country',
                    'Gold',
                    'First Copy',
                    'First Copy',
                    'Silver',
                ])
            );
        };
        const immediate = createGrid('copy-of-staged-copy-immediate', { sideBar: 'columns', columnDefs });
        await steps(immediate);
        const expected = grid(immediate);
        gridsManager.reset();

        const api = createGrid('copy-of-staged-copy', { sideBar: deferredSideBar, columnDefs });
        const before = grid(api);
        await steps(api);
        expect(grid(api)).toEqual(before);
        applyButton(api).click();
        await waitFor(() => expect(grid(api)).toEqual(expected));
    });
    test('Edit Calculated Column on a staged copy of a column with a saved rejection the application now accepts clears it on Apply, as a panel without Apply does', async () => {
        const calculatedExpressionError = {
            expression: '[silver] * 2',
            reason: 'customValidation' as const,
            messages: ['Not allowed'],
        };
        const options = (sideBar: GridOptions['sideBar']): Partial<GridOptions> => ({
            sideBar,
            calculatedColumns: { getValidationErrors: () => null },
            defaultColDef: { enableDuplicate: true },
            columnDefs: [{ field: 'gold' }, { field: 'silver' }],
            initialState: {
                userColumns: [
                    {
                        colId: 'calculated_1',
                        type: 'calculated',
                        created: true,
                        parentGroupId: null,
                        properties: [
                            { property: 'headerName', value: 'Double' },
                            { property: 'calculatedExpression', value: '[silver] * 2' },
                        ],
                        calculatedExpressionError,
                    },
                ],
            },
        });
        const steps = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Double', 'Duplicate Calculated Column');
            await clickToolPanelItem(api, 'Double', 'Edit Calculated Column', 1);
            closeDialog();
        };
        const values = (api: GridApi) =>
            ['calculated_1', 'calculated_2'].map((colKey) =>
                api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey })
            );

        const immediate = createGrid('staged-copy-saved-error-immediate', options('columns'));
        await steps(immediate);
        const expected = values(immediate);
        gridsManager.reset();

        const api = createGrid('staged-copy-saved-error', options(deferredSideBar));
        await steps(api);
        expect(order(api)).toEqual(['gold', 'silver', 'calculated_1']);
        applyButton(api).click();
        await waitFor(() => expect(values(api)).toEqual(expected));
    });

    test('a staged copy renamed, hidden and then removed in the panel leaves Apply to make only the other staged changes', async () => {
        const warn = vi.spyOn(console, 'warn');
        const api = createGrid('deferred-hidden-copy-removed', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', enableDuplicate: true }, { field: 'silver' }],
        });
        await clickToolPanelItem(api, 'Gold', 'Duplicate Column');
        expect(order(api)).toEqual(['country', 'gold', 'silver']);
        await renameInToolPanel(api, 'Gold', 'Gold Copy', 1);
        await clickToolPanelCheckbox(api, 'Gold Copy');
        await clickToolPanelItem(api, 'Gold Copy', 'Remove Column');
        await clickToolPanelCheckbox(api, 'Silver');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Gold', 'Silver']));

        applyButton(api).click();
        await waitFor(() => expect(api.getColumn('silver')!.isVisible()).toBe(false));
        expect({
            order: order(api),
            displayed: ids(api.getAllDisplayedColumns()),
            warnings: warn.mock.calls,
            applyDisabled: applyButton(api).disabled,
        }).toEqual({
            order: ['country', 'gold', 'silver'],
            displayed: ['country', 'gold'],
            warnings: [],
            applyDisabled: true,
        });
    });
});
