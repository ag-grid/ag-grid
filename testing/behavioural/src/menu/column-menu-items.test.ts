import { getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager, clickMenuOption, menuOption, openMenuOption } from 'ag-test-utils';
import type { Mock } from 'vitest';

import type {
    ColumnEventType,
    ColumnMenuItemsSource,
    GetColumnMenuItemsParams,
    GridApi,
    IMenuActionParams,
} from 'ag-grid-community';
import { ClientSideRowModelModule, ValidationModule } from 'ag-grid-community';
import { AllEnterpriseModule, ColumnMenuModule, ColumnsToolPanelModule } from 'ag-grid-enterprise';

function fireContextMenu(element: HTMLElement): void {
    element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
}

/**
 * Fire a real `contextmenu` MouseEvent on the column entry's focus wrapper — the same path
 * AG Grid uses in production to open the context menu.
 */
function openContextMenu(entry: HTMLElement): void {
    fireContextMenu((entry.closest('.ag-virtual-list-item') as HTMLElement | null) ?? entry);
}

describe('getColumnMenuItems / columnMenuItems on the column menu', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });

    const rowData = [
        { athlete: 'Michael Phelps', age: 23, country: 'United States' },
        { athlete: 'Missy Franklin', age: 17, country: 'United States' },
    ];

    afterEach(() => {
        gridMgr.reset();
        vi.resetAllMocks();
    });

    test.each(['new', 'legacy'] as const)('%s column menu labels its semantic container', async (columnMenu) => {
        const api = await gridMgr.createGridAndWait('menu-accessible-name', {
            columnDefs: [{ field: 'athlete' }],
            rowData,
            columnMenu,
            localeText: { ariaLabelColumnMenu: 'Custom column actions' },
            getColumnMenuItems: () => [{ name: 'Custom' }],
        });

        api.showColumnMenu('athlete');
        await openMenuOption('Custom');

        const menu = getByRole(document.body, columnMenu === 'new' ? 'menu' : 'dialog', {
            name: 'Custom column actions',
        });
        expect(menu.closest('.ag-popup-child')).toBe(menu);
        const itemContainer = columnMenu === 'new' ? menu : getByRole(menu, 'menu');
        expect(getByRole(menu, 'menuitem', { name: 'Custom' }).closest('[role="menu"]')).toBe(itemContainer);
    });

    test('getColumnMenuItems fires for the column menu with source "columnMenu" and string-token defaults', async () => {
        let captured: GetColumnMenuItemsParams | undefined;
        const api = await gridMgr.createGridAndWait('menu-source', {
            columnDefs: [{ field: 'athlete' }, { field: 'age' }],
            rowData,
            getColumnMenuItems: (params) => {
                captured = params;
                return [...params.defaultItems, { name: 'Custom' }];
            },
        });

        api.showColumnMenu('athlete');
        await openMenuOption('Custom');

        expect(captured!.source).toBe<ColumnMenuItemsSource>('columnMenu');
        expect(captured!.column?.getColId()).toBe('athlete');
        expect(captured!.defaultItems.every((item) => typeof item === 'string')).toBe(true);
    });

    test('getColumnMenuItems takes precedence over the legacy getMainMenuItems', async () => {
        const getMainMenuItems = vi.fn(() => [{ name: 'FromLegacyGrid' }]);
        const api = await gridMgr.createGridAndWait('menu-grid-precedence', {
            columnDefs: [{ field: 'athlete' }, { field: 'age' }],
            rowData,
            getColumnMenuItems: () => [{ name: 'FromNewGrid' }],
            getMainMenuItems,
        });

        api.showColumnMenu('athlete');
        await openMenuOption('FromNewGrid');

        expect(menuOption('FromLegacyGrid')).toBeNull();
        expect(getMainMenuItems).not.toHaveBeenCalled();
    });

    test('col-level columnMenuItems takes precedence over the legacy mainMenuItems', async () => {
        const api = await gridMgr.createGridAndWait('menu-col-precedence', {
            columnDefs: [
                {
                    field: 'athlete',
                    columnMenuItems: [{ name: 'FromNewCol' }],
                    mainMenuItems: [{ name: 'FromLegacyCol' }],
                },
                { field: 'age' },
            ],
            rowData,
        });

        api.showColumnMenu('athlete');
        await openMenuOption('FromNewCol');

        expect(menuOption('FromLegacyCol')).toBeNull();
    });

    test('legacy getMainMenuItems still drives the column menu when no new props are set', async () => {
        const api = await gridMgr.createGridAndWait('menu-legacy-only', {
            columnDefs: [{ field: 'athlete' }, { field: 'age' }],
            rowData,
            getMainMenuItems: (params) => [...params.defaultItems, { name: 'LegacyStillWorks' }],
        });

        api.showColumnMenu('athlete');
        await openMenuOption('LegacyStillWorks');
    });

    test('tool-panel tokens (value, scrollIntoView) resolve on the column menu, and value toggles the column', async () => {
        const api = await gridMgr.createGridAndWait('menu-tool-panel-tokens', {
            columnDefs: [{ field: 'athlete' }, { field: 'age', enableValue: true }],
            rowData,
            getColumnMenuItems: () => ['scrollIntoView', 'value'],
        });

        api.showColumnMenu('age');
        await openMenuOption('Scroll Age into View');
        await userEvent.click(await openMenuOption('Add Age to values'));

        expect(api.getValueColumns().map((c) => c.getColId())).toStrictEqual(['age']);
    });

    test('a token that does not apply to the column menu (pivot outside pivot mode) is quietly omitted, not warned', async () => {
        const api = await gridMgr.createGridAndWait('menu-inapplicable-token', {
            columnDefs: [{ field: 'athlete' }, { field: 'age', enableValue: true }],
            rowData,
            getColumnMenuItems: () => ['value', 'pivot'],
        });

        api.showColumnMenu('age');
        await openMenuOption('Add Age to values');

        expect(menuOption('Add Age to labels')).toBeNull();
    });

    test('the aggregation sub-menu makes a column a value column with its function, and None removes it', async () => {
        const api = await gridMgr.createGridAndWait('menu-agg-submenu', {
            columnDefs: [
                { field: 'athlete', rowGroup: true },
                { field: 'age', enableValue: true },
            ],
            rowData,
            getColumnMenuItems: () => ['valueAggSubMenu'],
        });
        const valueCols = () => api.getValueColumns().map((column) => `${column.getColId()}:${column.getAggFunc()}`);

        api.showColumnMenu('age');
        await clickMenuOption('Value Aggregation');
        await clickMenuOption('Average');
        expect(valueCols()).toEqual(['age:avg']);

        api.showColumnMenu('age');
        await clickMenuOption('Value Aggregation');
        await clickMenuOption('None');
        expect(valueCols()).toEqual([]);
    });

    test('Value Aggregation is offered on a pivot leaf and a row total, never on a pivotColumnGroupTotals total, which sums every value column', async () => {
        const api = await gridMgr.createGridAndWait('menu-agg-pivot-totals', {
            pivotMode: true,
            pivotColumnGroupTotals: 'after',
            pivotRowTotals: 'after',
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'athlete', pivot: true },
                { field: 'age', aggFunc: 'sum' },
            ],
            rowData,
            getColumnMenuItems: () => ['valueAggSubMenu', { name: 'Marker' }],
        });
        api.setColumnGroupState((api.getColumnGroupState() ?? []).map((group) => ({ ...group, open: true })));
        const resultColId = (keyCount: number, total: boolean) =>
            api
                .getPivotResultColumns()!
                .find(
                    (col) =>
                        col.getColDef().pivotKeys?.length === keyCount &&
                        (col.getColDef().pivotTotalColumnIds != null) === total
                )!
                .getColId();
        const offersValueAggregation = async (colId: string) => {
            api.showColumnMenu(colId);
            await waitFor(() => expect(menuOption('Marker')).not.toBeNull());
            const offered = menuOption('Value Aggregation') !== null;
            api.hidePopupMenu();
            await waitFor(() => expect(menuOption('Marker')).toBeNull());
            return offered;
        };
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(4));

        expect({
            leaf: await offersValueAggregation(resultColId(2, false)),
            rowTotal: await offersValueAggregation(resultColId(0, true)),
            groupTotal: await offersValueAggregation(resultColId(1, true)),
        }).toEqual({ leaf: true, rowTotal: true, groupTotal: false });
    });
});

function headerCell(colId: string): HTMLElement {
    return document.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"]`)!;
}

function groupHeaderCells(groupId: string): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.ag-header-group-cell[col-id]')).filter((el) =>
        el.getAttribute('col-id')!.startsWith(`${groupId}_`)
    );
}

async function runMenuActionFrom(
    element: HTMLElement,
    itemName: string,
    action: Mock<(params: IMenuActionParams) => void>
): Promise<IMenuActionParams> {
    fireContextMenu(element);
    (await openMenuOption(itemName)).click();
    await waitFor(() => expect(menuOption(itemName)).toBeNull());
    expect(action).toHaveBeenCalledTimes(1);
    const params = action.mock.calls[0][0];
    action.mockReset();
    return params;
}

describe('column menu item action params', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });
    const action = vi.fn<(params: IMenuActionParams) => void>();
    let api: GridApi;

    beforeEach(async () => {
        api = await gridMgr.createGridAndWait('column-menu-action-params', {
            columnDefs: [
                { field: 'athlete' },
                { field: 'country' },
                { headerName: 'Time', groupId: 'time', children: [{ field: 'age' }, { field: 'year' }] },
                { headerName: 'Medals', groupId: 'medals', children: [{ field: 'gold' }, { field: 'silver' }] },
            ],
            rowData: [{ athlete: 'Michael Phelps', country: 'United States', age: 23, year: 2008, gold: 8 }],
            suppressColumnVirtualisation: true,
            // Moving Country between Age and Year splits the Time group into two header parts.
            initialState: { columnOrder: { orderedColIds: ['athlete', 'age', 'country', 'year', 'gold', 'silver'] } },
            getColumnMenuItems: (params) => [...params.defaultItems, { name: 'Log Params', action }],
        });
    });

    afterEach(() => {
        gridMgr.reset();
        action.mockReset();
    });

    const runLogParamsFrom = (element: HTMLElement) => runMenuActionFrom(element, 'Log Params', action);

    test('a column header menu passes the column and a null column group', async () => {
        const params = await runLogParamsFrom(headerCell('athlete'));

        expect(params.column).toBe(api.getColumn('athlete'));
        expect(params.columnGroup).toBeNull();
    });

    test('a column group header menu passes the column group and a null column', async () => {
        const params = await runLogParamsFrom(groupHeaderCells('medals')[0]);

        expect(params.column).toBeNull();
        expect(params.columnGroup).toBe(api.getProvidedColumnGroup('medals'));
    });

    test('every part of a split column group passes the same column group', async () => {
        const parts = groupHeaderCells('time');
        expect(parts).toHaveLength(2);

        const timeGroup = api.getProvidedColumnGroup('time');
        expect(timeGroup).not.toBeNull();
        for (const part of parts) {
            const params = await runLogParamsFrom(part);
            expect(params.column).toBeNull();
            expect(params.columnGroup).toBe(timeGroup);
        }
    });
});

describe('column menu item action params from filler group headers', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });
    const action = vi.fn<(params: IMenuActionParams) => void>();
    let api: GridApi;

    beforeEach(async () => {
        api = await gridMgr.createGridAndWait('column-menu-filler-action-params', {
            columnDefs: [
                { field: 'athlete' },
                {
                    headerName: 'Results',
                    groupId: 'results',
                    children: [
                        { field: 'year' },
                        { headerName: 'Medals', groupId: 'medals', children: [{ field: 'gold' }, { field: 'silver' }] },
                    ],
                },
            ],
            // Filler cells are only rendered when the column header doesn't span the header height.
            defaultColDef: { suppressSpanHeaderHeight: true },
            rowData: [{ athlete: 'Michael Phelps', year: 2008, gold: 8, silver: 0 }],
            suppressColumnVirtualisation: true,
            getColumnMenuItems: (params) => [...params.defaultItems, { name: 'Log Params', action }],
        });
    });

    afterEach(() => {
        gridMgr.reset();
        action.mockReset();
    });

    function fillerCellAbove(colId: string): HTMLElement {
        const fillerGroup = api.getColumn(colId)!.getOriginalParent()!;
        expect(fillerGroup.isPadding()).toBe(true);
        return groupHeaderCells(fillerGroup.getGroupId())[0];
    }

    test('a filler above an ungrouped column passes a null column group', async () => {
        const params = await runMenuActionFrom(fillerCellAbove('athlete'), 'Log Params', action);

        expect(params.column).toBeNull();
        expect(params.columnGroup).toBeNull();
    });

    test('a filler under a column group passes that column group', async () => {
        const params = await runMenuActionFrom(fillerCellAbove('year'), 'Log Params', action);

        expect(params.column).toBeNull();
        expect(params.columnGroup).toBe(api.getProvidedColumnGroup('results'));
    });
});

describe('getColumnMenuItems on the Column Chooser', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });

    const rowData = [{ athlete: 'Michael Phelps', age: 23, country: 'United States' }];

    afterEach(() => {
        gridMgr.reset();
    });

    test('right-clicking a column in the Column Chooser fires getColumnMenuItems with source "columnChooser"', async () => {
        let captured: GetColumnMenuItemsParams | undefined;
        const api = await gridMgr.createGridAndWait('chooser-source', {
            columnDefs: [{ field: 'athlete' }, { field: 'age' }, { field: 'country' }],
            rowData,
            getColumnMenuItems: (params) => {
                captured = params;
                return params.defaultItems;
            },
        });

        api.showColumnChooser();

        const viewport = await waitFor(() => {
            const el = document.querySelector('.ag-column-select-virtual-list-viewport') as HTMLElement | null;
            expect(el).toBeTruthy();
            return el!;
        });

        // happy-dom has no layout engine, so force the virtual list to render its items.
        Object.defineProperty(viewport, 'offsetHeight', { value: 200, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));

        const entry = await waitFor(() => {
            const el = Array.from(document.querySelectorAll<HTMLElement>('.ag-column-select-column')).find((e) =>
                e.textContent?.includes('Athlete')
            );
            expect(el).toBeTruthy();
            return el!;
        });

        openContextMenu(entry);

        await waitFor(() => expect(captured).toBeTruthy());
        expect(captured?.source).toBe<ColumnMenuItemsSource>('columnChooser');
        expect(captured?.column?.getColId()).toBe('athlete');

        api.hideColumnChooser();
    });

    test('stock actions invoked from the Column Chooser emit column events with source "columnMenu"', async () => {
        const rowGroupSources: ColumnEventType[] = [];
        const api = await gridMgr.createGridAndWait('chooser-event-source', {
            columnDefs: [{ field: 'athlete', enableRowGroup: true }, { field: 'age' }, { field: 'country' }],
            rowData,
        });
        api.addEventListener('columnRowGroupChanged', (e) => rowGroupSources.push(e.source));

        api.showColumnChooser();

        const viewport = await waitFor(() => {
            const el = document.querySelector('.ag-column-select-virtual-list-viewport') as HTMLElement | null;
            expect(el).toBeTruthy();
            return el!;
        });

        // happy-dom has no layout engine, so force the virtual list to render its items.
        Object.defineProperty(viewport, 'offsetHeight', { value: 200, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));

        const entry = await waitFor(() => {
            const el = Array.from(document.querySelectorAll<HTMLElement>('.ag-column-select-column')).find((e) =>
                e.textContent?.includes('Athlete')
            );
            expect(el).toBeTruthy();
            return el!;
        });

        openContextMenu(entry);
        await userEvent.click(await openMenuOption('Group by Athlete'));

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toStrictEqual(['athlete']);
        // The chooser is launched from the column menu, so its stock actions report the column-menu
        // source, not the tool panel's 'toolPanelUi'.
        expect(rowGroupSources).toContain<ColumnEventType>('columnMenu');
        expect(rowGroupSources).not.toContain<ColumnEventType>('toolPanelUi');

        api.hideColumnChooser();
    });
});

describe('getColumnMenuItems module requirement', () => {
    const rowData = [{ athlete: 'Michael Phelps' }];
    const columnDefs = [{ field: 'athlete' }];

    // getColumnMenuItems drives the column menu (ColumnMenuModule) and the Columns Tool Panel /
    // Column Chooser (ColumnsToolPanelModule), so either surface module satisfies it. With
    // throwOn: ['error'] a missing-module error (#200) is thrown, so grid creation throwing is a
    // direct proxy for the validation firing.
    test('is satisfied by ColumnMenuModule alone, without ColumnsToolPanelModule', () => {
        const gridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnMenuModule, ValidationModule.with({ throwOn: ['error'] })],
        });
        expect(() =>
            gridMgr.createGrid('column-menu-only', {
                columnDefs,
                rowData,
                getColumnMenuItems: (params) => params.defaultItems,
            })
        ).not.toThrow();
        gridMgr.reset();
    });

    test('is satisfied by ColumnsToolPanelModule alone, without ColumnMenuModule', () => {
        const gridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnsToolPanelModule, ValidationModule.with({ throwOn: ['error'] })],
        });
        expect(() =>
            gridMgr.createGrid('tool-panel-only', {
                columnDefs,
                rowData,
                getColumnMenuItems: (params) => params.defaultItems,
            })
        ).not.toThrow();
        gridMgr.reset();
    });

    test('still warns when neither the column menu nor the tool panel module is registered', () => {
        const gridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, ValidationModule.with({ throwOn: ['error'] })],
        });
        expect(() =>
            gridMgr.createGrid('no-surface', {
                columnDefs,
                rowData,
                getColumnMenuItems: (params) => params.defaultItems,
            })
        ).toThrow(/getColumnMenuItems/);
        gridMgr.reset();
    });
});

describe('checkable column menu items aria', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });

    const rowData = [
        { athlete: 'Michael Phelps', age: 23 },
        { athlete: 'Missy Franklin', age: 17 },
    ];

    afterEach(() => {
        gridMgr.reset();
    });

    /** Each option of the open menu that contains `optionName`, keyed by its text, as `role aria-checked`. */
    function menuOptionsAria(optionName: string): Record<string, string> {
        const menu = menuOption(optionName)!.closest<HTMLElement>('[role="menu"]')!;
        const options = Array.from(menu.querySelectorAll<HTMLElement>('.ag-menu-option'));
        return Object.fromEntries(
            options.map((option) => [
                option.querySelector('.ag-menu-option-text')!.textContent!.trim(),
                `${option.getAttribute('role')} ${option.getAttribute('aria-checked')}`,
            ])
        );
    }

    function checkedOptions(aria: Record<string, string>): string[] {
        return Object.keys(aria).filter((name) => aria[name].endsWith(' true'));
    }

    test('pin submenu items are radio items with aria-checked on every option', async () => {
        const api = await gridMgr.createGridAndWait('menu-pin-aria', {
            columnDefs: [{ field: 'athlete' }, { field: 'age' }],
            rowData,
            getColumnMenuItems: () => ['pinSubMenu'],
        });

        api.showColumnMenu('age');
        await clickMenuOption('Pin Column');
        await openMenuOption('Pin Left');
        expect(menuOptionsAria('Pin Left')).toEqual({
            'No Pin': 'menuitemradio true',
            'Pin Left': 'menuitemradio false',
            'Pin Right': 'menuitemradio false',
        });

        await clickMenuOption('Pin Left');
        api.showColumnMenu('age');
        await clickMenuOption('Pin Column');
        await openMenuOption('Pin Left');
        expect(menuOptionsAria('Pin Left')).toEqual({
            'No Pin': 'menuitemradio false',
            'Pin Left': 'menuitemradio true',
            'Pin Right': 'menuitemradio false',
        });
    });

    test('value aggregation submenu items are radio items with aria-checked on every option', async () => {
        const api = await gridMgr.createGridAndWait('menu-agg-aria', {
            columnDefs: [
                { field: 'athlete', rowGroup: true },
                { field: 'age', aggFunc: 'sum' },
            ],
            rowData,
            getColumnMenuItems: () => ['valueAggSubMenu'],
        });

        api.showColumnMenu('age');
        await clickMenuOption('Value Aggregation');
        await openMenuOption('Sum');
        const aria = menuOptionsAria('Sum');
        expect(Object.keys(aria).length).toBeGreaterThan(2);
        expect(Object.values(aria).every((value) => value.startsWith('menuitemradio '))).toBe(true);
        expect(Object.values(aria).every((value) => value.endsWith(' true') || value.endsWith(' false'))).toBe(true);
        expect(checkedOptions(aria)).toEqual(['Sum']);
    });

    test('show values as submenu items are radio items with aria-checked on every option', async () => {
        const api = await gridMgr.createGridAndWait('menu-sva-aria', {
            columnDefs: [
                { field: 'athlete', rowGroup: true, hide: true },
                { field: 'age', aggFunc: 'sum', enableShowValuesAs: true },
            ],
            rowData,
            getColumnMenuItems: () => ['showValuesAsSubMenu'],
        });

        api.showColumnMenu('age');
        await clickMenuOption('Show Values As');
        await openMenuOption('% of Grand Total');
        const aria = menuOptionsAria('% of Grand Total');
        expect(Object.keys(aria).length).toBeGreaterThan(2);
        expect(Object.values(aria).every((value) => value.startsWith('menuitemradio '))).toBe(true);
        expect(Object.values(aria).every((value) => value.endsWith(' true') || value.endsWith(' false'))).toBe(true);
        expect(checkedOptions(aria)).toEqual(['None']);
    });

    test('custom checked items stay checkbox items and expose aria-checked when unchecked', async () => {
        const api = await gridMgr.createGridAndWait('menu-custom-checked-aria', {
            columnDefs: [{ field: 'athlete' }],
            rowData,
            getColumnMenuItems: () => [
                { name: 'Checked', checked: true },
                { name: 'Unchecked', checked: false },
                { name: 'Plain' },
            ],
        });

        api.showColumnMenu('athlete');
        await openMenuOption('Plain');
        expect(menuOptionsAria('Plain')).toEqual({
            Checked: 'menuitemcheckbox true',
            Unchecked: 'menuitemcheckbox false',
            Plain: 'menuitem null',
        });
    });

    test('custom checked items with menuItemRole menuitem are plain items without aria-checked', async () => {
        const api = await gridMgr.createGridAndWait('menu-custom-plain-aria', {
            columnDefs: [{ field: 'athlete' }],
            rowData,
            getColumnMenuItems: () => [
                { name: 'Checked', checked: true, menuItemRole: 'menuitem' },
                { name: 'Unchecked', checked: false, menuItemRole: 'menuitem' },
            ],
        });

        api.showColumnMenu('athlete');
        await openMenuOption('Checked');
        expect(menuOptionsAria('Checked')).toEqual({
            Checked: 'menuitem null',
            Unchecked: 'menuitem null',
        });
        expect(menuOption('Checked')!.closest('.ag-menu-option')!.querySelector('.ag-icon-tick')).not.toBeNull();
    });

    test('custom items with menuItemRole menuitemradio are radio items, unless they are not checkable', async () => {
        const api = await gridMgr.createGridAndWait('menu-custom-radio-aria', {
            columnDefs: [{ field: 'athlete' }],
            rowData,
            getColumnMenuItems: () => [
                {
                    name: 'Size',
                    subMenu: [
                        { name: 'Small', checked: true, menuItemRole: 'menuitemradio' },
                        { name: 'Large', checked: false, menuItemRole: 'menuitemradio' },
                        { name: 'Plain', menuItemRole: 'menuitemradio' },
                    ],
                },
            ],
        });

        api.showColumnMenu('athlete');
        await clickMenuOption('Size');
        await openMenuOption('Small');
        expect(menuOptionsAria('Small')).toEqual({
            Small: 'menuitemradio true',
            Large: 'menuitemradio false',
            Plain: 'menuitem null',
        });
    });
});
