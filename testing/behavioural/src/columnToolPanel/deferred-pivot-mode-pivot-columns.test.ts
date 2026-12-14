import { getByTestId, waitFor } from '@testing-library/dom';
import { asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GridApi } from 'ag-grid-community';
import { agTestIdFor } from 'ag-grid-community';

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

    const pivotOnlyCountryColumnDefs = pivotColumnDefs.map((colDef) =>
        colDef.field === 'country' ? { field: 'country', enablePivot: true } : colDef
    );
    const getShownPivotLabels = (toolPanel: any): (string | null)[] => {
        const pivotDropZoneGui: HTMLElement = toolPanel.pivotDropZonePanel.getGui();
        return Array.from(pivotDropZoneGui.querySelectorAll('.ag-column-drop-cell-text'), (pill) => pill.textContent);
    };
    const toLabels = (colIds: string[]) => colIds.map((colId) => colId[0].toUpperCase() + colId.slice(1));

    /** Ticks a column's checkbox in the column list: a pivot-only column becomes a pivot column in pivot mode. */
    async function tickColumn(toolPanelGui: HTMLElement, label: string): Promise<void> {
        const viewport = toolPanelGui.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport')!;
        Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));
        const checkbox = await waitFor(() =>
            getByTestId(toolPanelGui, agTestIdFor.columnSelectListItemCheckbox(`${label} Column`))
        );
        checkbox.click();
    }

    test.each([
        ['its switch-off cleared', false, ['year', 'country']],
        ['staged in Column Labels', true, ['year', 'athlete', 'country']],
    ])(
        'Apply gives the pivot columns the deferred panel shows, a ticked one included, after pivot mode is switched off and on again over the ones %s',
        async (_base, staged, expected) => {
            const { gridApi, toolPanel, toolPanelGui } = await createDeferredNonPivotGrid(pivotOnlyCountryColumnDefs);
            const toggle = () => getPivotModeToggle(toolPanelGui).click();
            const apply = () => getApplyButton(toolPanelGui).click();
            toggle();
            toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
            apply();
            toggle();
            apply();
            expect(gridApi.isPivotMode()).toBe(false);
            expect(getPivotColIds(gridApi)).toEqual([]);

            toggle();
            if (staged) {
                toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('athlete'));
            }
            await tickColumn(toolPanelGui, 'Country');
            toggle();
            toggle();
            await waitFor(() => expect(getShownPivotLabels(toolPanel)).toEqual(toLabels(expected)));
            expect(getPivotColIds(gridApi)).toEqual([]);

            apply();

            expect(gridApi.isPivotMode()).toBe(true);
            expect(getPivotColIds(gridApi)).toEqual(expected);
        }
    );

    const tickedUnderSwitchedOffRows: [string, string, boolean, string, string[]][] = [];
    for (const deferred of [true, false]) {
        tickedUnderSwitchedOffRows.push(
            [deferred ? 'deferred' : 'immediate', 'its switch-off cleared', deferred, 'panel', ['year', 'country']],
            [deferred ? 'deferred' : 'immediate', 'an API switch-off kept', deferred, 'api', ['year', 'country']],
            [
                deferred ? 'deferred' : 'immediate',
                'staged in Column Labels',
                deferred,
                'staged',
                ['year', 'athlete', 'country'],
            ]
        );
    }

    test.each(tickedUnderSwitchedOffRows)(
        'the %s panel clears a pivot column ticked under a switch-on switched back off, and restores it at the next switch-on over the ones %s',
        async (_panel, _base, deferred, base, expected) => {
            const { gridApi, toolPanel, toolPanelGui } = deferred
                ? await createDeferredNonPivotGrid(pivotOnlyCountryColumnDefs)
                : await createImmediateNonPivotGrid(pivotOnlyCountryColumnDefs);
            const toggle = () => getPivotModeToggle(toolPanelGui).click();
            const apply = () => {
                if (deferred) {
                    getApplyButton(toolPanelGui).click();
                }
            };
            toggle();
            toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
            apply();
            if (base === 'api') {
                gridApi.setGridOption('pivotMode', false);
            } else {
                toggle();
                apply();
            }
            expect(gridApi.isPivotMode()).toBe(false);
            expect(getPivotColIds(gridApi)).toEqual(base === 'api' ? ['year'] : []);

            toggle();
            if (base === 'staged') {
                toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('athlete'));
            }
            await tickColumn(toolPanelGui, 'Country');
            toggle();
            apply();

            expect(gridApi.isPivotMode()).toBe(false);
            expect(getPivotColIds(gridApi)).toEqual([]);

            toggle();
            await waitFor(() => expect(getShownPivotLabels(toolPanel)).toEqual(toLabels(expected)));
            apply();

            expect(gridApi.isPivotMode()).toBe(true);
            expect(getPivotColIds(gridApi)).toEqual(expected);
        }
    );

    test.each([
        ['its switch-off cleared', 'panel', []],
        ['an API switch-off kept', 'api', [['year']]],
        ['staged in Column Labels', 'staged', []],
        ['pivot mode on', 'on', [['year']]],
    ])(
        'one deferred Apply of a switch-on with a ticked pivot column switched back off raises columnPivotChanged only for the change to its end state, over the ones %s',
        async (_base, base, expectedChanges) => {
            const { gridApi, toolPanel, toolPanelGui } = await createDeferredNonPivotGrid(pivotOnlyCountryColumnDefs);
            const toggle = () => getPivotModeToggle(toolPanelGui).click();
            const apply = () => getApplyButton(toolPanelGui).click();
            toggle();
            toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
            apply();
            if (base === 'api') {
                gridApi.setGridOption('pivotMode', false);
            } else if (base !== 'on') {
                toggle();
                apply();
            }
            expect(gridApi.isPivotMode()).toBe(base === 'on');
            expect(getPivotColIds(gridApi)).toEqual(base === 'api' || base === 'on' ? ['year'] : []);
            // eslint-disable-next-line no-restricted-syntax -- lets the setup's own pivot events arrive before recording
            await asyncSetTimeout(1);

            if (base !== 'on') {
                toggle();
            }
            if (base === 'staged') {
                toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('athlete'));
            }
            await tickColumn(toolPanelGui, 'Country');
            toggle();
            const pivotChanges: string[][] = [];
            gridApi.addEventListener('columnPivotChanged', (event) => {
                pivotChanges.push((event.columns ?? []).map((column) => column.getColId()));
            });
            apply();
            // eslint-disable-next-line no-restricted-syntax -- waits a macrotask for every event of the Apply to arrive; polling would pass on the first one
            await asyncSetTimeout(1);

            expect({ pivotMode: gridApi.isPivotMode(), pivots: getPivotColIds(gridApi), pivotChanges }).toEqual({
                pivotMode: false,
                pivots: [],
                pivotChanges: expectedChanges,
            });
        }
    );

    test.each([
        ['deferred', true],
        ['immediate', false],
    ])('the %s panel makes a pivot-only column ticked in pivot mode a pivot column', async (_panel, deferred) => {
        const { gridApi, toolPanel, toolPanelGui } = deferred
            ? await createDeferredNonPivotGrid(pivotOnlyCountryColumnDefs)
            : await createImmediateNonPivotGrid(pivotOnlyCountryColumnDefs);
        const apply = () => {
            if (deferred) {
                getApplyButton(toolPanelGui).click();
            }
        };
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        apply();
        expect(getPivotColIds(gridApi)).toEqual(['year']);

        await tickColumn(toolPanelGui, 'Country');
        apply();

        expect(gridApi.isPivotMode()).toBe(true);
        expect(getPivotColIds(gridApi)).toEqual(['year', 'country']);
    });

    test('the deferred panel keeps the pivot columns an API switch-off kept through a switch-on switched back off with nothing staged for it', async () => {
        const { gridApi, toolPanel, toolPanelGui } = await createDeferredNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        getApplyButton(toolPanelGui).click();
        gridApi.setGridOption('pivotMode', false);
        expect(getPivotColIds(gridApi)).toEqual(['year']);

        getPivotModeToggle(toolPanelGui).click();
        getPivotModeToggle(toolPanelGui).click();
        await tickColumn(toolPanelGui, 'Athlete');
        getApplyButton(toolPanelGui).click();

        expect(gridApi.getColumn('athlete')!.isVisible()).toBe(false);
        expect(gridApi.isPivotMode()).toBe(false);
        expect(getPivotColIds(gridApi)).toEqual(['year']);
    });

    test('the deferred panel switching pivot mode off over a staged Column Labels list clears it, and its switch-on restores it', async () => {
        const { gridApi, toolPanel, toolPanelGui } = await createDeferredNonPivotGrid(pivotColumnDefs);
        getPivotModeToggle(toolPanelGui).click();
        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('year'));
        getApplyButton(toolPanelGui).click();
        expect(getPivotColIds(gridApi)).toEqual(['year']);

        toolPanel.pivotDropZonePanel.addItem(gridApi.getColumn('athlete'));
        getPivotModeToggle(toolPanelGui).click();
        getApplyButton(toolPanelGui).click();

        expect(gridApi.isPivotMode()).toBe(false);
        expect(getPivotColIds(gridApi)).toEqual([]);

        getPivotModeToggle(toolPanelGui).click();
        getApplyButton(toolPanelGui).click();

        expect(gridApi.isPivotMode()).toBe(true);
        expect(getPivotColIds(gridApi)).toEqual(['year', 'athlete']);
    });
});
