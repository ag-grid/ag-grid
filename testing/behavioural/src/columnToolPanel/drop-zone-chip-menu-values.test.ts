import { getByRole } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

import type {
    ColDef,
    DefaultColumnDropZoneMenuItem,
    GetColumnDropZoneMenuItemsParams,
    GridApi,
} from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { ColumnMenuModule, ShowValuesAsModule } from 'ag-grid-enterprise';

import {
    button,
    chips,
    defaultMenuEntries,
    disabledEntries,
    findMenu,
    menuEntries,
    open,
    openSubMenu,
    order,
    panel,
    radioEntries,
    setupDropZoneMoveMenuSuite,
} from './dropZoneMoveMenuHarness';

const columnState = (api: GridApi, colId: string) => api.getColumnState().find((state) => state.colId === colId)!;
const withShowValuesAs = { defaultColDef: { enableShowValuesAs: true } };

/** Opens the chip menu of the Values column `name` and the submenu `subMenu` in it. */
const openValuesSubMenu = async (api: GridApi, subMenu: string, name = 'B') =>
    openSubMenu(await open(api, 'aggregation', false, name), subMenu);

/** Chooses `item` in the submenu `subMenu` of the chip menu of the Values column `name`. */
async function choose(api: GridApi, subMenu: string, item: string, name = 'B') {
    await userEvent.click(getByRole(await openValuesSubMenu(api, subMenu, name), 'menuitemradio', { name: item }));
}

/** The checked items of the submenu `subMenu` of the chip menu of the Values column `name`. */
async function checked(api: GridApi, subMenu: string, name = 'B') {
    const entries = radioEntries(await openValuesSubMenu(api, subMenu, name));
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    return Object.keys(entries).filter((entry) => entries[entry] === 'true');
}

/** A custom mode whose menu callback commits its selection through `params.apply`. */
const scaledColDef: ColDef = {
    field: 'b',
    aggFunc: 'sum',
    enableShowValuesAs: true,
    showValuesAsDef: {
        modes: {
            scaled: {
                displayName: 'Scaled',
                menu: (params) => [{ name: 'By ten', action: () => params.apply({ by: 10 }) }],
            },
        },
    },
};

describe('Values chip menu', () => {
    const { create, createDeferred } = setupDropZoneMoveMenuSuite([ShowValuesAsModule, ColumnMenuModule]);

    test('offers Value Aggregation with the allowed agg funcs and Show Values As, between the sort and Move to items', async () => {
        const api = await create('aggregation', {
            defaultColDef: { enableShowValuesAs: true, allowedAggFuncs: ['sum', 'avg', 'max'] },
        });
        const menu = await open(api, 'aggregation');
        expect(menuEntries(menu)).toEqual(defaultMenuEntries('aggregation', false, true, true));
        expect(radioEntries(await openSubMenu(menu, 'Value Aggregation'))).toEqual({
            None: 'false',
            Sum: 'true',
            Average: 'false',
            Max: 'false',
        });
    });

    test('changes the agg func and chip label, and None removes the column from Values', async () => {
        const api = await create('aggregation');
        await choose(api, 'Value Aggregation', 'Average');
        expect(api.getColumn('b')!.getAggFunc()).toBe('avg');
        expect(chips(panel(api, 'aggregation'))).toEqual(['sum(A)', 'avg(B)', 'sum(C)']);
        expect(await checked(api, 'Value Aggregation')).toEqual(['Average']);

        await choose(api, 'Value Aggregation', 'None');
        expect(order(api, 'aggregation')).toEqual(['a', 'c']);
    });

    test('offers Value Aggregation in pivot mode, where a change regenerates the pivot result columns', async () => {
        const api = await create('pivot', {
            rowData: [
                { a: 1, b: 2, c: 3, value: 4 },
                { a: 1, b: 2, c: 3, value: 8 },
            ],
        });
        const pivotResultValues = () =>
            api
                .getPivotResultColumns()!
                .map((column) => api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: column }));
        expect(pivotResultValues()).toEqual([12, 12, 12]);

        await choose(api, 'Value Aggregation', 'Max', 'Value');
        expect(pivotResultValues()).toEqual([8, 8, 8]);
    });

    test('disables Value Aggregation under functionsReadOnly but keeps Show Values As', async () => {
        const api = await create('aggregation', { ...withShowValuesAs, functionsReadOnly: true });
        const menu = await open(api, 'aggregation');
        expect(disabledEntries(menu)).toEqual([
            'Value Aggregation',
            'Move to Row Groups',
            'Move Up',
            'Move Down',
            'Remove Field',
        ]);
        await userEvent.click(
            getByRole(await openSubMenu(menu, 'Show Values As'), 'menuitemradio', { name: '% of Grand Total' })
        );
        expect(columnState(api, 'b').showValuesAs).toBe('percentOfGrandTotal');
    });

    test('Show Values As sets the column mode and checks it', async () => {
        const api = await create('aggregation', withShowValuesAs);
        expect(await checked(api, 'Show Values As')).toEqual(['None']);

        await choose(api, 'Show Values As', '% of Grand Total');
        expect(columnState(api, 'b').showValuesAs).toBe('percentOfGrandTotal');
        expect(await checked(api, 'Show Values As')).toEqual(['% of Grand Total']);
    });

    test('offers Show Values As only on columns whose column menu offers it', async () => {
        const api = await create('aggregation', {
            ...withShowValuesAs,
            columnDefs: [
                { field: 'a', aggFunc: 'sum' },
                { field: 'b', aggFunc: 'sum', enableShowValuesAs: false },
            ],
        });
        expect(menuEntries(await open(api, 'aggregation', false, 'A'))).toContain('Show Values As');
        await userEvent.keyboard('{Escape}');
        expect(menuEntries(await open(api, 'aggregation'))).toEqual(defaultMenuEntries('aggregation', false, false));
    });

    test.each([false, true])('hides Show Values As in pivot mode, deferred=%s', async (deferred) => {
        const api = await (deferred ? createDeferred : create)('aggregation', withShowValuesAs);
        expect(menuEntries(await open(api, 'aggregation'))).toContain('Show Values As');
        await userEvent.keyboard('{Escape}');

        if (deferred) {
            getGridElement(api)!.querySelector<HTMLInputElement>('.ag-pivot-mode-select input')!.click();
            expect(api.isPivotMode()).toBe(false);
        } else {
            api.setGridOption('pivotMode', true);
        }
        expect(menuEntries(await open(api, 'aggregation'))).toEqual([
            'Value Aggregation',
            'separator',
            'Move to Row Groups',
            'Move to Column Labels',
            'separator',
            'Move Up',
            'Move Down',
            'separator',
            'Remove Field',
        ]);
    });

    test('getColumnDropZoneMenuItems receives both tokens and renders them on Values chips only', async () => {
        const getColumnDropZoneMenuItems = vi.fn(
            (_params: GetColumnDropZoneMenuItemsParams): DefaultColumnDropZoneMenuItem[] => [
                'showValuesAsSubMenu',
                'removeField',
                'valueAggSubMenu',
            ]
        );
        const api = await create('aggregation', {
            ...withShowValuesAs,
            columnDefs: [
                { field: 'a', enableRowGroup: true, rowGroup: true },
                { field: 'b', aggFunc: 'sum' },
                { field: 'c', enablePivot: true, pivot: true },
            ],
            getColumnDropZoneMenuItems,
        });
        expect(menuEntries(await open(api, 'aggregation'))).toEqual([
            'Show Values As',
            'Remove Field',
            'Value Aggregation',
        ]);
        expect(getColumnDropZoneMenuItems).toHaveBeenLastCalledWith(
            expect.objectContaining({
                source: 'aggregation',
                defaultItems: [
                    'sortAscending',
                    'sortDescending',
                    'separator',
                    'valueAggSubMenu',
                    'showValuesAsSubMenu',
                    'separator',
                    'moveUp',
                    'moveDown',
                    'separator',
                    'removeField',
                ],
            })
        );
        await userEvent.keyboard('{Escape}');
        expect(menuEntries(await open(api, 'rowGroup', false, 'A'))).toEqual(['Remove Field']);
        await userEvent.keyboard('{Escape}');

        api.setGridOption('pivotMode', true);
        expect(menuEntries(await open(api, 'pivot', false, 'C'))).toEqual(['Remove Field']);
    });

    describe('deferred', () => {
        test('stages an agg func until Apply and Cancel discards it', async () => {
            const api = await createDeferred('aggregation');
            const stage = async () => {
                await choose(api, 'Value Aggregation', 'Average');
                expect(chips(panel(api, 'aggregation'))).toEqual(['sum(A)', 'avg(B)', 'sum(C)']);
                expect(await checked(api, 'Value Aggregation')).toEqual(['Average']);
                expect(api.getColumn('b')!.getAggFunc()).toBe('sum');
            };

            await stage();
            button(api, 'Cancel').click();
            expect(chips(panel(api, 'aggregation'))).toEqual(['sum(A)', 'sum(B)', 'sum(C)']);
            expect(await checked(api, 'Value Aggregation')).toEqual(['Sum']);

            await stage();
            button(api, 'Apply').click();
            expect(api.getColumn('b')!.getAggFunc()).toBe('avg');
        });

        test('stages a Show Values As mode until Apply, enabling Apply, and Cancel discards it', async () => {
            const api = await createDeferred('aggregation', withShowValuesAs);
            const stage = async () => {
                expect(button(api, 'Apply').disabled).toBe(true);
                await choose(api, 'Show Values As', '% of Grand Total');
                expect(await checked(api, 'Show Values As')).toEqual(['% of Grand Total']);
                expect(columnState(api, 'b').showValuesAs).toBeNull();
                expect(button(api, 'Apply').disabled).toBe(false);
            };

            await stage();
            button(api, 'Cancel').click();
            expect(await checked(api, 'Show Values As')).toEqual(['None']);

            await stage();
            button(api, 'Apply').click();
            expect(columnState(api, 'b').showValuesAs).toBe('percentOfGrandTotal');
        });

        test('stages the selection of a custom mode menu', async () => {
            const api = await createDeferred('aggregation', { columnDefs: [scaledColDef] });
            await choose(api, 'Show Values As', 'Scaled');
            expect(columnState(api, 'b').showValuesAs).toBeNull();

            button(api, 'Apply').click();
            expect(columnState(api, 'b').showValuesAs).toEqual({ type: 'scaled', params: { by: 10 } });
        });

        test('does not re-add a removed column for its staged mode when another change follows', async () => {
            const api = await createDeferred('aggregation', withShowValuesAs);
            await choose(api, 'Show Values As', '% of Grand Total');
            await userEvent.click(getByRole(await open(api, 'aggregation'), 'menuitem', { name: 'Remove Field' }));
            await choose(api, 'Value Aggregation', 'Average', 'C');

            button(api, 'Apply').click();
            expect(order(api, 'aggregation')).toEqual(['a', 'c']);
            expect(api.getColumn('c')!.getAggFunc()).toBe('avg');
        });

        test('discards a staged Show Values As mode when the column menu changes the mode', async () => {
            const api = await createDeferred('aggregation', withShowValuesAs);
            await choose(api, 'Show Values As', '% of Grand Total');
            expect(button(api, 'Apply').disabled).toBe(false);

            api.showColumnMenu('b');
            const columnMenu = await findMenu(api);
            await userEvent.click(
                getByRole(await openSubMenu(columnMenu, 'Show Values As'), 'menuitemradio', {
                    name: '% of Column Total',
                })
            );
            expect({
                applyDisabled: button(api, 'Apply').disabled,
                checked: await checked(api, 'Show Values As'),
                mode: columnState(api, 'b').showValuesAs,
            }).toEqual({ applyDisabled: true, checked: ['% of Column Total'], mode: 'percentOfColumnTotal' });
        });

        test('stages None over a live Show Values As mode until Apply', async () => {
            const api = await createDeferred('aggregation', withShowValuesAs);
            api.applyColumnState({ state: [{ colId: 'b', showValuesAs: 'percentOfGrandTotal' }] });
            expect(button(api, 'Apply').disabled).toBe(true);

            await choose(api, 'Show Values As', 'None');
            expect(button(api, 'Apply').disabled).toBe(false);
            expect(await checked(api, 'Show Values As')).toEqual(['None']);
            expect(columnState(api, 'b').showValuesAs).toBe('percentOfGrandTotal');

            button(api, 'Apply').click();
            expect(columnState(api, 'b').showValuesAs).toBeNull();
        });

        test('hides Show Values As while the grid is in pivot mode, even with pivot mode turned off in the draft', async () => {
            const api = await createDeferred('aggregation', { ...withShowValuesAs, pivotMode: true });
            getGridElement(api)!.querySelector<HTMLInputElement>('.ag-pivot-mode-select input')!.click();
            expect(button(api, 'Apply').disabled).toBe(false);
            expect(api.isPivotMode()).toBe(true);

            const entries = menuEntries(await open(api, 'aggregation'));
            expect(entries).toContain('Value Aggregation');
            expect(entries).not.toContain('Show Values As');
        });
    });
});
