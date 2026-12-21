import { findByRole, fireEvent, getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';

import type { GridApi, GridOptions, ToolPanelDef } from 'ag-grid-community';
import { enableDevValidations, getGridElement } from 'ag-grid-community';
import {
    ColumnsToolPanelModule,
    PivotModule,
    RowGroupingModule,
    RowGroupingPanelModule,
    ToolbarModule,
} from 'ag-grid-enterprise';

import type { Zone } from './dropZoneMoveMenuHarness';
import {
    chips,
    disabledEntries,
    menuEntries,
    open,
    order,
    panel,
    pill,
    setupDropZoneMoveMenuSuite,
} from './dropZoneMoveMenuHarness';

const aggFuncOf = (api: GridApi, colId: string) => api.getColumnState().find((state) => state.colId === colId)!.aggFunc;

async function activateByKeyboard(menu: HTMLElement, name: string) {
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    for (let i = 0; i < 10 && document.activeElement!.textContent !== name; ++i) {
        await userEvent.keyboard('{ArrowDown}');
    }
    expect(document.activeElement!.textContent).toBe(name);
    await userEvent.keyboard('{Enter}');
}

const SORT = ['Sort Ascending', 'Sort Descending', 'separator'];
/** The side bar with the Columns Tool Panel closed, which still counts as showing its sections. */
const COLLAPSED_SIDE_BAR: GridOptions['sideBar'] = { toolPanels: ['columns'] };
const MOVE_REMOVE = ['Move Up', 'Move Down', 'separator', 'Remove Field'];

describe('drop zone chip menu move to and remove', () => {
    const { create } = setupDropZoneMoveMenuSuite();

    test.each<{
        source: Zone;
        target: Zone;
        item: string;
        options?: GridOptions;
        label: string;
        aggFunc: string | null;
    }>([
        { source: 'rowGroup', target: 'aggregation', item: 'Move to Values', label: 'sum(B)', aggFunc: 'sum' },
        { source: 'aggregation', target: 'rowGroup', item: 'Move to Row Groups', label: 'B', aggFunc: null },
        {
            source: 'rowGroup',
            target: 'pivot',
            item: 'Move to Column Labels',
            options: { pivotMode: true },
            label: 'B',
            aggFunc: null,
        },
    ])('$item appends the column to the target and removes it from $source', async (params) => {
        const { source, target, item, options, label, aggFunc } = params;
        const api = await create(source, options);
        if (target === 'rowGroup') {
            api.setRowGroupColumns(['c']);
        } else if (target === 'pivot') {
            api.setPivotColumns(['c']);
        } else {
            api.setValueColumns(['c']);
        }
        const menu = await open(api, source);
        await userEvent.click(getByRole(menu, 'menuitem', { name: item }));

        expect(order(api, target)).toEqual(['c', 'b']);
        expect(order(api, source)).toEqual(['a', 'c']);
        expect(aggFuncOf(api, 'b')).toBe(aggFunc);
        expect(chips(panel(api, target))).toEqual([target === 'aggregation' ? 'sum(C)' : 'C', label]);
        expect(chips(panel(api, source))).toEqual(source === 'aggregation' ? ['sum(A)', 'sum(C)'] : ['A', 'C']);
    });

    test.each<{ name: string; prepare: (api: GridApi) => void; expected: string[] }>([
        {
            name: 'offers only other zones, and no Column Labels outside pivot mode',
            prepare: () => {},
            expected: [...SORT, 'Move to Values', 'separator', ...MOVE_REMOVE],
        },
        {
            name: 'offers no zone the column disallows',
            prepare: (api) =>
                api.setGridOption(
                    'columnDefs',
                    api.getColumnDefs()!.map((colDef) => ({ ...colDef, enableValue: false }))
                ),
            expected: [...SORT, ...MOVE_REMOVE],
        },
        {
            name: 'offers no Values when the column is already a value',
            prepare: (api) => api.setValueColumns(['b']),
            expected: [...SORT, ...MOVE_REMOVE],
        },
    ])('Row Groups chip menu $name', async ({ prepare, expected }) => {
        const api = await create('rowGroup');
        prepare(api);
        expect(menuEntries(await open(api, 'rowGroup'))).toEqual(expected);
    });

    test.each([
        { suppressGroupChangesColumnVisibility: undefined, changesVisibility: true },
        { suppressGroupChangesColumnVisibility: true, changesVisibility: false },
    ])(
        'moving between Row Groups and Values changes visibility like a drag, suppress=$suppressGroupChangesColumnVisibility',
        async ({ suppressGroupChangesColumnVisibility, changesVisibility }) => {
            const api = await create('aggregation', { suppressGroupChangesColumnVisibility });
            let menu = await open(api, 'aggregation');
            await userEvent.click(getByRole(menu, 'menuitem', { name: 'Move to Row Groups' }));
            expect(api.getColumn('b')!.isVisible()).toBe(!changesVisibility);

            api.setColumnsVisible(['b'], false);
            menu = await open(api, 'rowGroup');
            await userEvent.click(getByRole(menu, 'menuitem', { name: 'Move to Values' }));
            expect(api.getColumn('b')!.isVisible()).toBe(changesVisibility);
        }
    );

    test.each<{ name: string; options: GridOptions; chip: string }>([
        { name: 'functionsReadOnly', options: { functionsReadOnly: true }, chip: 'B' },
        { name: 'a locked group column', options: { groupLockGroupColumns: 1 }, chip: 'A' },
    ])('disables Move to, moves and Remove Field for $name', async ({ options, chip }) => {
        const api = await create('rowGroup', options);
        const menu = await open(api, 'rowGroup', false, chip);
        expect(menuEntries(menu)).toEqual([...SORT, 'Move to Values', 'separator', ...MOVE_REMOVE]);
        expect(disabledEntries(menu)).toEqual(['Move to Values', 'Move Up', 'Move Down', 'Remove Field']);
    });

    test.each([false, true])(
        'RTI-3568 read-only pivot mode Row Groups chips show Move to disabled, horizontal=%s',
        async (horizontal) => {
            const api = await create('rowGroup', { pivotMode: true, functionsReadOnly: true });
            const menu = await open(api, 'rowGroup', horizontal);
            const moveTo = ['Move to Values', 'Move to Column Labels'];
            expect(menuEntries(menu)).toEqual(expect.arrayContaining(moveTo));
            expect(disabledEntries(menu)).toEqual(expect.arrayContaining(moveTo));
            await userEvent.click(getByRole(menu, 'menuitem', { name: 'Move to Column Labels' }));
            expect(order(api, 'rowGroup')).toEqual(['a', 'b', 'c']);
            expect(order(api, 'pivot')).toEqual([]);
        }
    );

    test.each([
        { horizontal: false, key: { key: 'F10', shiftKey: true }, item: 'Remove Field', values: [] },
        { horizontal: false, key: { key: 'ContextMenu' }, item: 'Move to Values', values: ['b'] },
        { horizontal: true, key: { key: 'F10', shiftKey: true }, item: 'Move to Values', values: ['b'] },
        { horizontal: true, key: { key: 'ContextMenu' }, item: 'Remove Field', values: [] },
    ])(
        'horizontal=$horizontal: $key.key opens the menu and $item by keyboard keeps focus in the zone',
        async ({ horizontal, key, item, values }) => {
            const api = await create('rowGroup', horizontal ? { sideBar: COLLAPSED_SIDE_BAR } : {});
            const chip = pill(api, 'rowGroup', horizontal);
            chip.focus();
            fireEvent.keyDown(chip, key);
            await activateByKeyboard(await findByRole(getGridElement(api) as HTMLElement, 'menu'), item);

            expect(order(api, 'rowGroup')).toEqual(['a', 'c']);
            expect(order(api, 'aggregation')).toEqual(values);
            expect(document.activeElement).not.toBe(document.body);
            expect(panel(api, 'rowGroup', horizontal).contains(document.activeElement)).toBe(true);
        }
    );

    test('RTL horizontal chips offer Move Left and Right, flipped', async () => {
        const api = await create('rowGroup', { enableRtl: true, sideBar: COLLAPSED_SIDE_BAR });
        const menu = await open(api, 'rowGroup', true, 'A');
        expect(menuEntries(menu)).toEqual([
            ...SORT,
            'Move to Values',
            'separator',
            'Move Left',
            'Move Right',
            'separator',
            'Remove Field',
        ]);
        expect(disabledEntries(menu)).toEqual(['Move Right']);
        await userEvent.click(getByRole(menu, 'menuitem', { name: 'Move Left' }));
        expect(order(api, 'rowGroup')).toEqual(['b', 'a', 'c']);
    });
});

describe('toolbar Row Groups chip menu', () => {
    const grids = new TestGridsManager({
        modules: [ColumnsToolPanelModule, PivotModule, RowGroupingModule, RowGroupingPanelModule, ToolbarModule],
    });
    afterEach(() => grids.reset());

    test('moves a chip to Values', async () => {
        const api = await grids.createGridAndWait('grid', {
            columnDefs: ['a', 'b'].map((field) => ({ field, enableRowGroup: true, enableValue: true, rowGroup: true })),
            rowData: [{ a: 1, b: 2 }],
            toolbar: { items: ['agRowGroupPanelToolbarItem'] },
            sideBar: COLLAPSED_SIDE_BAR,
        });
        const toolbar = getGridElement(api)!.querySelector<HTMLElement>('.ag-toolbar')!;
        const chip = await waitFor(() => {
            const cell = Array.from(toolbar.querySelectorAll<HTMLElement>('.ag-column-drop-cell')).find(
                (el) => el.querySelector('.ag-column-drop-cell-text')!.textContent!.trim() === 'B'
            );
            expect(cell).toBeDefined();
            return cell!;
        });
        fireEvent.contextMenu(chip);
        const menu = await findByRole(getGridElement(api) as HTMLElement, 'menu');
        await userEvent.click(getByRole(menu, 'menuitem', { name: 'Move to Values' }));

        expect(order(api, 'rowGroup')).toEqual(['a']);
        expect(order(api, 'aggregation')).toEqual(['b']);
        expect(chips(toolbar)).toEqual(['A']);
    });
});

describe('drop zone chip menu Move to only targets a shown section', () => {
    const { create } = setupDropZoneMoveMenuSuite([ToolbarModule]);
    const noPanelModuleGrids = new TestGridsManager({
        modules: [ColumnsToolPanelModule, PivotModule, RowGroupingModule, ToolbarModule],
    });
    afterEach(() => noPanelModuleGrids.reset());
    test('a toolbar Row Groups panel without RowGroupingPanelModule is not a shown section', async () => {
        // The toolbar item reports the missing module itself, with error #302.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [302] });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const api = await create(
                'aggregation',
                {
                    sideBar: columnsToolPanel({ suppressRowGroups: true }),
                    toolbar: { items: ['agRowGroupPanelToolbarItem'] },
                    rowGroupPanelShow: undefined,
                    pivotPanelShow: undefined,
                },
                noPanelModuleGrids
            );
            expect(menuEntries(await open(api, 'aggregation'))).not.toContain('Move to Row Groups');
        } finally {
            vi.restoreAllMocks();
            enableDevValidations({ throwOn: ALL_SEVERITIES });
        }
    });

    test('Move to Values follows a sideBar update that suppresses Values', async () => {
        const api = await create('rowGroup');
        expect(menuEntries(await open(api, 'rowGroup', true))).toContain('Move to Values');
        api.setGridOption('sideBar', columnsToolPanel({ suppressValues: true }));
        expect(menuEntries(await open(api, 'rowGroup', true))).not.toContain('Move to Values');
    });

    test('a Columns Tool Panel the side bar could not create shows no section and logs no warning on open', async () => {
        // The skipped definition's own warning #212 is expected; any warning on open would throw.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [212] });
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            // A definition without an id is skipped, as is one whose module is missing.
            const toolPanelWithoutId = { toolPanel: 'agColumnsToolPanel', labelDefault: 'Columns' } as ToolPanelDef;
            // A created panel keeps the side bar displayed.
            const otherToolPanel: ToolPanelDef = {
                id: 'other',
                labelDefault: 'Other',
                labelKey: 'other',
                iconKey: 'filtersToolPanel',
                toolPanel: class {
                    public getGui = () => document.createElement('div');
                    public refresh = () => true;
                },
            };
            const api = await create('rowGroup', { sideBar: { toolPanels: [toolPanelWithoutId, otherToolPanel] } });
            consoleWarn.mockClear();
            expect(menuEntries(await open(api, 'rowGroup', true))).not.toContain('Move to Values');
            expect(consoleWarn).not.toHaveBeenCalled();
        } finally {
            vi.restoreAllMocks();
            enableDevValidations({ throwOn: ALL_SEVERITIES });
        }
    });

    const columnsToolPanel = (toolPanelParams: Record<string, boolean>): GridOptions['sideBar'] => ({
        toolPanels: [
            {
                id: 'columns',
                labelDefault: 'Columns',
                labelKey: 'columns',
                iconKey: 'columnsToolPanel',
                toolPanel: 'agColumnsToolPanel',
                toolPanelParams,
            },
        ],
        defaultToolPanel: 'columns',
    });

    test.each<{ name: string; source: Zone; item: string; options: GridOptions; shown: boolean }>([
        { name: 'no side bar', source: 'rowGroup', item: 'Move to Values', options: { sideBar: false }, shown: false },
        {
            name: 'a collapsed side bar',
            source: 'rowGroup',
            item: 'Move to Values',
            options: { sideBar: COLLAPSED_SIDE_BAR },
            shown: true,
        },
        {
            name: 'a hidden side bar',
            source: 'rowGroup',
            item: 'Move to Values',
            options: { sideBar: { toolPanels: ['columns'], hiddenByDefault: true } },
            shown: false,
        },
        {
            name: 'suppressValues',
            source: 'rowGroup',
            item: 'Move to Values',
            options: { sideBar: columnsToolPanel({ suppressValues: true }) },
            shown: false,
        },
        {
            name: 'suppressRowGroups and no Row Groups panel above the grid',
            source: 'aggregation',
            item: 'Move to Row Groups',
            options: { sideBar: columnsToolPanel({ suppressRowGroups: true }), rowGroupPanelShow: 'never' },
            shown: false,
        },
        {
            name: "suppressRowGroups and rowGroupPanelShow 'onlyWhenGrouping'",
            source: 'aggregation',
            item: 'Move to Row Groups',
            options: { sideBar: columnsToolPanel({ suppressRowGroups: true }), rowGroupPanelShow: 'onlyWhenGrouping' },
            shown: true,
        },
        {
            name: 'suppressRowGroups and a toolbar Row Groups panel',
            source: 'aggregation',
            item: 'Move to Row Groups',
            options: {
                sideBar: columnsToolPanel({ suppressRowGroups: true }),
                rowGroupPanelShow: 'never',
                toolbar: { items: ['agRowGroupPanelToolbarItem'] },
            },
            shown: true,
        },
        {
            name: 'suppressPivots and no pivot panel above the grid',
            source: 'rowGroup',
            item: 'Move to Column Labels',
            options: { pivotMode: true, sideBar: columnsToolPanel({ suppressPivots: true }), pivotPanelShow: 'never' },
            shown: false,
        },
        {
            name: 'suppressPivots and a toolbar pivot panel',
            source: 'rowGroup',
            item: 'Move to Column Labels',
            options: {
                pivotMode: true,
                sideBar: columnsToolPanel({ suppressPivots: true }),
                pivotPanelShow: 'never',
                toolbar: { items: ['agPivotPanelToolbarItem'] },
            },
            shown: true,
        },
    ])('$item shows=$shown with $name', async ({ source, item, options, shown }) => {
        const api = await create(source, options);
        const horizontal = source === 'rowGroup';
        expect(menuEntries(await open(api, source, horizontal)).includes(item)).toBe(shown);
    });

    test.each<{ name: string; source: Zone; item: string; options: GridOptions; show: boolean }>([
        {
            name: 'hiding Values at runtime',
            source: 'rowGroup',
            item: 'Move to Values',
            options: {},
            show: false,
        },
        {
            name: 'showing a suppressed Values section at runtime',
            source: 'rowGroup',
            item: 'Move to Values',
            options: { sideBar: columnsToolPanel({ suppressValues: true }) },
            show: true,
        },
        {
            name: 'hiding Row Groups at runtime with no Row Groups panel above the grid',
            source: 'aggregation',
            item: 'Move to Row Groups',
            options: { rowGroupPanelShow: 'never' },
            show: false,
        },
    ])('$item follows $name', async ({ source, item, options, show }) => {
        const api = await create(source, options);
        const toolPanel = api.getToolPanelInstance('columns')!;
        if (item === 'Move to Values') {
            toolPanel.setValuesSectionVisible(show);
        } else {
            toolPanel.setRowGroupsSectionVisible(show);
        }
        const horizontal = source === 'rowGroup';
        expect(menuEntries(await open(api, source, horizontal)).includes(item)).toBe(show);
    });
});
