import type { IComponent } from 'ag-stack';

import type { ColDef } from '../../entities/colDef';
import type { GetCellsParams } from '../../interfaces/iCellsParams';
import type { Column } from '../../interfaces/iColumn';
import type { AgGridCommon } from '../../interfaces/iCommon';
import type { IRowNode } from '../../interfaces/iRowNode';

export interface ICellRendererParams<TData = any, TValue = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * Value to be rendered. May be `null` or `undefined`, so the renderer must handle this. Common causes:
     * - Group rows
     * - Rows whose data has not loaded
     * - The `field` is absent from the row data
     */
    value: TValue | null | undefined;
    /** Formatted value to be rendered. */
    valueFormatted: string | null | undefined;
    /** True if this is a full width row. */
    fullWidth?: boolean;
    /** Pinned state of the cell. */
    pinned?: 'left' | 'right' | null;
    /** The row's data. Data property can be `undefined` when row grouping or loading infinite row models. */
    data: TData | undefined;
    /** The row node. */
    node: IRowNode<TData>;
    /** The cell's column definition. */
    colDef?: ColDef<TData, TValue>;
    /** The cell's column. */
    column?: Column<TValue>;
    /** The grid's cell, a DOM div element. */
    eGridCell: HTMLElement;
    /** The parent DOM item for the cell renderer, same as eGridCell unless using checkbox selection. */
    eParentOfValue: HTMLElement;
    /** Convenience function to get most recent up to data value. */
    getValue?: () => TValue | null | undefined;
    /** Convenience function to set the value. The `value` argument may be `null` or `undefined`; callers should handle this. */
    setValue?: (value: TValue | null | undefined) => void;
    /** Convenience function to format a value using the column's formatter. The `value` argument may be `null` or `undefined`; callers should handle this. */
    formatValue?: (value: TValue | null | undefined) => string;
    /** Convenience function to refresh the cell. */
    refreshCell?: () => void;
    /**
     * registerRowDragger:
     * @param rowDraggerElement The HTMLElement to be used as Row Dragger
     * @param dragStartPixels The amount of pixels required to start the drag (Default: 4)
     * @param value The value to be displayed while dragging. Note: Only relevant with Full Width Rows.
     * @param suppressVisibilityChange Set to `true` to prevent the Grid from hiding the Row Dragger when it is disabled.
     */
    registerRowDragger: (
        rowDraggerElement: HTMLElement,
        dragStartPixels?: number,
        value?: string,
        suppressVisibilityChange?: boolean
    ) => void;
    /**
     * Sets a tooltip to the main element of this component.
     * @param value The value to be displayed by the tooltip
     * @param shouldDisplayTooltip A function returning a boolean that allows the tooltip to be displayed conditionally.
     */
    setTooltip: (value: string, shouldDisplayTooltip?: () => boolean) => void;
    /**
     * Registers a check the grid calls when a tooltip in `'auto'` or `'whenTruncated'` mode depends on truncation.
     * The check returns `true` if the rendered text is truncated, `false` if it fits, or `undefined` if it cannot be measured.
     * A display callback supplied to `setTooltip` takes precedence.
     * @param isTruncated Replaces any check registered earlier by this renderer.
     */
    setTooltipTruncationCheck: (isTruncated: () => boolean | undefined) => void;
}

export interface ISetFilterCellRendererParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    value: any;
    valueFormatted: string | null | undefined;

    /** The cell's column definition. */
    colDef?: ColDef;
    /** The cell's column. */
    column?: Column;
    /**
     * Sets a tooltip to the main element of this component.
     * @param value The value to be displayed by the tooltip
     * @param shouldDisplayTooltip A function returning a boolean that allows the tooltip to be displayed conditionally.
     */
    setTooltip: (value: string, shouldDisplayTooltip?: () => boolean) => void;
}

export interface ICellRenderer<TData = any, TValue = any, TContext = any> {
    /**
     * Get the cell to refresh. Return true if successful. Return false if not (or you don't have refresh logic),
     * then the grid will refresh the cell for you.
     */
    refresh(params: ICellRendererParams<TData, TValue, TContext>): boolean;
}

export interface ICellRendererComp<TData = any, TValue = any, TContext = any>
    extends IComponent<ICellRendererParams<TData, TValue, TContext>>, ICellRenderer<TData, TValue, TContext> {}

export type ICellRendererFunc<TData = any, TValue = any, TContext = any> = (
    params: ICellRendererParams<TData, TValue, TContext>
) => HTMLElement | string;

export interface GetCellRendererInstancesParams<TData = any> extends GetCellsParams<TData> {}

export interface EventCellRendererParams<TData = any, TValue = any, TContext = any> {
    /**
     * Return `true` to prevent the grid from handling the following mouse events:
     * `'click'`, `'dblclick'`, `'pointerdown'` (`'mousedown'` or `'touchstart'` without pointer events).
     *
     * This will prevent actions performed via the mouse, such as focusing a cell,
     * selecting a row, starting a cell selection, or starting an edit.
     *
     * This will not prevent the grid from firing events for these mouse events (e.g. `onCellClicked`),
     * but the events will have the `isEventHandlingSuppressed` property set to match the return value.
     */
    suppressMouseEventHandling?: (params: SuppressMouseEventHandlingParams<TData, TValue, TContext>) => boolean;
}

export interface SuppressMouseEventHandlingParams<TData = any, TValue = any, TContext = any> extends AgGridCommon<
    TData,
    TContext
> {
    /** Row node that the event was on. */
    node: IRowNode<TData>;
    /** Column that the event was on, or `undefined` for full width rows. */
    column?: Column<TValue>;
    /** Mouse event. */
    event: MouseEvent;
}
