import type { IComponent } from 'ag-stack';

import type { Column, ProvidedColumnGroup } from './iColumn';
import type { AgGridCommon } from './iCommon';

export type ColumnSelectionPanelSource = 'columnsToolPanel' | 'columnChooser';

/** To type the options you set in `toolPanelParams`, use `ColumnsToolPanelUserParams`. `colDef.columnChooserParams` is already typed as `ColumnChooserParams`. */
export interface IColumnSelectionPanelParams {
    /** To suppress updating the layout of columns as they are rearranged in the grid. */
    suppressSyncLayoutWithGrid?: boolean;
    /** To suppress the column search. */
    suppressColumnFilter?: boolean;
    /** To suppress the Select / Unselect All widget. */
    suppressColumnSelectAll?: boolean;
    /** To suppress the Expand / Collapse All widget. */
    suppressColumnExpandAll?: boolean;
    /** By default, column groups start expanded. Pass `true` to start with groups collapsed. */
    contractColumnSelection?: boolean;
    /**
     * Component used to render column and column group labels. The checkbox, drag handle and expand controls
     * remain grid managed.
     */
    columnLabelRenderer?: any;
    /** Additional parameters passed to the `columnLabelRenderer`. */
    columnLabelRendererParams?: any;
    /**
     * Callback to select which renderer to use for an individual column or column group label.
     * The result can also provide renderer-specific `params`. Return `undefined` to use `columnLabelRenderer`.
     */
    columnLabelRendererSelector?: ColumnSelectionLabelRendererSelectorFunc;
}

/**
 * Options shared by the columns tool panel (`toolPanelParams`) and the column chooser (`colDef.columnChooserParams`).
 * The column chooser also accepts `columnLayout`, which `ColumnChooserParams` adds.
 */
export interface ColumnSelectionPanelUserParams {
    /** To suppress updating the layout of columns as they are rearranged in the grid. */
    suppressSyncLayoutWithGrid?: boolean;
    /** To suppress the column search. */
    suppressColumnFilter?: boolean;
    /** To suppress the Select / Unselect All widget. */
    suppressColumnSelectAll?: boolean;
    /** To suppress the Expand / Collapse All widget. */
    suppressColumnExpandAll?: boolean;
    /** By default, column groups start expanded. Pass `true` to start with groups collapsed. */
    contractColumnSelection?: boolean;
    /**
     * Component used to render column and column group labels. The checkbox, drag handle and expand controls
     * remain grid managed.
     */
    columnLabelRenderer?: any;
    /** Additional parameters passed to the `columnLabelRenderer`. */
    columnLabelRendererParams?: any;
    /**
     * Callback to select which renderer to use for an individual column or column group label.
     * The result can also provide renderer-specific `params`. Return `undefined` to use `columnLabelRenderer`.
     */
    columnLabelRendererSelector?: ColumnSelectionLabelRendererSelectorFunc;
}

export interface IColumnSelectionLabelRendererParams<TData = any, TContext = any> extends AgGridCommon<
    TData,
    TContext
> {
    /** The text value resolved from the column or column group definition. */
    displayName: string | null;
    /** The column being rendered, or `null` when rendering a column group. */
    column: Column | null;
    /** The column group being rendered, or `null` when rendering a column. */
    columnGroup: ProvidedColumnGroup | null;
    /** The panel in which the label is rendered. */
    source: ColumnSelectionPanelSource;
}

export interface IColumnSelectionLabelRenderer<TData = any, TContext = any> {
    /** Return `true` when the renderer was refreshed, or `false` to recreate it. */
    refresh?(params: IColumnSelectionLabelRendererParams<TData, TContext>): boolean;
}

export interface IColumnSelectionLabelRendererComp<TData = any, TContext = any>
    extends
        IComponent<IColumnSelectionLabelRendererParams<TData, TContext>>,
        IColumnSelectionLabelRenderer<TData, TContext> {}

export type ColumnSelectionLabelRendererFunc<TData = any, TContext = any> = (
    params: IColumnSelectionLabelRendererParams<TData, TContext>
) => HTMLElement | string;

export type ColumnSelectionLabelRendererSelectorFunc<TData = any, TContext = any> = (
    params: IColumnSelectionLabelRendererParams<TData, TContext>
) => ColumnSelectionLabelRendererSelectorResult | undefined;

export interface ColumnSelectionLabelRendererSelectorResult {
    /** Equivalent to setting `columnLabelRenderer`. */
    component?: any;
    /** Equivalent to setting `columnLabelRendererParams`. */
    params?: any;
}
