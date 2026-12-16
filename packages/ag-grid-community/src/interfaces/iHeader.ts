import type { IComponent } from 'ag-stack';

import type { SortDef, SortDirection } from '../interfaces/iSort';
import type { Column } from './iColumn';
import type { AgGridCommon } from './iCommon';

/** To type the options you set in `colDef.headerComponentParams` for the provided header, use `HeaderUserParams`. */
export interface IHeaderParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /** The column the header is for. */
    column: Column;
    /**
     * The name to display for the column.
     * If the column is using a headerValueGetter, the displayName will take this into account.
     */
    displayName: string;
    /**
     * Whether sorting is enabled for the column.
     * Only put sort logic into your header if this is true.
     */
    enableSorting: boolean | undefined;
    /**
     * Whether menu is enabled for the column.
     * Only display a menu button in your header if this is true.
     */
    enableMenu: boolean;
    /**
     * Whether filter button should be displayed in the header (for new column menu).
     */
    enableFilterButton: boolean;
    /**
     * Whether filter icon should be displayed in the header (for legacy tabbed column menu).
     */
    enableFilterIcon: boolean;
    /**
     * Callback to request the grid to show the column menu.
     * Pass in the html element of the column menu button to have the
     * grid position the menu over the button.
     * If provided, the grid will call `onClosedCallback` when the menu is closed.
     */
    showColumnMenu: (source: HTMLElement, onClosedCallback?: () => void) => void;
    /**
     * Callback to request the grid to show the column menu.
     * Similar to `showColumnMenu`, but will position the menu next to the provided `mouseEvent`.
     * If provided, the grid will call `onClosedCallback` when the menu is closed.
     */
    showColumnMenuAfterMouseClick: (mouseEvent: MouseEvent | Touch, onClosedCallback?: () => void) => void;
    /**
     * Callback to request the grid to show the filter.
     * Pass in the html element of the filter button to have the
     * grid position the menu over the button.
     */
    showFilter: (source: HTMLElement) => void;
    /**
     * Callback to progress the sort for this column.
     * The grid will decide the next sort direction eg ascending, descending or 'no sort'.
     * Pass `multiSort=true` if you want to do a multi sort (eg user has Shift held down when they click).
     */
    progressSort: (multiSort?: boolean) => void;
    /**
     * Callback to set the sort for this column.
     * Pass the sort direction to use ignoring the current sort eg one of 'asc', 'desc' or null (for no sort).
     * Pass `multiSort=true` if you want to do a multi sort (eg user has Shift held down when they click)
     */
    setSort: (sort: SortDirection | SortDef, multiSort?: boolean) => void;

    /** Custom header template if provided to `headerComponentParams`, otherwise will be `undefined`. See [Custom Template](https://www.ag-grid.com/javascript-data-grid/column-headers-components/#custom-template) */
    template?: string;
    /** The component to use for inside the header (replaces the text value and leaves the remainder of the Grid's original component). */
    innerHeaderComponent?: any;
    /** Additional params to customise to the `innerHeaderComponent`. */
    innerHeaderComponentParams?: any;
    /**
     * The header the grid provides.
     * The custom header component is a child of the grid provided header.
     * The grid's header component is what contains the grid managed functionality such as resizing, keyboard navigation etc.
     * This is provided should you want to make changes to this cell,
     * eg add ARIA tags, or add keyboard event listener (as focus goes here when navigating to the header).
     */
    eGridHeader: HTMLElement;

    /**
     * Sets a tooltip to the main element of this component.
     * @param value The value to be displayed by the tooltip
     * @param shouldDisplayTooltip A function returning a boolean that allows the tooltip to be displayed conditionally.
     */
    setTooltip: (value: string, shouldDisplayTooltip?: () => boolean) => void;
}

/**
 * Options for the provided header component that you set in `colDef.headerComponentParams`.
 * A custom `innerHeaderComponent` receives these merged with the grid-supplied fields, as `IHeaderParams`.
 */
export interface HeaderUserParams {
    /** Custom header template. See [Custom Template](https://www.ag-grid.com/javascript-data-grid/column-headers-components/#custom-template) */
    template?: string;
    /** The component to use for inside the header (replaces the text value and leaves the remainder of the Grid's original component). */
    innerHeaderComponent?: any;
    /** Additional params to customise to the `innerHeaderComponent`. */
    innerHeaderComponentParams?: any;
}

export interface IHeader<TData = any, TContext = any> {
    /**
     * Get the header to refresh. Called when this column's definition or display name changes, or when
     * `suppressMenuHide`, `suppressMovableColumns`, `suppressAggFuncInHeader` or `enableAdvancedFilter` changes.
     */
    refresh(params: IHeaderParams<TData, TContext>): boolean;
}

export interface IHeaderComp<TData = any, TContext = any>
    extends IHeader<TData, TContext>, IComponent<IHeaderParams<TData, TContext>> {}

export interface IInnerHeaderComponent<
    TData = any,
    TContext = any,
    TParams extends Readonly<IHeaderParams<TData, TContext>> = IHeaderParams<TData, TContext>,
>
    extends IComponent<TParams>, IHeader<TData, TContext> {}
