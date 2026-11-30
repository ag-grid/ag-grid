import { getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';

import type { Zone } from './dropZoneMoveMenuHarness';
import { chips, open, order, panel, setupDropZoneMoveMenuSuite } from './dropZoneMoveMenuHarness';

const columnSorts = (api: GridApi) =>
    Object.fromEntries(
        api
            .getColumnState()
            .filter(({ colId }) => ['a', 'b', 'c'].includes(colId))
            .map(({ colId, sort }) => [colId, sort ?? null])
    );

/** The keys of the top-level group rows, in display order. */
const groupKeys = (api: GridApi) => {
    const keys: string[] = [];
    for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
        const node = api.getDisplayedRowAtIndex(i)!;
        if (node.level === 0) {
            keys.push(node.key!);
        }
    }
    return keys;
};

const rowData = [
    { a: 1, b: 'y', c: 1, value: 1 },
    { a: 2, b: 'x', c: 2, value: 2 },
    { a: 3, b: 'z', c: 3, value: 3 },
];

describe('drop zone chip menu integration with other grid options', () => {
    const { grids, create } = setupDropZoneMoveMenuSuite();

    async function clickItem(api: GridApi, zone: Zone, horizontal: boolean, name: string, chip = 'B') {
        const menu = await open(api, zone, horizontal, chip);
        await userEvent.click(getByRole(menu, 'menuitem', { name }));
    }

    test.each<GridOptions['groupDisplayType']>(['singleColumn', 'multipleColumns', 'groupRows'])(
        'Row Groups chip sort orders the group rows, groupDisplayType=%s',
        async (groupDisplayType) => {
            const api = await create('rowGroup', { rowData, groupDisplayType });
            api.setRowGroupColumns(['b']);
            expect(groupKeys(api)).toEqual(['y', 'x', 'z']);

            await clickItem(api, 'rowGroup', false, 'Sort Descending');
            expect(groupKeys(api)).toEqual(['z', 'y', 'x']);

            await clickItem(api, 'rowGroup', true, 'Sort Ascending');
            expect(groupKeys(api)).toEqual(['x', 'y', 'z']);
        }
    );

    test.each<{ name: string; options: GridOptions; expected: Record<string, string | null> }>([
        {
            name: 'alwaysMultiSort keeps',
            options: { alwaysMultiSort: true },
            expected: { a: 'asc', b: 'desc', c: null },
        },
        {
            name: 'alwaysMultiSort with suppressMultiSort replaces',
            options: { alwaysMultiSort: true, suppressMultiSort: true },
            expected: { a: null, b: 'desc', c: null },
        },
    ])('a pill sort after a header sort: $name the header sort', async ({ options, expected }) => {
        const api = await create('rowGroup', options);
        api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });

        await clickItem(api, 'rowGroup', false, 'Sort Descending');
        expect(columnSorts(api)).toEqual(expected);
    });

    test('Move to Values applies the column default agg func', async () => {
        const api = await create('rowGroup', {
            defaultColDef: { defaultAggFunc: 'avg' },
        });
        await clickItem(api, 'rowGroup', false, 'Move to Values');

        expect(order(api, 'aggregation')).toEqual(['b']);
        expect(api.getColumn('b')!.getAggFunc()).toBe('avg');
        expect(chips(panel(api, 'aggregation'))).toEqual(['avg(B)']);
    });

    test('replacing rowData keeps the chips, and a later Move Down regroups the new rows', async () => {
        const api = await create('rowGroup', { rowData, getRowId: ({ data }) => String(data.a) });
        api.setRowGroupColumns(['b', 'a']);
        api.setGridOption('rowData', [
            { a: 7, b: 'q', c: 0, value: 0 },
            { a: 8, b: 'p', c: 0, value: 0 },
        ]);
        expect(chips(panel(api, 'rowGroup'))).toEqual(['B', 'A']);

        await clickItem(api, 'rowGroup', false, 'Move Down');
        expect(order(api, 'rowGroup')).toEqual(['a', 'b']);
        expect(chips(panel(api, 'rowGroup'))).toEqual(['A', 'B']);
        expect(groupKeys(api)).toEqual(['7', '8']);
    });

    test('a pivot mode change while the menu is open closes it, and Values chips then offer sort items', async () => {
        const api = await create('aggregation', { pivotMode: true });
        await open(api, 'aggregation');

        api.setGridOption('pivotMode', false);
        await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());

        await clickItem(api, 'aggregation', false, 'Sort Descending');
        expect(columnSorts(api)).toEqual({ a: null, b: 'desc', c: null });
    });

    test('destroying the grid while the menu is open removes the menu without errors', async () => {
        const errors = vi.spyOn(console, 'error');
        const api = await create('rowGroup');
        await open(api, 'rowGroup');

        api.destroy();
        await asyncSetTimeout(0);

        expect(document.querySelector('[role="menu"]')).toBeNull();
        expect(errors).not.toHaveBeenCalled();
        errors.mockRestore();
    });

    test('with two grids, a menu item changes only the grid whose chip opened it', async () => {
        const api = await create('rowGroup');
        const other = await grids.createGridAndWait('other', {
            columnDefs: ['a', 'b', 'c'].map((field) => ({ field, rowGroup: true, enableRowGroup: true })),
            rowData,
            rowGroupPanelShow: 'always',
        });

        await clickItem(api, 'rowGroup', false, 'Remove Field');
        expect(order(api, 'rowGroup')).toEqual(['a', 'c']);
        expect(order(other, 'rowGroup')).toEqual(['a', 'b', 'c']);
        expect(chips(panel(other, 'rowGroup', true))).toEqual(['A', 'B', 'C']);
    });

    test('a custom item may call the grid API from its action and from the callback', async () => {
        const api = await create('rowGroup', {
            getColumnDropZoneMenuItems: ({ api: gridApi, column, defaultItems }) => [
                ...defaultItems,
                {
                    name: `Group only by ${column.getColId()} of ${gridApi.getRowGroupColumns().length}`,
                    action: () => gridApi.setRowGroupColumns([column.getColId()]),
                },
            ],
        });

        await clickItem(api, 'rowGroup', false, 'Group only by b of 3');
        expect(order(api, 'rowGroup')).toEqual(['b']);
        expect(chips(panel(api, 'rowGroup'))).toEqual(['B']);
    });
});
