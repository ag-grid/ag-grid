import type { IEventEmitter } from 'ag-stack';

import type { GridApi } from '../api/gridApi';
import type { Bean } from '../context/bean';
import type { GridOptions } from '../entities/gridOptions';
import type { RowNode } from '../entities/rowNode';
import type { ReactionSlot } from '../reactions';
import type { ICellRendererParams } from '../rendering/cellRenderers/iCellRenderer';
import type { RowCtrl } from '../rendering/row/rowCtrl';
import type { RefreshModelParams } from './iClientSideRowModel';
import type { FindDetailGridCellRendererParams } from './iFind';
import type { IRowNode } from './iRowNode';

export interface IDetailCellRenderer<TData = any> {
    toggleCss(cssClassName: string, on: boolean): void;
    toggleDetailGridCss(cssClassName: string, on: boolean): void;
    setDetailGrid(gridOptions: GridOptions<TData>): void;
    setRowData(rowData: TData[]): void;
    getGui(): HTMLElement;
}

/** To type the options you set in `gridOptions.detailCellRendererParams`, use `DetailCellRendererUserParams`. */
export interface IDetailCellRendererParams<TData = any, TDetail = any>
    extends ICellRendererParams<TData>, FindDetailGridCellRendererParams<TData> {
    /**
     * Provide Grid Options to use for the Detail Grid.
     */
    detailGridOptions: GridOptions<TDetail>;
    /** A function that provides what rows to display in the Detail Grid. */
    getDetailRowData: GetDetailRowData<TData, TDetail>;
    /** Defines how to refresh the Detail Grids as data is changing in the Master Grid. */
    refreshStrategy: 'rows' | 'everything' | 'nothing';
    /** Allows changing the template used around the Detail Grid. */
    template: string | TemplateFunc<TData>;
    pinned: 'left' | 'right' | null | undefined;
}

/**
 * Options for the provided detail cell renderer that you set in `gridOptions.detailCellRendererParams`.
 * The renderer receives these, merged with the grid-supplied fields, as `IDetailCellRendererParams`.
 */
export interface DetailCellRendererUserParams<
    TData = any,
    TDetail = any,
> extends FindDetailGridCellRendererParams<TData> {
    /**
     * Provide Grid Options to use for the Detail Grid.
     */
    detailGridOptions: GridOptions<TDetail>;
    /** A function that provides what rows to display in the Detail Grid. */
    getDetailRowData: GetDetailRowData<TData, TDetail>;
    /** Defines how to refresh the Detail Grids as data is changing in the Master Grid. */
    refreshStrategy?: 'rows' | 'everything' | 'nothing';
    /** Allows changing the template used around the Detail Grid. */
    template?: string | TemplateFunc<TData>;
}

export type GetDetailRowData<TData = any, TDetail = any> = (params: GetDetailRowDataParams<TData, TDetail>) => void;

export interface GetDetailRowDataParams<TData = any, TDetail = any> {
    /** Row node for the details request. */
    node: IRowNode<TData>;
    /** Data for the current row. */
    data: TData;
    /** Success callback: pass the rows back for the grid request.  */
    successCallback(rowData: TDetail[]): void;
}

type TemplateFunc<TData = any> = (params: ICellRendererParams<TData>) => string;

export interface IDetailCellRendererCtrl extends Bean {
    init(comp: IDetailCellRenderer, params: IDetailCellRendererParams): void;
    registerDetailWithMaster(api: GridApi): void;
    refresh(): boolean;
}

export interface IMasterDetailService extends IEventEmitter<'masterChanged'> {
    readonly optionReactions: ReactionSlot;
    store: { [id: string]: DetailGridInfo | undefined };

    setupDetailRowAutoHeight(rowCtrl: RowCtrl, eDetailGui: HTMLElement): void;
    setMaster(row: RowNode, created: boolean, updated: boolean): void;
    hasExpandableMasterRows(): boolean;
    /** Used by flatten stage to get or create a detail node from a master node */
    getDetail(masterNode: RowNode): RowNode | null;
    refreshModel(params: RefreshModelParams): void;
    /** Takes an options call: a `masterDetail` change makes every row a master or not again. */
    applyOptions(): void;
    /** Called as a row's data is set outside a model update: a server-side row is asked `isRowMaster` again. */
    onRowDataChanged(rowNode: RowNode): void;
}

export interface DetailGridInfo {
    /**
     * Id of the detail grid, the format is `detail_{ROW-ID}`,
     * where `ROW-ID` is the `id` of the parent row.
     */
    id: string;
    /** Grid api of the detail grid. */
    api?: GridApi;
}
