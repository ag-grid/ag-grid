import type { GridApi } from '../api/gridApi';
import type { ChangedRowNodes } from '../clientSideRowModel/changedRowNodes';
import type { AgColumn } from '../entities/agColumn';
import type { GridOptions, SelectAllMode } from '../entities/gridOptions';
import type { RowNode } from '../entities/rowNode';
import type { SelectionEventSourceType } from '../events';
import type { ReactionSlot } from '../reactions';
import type { RowCtrl } from '../rendering/row/rowCtrl';
import type { CheckboxSelectionComponent } from '../selection/checkboxSelectionComponent';
import type { SelectAllFeature } from '../selection/selectAllFeature';
import type { ChangedPath } from '../utils/changedPath';
import type { IRowNode } from './iRowNode';
import type { ServerSideRowGroupSelectionState, ServerSideRowSelectionState } from './selectionState';

/** `selected`: true when all are selected, null when some; `selectable`: whether any row can be selected.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface SelectAllState {
    selected: boolean | null;
    selectable: boolean;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ISelectionService {
    readonly optionReactions: ReactionSlot;
    /** Called by the sync service with an options call's reactions, before any rows refresh of the call;
     *  `rowsChanging`: the call changes the row model's options, so the rows are asked as the call ends. */
    applyOptions(rowsChanging: boolean): void;
    /** Called as an options call ends: asks every row when its selection options changed with its rows. */
    updateOwedSelectable(): void;
    getSelectionState(): string[] | ServerSideRowSelectionState | ServerSideRowGroupSelectionState | null;
    setSelectionState(
        state: string[] | ServerSideRowSelectionState | ServerSideRowGroupSelectionState | undefined,
        source: SelectionEventSourceType,
        clearSelection?: boolean
    ): void;
    getSelectedNodes(): RowNode<any>[];
    /** Called as a row's data is set outside a model update: the row is asked whether it is selectable again. */
    onRowDataChanged(rowNode: RowNode): void;
    getSelectedRows(): any[];
    getSelectionCount(): number;
    setNodesSelected(params: ISetNodesSelectedParams): number;
    /** Drops a node leaving the model from the selection. Event-free; the single `selectionChanged`
     *  (carrying `source`) is emitted when the refresh's selection batch ends. CSRM only. */
    removeFromSelection?(node: RowNode, source: SelectionEventSourceType): void;
    /** Asks the row again, removes the selection it holds itself if `isRowSelectable` rejects it, and shows the row's selection. Server-side only. */
    refreshRowSelection?(rowNode: RowNode): void;
    /**
     * Opens a batch: the outermost `endSelectionBatch` emits one `selectionChanged`, client-side after asking the
     * rows changed in it.
     */
    beginSelectionBatch(): void;
    endSelectionBatch(): void;
    /** Once the root's grand total row or pivot root row came or went: asks its selectability again and, with
     *  groupSelects descendants, rolls it up. */
    updateRootSelection?(rootNode: RowNode): void;
    /** Should only be called if groupSelects = 'descendants' or 'filteredDescendants' in CSRM */
    updateGroupsFromChildrenSelections?(
        source: SelectionEventSourceType,
        changedPath?: ChangedPath,
        event?: Event
    ): boolean;
    syncInRowNode(rowNode: RowNode, oldId?: string, oldData?: any): void;
    reset(source: SelectionEventSourceType): void;
    getBestCostNodeSelection(): RowNode[] | undefined;
    isEmpty(): boolean;
    /** The select-all checkbox's state over the rows `selectAll` targets. */
    getSelectAllState(selectAll: SelectAllMode): SelectAllState;
    selectAllRowNodes(params: { source: SelectionEventSourceType; selectAll?: SelectAllMode }): void;
    deselectAllRowNodes(params: { source: SelectionEventSourceType; selectAll?: SelectAllMode }): void;
    createCheckboxSelectionComponent(): CheckboxSelectionComponent;
    registerCheckbox(rowNode: RowNode, checkbox: CheckboxSelectionComponent): void;
    unregisterCheckbox(rowNode: RowNode, checkbox: CheckboxSelectionComponent): void;
    createSelectAllFeature(column: AgColumn): SelectAllFeature | undefined;
    /** The mounted select-all checkboxes; a caller with none to tell skips the calls below. */
    readonly selectAllFeatures: ReadonlySet<SelectAllFeature>;
    registerSelectAllFeature(feature: SelectAllFeature): void;
    unregisterSelectAllFeature(feature: SelectAllFeature): void;
    /** Set as the selection or the page changes inside a call: its select-all checkboxes follow as it ends. */
    readonly selectAllOwed: boolean;
    /** Called as the selection or the page changes with select-all checkboxes mounted: they follow as the call ends. */
    oweSelectAllRefresh(): void;
    /** Called by the header as the displayed columns change; `fromColumnMoved`: a drag moved them, unannounced. */
    showOrHideSelectAll(fromColumnMoved: boolean): void;
    /** Called by the sync service as a call that changed the selection or the page ends. */
    refreshSelectAll(): void;
    onRowCtrlSelected(rowCtrl: RowCtrl, hasFocusFunc: () => void): void;
    /** `column` is `undefined` on a full-width row. */
    announceAriaRowSelection(rowNode: RowNode, column: AgColumn | undefined): void;
    /** Post-grouping selectable pass for leaves, and for groups when they roll up from their rows; client-side row model only. */
    updateSelectableAfterGrouping(changedPath: ChangedPath | undefined, changedRowNodes?: ChangedRowNodes): void;
    /** Selectable pass for groups and the root once aggregation has run, invoked by the client-side row model. */
    updateGroupsSelectable?(changedPath: ChangedPath | undefined): void;
    updateRowSelectable(rowNode: RowNode, suppressSelectionUpdate?: boolean): boolean;
    selectRowNode(rowNode: RowNode, newValue?: boolean, e?: Event, source?: SelectionEventSourceType): boolean;
    handleSelectionEvent(
        event: MouseEvent | KeyboardEvent,
        rowNode: RowNode,
        source: SelectionEventSourceType,
        column?: AgColumn
    ): number;
    isCellCheckboxSelection(column: AgColumn, rowNode: IRowNode): boolean;
    refreshMasterNodeState(node: RowNode, e?: Event): void;
    setDetailSelectionState(masterNode: RowNode, option: GridOptions, detailApi: GridApi): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ISetNodesSelectedParams {
    /** nodes to change selection of */
    nodes: readonly RowNode[];
    /** true or false, whatever you want to set selection to */
    newValue: boolean;
    /** whether to remove other selections after this selection is done */
    clearSelection?: boolean;
    /** true when action is NOT on this node, ie user clicked a group and this is the child of a group */
    suppressFinishActions?: boolean;
    /** event source, if from an event */
    source: SelectionEventSourceType;
    /** originating event */
    event?: Event;
}
