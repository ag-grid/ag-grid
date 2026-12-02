import { waitFor } from '@testing-library/dom';

import type { ColDef, GridApi } from 'ag-grid-community';

import {
    createDeferredNonPivotGrid,
    createImmediateNonPivotGrid,
    createPrimaryColumnComp,
    getApplyButton,
    getDropZoneText,
    getPivotModeToggle,
    getUpdateStrategy,
    setupDeferredPivotModeSuite,
} from './deferredPivotModeHarness';

describe('deferred column tool panel pivot mode - pivot columns across pivot mode toggles', () => {
    setupDeferredPivotModeSuite();

    const pivotColumnDefs: ColDef[] = [
        { field: 'athlete', enableRowGroup: true, enablePivot: true },
        { field: 'country', enableRowGroup: true, enablePivot: true },
        { field: 'year', enableRowGroup: true, enablePivot: true },
        { field: 'gold', enableValue: true, aggFunc: 'sum' },
    ];
    const noPivotColumnsText = 'Drag here to set column labels';
    const getPivotColIds = (gridApi: GridApi): string[] => gridApi.getPivotColumns().map((col) => col.getColId());

    const pivotColumnClears: [string, (gridApi: GridApi) => void][] = [
        ['resetColumnState', (gridApi) => gridApi.resetColumnState()],
        ['applyColumnState', (gridApi) => gridApi.applyColumnState({ defaultState: { pivot: false } })],
        ['setPivotColumns([])', (gridApi) => gridApi.setPivotColumns([])],
    ];
    const pivotColumnClearRows: [string, string, boolean, (gridApi: GridApi) => void][] = [];
    for (const deferred of [true, false]) {
        for (const [clearedBy, clear] of pivotColumnClears) {
            pivotColumnClearRows.push([deferred ? 'deferred' : 'immediate', clearedBy, deferred, clear]);
        }
    }

    test.each(pivotColumnClearRows)(
        'the %s panel turning pivot mode back on after %s cleared the pivot columns it set pivots on none',
        async (_panel, _clearedBy, deferred, clear) => {
            const { gridApi, toolPanel, toolPanelGui } = deferred
                ? await createDeferredNonPivotGrid(pivotColumnDefs)
                : await createImmediateNonPivotGrid(pivotColumnDefs);
            const apply = () => {
                if (deferred) {
                    getApplyButton(toolPanelGui).click();
                }
            };

            getPivotModeToggle(toolPanelGui).click();
            toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
            apply();
            expect(gridApi.isPivotMode()).toBe(true);
            expect(getPivotColIds(gridApi)).toEqual(['year']);
            expect(getDropZoneText(toolPanel.pivotDropZonePanel)).toContain('Year');

            clear(gridApi);
            gridApi.setGridOption('pivotMode', false);
            expect(getPivotColIds(gridApi)).toEqual([]);

            getPivotModeToggle(toolPanelGui).click();
            await waitFor(() => expect(getDropZoneText(toolPanel.pivotDropZonePanel)).toContain(noPivotColumnsText));
            apply();

            expect(gridApi.isPivotMode()).toBe(true);
            expect(getPivotColIds(gridApi)).toEqual([]);
        }
    );

    test('the immediate panel turning pivot mode back on restores the pivot columns its switch-off cleared', async () => {
        const { gridApi, toolPanel, toolPanelGui } = await createImmediateNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        getPivotModeToggle(toolPanelGui).click();
        expect(gridApi.isPivotMode()).toBe(false);
        expect(getPivotColIds(gridApi)).toEqual([]);

        getPivotModeToggle(toolPanelGui).click();

        expect(gridApi.isPivotMode()).toBe(true);
        expect(getPivotColIds(gridApi)).toEqual(['year']);
        await waitFor(() => expect(getDropZoneText(toolPanel.pivotDropZonePanel)).toContain('Year'));
    });

    test.each([
        ['with Apply', 'without it', true],
        ['without Apply', 'with it', false],
    ])('a pivot mode switch-off made %s is not restored by a switch-on made %s', async (_off, _on, offDeferred) => {
        const { gridApi, toolPanel, toolPanelGui } = await createImmediateNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        const strategy = getUpdateStrategy(toolPanel);
        strategy.setPivotMode(offDeferred, false, 'toolPanelUi');
        strategy.commit(offDeferred);
        expect(gridApi.isPivotMode()).toBe(false);

        strategy.setPivotMode(!offDeferred, true, 'toolPanelUi');
        strategy.commit(!offDeferred);

        expect(gridApi.isPivotMode()).toBe(true);
        expect(getPivotColIds(gridApi)).toEqual([]);
    });

    test('the immediate panel turning pivot mode on keeps the pivot columns the grid kept through an API switch-off', async () => {
        const { gridApi, toolPanel, toolPanelGui } = await createImmediateNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        gridApi.setGridOption('pivotMode', false);
        expect(getPivotColIds(gridApi)).toEqual(['year']);

        getPivotModeToggle(toolPanelGui).click();

        expect(gridApi.isPivotMode()).toBe(true);
        expect(getPivotColIds(gridApi)).toEqual(['year']);
    });

    const pivotColumnChanges: [string, (gridApi: GridApi) => void][] = [
        [
            'setPivotColumns to others then none',
            (gridApi) => {
                gridApi.setPivotColumns(['country']);
                gridApi.setPivotColumns([]);
            },
        ],
        ...pivotColumnClears,
        ['removePivotColumns', (gridApi) => gridApi.removePivotColumns(['year'])],
    ];
    const pivotColumnChangeRows: [string, string, boolean, (gridApi: GridApi) => void][] = [];
    for (const deferred of [true, false]) {
        for (const [changedBy, change] of pivotColumnChanges) {
            pivotColumnChangeRows.push([deferred ? 'deferred' : 'immediate', changedBy, deferred, change]);
        }
    }

    test.each(pivotColumnChangeRows)(
        'the %s panel turning pivot mode back on restores no pivot columns after %s once the panel turned it off',
        async (_panel, _changedBy, deferred, change) => {
            const { gridApi, toolPanel, toolPanelGui } = deferred
                ? await createDeferredNonPivotGrid(pivotColumnDefs)
                : await createImmediateNonPivotGrid(pivotColumnDefs);
            const apply = () => {
                if (deferred) {
                    getApplyButton(toolPanelGui).click();
                }
            };
            getPivotModeToggle(toolPanelGui).click();
            toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
            apply();
            getPivotModeToggle(toolPanelGui).click();
            apply();
            expect(gridApi.isPivotMode()).toBe(false);
            expect(getPivotColIds(gridApi)).toEqual([]);

            change(gridApi);

            getPivotModeToggle(toolPanelGui).click();
            await waitFor(() => expect(getDropZoneText(toolPanel.pivotDropZonePanel)).toContain(noPivotColumnsText));
            apply();

            expect(gridApi.isPivotMode()).toBe(true);
            expect(getPivotColIds(gridApi)).toEqual([]);
        }
    );

    test.each([
        ['deferred', true],
        ['immediate', false],
    ])(
        'the %s panel turning pivot mode back on keeps the pivot columns new columnDefs gave once the panel turned it off',
        async (_panel, deferred) => {
            const { gridApi, toolPanel, toolPanelGui } = deferred
                ? await createDeferredNonPivotGrid(pivotColumnDefs)
                : await createImmediateNonPivotGrid(pivotColumnDefs);
            const apply = () => {
                if (deferred) {
                    getApplyButton(toolPanelGui).click();
                }
            };
            getPivotModeToggle(toolPanelGui).click();
            toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
            apply();
            getPivotModeToggle(toolPanelGui).click();
            apply();

            gridApi.setGridOption(
                'columnDefs',
                pivotColumnDefs.map((colDef) => (colDef.field === 'country' ? { ...colDef, pivot: true } : colDef))
            );
            expect(getPivotColIds(gridApi)).toEqual(['country']);

            getPivotModeToggle(toolPanelGui).click();
            apply();

            expect(gridApi.isPivotMode()).toBe(true);
            expect(getPivotColIds(gridApi)).toEqual(['country']);
        }
    );

    test('the deferred panel ticks the pivot columns its switch-on will restore', async () => {
        const { gridApi, toolPanel, toolPanelGui } = await createDeferredNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        getApplyButton(toolPanelGui).click();
        getPivotModeToggle(toolPanelGui).click();
        getApplyButton(toolPanelGui).click();
        expect(gridApi.isPivotMode()).toBe(false);

        getPivotModeToggle(toolPanelGui).click();

        expect(getDropZoneText(toolPanel.pivotDropZonePanel)).toContain('Year');
        expect(createPrimaryColumnComp(toolPanel, 'Year').isSelected()).toBe(true);
        expect(createPrimaryColumnComp(toolPanel, 'Country').isSelected()).toBe(false);
    });

    test('the deferred panel shows the grid pivot columns, not the ones it turned off, once the grid API turns pivot mode on', async () => {
        const { gridApi, toolPanel, toolPanelGui } = await createDeferredNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        getApplyButton(toolPanelGui).click();
        getPivotModeToggle(toolPanelGui).click();
        getApplyButton(toolPanelGui).click();
        expect(gridApi.isPivotMode()).toBe(false);

        gridApi.setGridOption('pivotMode', true);

        await waitFor(() => expect(getDropZoneText(toolPanel.pivotDropZonePanel)).toContain(noPivotColumnsText));
        expect(getDropZoneText(toolPanel.pivotDropZonePanel)).not.toContain('Year');
        expect(getPivotColIds(gridApi)).toEqual([]);
        expect(getApplyButton(toolPanelGui).disabled).toBe(true);
    });
});
