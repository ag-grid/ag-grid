import { waitFor } from '@testing-library/dom';
import { TestGridsManager, openMenuEntries } from 'ag-test-utils';
import { vi } from 'vitest';

import type { ColDef, GridApi, GridOptions, IColumnToolPanel } from 'ag-grid-community';
import { ScrollApiModule, getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import {
    clickDialogButton,
    closeDialog,
    getCalculatedColumnDialog,
    getExpressionInput,
    selectDataType,
    setExpression,
    setTitle,
} from '../formulas/calculatedColumnDialog';
import {
    applyButton,
    calculatedTitleInput,
    cancelButton,
    clickToolPanelCheckbox,
    clickToolPanelItem,
    deferredPanel,
    deferredSideBar,
    findToolPanelRow,
    openToolPanelMenu,
    order,
    renameInToolPanel,
    rowData,
    sideBar,
    toolPanelRowLabels,
} from './duplicateColumnsToolPanel';

const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule, ScrollApiModule] });

const createGrid = (id: string, opts: Partial<GridOptions>): GridApi =>
    gridsManager.createGrid(id, { getRowId: (params) => params.data.id, rowData, ...opts });

describe('duplicate columns - deferred Columns Tool Panel', () => {
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    /** The open Edit Column Name editor's input. */
    const headerNameInput = (): Promise<HTMLInputElement> =>
        waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            if (!el) {
                throw new Error('the Edit Column Name editor is not open');
            }
            return el;
        });
    const typeInto = (input: HTMLInputElement, value: string): void => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    test('Edit Column Name reopened on a group renamed in the panel keeps what the user types while the panel rebuilds', async () => {
        const api = createGrid('deferred-rename-reopen-typing', {
            sideBar: deferredSideBar,
            columnDefs: [
                { field: 'country' },
                {
                    groupId: 'medals',
                    headerName: 'Medals',
                    headerNameEditable: true,
                    children: [{ field: 'gold' }, { field: 'silver' }],
                },
            ],
        });
        await renameInToolPanel(api, 'Medals', 'Awards');
        await clickToolPanelItem(api, 'Awards', 'Edit Column Name');
        const input = await headerNameInput();
        const start = input.value;
        const typed: string[] = [];
        for (const value of ['AwardsX', 'AwardsXY']) {
            typeInto(input, value);
            // a staged hide rebuilds the panel's rows while the editor is open
            await clickToolPanelCheckbox(api, 'Silver');
            await waitFor(() => expect(toolPanelRowLabels(api, 'group')).toEqual([value]));
            typed.push(input.value);
        }
        expect({ start, typed }).toEqual({ start: 'Awards', typed: ['AwardsX', 'AwardsXY'] });
    });

    test('typing a name in Edit Column Name from the panel shows each name and keeps the panel rows', async () => {
        const api = createGrid('deferred-rename-keeps-rows', {
            sideBar: deferredSideBar,
            columnDefs: [{ field: 'country' }, { field: 'gold', headerNameEditable: true }, { field: 'silver' }],
        });
        const silverRow = await findToolPanelRow(api, 'Silver');
        await clickToolPanelItem(api, 'Gold', 'Edit Column Name');
        const input = await headerNameInput();
        typeInto(input, 'Top Gold');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Country', 'Top Gold', 'Silver']));
        expect({
            silverRowKept: (await findToolPanelRow(api, 'Silver')) === silverRow,
            applyDisabled: applyButton(api).disabled,
        }).toEqual({ silverRowKept: true, applyDisabled: false });
    });

    test('the panel menu of a column renamed in the panel names it by the staged name, as a panel without Apply does', async () => {
        const columnDefs = [{ field: 'country', enableRowGroup: true, headerNameEditable: true }, { field: 'gold' }];
        const menuAfterRename = async (api: GridApi): Promise<string[]> => {
            await renameInToolPanel(api, 'Country', 'Nation');
            await openToolPanelMenu(api, 'Nation');
            const entries = await waitFor(() => {
                const result = openMenuEntries();
                expect(result).toContain('Edit Column Name');
                return result;
            });
            return entries;
        };
        const immediate = await menuAfterRename(
            createGrid('immediate-rename-menu-labels', { sideBar: 'columns', columnDefs })
        );
        gridsManager.reset();

        const deferred = await menuAfterRename(
            createGrid('deferred-rename-menu-labels', { sideBar: deferredSideBar, columnDefs })
        );
        expect({ immediate, deferred }).toEqual({
            immediate: [
                'Scroll Nation into View',
                'Group by Nation',
                'separator',
                'Edit Column Name',
                'separator',
                'Move Up',
                'Move Down',
            ],
            deferred: immediate,
        });
    });

    test('Edit Calculated Column in the panel on a column with a header name override shows the override, as Apply keeps it', async () => {
        const api = createGrid('deferred-edit-calculated-override', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        api.applyColumnState({ state: [{ colId: 'total', headerName: 'X' }] });
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'X']));
        await clickToolPanelItem(api, 'X', 'Edit Calculated Column');
        setTitle('Y');
        setExpression('[Gold] * 2');
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        closeDialog();
        const panel = toolPanelRowLabels(api, 'column');
        expect(panel).toEqual(['Gold', 'Silver', 'X']);
        await clickToolPanelItem(api, 'X', 'Edit Calculated Column');
        const reopenedTitle = calculatedTitleInput().value;
        closeDialog();
        applyButton(api).click();
        await waitFor(() => expect(api.getColumnDef('total')!.calculatedExpression).toBe('[gold] * 2'));
        expect({
            reopenedTitle,
            grid: api.getDisplayNameForColumn(api.getColumn('total')!, 'header'),
            panel: toolPanelRowLabels(api, 'column'),
        }).toEqual({ reopenedTitle: 'X', grid: 'X', panel: ['Gold', 'Silver', 'X'] });
    });

    test('Edit Calculated Column in the panel on a column with a headerValueGetter shows the name Apply makes, the staged copy too', async () => {
        const api = createGrid('deferred-edit-calculated-header-value-getter', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            defaultColDef: {
                headerValueGetter: (params) => (params.colDef.headerName ?? '').toUpperCase(),
            },
            columnDefs: [
                { field: 'gold', headerName: 'Gold' },
                { field: 'silver', headerName: 'Silver' },
                {
                    colId: 'total',
                    headerName: 'Total',
                    calculatedExpression: '[gold] + [silver]',
                    enableDuplicate: true,
                },
            ],
        });
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['GOLD', 'SILVER', 'TOTAL']));
        await clickToolPanelItem(api, 'TOTAL', 'Edit Calculated Column');
        setTitle('Sum');
        closeDialog();
        await waitFor(() => expect(applyButton(api).disabled).toBe(false));
        await clickToolPanelItem(api, 'SUM', 'Duplicate Calculated Column');
        const staged = {
            panel: toolPanelRowLabels(api, 'column'),
            grid: api.getDisplayNameForColumn(api.getColumn('total')!, 'header'),
        };
        applyButton(api).click();
        await waitFor(() => expect(api.getColumnDef('total')!.headerName).toBe('Sum'));
        expect({
            staged,
            applied: {
                panel: toolPanelRowLabels(api, 'column'),
                grid: api.getDisplayNameForColumn(api.getColumn('total')!, 'header'),
            },
        }).toEqual({
            staged: { panel: ['GOLD', 'SILVER', 'SUM', 'SUM'], grid: 'TOTAL' },
            applied: { panel: ['GOLD', 'SILVER', 'SUM', 'SUM'], grid: 'SUM' },
        });
    });

    test('a title staged in the panel and then made outside it leaves nothing to apply', async () => {
        const api = createGrid('deferred-staged-title-made-outside', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setTitle('Grand');
        closeDialog();
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Grand']));
        expect(applyButton(api).disabled).toBe(false);

        api.openCalculatedColumnDialog('total');
        setTitle('Grand');
        closeDialog();
        await waitFor(() => expect(api.getColumnDef('total')?.headerName).toBe('Grand'));
        expect({ applyDisabled: applyButton(api).disabled, panel: toolPanelRowLabels(api, 'column') }).toEqual({
            applyDisabled: true,
            panel: ['Gold', 'Silver', 'Grand'],
        });
    });

    test('a title staged in the panel and made outside to another title stays staged over it', async () => {
        const api = createGrid('deferred-staged-title-other-outside', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setTitle('Grand');
        closeDialog();
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Grand']));

        api.openCalculatedColumnDialog('total');
        setTitle('Sum');
        closeDialog();
        await waitFor(() => expect(api.getColumnDef('total')?.headerName).toBe('Sum'));
        const staged = { applyDisabled: applyButton(api).disabled, panel: toolPanelRowLabels(api, 'column') };
        applyButton(api).click();
        await waitFor(() => expect(api.getColumnDef('total')?.headerName).toBe('Grand'));
        expect(staged).toEqual({ applyDisabled: false, panel: ['Gold', 'Silver', 'Grand'] });
    });

    test('Edit Column Name in the panel on a group only its custom layout holds applies on Apply', async () => {
        const layoutPanel = (id: string, buttons: ('apply' | 'cancel')[] | undefined) => ({
            ...deferredPanel(id),
            toolPanelParams: { buttons, suppressSyncLayoutWithGrid: true },
        });
        const api = createGrid('deferred-rename-layout-group', {
            sideBar: { toolPanels: [layoutPanel('columns', ['apply', 'cancel']), layoutPanel('live', undefined)] },
            columnDefs: [{ field: 'country' }, { field: 'gold' }],
        });
        const layout = [
            {
                groupId: 'layoutOnly',
                headerName: 'Layout Only',
                headerNameEditable: true,
                children: [{ field: 'gold' }],
            },
        ];
        const openPanel = (id: string): Promise<IColumnToolPanel> => {
            api.openToolPanel(id);
            return waitFor(() => {
                const instance = api.getToolPanelInstance<IColumnToolPanel>(id);
                if (!instance) {
                    throw new Error(`the ${id} Columns Tool Panel is not created`);
                }
                return instance;
            });
        };
        // the panel without Apply, laid out the same, shows the group's name as the grid holds it
        const livePanelLabel = async (): Promise<string | null | undefined> => {
            (await openPanel('live')).setColumnLayout(layout);
            const list = getGridElement(api)!.querySelectorAll('.ag-column-select-list')[1];
            const viewport = list.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport')!;
            Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
            viewport.dispatchEvent(new Event('scroll'));
            const label = await waitFor(
                () => list.querySelector('.ag-column-select-column-group .ag-column-select-column-label')!.textContent
            );
            await openPanel('columns');
            return label;
        };
        const toolPanel = await openPanel('columns');
        toolPanel.setColumnLayout(layout);
        await renameInToolPanel(api, 'Layout Only', 'Renamed');
        toolPanel.setColumnLayout(layout);
        const staged = { panel: toolPanelRowLabels(api, 'group'), live: await livePanelLabel() };
        applyButton(api).click();
        // the panel's items are built again, reading the group's name afresh
        toolPanel.setColumnLayout(layout);
        expect({ staged, applied: { panel: toolPanelRowLabels(api, 'group'), live: await livePanelLabel() } }).toEqual({
            staged: { panel: ['Renamed'], live: 'Layout Only' },
            applied: { panel: ['Renamed'], live: 'Renamed' },
        });
    });

    test('Cancel shows the names a custom layout held before Edit Column Name staged new ones', async () => {
        const api = createGrid('deferred-rename-layout-cancel', {
            sideBar: {
                toolPanels: [
                    {
                        ...deferredPanel('columns'),
                        toolPanelParams: { buttons: ['apply', 'cancel'], suppressSyncLayoutWithGrid: true },
                    },
                ],
            },
            columnDefs: [{ field: 'country' }, { field: 'gold', headerNameEditable: true }],
        });
        api.openToolPanel('columns');
        const toolPanel = await waitFor(() => {
            const instance = api.getToolPanelInstance<IColumnToolPanel>('columns');
            if (!instance) {
                throw new Error('the Columns Tool Panel is not created');
            }
            return instance;
        });
        toolPanel.setColumnLayout([
            { groupId: 'medals', headerName: 'Medals', headerNameEditable: true, children: [{ field: 'gold' }] },
            { field: 'country' },
        ]);
        const labels = () => ({ groups: toolPanelRowLabels(api, 'group'), columns: toolPanelRowLabels(api, 'column') });
        await renameInToolPanel(api, 'Medals', 'Awards');
        await renameInToolPanel(api, 'Gold', 'Golden');
        const staged = labels();
        cancelButton(api).click();
        expect({ staged, cancelled: labels() }).toEqual({
            staged: { groups: ['Awards'], columns: ['Golden', 'Country'] },
            cancelled: { groups: ['Medals'], columns: ['Gold', 'Country'] },
        });
    });

    test('Apply in the panel applies an edit its Edit Calculated Column dialog holds for applyDebounce', async () => {
        const api = createGrid('deferred-apply-pending-dialog-edit', {
            sideBar: deferredSideBar,
            calculatedColumns: { applyDebounce: 10000 },
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelCheckbox(api, 'Silver');
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setExpression('[Gold] * 2');
        applyButton(api).click();
        const applied = {
            expression: api.getColumnDef('total')?.calculatedExpression,
            silverVisible: api.getColumn('silver')!.isVisible(),
            applyDisabled: applyButton(api).disabled,
        };
        closeDialog();
        expect({ applied, closed: { applyDisabled: applyButton(api).disabled } }).toEqual({
            applied: { expression: '[gold] * 2', silverVisible: false, applyDisabled: true },
            closed: { applyDisabled: true },
        });
    });

    test('Edit Calculated Column references columns and groups by the names the panel shows, staged ones included, as a panel without Apply does', async () => {
        const steps = async (api: GridApi, apply: () => void) => {
            await renameInToolPanel(api, 'Gold', 'Medals');
            await renameInToolPanel(api, 'B', 'Z');
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            const opened = getExpressionInput().value;
            setExpression('[Medals] * [Z Count]');
            closeDialog();
            apply();
            return { opened, stored: api.getColumnDef('total')?.calculatedExpression };
        };
        const options = (sideBarDef: GridOptions['sideBar']): Partial<GridOptions> => ({
            sideBar: sideBarDef,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', headerNameEditable: true },
                { groupId: 'a', headerName: 'A', children: [{ field: 'silver', headerName: 'Count' }] },
                {
                    groupId: 'b',
                    headerName: 'B',
                    headerNameEditable: true,
                    children: [{ field: 'bronze', headerName: 'Count' }],
                },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [bronze]' },
            ],
        });
        const immediate = await steps(createGrid('staged-references-immediate', options(sideBar)), () => {});
        gridsManager.reset();
        const api = createGrid('staged-references', options(deferredSideBar));
        expect({ deferred: await steps(api, () => applyButton(api).click()), immediate }).toEqual({
            deferred: immediate,
            immediate: { opened: '[Medals] + [Z Count]', stored: '[gold] * [bronze]' },
        });
    });

    test('Edit Calculated Column keeps the last accepted title staged when getValidationErrors rejects a later one, as a panel without Apply does', async () => {
        const steps = async (api: GridApi, apply: () => void) => {
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setTitle('Sum');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toContain('Sum'));
            setTitle('Forbidden');
            // the rejected title flushes on the next frame, as the accepted one did
            await waitFor(() => expect(calculatedTitleInput().value).toBe('Forbidden'));
            await new Promise((resolve) => requestAnimationFrame(resolve));
            const shown = toolPanelRowLabels(api, 'column');
            closeDialog();
            apply();
            const column = api.getColumn('total')!;
            return { shown, applied: api.getDisplayNameForColumn(column, 'header') };
        };
        const options = (sideBarDef: GridOptions['sideBar']): Partial<GridOptions> => ({
            sideBar: sideBarDef,
            calculatedColumns: {
                getValidationErrors: (params) => ({
                    headerName: params.colDef.headerName === 'Forbidden' ? ['Choose another title.'] : [],
                }),
            },
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        const immediate = await steps(createGrid('rejected-title-immediate', options(sideBar)), () => {});
        gridsManager.reset();
        const api = createGrid('rejected-title', options(deferredSideBar));
        expect({ deferred: await steps(api, () => applyButton(api).click()), immediate }).toEqual({
            deferred: immediate,
            immediate: { shown: ['Gold', 'Silver', 'Sum'], applied: 'Sum' },
        });
    });

    test('Cancel and a change outside the panel close the Edit Calculated Column dialog and the Edit Column Name editor opened from the panel', async () => {
        const api = createGrid('deferred-cancel-closes-editors', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', headerNameEditable: true },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        const open = () => ({
            dialog: !!document.querySelector('.ag-calculated-column-form'),
            editor: !!document.querySelector('.ag-column-header-edit-popup-editor'),
        });
        const stage = async () => {
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setTitle('Sum');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum']));
            await clickToolPanelItem(api, 'Gold', 'Edit Column Name');
            typeInto(await headerNameInput(), 'Top Gold');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Top Gold', 'Silver', 'Sum']));
            expect(open()).toEqual({ dialog: true, editor: true });
        };

        await stage();
        cancelButton(api).click();
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total']));
        expect({ open: open(), applyDisabled: applyButton(api).disabled }).toEqual({
            open: { dialog: false, editor: false },
            applyDisabled: true,
        });

        await stage();
        api.applyColumnState({ state: [{ colId: 'silver', hide: true }] });
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total']));
        expect({ open: open(), applyDisabled: applyButton(api).disabled }).toEqual({
            open: { dialog: false, editor: false },
            applyDisabled: true,
        });
    });

    test('Remove Column in the panel closes the Edit Calculated Column dialog open on the column, a staged copy or a live one, as a panel without Apply does', async () => {
        const columnDefs = [
            { field: 'gold' },
            { field: 'silver' },
            { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]', enableDuplicate: true },
        ];
        const dialogOpen = () => !!document.querySelector('.ag-calculated-column-form');
        const steps = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Total', 'Duplicate Calculated Column');
            await waitFor(() =>
                expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total', 'Total'])
            );
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column', 1);
            const copyOpened = dialogOpen();
            await clickToolPanelItem(api, 'Total', 'Remove Column', 1);
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total']));
            const copyRemoved = dialogOpen();
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            const liveOpened = dialogOpen();
            await clickToolPanelItem(api, 'Total', 'Remove Column');
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver']));
            return { copyOpened, copyRemoved, liveOpened, liveRemoved: dialogOpen() };
        };
        const expected = { copyOpened: true, copyRemoved: false, liveOpened: true, liveRemoved: false };
        const immediate = createGrid('remove-closes-dialog-immediate', {
            sideBar: 'columns',
            calculatedColumns: true,
            columnDefs,
        });
        const withoutApply = await steps(immediate);
        gridsManager.reset();

        const api = createGrid('deferred-remove-closes-dialog', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs,
        });
        expect({ withoutApply, withApply: await steps(api) }).toEqual({ withoutApply: expected, withApply: expected });
    });

    test('Edit Calculated Column in the panel typed back to the column as it is leaves nothing to apply', async () => {
        const api = createGrid('deferred-edit-calculated-typed-back', {
            sideBar: deferredSideBar,
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
        });
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setTitle('Sum');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum']));
        expect(applyButton(api).disabled).toBe(false);
        setTitle('Total');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total']));
        expect(applyButton(api).disabled).toBe(true);
        // an expression typed in other words for the same columns stages nothing either
        closeDialog();
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setExpression('[gold] + [silver]');
        // closing the dialog stages its last edit
        closeDialog();
        const appliesUnchanged = !applyButton(api).disabled;
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setExpression('[Silver]');
        closeDialog();
        expect({ appliesUnchanged, appliesChanged: !applyButton(api).disabled }).toEqual({
            appliesUnchanged: false,
            appliesChanged: true,
        });
    });

    test("Edit Calculated Column in the panel with the dialog's own Apply waits for the panel's Apply", async () => {
        const api = createGrid('deferred-edit-calculated-dialog-apply', {
            sideBar: deferredSideBar,
            calculatedColumns: { applyMode: 'deferred' },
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
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        setTitle('Sum');
        setExpression('[Gold] * 2');
        clickDialogButton('Apply');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum']));
        expect({ grid: grid(), applyDisabled: applyButton(api).disabled }).toEqual({
            grid: { name: 'Total', expression: '[gold] + [silver]' },
            applyDisabled: false,
        });
        applyButton(api).click();
        await waitFor(() => expect(grid()).toEqual({ name: 'Sum', expression: '[gold] * 2' }));
    });

    test("Edit Calculated Column reopened in the panel after a rejected data type shows the column's own data type", async () => {
        const api = createGrid('deferred-edit-calculated-rejected-type', {
            sideBar: deferredSideBar,
            calculatedColumns: {
                getValidationErrors: (params) =>
                    params.colDef.cellDataType !== 'number' ? { cellDataType: ['Use Number.'] } : null,
            },
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                {
                    colId: 'total',
                    headerName: 'Total',
                    calculatedExpression: '[gold] + [silver]',
                    cellDataType: 'number',
                },
            ],
        });
        const dataType = () =>
            getCalculatedColumnDialog().querySelector('.ag-select .ag-picker-field-display')?.textContent?.trim();
        await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
        const ownType = dataType();
        setTitle('Sum');
        setExpression('[Gold] * 2');
        await selectDataType('Text');
        await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Sum']));
        closeDialog();
        await clickToolPanelItem(api, 'Sum', 'Edit Calculated Column');
        expect({
            ownType,
            reopened: dataType(),
            title: calculatedTitleInput().value,
            expression: getExpressionInput().value,
        }).toEqual({ ownType: 'Number', reopened: 'Number', title: 'Sum', expression: '[Gold] * 2' });
    });

    test('the pills of columns renamed in the panel show the staged names, as a panel without Apply does, until Cancel', async () => {
        const columnDefs: ColDef[] = [
            { field: 'country', rowGroup: true, headerNameEditable: true },
            { field: 'silver', pivot: true, headerNameEditable: true },
            { field: 'gold', aggFunc: 'sum', headerNameEditable: true },
        ];
        const pills = (api: GridApi) => {
            const texts = (zone: string) =>
                Array.from(
                    getGridElement(api)!.querySelectorAll(
                        `.ag-column-panel .ag-column-drop-${zone} .ag-column-drop-cell-text`
                    )
                ).map((pill) => pill.textContent);
            return { rowGroups: texts('rowgroup'), values: texts('aggregation'), columnLabels: texts('pivot') };
        };
        const renameAll = async (api: GridApi) => {
            await renameInToolPanel(api, 'Country', 'Nation');
            await renameInToolPanel(api, 'Silver', 'Argent');
            await renameInToolPanel(api, 'sum(Gold)', 'Or');
        };
        const immediate = createGrid('deferred-rename-pills-immediate', { sideBar, pivotMode: true, columnDefs });
        await renameAll(immediate);
        const deferred = createGrid('deferred-rename-pills', { sideBar: deferredSideBar, pivotMode: true, columnDefs });
        await renameAll(deferred);
        const renamed = { rowGroups: ['Nation'], values: ['sum(Or)'], columnLabels: ['Argent'] };
        expect({ immediate: pills(immediate), deferred: pills(deferred) }).toEqual({
            immediate: renamed,
            deferred: renamed,
        });

        cancelButton(deferred).click();
        await waitFor(() =>
            expect(pills(deferred)).toEqual({ rowGroups: ['Country'], values: ['sum(Gold)'], columnLabels: ['Silver'] })
        );

        await renameAll(deferred);
        applyButton(deferred).click();
        await waitFor(() => expect(pills(deferred)).toEqual(renamed));
    });

    test('Edit Calculated Column in the panel resolves a reference against the columns Apply makes, staged copies and removals included, as a panel without Apply does', async () => {
        const columnDefs = [
            { field: 'gold' },
            { field: 'silver' },
            { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
        ];
        /** Edit Calculated Column on Total to `expression`, references mapped again when `refresh`; then `apply`. */
        const editTotal = async (api: GridApi, expression: string, refresh: boolean, apply: () => Promise<void>) => {
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setExpression(expression);
            if (refresh) {
                api.refreshCalculatedColumns();
            }
            closeDialog();
            await apply();
            return {
                expression: api.getColumnDef('total')?.calculatedExpression,
                value: api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'total' }),
            };
        };
        const steps = async (api: GridApi, apply: () => Promise<void>) => {
            await clickToolPanelItem(api, 'Silver', 'Duplicate Column');
            await waitFor(() =>
                expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Silver', 'Total'])
            );
            const withCopy = await editTotal(api, '[Silver] * 10', true, apply);
            await clickToolPanelItem(api, 'Silver', 'Remove Column', 1);
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Total']));
            const copyRemoved = await editTotal(api, '[Silver] * 100', false, apply);
            return { withCopy, copyRemoved };
        };
        const options = { calculatedColumns: true, defaultColDef: { enableDuplicate: true }, columnDefs };
        const immediate = createGrid('deferred-edit-calculated-references-immediate', {
            ...options,
            sideBar: 'columns',
        });
        const expected = await steps(immediate, async () => {});
        gridsManager.reset();

        const api = createGrid('deferred-edit-calculated-references', { ...options, sideBar: deferredSideBar });
        const actual = await steps(api, async () => {
            applyButton(api).click();
            await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        });
        expect({ actual, expected }).toEqual({
            actual: expected,
            expected: {
                withCopy: { expression: '[Silver] * 10', value: '#PARSE!' },
                copyRemoved: { expression: '[silver] * 100', value: 200 },
            },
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
});
