import type { IComponent, IMenuItem } from 'ag-stack';

import type { IMenuActionParams } from './iCallbackParams';
import type { AgGridCommon } from './iCommon';

export interface MenuItemLeafDef<TData = any, TContext = any> {
    /** Name of the menu item. */
    name: string;
    /** Accessible name announced by screen readers in place of the item's visible `name` and `shortcut`. */
    ariaLabel?: string;
    /** Set to `true` to display the menu item as disabled. */
    disabled?: boolean;
    /**
     * Shortcut text displayed inside menu item.
     * Setting this doesn’t actually create a keyboard shortcut binding.
     */
    shortcut?: string;
    /** Function that gets executed when item is chosen. */
    action?: (params: IMenuActionParams<TData, TContext>) => void;
    /** Set to true to provide a check beside the option. */
    checked?: boolean;
    /**
     * The aria role for a checkable item. Set to `'menuitemradio'` when the item is one of a set of mutually exclusive choices,
     * or `'menuitem'` when the item is not part of a checkable group, so the check is not announced as a checked state.
     * Ignored when `checked` is `undefined`, as the item is then always a `'menuitem'`.
     * @default 'menuitemcheckbox'
     */
    menuItemRole?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio';
    /** The icon to display, either a DOM element or HTML string. */
    icon?: Element | string;
    /** CSS classes to apply to the menu item. */
    cssClasses?: string[];
    /** Tooltip text to be displayed for the menu item. */
    tooltip?: string;
    /**
     * If `true`, will keep the menu open when the item is selected.
     * Note that if this item has a sub menu,
     * it will always remain open regardless of this property.
     */
    suppressCloseOnSelect?: boolean;
}

export interface MenuItemDef<TData = any, TContext = any> extends MenuItemLeafDef<TData, TContext> {
    /**
     * If this item is a sub menu, contains a list of menu item definitions */
    subMenu?: (MenuItemDef<TData, TContext> | string)[];
    /**
     * The aria role for the subMenu
     * @default 'menu'
     */
    subMenuRole?: 'menu' | 'listbox' | 'tree' | 'grid' | 'dialog';
    /**
     * Provide a custom menu item component.
     * See [Menu Item Component](https://www.ag-grid.com/javascript-data-grid/component-menu-item/) for framework specific implementation details.
     */
    menuItem?: any;
    /**
     * Parameters to be passed to the custom menu item component specified in `menuItem`.
     */
    menuItemParams?: any;
}

export interface BaseMenuItemParams<TData = any, TContext = any> extends MenuItemDef, AgGridCommon<TData, TContext> {
    /** Level within the menu tree (starts at 0). */
    level: number;
    /** Returns `true` if another sub menu is open. */
    isAnotherSubMenuOpen: () => boolean;
    /**
     * Open the sub menu for this item.
     * @param activateFirstItem If `true`, activate the first item in the sub menu.
     */
    openSubMenu: (activateFirstItem?: boolean) => void;
    /** Close the sub menu for this item. */
    closeSubMenu: () => void;
    /** Close the entire menu. */
    closeMenu: (event?: KeyboardEvent | MouseEvent) => void;
    /**
     * Updates the grid-provided tooltip this component.
     * @param tooltip The value to be displayed by the tooltip
     * @param shouldDisplayTooltip A function returning a boolean that allows the tooltip to be displayed conditionally. This option does not work when `enableBrowserTooltips={true}`.
     */
    updateTooltip: (tooltip?: string, shouldDisplayTooltip?: () => boolean) => void;
}

export interface IMenuItemParams<TData = any, TContext = any> extends BaseMenuItemParams<TData, TContext> {
    /**
     * Callback to let the menu know that the current item has become active.
     * Required if updating the active status within the menu item.
     */
    onItemActivated: () => void;
}

export interface IMenuItemComp<TData = any, TContext = any>
    extends IComponent<IMenuItemParams<TData, TContext>>, IMenuItem {}

export type DefaultMenuItem =
    | 'moveLeft'
    | 'moveRight'
    | 'pinSubMenu'
    | 'pinLeft'
    | 'pinRight'
    | 'pinRowSubMenu'
    | 'pinTop'
    | 'pinBottom'
    | 'unpinRow'
    | 'clearPinned'
    | 'valueAggSubMenu'
    | 'showValuesAsSubMenu'
    | 'autoSizeThis'
    | 'autoSizeAll'
    | 'rowGroup'
    | 'rowUnGroup'
    | 'resetColumns'
    | 'expandAll'
    | 'contractAll'
    | 'copy'
    | 'copyWithHeaders'
    | 'copyWithGroupHeaders'
    | 'cut'
    | 'paste'
    | 'note'
    | 'export'
    | 'csvExport'
    | 'excelExport'
    | 'pdfExport'
    | 'separator'
    | 'pivotChart'
    | 'chartRange'
    | 'columnFilter'
    | 'columnChooser'
    | 'calculatedColumn'
    | 'editCalculatedColumn'
    | 'removeCalculatedColumn'
    | 'duplicateColumn'
    | 'removeColumn'
    | 'editColumnName'
    | 'sortAscending'
    | 'sortDescending'
    | 'sortAbsoluteAscending'
    | 'sortAbsoluteDescending'
    | 'sortUnSort';

/**
 * Built-in menu items for the Columns Tool Panel and Column Chooser right-click menu.
 * The concrete item shown for a token depends on the column's current state (e.g. `rowGroup`
 * renders "Group by" or "Un-Group by").
 */
export type DefaultToolPanelItem = 'scrollIntoView' | 'rowGroup' | 'value' | 'pivot' | 'moveUp' | 'moveDown';

/**
 * Built-in menu items for column drop-zone pills. A token that does not apply to the pill is dropped from the menu.
 * `valueAggSubMenu` and `showValuesAsSubMenu` apply only to Values pills, and `showValuesAsSubMenu` not in pivot mode.
 */
export type DefaultColumnDropZoneMenuItem =
    | 'sortAscending'
    | 'sortDescending'
    | 'sortUnSort'
    | 'valueAggSubMenu'
    | 'showValuesAsSubMenu'
    | 'moveToRowGroups'
    | 'moveToValues'
    | 'moveToColumnLabels'
    | 'moveUp'
    | 'moveDown'
    | 'moveLeft'
    | 'moveRight'
    | 'removeField'
    | 'separator';

/**
 * The complete set of built-in menu item tokens usable with `columnMenuItems` / `getColumnMenuItems`
 * across the column menu, Columns Tool Panel and Column Chooser. Tokens are resolved per surface and
 * per column state, so a token whose action does not apply to the current column or grid state (e.g.
 * `pivot` outside pivot mode) is not shown.
 */
export type DefaultColumnMenuItem = DefaultMenuItem | DefaultToolPanelItem;
