import type { IComponent } from 'ag-stack';

import type { AgGridCommon } from './iCommon';

export type StatusBar = { statusPanels: StatusPanelDef[] };

export interface StatusPanelDef {
    statusPanel?: any;
    align?: string;
    key?: string;
    statusPanelParams?: any;
}

export interface IStatusPanelValueFormatterParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /* The value of the current Status Bar Panel */
    value: number | null;
    /* The bigint value of the current Status Bar Panel (when applicable) */
    bigintValue?: bigint;
    /* The total row count of the grid. */
    totalRows: number;
    /* The name of the current Status Bar Panel */
    key: string;
}
/** To type the options you set in `statusPanelParams`, use `ProvidedStatusPanelUserParams`. */
export interface IProvidedStatusPanelParams {
    valueFormatter?: (params: IStatusPanelValueFormatterParams) => string;
}

/**
 * Options shared by the provided status panels that you set in `statusPanelParams`.
 * The panel receives these, merged with the grid-supplied fields, as `IProvidedStatusPanelParams` and `IStatusPanelParams`.
 */
export interface ProvidedStatusPanelUserParams {
    valueFormatter?: (params: IStatusPanelValueFormatterParams) => string;
}

export interface IStatusPanelParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    key: string;
}

export type AggregationStatusPanelAggFunc = 'count' | 'sum' | 'min' | 'max' | 'avg';

/** To type the options you set in `statusPanelParams`, use `AggregationStatusPanelUserParams`. */
export interface IAggregationStatusPanelParams extends IProvidedStatusPanelParams {
    aggFuncs: AggregationStatusPanelAggFunc[];
}

/**
 * Options for the provided aggregation status panel that you set in `statusPanelParams`.
 * The component receives these, merged with the grid-supplied fields, as `AggregationStatusPanelParams`.
 */
export interface AggregationStatusPanelUserParams extends ProvidedStatusPanelUserParams {
    aggFuncs?: AggregationStatusPanelAggFunc[];
}

export interface AggregationStatusPanelParams<TData = any, TContext = any>
    extends IAggregationStatusPanelParams, IStatusPanelParams<TData, TContext> {
    aggFuncs: AggregationStatusPanelAggFunc[];
}

export interface IStatusPanel<TData = any, TContext = any> {
    /**
     * Called when the `statusBar` grid option is updated.
     * If this method returns `true`,
     * the grid assumes that the status panel has updated with the latest params,
     * and takes no further action.
     * If this method returns `false`, or is not implemented,
     * the grid will destroy and recreate the status panel.
     */
    refresh?(params: IStatusPanelParams<TData, TContext>): boolean;
}

export interface IStatusPanelComp<TData = any, TContext = any>
    extends IStatusPanel<TData, TContext>, IComponent<IStatusPanelParams<TData, TContext>> {}
