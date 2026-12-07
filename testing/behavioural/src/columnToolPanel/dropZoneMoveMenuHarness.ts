import { findByRole, fireEvent, getByRole, getByText, waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { Column, GridApi, GridOptions, Module } from 'ag-grid-community';
import { LocaleModule, getGridElement } from 'ag-grid-community';
import { ColumnsToolPanelModule, PivotModule, RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';

/** Builders and readers shared by the drop zone move menu suites, split across files to run in parallel. */
export type Zone = 'rowGroup' | 'pivot' | 'aggregation';

/** Registers the suite hooks and returns its grids managers and grid builders. */
export function setupDropZoneMoveMenuSuite(extraModules: Module[] = []) {
    const grids = new TestGridsManager({
        modules: [ColumnsToolPanelModule, PivotModule, RowGroupingModule, RowGroupingPanelModule, ...extraModules],
    });
    const headerGrids = new TestGridsManager({ modules: [RowGroupingModule, RowGroupingPanelModule, LocaleModule] });

    afterEach(() => {
        // Ends the process-wide keyboard mode a key press left on, in which every drop-zone refresh scans the grid.
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        grids.reset();
        headerGrids.reset();
    });

    const create = (zone: Zone, options: GridOptions = {}, manager = grids) =>
        manager.createGridAndWait('grid', {
            columnDefs: [
                ...['a', 'b', 'c'].map((field) => ({
                    field,
                    enableRowGroup: true,
                    enablePivot: true,
                    enableValue: true,
                    rowGroup: zone === 'rowGroup',
                    pivot: zone === 'pivot',
                    aggFunc: zone === 'aggregation' ? 'sum' : undefined,
                })),
                ...(zone === 'pivot' ? [{ field: 'value', aggFunc: 'sum' }] : []),
            ],
            rowData: [{ a: 1, b: 2, c: 3, value: 4 }],
            pivotMode: zone === 'pivot',
            rowGroupPanelShow: 'always',
            pivotPanelShow: 'always',
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
            ...options,
        });

    const createDeferred = (zone: Zone, options: GridOptions = {}) =>
        create(zone, {
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columnsToolPanel',
                        toolPanel: 'agColumnsToolPanel',
                        toolPanelParams: { buttons: ['apply', 'cancel', 'reset'] },
                    },
                ],
                defaultToolPanel: 'columns',
            },
            ...options,
        });

    return { grids, headerGrids, create, createDeferred };
}

export const order = (api: GridApi, zone: Zone) => {
    const columns =
        zone === 'rowGroup'
            ? api.getRowGroupColumns()
            : zone === 'pivot'
              ? api.getPivotColumns()
              : api.getValueColumns();
    return columns.map((col) => col.getColId());
};
export const panel = (api: GridApi, zone: Zone, horizontal = false) =>
    getGridElement(api)!.querySelector<HTMLElement>(
        `.ag-column-drop-${horizontal ? 'horizontal' : 'vertical'}.ag-column-drop-${zone.toLowerCase()}`
    )!;
/** The chip of the column named `name`, whose label in the Values zone is wrapped in its agg func, e.g. `avg(B)`. */
export const pill = (api: GridApi, zone: Zone, horizontal = false, name = 'B') =>
    getByText(
        panel(api, zone, horizontal),
        zone === 'aggregation' ? new RegExp(`^\\w+\\(${name}\\)$`) : name
    ).closest<HTMLElement>('.ag-column-drop-cell')!;

/** The button labelled `label` at the foot of a deferred columns tool panel, e.g. Apply. */
export const button = (api: GridApi, label: string) =>
    getByText(getGridElement(api)!.querySelector<HTMLElement>('.ag-column-panel-buttons')!, label) as HTMLButtonElement;

/** The part of a drop zone panel that tests call directly. */
interface DropZonePanel {
    openChipMenu(column: Column | null): boolean;
}
const TOOL_PANEL_DROP_ZONE_FIELDS: Record<Zone, string> = {
    rowGroup: 'rowGroupDropZonePanel',
    pivot: 'pivotDropZonePanel',
    aggregation: 'valuesDropZonePanel',
};
/**
 * The columns tool panel's drop zone panel for `zone`. No grid API opens a chip menu, so tests of
 * `openChipMenu` reach the panel here, the one place that names the tool panel's private fields.
 */
export const toolPanelDropZone = (api: GridApi, zone: Zone) =>
    (api.getToolPanelInstance('columns') as unknown as Record<string, DropZonePanel>)[
        TOOL_PANEL_DROP_ZONE_FIELDS[zone]
    ];

export async function open(api: GridApi, zone: Zone, horizontal = false, name = 'B') {
    const item = pill(api, zone, horizontal, name);
    item.focus();
    fireEvent.contextMenu(item);
    return findMenu(api);
}

/** The menu open in the grid, once it shows. */
export function findMenu(api: GridApi) {
    return findByRole(getGridElement(api) as HTMLElement, 'menu');
}

/** The menu's items in order: item names, with each separator as `'separator'`. */
export const menuEntries = (menu: HTMLElement) =>
    Array.from(menu.querySelectorAll('[role="menuitem"], .ag-menu-separator'), (el) =>
        el.classList.contains('ag-menu-separator') ? 'separator' : el.textContent!
    );

/** Opens the submenu of the menu's item `name` as hovering it does, and returns the submenu. */
export async function openSubMenu(menu: HTMLElement, name: string) {
    const item = getByRole(menu, 'menuitem', { name });
    item.dispatchEvent(new MouseEvent('mouseenter'));
    return waitFor(() => {
        expect(item.getAttribute('aria-expanded')).toBe('true');
        const menus = Array.from(document.querySelectorAll<HTMLElement>('[role="menu"]'));
        return menus[menus.length - 1];
    });
}

/** The names of a submenu's radio items, each mapped to its `aria-checked`. */
export const radioEntries = (subMenu: HTMLElement) =>
    Object.fromEntries(
        Array.from(subMenu.querySelectorAll('[role="menuitemradio"]'), (el) => [
            el.textContent!,
            el.getAttribute('aria-checked'),
        ])
    );

/** The names of the menu's disabled items. */
export const disabledEntries = (menu: HTMLElement) =>
    Array.from(menu.querySelectorAll('[role="menuitem"][aria-disabled="true"]'), (el) => el.textContent!);

/** The trimmed texts of the chips in a drop zone panel. */
export const chips = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('.ag-column-drop-cell-text'), (el) => el.textContent!.trim());

const SORT_ENTRIES: Record<Zone, string[]> = {
    rowGroup: ['Sort Ascending', 'Sort Descending'],
    pivot: ['Sort Ascending', 'Sort Descending', 'Clear Sort'],
    aggregation: ['Sort Ascending', 'Sort Descending'],
};
const VALUE_ENTRIES: Record<Zone, string[]> = {
    rowGroup: [],
    pivot: [],
    aggregation: ['Value Aggregation'],
};
export const MOVE_TO_ENTRIES: Record<Zone, string[]> = {
    rowGroup: ['Move to Values'],
    pivot: ['Move to Row Groups', 'Move to Values'],
    aggregation: ['Move to Row Groups'],
};

export const moveLabels = (horizontal: boolean) =>
    horizontal ? ['Move Left', 'Move Right'] : ['Move Up', 'Move Down'];

/**
 * The default menu of a chip in the `create` fixture, optionally without its Move to items (as when no target applies),
 * and with Show Values As for a Values chip whose column offers it.
 */
export const defaultMenuEntries = (zone: Zone, horizontal = false, withMoveTo = true, withShowValuesAs = false) =>
    [
        SORT_ENTRIES[zone],
        withShowValuesAs ? [...VALUE_ENTRIES[zone], 'Show Values As'] : VALUE_ENTRIES[zone],
        withMoveTo ? MOVE_TO_ENTRIES[zone] : [],
        moveLabels(horizontal),
        ['Remove Field'],
    ]
        .filter((section) => section.length)
        .flatMap((section, index) => (index ? ['separator', ...section] : section));

/** The disabled items of a read-only chip's default menu. */
export const readOnlyDisabledEntries = (zone: Zone, horizontal = false) => [
    ...VALUE_ENTRIES[zone],
    ...MOVE_TO_ENTRIES[zone],
    ...moveLabels(horizontal),
    'Remove Field',
];
