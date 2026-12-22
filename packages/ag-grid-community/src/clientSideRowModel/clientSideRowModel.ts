import { _debounce } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import { RowNode } from '../entities/rowNode';
import { _nearestDisplayedRow } from '../entities/rowNodeUtils';
import type { RowChanges } from '../gridChanges';
import {
    _addRowHeightChangedListener,
    _canScrollVertically,
    _getClientSideLoadingRowCount,
    _getGroupSelectsDescendants,
    _getRowHeightAsNumber,
    _getRowHeightForNode,
    _getSharedRowHeight,
    _isAnimateRows,
    _isClientSideLoadingRows,
} from '../gridOptionsUtils';
import type { IClientSideRowModel, RefreshModelParams } from '../interfaces/iClientSideRowModel';
import type { ForEachNodeCallback, RowBounds, RowModelType } from '../interfaces/iRowModel';
import {
    DETAIL_ROW_ID_PREFIX,
    GRAND_TOTAL_ROW_ID,
    GROUP_TOTAL_ROW_ID_PREFIX,
    ROOT_NODE_ID,
} from '../interfaces/iRowNode';
import {
    STAGE_AGGREGATE,
    STAGE_FILTER,
    STAGE_FILTER_AGGREGATES,
    STAGE_GROUP,
    STAGE_MAP,
    STAGE_NOTHING,
    STAGE_PIVOT,
    STAGE_SORT,
} from '../interfaces/iRowNodeStage';
import type { ClientSideRowModelStage } from '../interfaces/iRowNodeStage';
import type { SortOption } from '../interfaces/iSortOption';
import type { RowDataTransaction } from '../interfaces/rowDataTransaction';
import type { RowNodeTransaction } from '../interfaces/rowNodeTransaction';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import type { OverlayType } from '../rendering/overlays/overlayComponent';
import { _isSortOrderChanged } from '../sort/sortOptionUtils';
import type { ChangedPath } from '../utils/changedPath';
import { ChangedRowNodes } from './changedRowNodes';
import { ClientSideNodeManager } from './clientSideNodeManager';

const CLIENT_SIDE_OPTION_REACTIONS = {
    rowData: ['rowData'],
    loading: ['loading', 'loadingRows'],
    rowHeight: ['rowHeight'],
} satisfies GridOptionReactions;

interface BatchTransactionItem<TData = any> {
    rowDataTransaction: RowDataTransaction<TData>;
    callback: ((res: RowNodeTransaction<TData>) => void) | undefined;
}

type ClientSideOptionReactions = typeof CLIENT_SIDE_OPTION_REACTIONS;

export class ClientSideRowModel extends BeanStub implements IClientSideRowModel, NamedBean {
    beanName = 'rowModel' as const;

    // top most node of the tree. the children are the user provided data.
    public rootNode: RowNode | null = null;

    /** Public-readonly flag indicating row count is ready for external consumers. */
    public rowCountReady: boolean = false;

    /** Set at the first grouping holding rows, which an empty `rowData` delays past `rowCountReady`. */
    public rowsLoaded: boolean = false;

    /** True when grouping or tree data is active. Updated after grouping stage runs. */
    public hierarchical: boolean = false;

    /** The sort options the sort stage last ran with; `null` until it runs. */
    private sortedWith: SortOption[] | null = null;

    /** Manages the row nodes, including creation, update, and removal. */
    private nodeManager: ClientSideNodeManager<any> | undefined = undefined;

    /** The rows mapped to rows to display, during the 'map' stage. */
    private rowsToDisplay: RowNode[] = [];

    /** The rows currently exposed to rendering, which may be loading placeholders. */
    private rowsToRender: RowNode[] = this.rowsToDisplay;

    /** Display-only placeholders used while client-side data is loading. */
    private loadingRows: RowNode[] | null = null;

    /** Row nodes used for formula calculations when formula feature is active. */
    private formulaRows: RowNode[] = [];

    /** Rows given a row top by the previous pass — the only rows that can hold a stale one. */
    private positionedRows: RowNode[] = [];

    /** Buffer the current pass fills. Handed over to `positionedRows` before the first row is positioned. */
    private positionedRowsNext: RowNode[] = [];

    /** Positioning requests in flight: above 1 when the row events a pass dispatches re-entered the model. */
    private positioningRows: number = 0;

    /** Queued async transactions waiting to be processed. */
    private asyncTransactions: BatchTransactionItem[] | null = null;

    /** Timer handle for batching async transactions. */
    private asyncTransactionsTimer: ReturnType<typeof setTimeout> | undefined;

    /** Has the start() method been called. */
    private started: boolean = false;

    /** Set to true when row data is being updated. Reset when model is fully refreshed. */
    public refreshingData: boolean = false;

    /**
     * This is to prevent refresh model being called when it's already being called.
     * E.g. the group stage can trigger initial state filter model to be applied. This fires onFilterChanged,
     * which then triggers the listener here that calls refresh model again but at the filter stage
     * (which is about to be run by the original call).
     */
    private refreshingModel: boolean = false;

    /** What the requests deferred since the last run owe the next: see {@link mergeOwedRefresh}. */
    private pending: RefreshModelParams | null = null;

    /** The load an options call asked while the rows refreshed: it runs as that refresh ends, its nodes left intact. */
    private owedLoad: RowDataLoad | null = null;

    /** True after the first time row nodes have been created or data has been set. Used to determine when to fire rowCountReady. */
    private rowNodesCountReady: boolean = false;

    public optionReactions: ReactionSlot<ClientSideOptionReactions>;

    public postConstruct(): void {
        const beans = this.beans;
        const rootNode = new RowNode(beans);
        this.rootNode = rootNode;
        this.nodeManager = this.createBean(new ClientSideNodeManager(rootNode));

        _addRowHeightChangedListener(this, () => this.resetRowHeights());
    }

    public wireBeans(beans: BeanCollection): void {
        // Omitted Properties
        //
        // We do not act reactively on all functional properties, as it's possible the application is React and
        // has not memoised the property and it's getting set every render.
        //
        // ** LIST OF NON REACTIVE, NO ARGUMENT
        //
        // getDataPath, getRowId -- these are called once for each Node when the Node is created.
        //                       -- these are immutable Node properties (ie a Node ID cannot be changed)
        //
        // isRowMaster           -- called when masterDetail is true and the Node is created or the property was changed
        //
        // getRowHeight - this is called once when Node is created, if a new getRowHeight function is provided,
        //              - we do not revisit the heights of each node.
        //
        // pivotDefaultExpanded - relevant for initial pivot column creation, no impact on existing pivot columns.
        //
        // deltaSort - this changes the type of algorithm used only, it doesn't change the sort order. so no point
        //           - in doing the sort again as the same result will be got. the new Prop will be used next time we sort.
        //
        // ** LIST OF NON REACTIVE, SOME ARGUMENT
        // ** For these, they could be reactive, but not convinced the business argument is strong enough,
        // ** so leaving as non-reactive for now, and see if anyone complains.
        //
        // processPivotResultColDef, processPivotResultColGroupDef
        //                       - there is an argument for having these reactive, that if the application changes
        //                       - these props, we should re-create the Pivot Columns, however it's highly unlikely
        //                       - the application would change these functions, far more likely the functions were
        //                       - non memoised correctly.
        this.optionReactions = beans.syncSvc.reactions.add(CLIENT_SIDE_OPTION_REACTIONS, ['rows', 'rowModel']);
    }

    public start(): void {
        this.updateLoadingRows();
        this.started = true;
        if (this.rowNodesCountReady) {
            this.refreshModel({ step: STAGE_GROUP, rowDataUpdated: true, newData: true });
        } else {
            this.loadBeforeColumns();
            if (this.loadingRows && !this.rowNodesCountReady) {
                this.refreshModel({ step: STAGE_NOTHING });
            }
        }
    }

    private updateLoadingRows(): boolean {
        const loadingRowsActive = _isClientSideLoadingRows(this.gos);
        if (!loadingRowsActive) {
            const loadingRows = this.loadingRows;
            this.loadingRows = null;
            this.rowsToRender = this.rowsToDisplay;
            if (!loadingRows) {
                return false;
            }
            for (const loadingRow of loadingRows) {
                loadingRow._destroy(null);
            }
            return true;
        }

        const rowCount = _getClientSideLoadingRowCount(this.gos);
        const loadingRowsChanged = this.loadingRows == null;
        const loadingRows = this.loadingRows ?? (this.loadingRows = []);
        this.rowsToRender = loadingRows;
        let changed = loadingRowsChanged;
        const loadingRowHeight = _getRowHeightAsNumber(this.beans);
        while (loadingRows.length < rowCount) {
            const node = new RowNode(this.beans);
            node.parent = this.rootNode;
            node.level = 0;
            node.uiLevel = 0;
            node.group = false;
            node.stub = true;
            node.selectable = false;
            node.setRowHeight(loadingRowHeight);
            loadingRows.push(node);
            changed = true;
        }
        while (loadingRows.length > rowCount) {
            loadingRows.pop()!._destroy(null);
            changed = true;
        }
        return changed;
    }

    /** Regroups the rows a load by id is about to change by the open update's new columns, as their own call would. */
    private regroupBeforeLoad(): void {
        const { beans, rootNode } = this;
        const { groupStage, syncSvc } = beans;
        const change = syncSvc.changes.rowChanges;
        if (
            !groupStage ||
            !this.started ||
            this.refreshingModel ||
            syncSvc.updateDepth === 0 ||
            !(change.columnsLoaded || change.rowGroups) ||
            change.pivotMode ||
            !groupStage.isRegroupOwed()
        ) {
            return;
        }
        groupStage.invalidateGroupCols();
        this.doGrouping(rootNode!, { step: STAGE_GROUP, afterColumnsChanged: true });
        this.pendingRecord().animate = false;
    }

    public ensureRowHeightsValid(
        startPixel: number,
        endPixel: number,
        startLimitIndex: number,
        endLimitIndex: number
    ): boolean {
        let atLeastOneChange: boolean;
        let res = false;

        // we do this multiple times as changing the row heights can also change the first and last rows,
        // so the first pass can make lots of rows smaller, which means the second pass we end up changing
        // more rows.
        do {
            atLeastOneChange = false;

            const rowAtStartPixel = this.getRowIndexAtPixel(startPixel);
            const rowAtEndPixel = this.getRowIndexAtPixel(endPixel);

            // keep check to current page if doing pagination
            const firstRow = Math.max(rowAtStartPixel, startLimitIndex);
            const lastRow = Math.min(rowAtEndPixel, endLimitIndex);

            for (let rowIndex = firstRow; rowIndex <= lastRow; rowIndex++) {
                const rowNode = this.getRow(rowIndex);
                if (rowNode.rowHeightEstimated) {
                    const rowHeight = _getRowHeightForNode(this.beans, rowNode);
                    rowNode.setRowHeight(rowHeight.height);
                    atLeastOneChange = true;
                    res = true;
                }
            }

            if (atLeastOneChange) {
                this.setRowTopAndRowIndex();
            }
        } while (atLeastOneChange);

        return res;
    }

    /** The earliest stage in pipeline order whose reactions the open call fired: the rows refresh from it. */
    private firedStep(): ClientSideRowModelStage {
        const { groupStage, groupFilterStage, pivotStage, aggStage, sortStage, groupSortStage, flattenStage } =
            this.beans;
        if (groupStage?.optionReactions.fired) {
            return STAGE_GROUP;
        }
        if (groupFilterStage?.optionReactions?.fired) {
            return STAGE_FILTER;
        }
        if (pivotStage?.optionReactions.fired) {
            return STAGE_PIVOT;
        }
        if (aggStage?.optionReactions.fired) {
            return STAGE_AGGREGATE;
        }
        if (sortStage?.optionReactions.fired || groupSortStage?.optionReactions.fired) {
            return STAGE_SORT;
        }
        if (flattenStage?.optionReactions.fired) {
            return STAGE_MAP;
        }
        return STAGE_NOTHING;
    }

    public applyOptions(): void {
        const { groupStage, pivotStage } = this.beans;
        const fired = this.optionReactions.take();
        const step = this.firedStep();
        if (!this.nodeManager) {
            return; // destroyed
        }
        // before the load, so its rows are measured once, by the call's one refresh
        const heightsReset = fired.rowHeight && this.estimateRowHeights();
        const extractData = !!groupStage?.applyOptions();
        pivotStage?.applyOptions();
        let newRowData: any[] | null | undefined;
        if (fired.rowData) {
            newRowData = this.gos.get('rowData'); // new rowData to load or update
        } else if (extractData) {
            newRowData = groupStage?.extractData(); // extract rowData from nodes, to include changes
        }
        // the loading rows shown or hidden are drawn anew, with the rows this call loads
        const loadingChanged = fired.loading && this.updateLoadingRows() && this.started;
        const load: RowDataLoad = { rowData: newRowData, allowImmutable: !extractData, step, loadingChanged };
        if (newRowData) {
            const owed = this.owedLoad;
            if (owed !== null) {
                // the latest rows replace those owed to a refresh, one that threw before loading them too
                this.owedLoad = null;
                load.step = owed.step < step ? owed.step : step;
                load.loadingChanged ||= owed.loadingChanged;
            }
            if (this.refreshingModel) {
                this.owedLoad = load;
                if (heightsReset) {
                    this.onRowHeightChanged();
                }
                return;
            }
        }
        this.loadAndRefresh(load, heightsReset);
    }

    private loadAndRefresh(load: RowDataLoad, heightsReset: boolean): void {
        const beans = this.beans;
        const { rowData, step, loadingChanged } = load;
        // the state held for the types it infers applies in its own column update, its filter refresh joining the rows'
        const held = !!rowData && !!beans.dataTypeSvc?.isPendingInference;
        if (held) {
            beans.syncSvc.beginUpdate();
        }
        try {
            const wasRefreshingData = this.refreshingData;
            const params = this.loadRowData(rowData, load.allowImmutable);
            if (!params.rowDataUpdated) {
                if (step === STAGE_NOTHING && !loadingChanged) {
                    // no refresh runs to clear the flag the load set, so a later reMapRows would wait on it forever
                    this.refreshingData = wasRefreshingData;
                    if (heightsReset) {
                        this.onRowHeightChanged();
                    }
                    return;
                }
                params.step = step;
            }
            if (heightsReset) {
                // the heights' own refresh joins this one: every step positions the rows
                params.animate = false;
            }
            if (loadingChanged) {
                params.keepRenderedRows = false;
                params.animate = false;
            }
            this.refreshModel(params);
        } finally {
            if (held) {
                beans.syncSvc.endUpdate();
            }
        }
    }

    /** Loads `rowData`, if any, into the nodes, by row id when `allowImmutable`; returns the refresh it asks. */
    private loadRowData(rowData: any[] | null | undefined, allowImmutable: boolean): RefreshModelParams {
        const { nodeManager, gos } = this;
        const params: RefreshModelParams = { step: STAGE_NOTHING };
        if (!rowData || !nodeManager) {
            return params;
        }
        if (!Array.isArray(rowData)) {
            this.warn(1); // `rowData` must be an array
            return params;
        }
        const immutable =
            allowImmutable &&
            !!this.rootNode?._leafs?.length &&
            rowData.length > 0 &&
            gos.exists('getRowId') &&
            // backward compatibility - for who want old behaviour of Row IDs but NOT Immutable Data.
            !gos.get('resetRowDataOnUpdate');
        this.refreshingData = true; // indicate row data update in progress, this flag will be reset when refreshModel completes
        if (immutable) {
            this.regroupBeforeLoad();
            params.keepRenderedRows = true;
            params.animate = !gos.get('suppressAnimationFrame');
            params.changedRowNodes = new ChangedRowNodes();
            nodeManager.setImmutableRowData(params, rowData);
            if (params.rowDataUpdated) {
                const beans = this.beans;
                // rows only added or removed write no row data, so nothing else expires the cache
                beans.valueCache?.onDataChanged();
                beans.syncSvc.tellRowsData();
            } else {
                // no row changed: the call's other options re-sort and re-aggregate every row
                params.changedRowNodes = undefined;
            }
        } else {
            params.rowDataUpdated = true;
            params.newData = true;
            nodeManager.setNewRowData(rowData);
            this.rowNodesCountReady = true;
        }
        if (params.rowDataUpdated) {
            params.step = STAGE_GROUP;
        }
        return params;
    }

    /**
     * Gives every displayed row its top and index, then clears the tops left stale on the rows that
     * dropped out of display — only a row `positionedRows` tracks can be holding one.
     */
    private setRowTopAndRowIndex(): void {
        if (this.positioningRows) {
            ++this.positioningRows;
            return; // Re-entrant, so the buffers are mid-handover and the heights it wants applied must wait.
        }

        this.positioningRows = 1;
        try {
            this.positionAndClearRows();
            if (this.positioningRows > 1) {
                // Applies the heights a re-entrant call recalculated. Once only: it can re-enter again.
                this.positionAndClearRows();
            }
        } finally {
            this.positioningRows = 0;
        }
    }

    private positionAndClearRows(): void {
        const stale = this.positionedRows;
        const positioned = this.positionedRowsNext;
        // Own the buffer before positioning anything, so a `getRowHeight` or row event handler that
        // throws mid-pass leaves the rows positioned so far tracked rather than stuck with their top.
        this.positionedRows = positioned;
        this.positionedRowsNext = stale;
        positioned.length = 0;

        try {
            this.positionRows(positioned);
            this.updateFormulaRowIndexes();
            this.clearStaleRowTops(stale);
        } catch (e) {
            // A throw leaves rows holding a top the pass never got to check, and a later pass only
            // looks at the rows it tracks.
            this.retainStaleRows(stale);
            throw e;
        }
    }

    /** Runs before the stale tops are cleared, as clearing dispatches row events that read these. */
    private updateFormulaRowIndexes(): void {
        if (this.beans.formula?.isEvaluationActive()) {
            const formulaRows = this.formulaRows;
            for (let i = 0, len = formulaRows.length; i < len; ++i) {
                formulaRows[i].formulaRowIndex = i;
            }
        }
    }

    private positionRows(positioned: RowNode[]): void {
        const beans = this.beans;
        const rowsToRender = this.rowsToRender;
        const defaultRowHeight = beans.environment.getDefaultRowHeight();
        let nextRowTop = 0;

        // we don't estimate if rendering all rows. A grid whose sizes are not measurable yet may turn out to
        // be scrollable once it is, so estimate until we know - estimates are corrected on the next render.
        const allowEstimate = _canScrollVertically(beans) || !beans.environment.sizesMeasured;

        const sharedRowHeight = _getSharedRowHeight(beans, defaultRowHeight);

        for (let i = 0, len = rowsToRender.length; i < len; ++i) {
            const rowNode = rowsToRender[i];
            positioned[i] = rowNode;

            if (rowNode.rowHeight == null) {
                if (sharedRowHeight != null) {
                    rowNode.setRowHeight(sharedRowHeight, false);
                } else {
                    const rowHeight = _getRowHeightForNode(beans, rowNode, allowEstimate, defaultRowHeight);
                    rowNode.setRowHeight(rowHeight.height, rowHeight.estimated);
                }
            }

            rowNode.setRowTop(nextRowTop);
            rowNode.setRowIndex(i);
            nextRowTop += rowNode.rowHeight!;
        }
    }

    /** Clears the tops of `stale` rows that are no longer displayed, then empties it. */
    private clearStaleRowTops(stale: RowNode[]): void {
        const rowsToRender = this.rowsToRender;
        // Every displayed row holds its slot by now, so a row whose slot no longer holds it dropped out.
        for (const rowNode of stale) {
            const rowIndex = rowNode.rowIndex;
            if ((rowIndex == null || rowsToRender[rowIndex] !== rowNode) && !rowNode.destroyed) {
                rowNode.clearRowTopAndRowIndex();
            }
        }
        stale.length = 0;
    }

    /** Hands the rows an interrupted pass left in `stale` over to the buffer it now tracks, and empties it. */
    private retainStaleRows(stale: RowNode[]): void {
        const positionedRows = this.positionedRows;
        const rowsToRender = this.rowsToRender;
        const reached = positionedRows.length; // How far `positionRows` got before the throw.
        for (const rowNode of stale) {
            const rowIndex = rowNode.rowIndex;
            if (rowIndex == null || rowIndex >= reached || rowsToRender[rowIndex] !== rowNode) {
                positionedRows.push(rowNode);
            }
        }
        stale.length = 0;
    }

    public isLastRowIndexKnown(): boolean {
        return true;
    }

    public getRowCount(): number {
        return this.rowsToRender.length;
    }

    /**
     * Returns the number of rows with level === 1
     */
    public getTopLevelRowCount(): number {
        if (this.loadingRows) {
            return this.loadingRows.length;
        }
        const { rootNode, rowsToDisplay } = this;
        if (!rootNode || !rowsToDisplay.length) {
            return 0;
        }

        // exception to func comment, if showing root node, then we return that
        const showingRootNode = rowsToDisplay[0] === rootNode;
        if (showingRootNode) {
            return 1;
        }

        const totalFooterInc = rootNode.sibling?.displayed ? 1 : 0;
        // we use the childrenAfterSort as postSortRows is occasionally used to reduce row count.
        return (rootNode.childrenAfterSort?.length ?? 0) + totalFooterInc;
    }

    /**
     * Get the row display index by the top level index
     * top level index is the index of rows with level === 1
     */
    public getTopLevelRowDisplayedIndex(topLevelIndex: number): number {
        if (this.loadingRows) {
            return topLevelIndex;
        }
        const { beans, rootNode, rowsToDisplay } = this;
        const showingRootNode = !rootNode || !rowsToDisplay.length || rowsToDisplay[0] === rootNode;

        // exception to function comment, if showing footer node (level === -1) return 0.
        if (showingRootNode) {
            return topLevelIndex;
        }

        const childrenAfterSort = rootNode.childrenAfterSort;

        const getDefaultIndex = (adjustedIndex: number) => {
            let rowNode = childrenAfterSort![adjustedIndex];

            if (this.gos.get('groupHideOpenParents')) {
                // if hideOpenParents, then get lowest displayed descendent
                while (rowNode.expanded && rowNode.childrenAfterSort && rowNode.childrenAfterSort.length > 0) {
                    rowNode = rowNode.childrenAfterSort[0];
                }
            }

            return rowNode.rowIndex!;
        };

        const footerSvc = beans.footerSvc;
        if (footerSvc) {
            return footerSvc?.getTopDisplayIndex(rowsToDisplay, topLevelIndex, childrenAfterSort!, getDefaultIndex);
        }
        return getDefaultIndex(topLevelIndex);
    }

    /**
     * The opposite of `getTopLevelRowDisplayedIndex`
     */
    public getTopLevelIndexFromDisplayedIndex(displayedIndex: number): number {
        if (this.loadingRows) {
            return displayedIndex;
        }
        const { rootNode, rowsToDisplay } = this;
        const showingRootNode = !rootNode || !rowsToDisplay.length || rowsToDisplay[0] === rootNode;

        if (showingRootNode) {
            return displayedIndex;
        }

        let node = this.getRow(displayedIndex).primaryRow;

        // find the top level node
        let parent = node.parent;
        while (parent && parent !== rootNode) {
            node = parent;
            parent = node.parent;
        }

        const topLevelIndex = rootNode.childrenAfterSort?.indexOf(node) ?? -1;
        return topLevelIndex >= 0 ? topLevelIndex : displayedIndex;
    }

    public getRowBounds(index: number): RowBounds | null {
        const rowNode = this.rowsToRender[index];
        return rowNode ? { rowTop: rowNode.rowTop!, rowHeight: rowNode.rowHeight! } : null;
    }

    public refreshAfterExpansion(): void {
        this.refreshModel({ step: STAGE_MAP, keepRenderedRows: true, animate: _isAnimateRows(this.gos) });
    }

    public refreshAfterChange(change: RowChanges): void {
        try {
            const beans = this.beans;
            const groups = change.columnsLoaded || change.rowGroups;
            if (groups) {
                beans.groupStage?.invalidateGroupCols(); // in case refresh is skipped
            }
            const filterChanged = change.filterModel;
            const sortedWith = this.sortedWith;
            const sortChanged =
                change.sort ||
                (change.sortComparators &&
                    sortedWith !== null &&
                    _isSortOrderChanged(sortedWith, beans.sortSvc.getSortOptions()));
            let step: ClientSideRowModelStage = STAGE_NOTHING; // stays for a filter refreshed after a data change
            if (change.rowGroups || change.pivotMode || (change.columnsLoaded && !!beans.groupStage?.isRegroupOwed())) {
                step = STAGE_GROUP;
            } else if (change.columnsLoaded || (filterChanged && change.primaryFilter)) {
                step = STAGE_FILTER; // loaded columns that leave the grouping as it is refresh from the filters
            } else if (change.pivot || (change.values && beans.colModel.isPivotActive())) {
                step = STAGE_PIVOT;
            } else if (change.values) {
                step = STAGE_AGGREGATE;
            } else if (filterChanged) {
                step = STAGE_FILTER_AGGREGATES;
            } else if (sortChanged) {
                step = STAGE_SORT;
            }
            const deferred = change.rowsOwed ? this.takePending() : null;
            // a pivot stage run by this refresh re-derives them itself, reading the new names
            if (change.pivotResultNames && step > STAGE_PIVOT) {
                beans.pivotStage?.refreshColDefs(change.pivotSource);
            }
            let params: RefreshModelParams;
            let groupingOnlyChangedRows = false;
            if (step === STAGE_NOTHING) {
                if (deferred === null) {
                    return;
                }
                params = deferred;
            } else {
                const rowsAnimate = filterChanged || sortChanged;
                const gos = this.gos;
                // with a filter refresh a pivot change asks for no refresh of its own: the filter step runs the pivot stage
                const keepRenderedRows = !change.values && !(change.pivot && !filterChanged) && !change.pivotMode;
                params = {
                    step,
                    // the groups are kept only when nothing but the columns asks this refresh for the grouping
                    afterColumnsChanged: groups && !change.pivotMode && deferred?.step !== STAGE_GROUP,
                    keepRenderedRows,
                    // replaced rows are not animated, but for a sort or a filter in an update that loads no columns
                    animate:
                        (keepRenderedRows ? groups || rowsAnimate : rowsAnimate && !change.columnsLoaded) &&
                        (!groups || !gos.get('suppressAnimationFrame')) &&
                        (!rowsAnimate || _isAnimateRows(gos)),
                };
                if (deferred !== null) {
                    mergeOwedRefresh(params, deferred, true);
                    // an update by row id keeps its groups, unless the group stage finds its grouping changed
                    groupingOnlyChangedRows = !!params.changedRowNodes;
                }
            }
            if (this.refreshingModel || !this.started) {
                // the run that ends this refresh, or the start, takes its flags
                mergeDataChange(this.pendingRecord(), params);
            } else {
                this.runRefresh(params, groupingOnlyChangedRows);
            }
        } finally {
            // a change no stage filtered or sorted, a skipped refresh's or one before the rows load, is told as it ends
            const { filterManager, sortSvc, expansionSvc } = this.beans;
            filterManager?.reportFilterChanged();
            sortSvc.reportChangedSorts();
            // a state set for this refresh never outlives it, a skipped or failed refresh too
            expansionSvc?.applyDeferredState?.();
        }
    }

    public getType(): RowModelType {
        return 'clientSide';
    }

    private isSuppressModelUpdateAfterUpdateTransaction(params: RefreshModelParams): boolean {
        if (!this.gos.get('suppressModelUpdateAfterUpdateTransaction')) {
            return false; // Not suppressed
        }

        const { changedRowNodes, newData, rowDataUpdated } = params;

        if (!changedRowNodes || newData || !rowDataUpdated) {
            return false; // Not a transaction update
        }

        if (changedRowNodes.removals.length || changedRowNodes.adds.size) {
            return false; // There are added rows or removed rows, not just updates
        }

        return true; // Nothing changed, or only updates with no new rows and no removals
    }

    /**
     * Performs a map-only refresh. Safe to call during an active refresh.
     * If a refresh is in progress, flags are captured and applied to the outer refresh.
     * Flag accumulation is intentional - they persist until the next successful refreshModel().
     */
    public reMapRows(): void {
        if (this.refreshingModel || this.refreshingData) {
            // the refresh in progress takes the flags, during row destruction or user callbacks
            mergeDataChange(this.pendingRecord(), REMAP_REQUEST);
            return;
        }
        this.refreshModel({ step: STAGE_MAP, keepRenderedRows: false, keepUndoRedoStack: false, animate: false });
    }

    public refreshModel(params: RefreshModelParams): void {
        const { nodeManager, eventSvc, started } = this;
        if (!nodeManager) {
            return; // destroyed
        }

        if (started && params.rowDataUpdated) {
            // pins the data change made (destroyed rows' copies) and the call's options are told before it
            const beans = this.beans;
            beans.pinnedRowModel?.raisePinning();
            beans.stateSvc?.onRowDataUpdated();
            eventSvc.dispatchEvent({ type: 'rowDataUpdated' });
        }

        const suppressUpdateTransaction = this.isSuppressModelUpdateAfterUpdateTransaction(params);
        if (!this.deferRefresh(params, suppressUpdateTransaction)) {
            this.runRefresh(params);
        } else if (suppressUpdateTransaction && started && !this.refreshingModel) {
            this.refreshingData = false;
            // Model rebuild is suppressed indefinitely, so reapply isRowSelectable to the updated rows now.
            this.beans.selectionSvc?.updateSelectableAfterGrouping(undefined, params.changedRowNodes);
        }
    }

    /** Runs `params` with what the deferred requests owe it; `groupingOnlyChangedRows` per {@link executeRefresh}. */
    private runRefresh(params: RefreshModelParams, groupingOnlyChangedRows = false, owedRun = false): void {
        const selectionSvc = this.beans.selectionSvc;
        mergeDataChange(params, this.takePending() ?? NO_PENDING);

        let succeeded = false;
        this.refreshingModel = true; // Prevent nested refreshModel calls
        selectionSvc?.beginSelectionBatch(); // one selectionChanged for the whole refresh
        try {
            this.executeRefresh(params, groupingOnlyChangedRows);
            succeeded = true;
        } finally {
            // Reset lock flags even on failure to prevent the grid from being stuck
            this.refreshingData = false;
            this.refreshingModel = false;
            selectionSvc?.endSelectionBatch();

            if (!succeeded) {
                // the next run reports what this one asked, its data change aside
                mergeRenderFlags(this.pendingRecord(), params);
            }
        }

        // a data change asked during the run is owed to the run below, or to an owed load; their flags were this run's
        this.pending = this.pending?.rowDataUpdated ? newPending(true) : null;

        const { formula, syncSvc, autoColSvc } = this.beans;
        formula?.onRowsChanged(params.changedRowNodes, params.newData);

        // the rows drawn at modelUpdated show the auto cols the new rows expand to; their column events follow it
        const hiding = !!autoColSvc?.isHidingUntilExpanded();
        if (hiding) {
            syncSvc.beginUpdate();
        }
        try {
            if (hiding) {
                autoColSvc!.updateColumnVisibility();
            }
            syncSvc.onRowsRefreshed({
                type: 'modelUpdated',
                animate: params.animate,
                keepRenderedRows: params.keepRenderedRows,
                newData: params.newData,
                newPage: false,
                keepUndoRedoStack: params.keepUndoRedoStack,
            });
        } finally {
            if (hiding) {
                syncSvc.endUpdate();
            }
        }
        const owedLoad = this.owedLoad;
        if (owedLoad !== null) {
            this.owedLoad = null;
            this.loadAndRefresh(owedLoad, false);
        } else if (!owedRun && this.pending?.rowDataUpdated) {
            // a data change a callback made during the run regroups now; one made again by this run stays owed
            this.runRefresh(this.takePending()!, false, true);
        }
    }

    /** Runs the stages, then positions the rows; `groupingOnlyChangedRows`: the changed rows are the grouping's. */
    private executeRefresh(params: RefreshModelParams, groupingOnlyChangedRows: boolean): void {
        const { beans, rootNode } = this;

        beans.masterDetailSvc?.refreshModel(params);

        const rootHadGrandTotalRow = !!rootNode?.sibling;
        const rootWasDisplayed = !!rootNode?.displayed;

        const step = params.step;
        let changedPath: ChangedPath | undefined;
        if (step === STAGE_GROUP) {
            changedPath = this.doGrouping(rootNode!, params);
            if (groupingOnlyChangedRows) {
                params.changedRowNodes = undefined;
                changedPath = undefined;
            }
            // leaves are fully formed after grouping; groups are asked once aggregated, in doAggregate
            beans.selectionSvc?.updateSelectableAfterGrouping(changedPath, params.changedRowNodes);
        }
        beans.expansionSvc?.applyDeferredState?.();

        // Pipeline of stages — fallthrough is on purpose, e.g. if filter, then all stages after run too.
        /* eslint-disable no-fallthrough */
        switch (step) {
            case STAGE_GROUP:
            case STAGE_FILTER:
                this.doFilter(changedPath);
            case STAGE_PIVOT:
                // Pivot may signal that columns changed, requiring full traversal for subsequent stages.
                if (beans.pivotStage?.execute(changedPath)) {
                    changedPath = undefined;
                }
            case STAGE_AGGREGATE: // depends on agg fields
                this.doAggregate(changedPath, step === STAGE_GROUP);
            case STAGE_FILTER_AGGREGATES:
                this.doFilterAggregates(changedPath);
            case STAGE_SORT:
                this.doSort(changedPath, params.changedRowNodes);
            case STAGE_MAP:
                this.doRowsToDisplay();
        }
        /* eslint-enable no-fallthrough */

        this.setRowTopAndRowIndex();
        if (rootNode && (rootHadGrandTotalRow !== !!rootNode.sibling || rootWasDisplayed !== rootNode.displayed)) {
            beans.selectionSvc?.updateRootSelection?.(rootNode); // known only once the rows are positioned
        }

        const nested = this.pending;
        if (nested !== null) {
            mergeRenderFlags(params, nested);
        }
    }

    private takePending(): RefreshModelParams | null {
        const pending = this.pending;
        this.pending = null;
        return pending;
    }

    private pendingRecord(): RefreshModelParams {
        let pending = this.pending;
        if (pending === null) {
            pending = newPending();
            this.pending = pending;
        }
        return pending;
    }

    /** Folds `params` into the pending record when it cannot run now: nested, suppressed, unstarted, in an update. */
    private deferRefresh(params: RefreshModelParams, suppressUpdateTransaction: boolean): boolean {
        const { started, refreshingModel } = this;
        // in an update, run once as it ends, after its columns are final; else the next run takes only its flags
        const owed = !refreshingModel && !suppressUpdateTransaction && started;
        const syncSvc = this.beans.syncSvc;
        // once the update's own rows refresh ran, a refresh asked (a load deferred past it) cannot join it: it runs now
        if (owed && (syncSvc.updateDepth === 0 || syncSvc.refreshingChange !== null)) {
            return false;
        }
        if (owed) {
            const rowChanges = syncSvc.changes.rowChanges;
            mergeOwedRefresh(this.pendingRecord(), params, !rowChanges.rowsOwed);
            rowChanges.rowsOwed = true;
        } else {
            mergeDataChange(this.pendingRecord(), params);
        }
        return true;
    }

    public isEmpty(): boolean {
        return !this.loadingRows && (!this.rootNode?._leafs?.length || !this.beans.colModel?.ready);
    }

    public isRowsToRender(): boolean {
        return this.rowsToRender.length > 0;
    }

    public getOverlayType(): OverlayType | null {
        const { beans, gos } = this;

        if (this.loadingRows) {
            return null;
        }

        const rootNode = this.rootNode;
        if (rootNode?._leafs?.length) {
            // getRowCount counts an inline grand total row, which is not a matching row
            const grandTotalRowCount = rootNode.sibling?.displayed ? 1 : 0;
            if (beans.filterManager?.isAnyFilterPresent() && this.getRowCount() === grandTotalRowCount) {
                return 'noMatchingRows';
            }
        } else if (this.rowCountReady || (gos.get('rowData')?.length ?? 0) == 0) {
            // If ready then show the no rows
            // If not ready only show the noRows overlay during init if rowData is empty
            return 'noRows';
        }

        return null;
    }

    public getNodesInRangeForSelection(firstInRange: RowNode, lastInRange: RowNode): RowNode[] | null {
        const groupsSelectChildren = _getGroupSelectsDescendants(this.gos);

        // Under `groupSelects: 'descendants'` a group's whole subtree is the intended range, so
        // expansion state is irrelevant and both endpoints and members are taken as-is.
        const first = groupsSelectChildren ? firstInRange : _nearestDisplayedRow(firstInRange);
        const last = groupsSelectChildren ? lastInRange : _nearestDisplayedRow(lastInRange);
        if (!first || !last) {
            return null;
        }

        let started = false;
        let finished = false;

        const result: RowNode[] = [];

        const closeRange = (rowNode: RowNode): boolean => {
            finished = true;

            // if the final node was a group node, and we're doing groupSelectsChildren
            // make the exception to select all of it's descendants too
            if (groupsSelectChildren && rowNode.group) {
                addAllLeafs(result, rowNode);
                return true;
            }
            return false;
        };

        this.forEachNodeAfterFilterAndSort((rowNode) => {
            // range has been closed, skip till end
            if (finished) {
                return;
            }

            if (started) {
                if (rowNode === last || rowNode === first) {
                    // check if this is the last node we're going to be adding
                    if (closeRange(rowNode)) {
                        return;
                    }
                }
            }

            if (!started) {
                if (rowNode !== last && rowNode !== first) {
                    // still haven't hit a boundary node, keep searching
                    return;
                }
                started = true;

                // When the first and last node are the same we're already finished
                if (last === first && closeRange(rowNode)) {
                    return;
                }
            }

            // only select leaf nodes if groupsSelectChildren, and only rows that are currently displayed otherwise
            const includeThisNode =
                (!rowNode.group || !groupsSelectChildren) && (groupsSelectChildren || rowNode.rowIndex != null);
            if (includeThisNode) {
                result.push(rowNode);
            }
        });

        return result;
    }

    public getTopLevelNodes(): RowNode[] | null {
        return this.rootNode?.childrenAfterGroup ?? null;
    }

    public getRow(index: number): RowNode {
        return this.rowsToRender[index];
    }

    public getFormulaRow(index: number): RowNode {
        return this.formulaRows[index];
    }

    public isRowPresent(rowNode: RowNode): boolean {
        return this.rowsToRender.includes(rowNode);
    }

    public getRowIndexAtPixel(pixelToMatch: number): number {
        const rowsToRender = this.rowsToRender;
        const rowsToRenderLen = rowsToRender.length;
        if (rowsToRenderLen === 0) {
            return -1;
        }

        // do binary search of tree
        // http://oli.me.uk/2013/06/08/searching-javascript-arrays-with-a-binary-search/
        let bottomPointer = 0;
        let topPointer = rowsToRenderLen - 1;

        // quick check, if the pixel is out of bounds, then return last row
        if (pixelToMatch <= 0) {
            // if pixel is less than or equal zero, it's always the first row
            return 0;
        }
        const lastNode = rowsToRender[topPointer];
        if (lastNode.rowTop! <= pixelToMatch) {
            return topPointer;
        }

        let oldBottomPointer = -1;
        let oldTopPointer = -1;

        while (true) {
            const midPointer = Math.floor((bottomPointer + topPointer) / 2);
            const currentRowNode = rowsToRender[midPointer];

            if (this.isRowInPixel(currentRowNode, pixelToMatch)) {
                return midPointer;
            }

            if (currentRowNode.rowTop! < pixelToMatch) {
                bottomPointer = midPointer + 1;
            } else if (currentRowNode.rowTop! > pixelToMatch) {
                topPointer = midPointer - 1;
            }

            // infinite loops happen when there is space between rows. this can happen
            // when Auto Height is active, cos we re-calculate row tops asynchronously
            // when row heights change, which can temporarily result in gaps between rows.
            const caughtInInfiniteLoop = oldBottomPointer === bottomPointer && oldTopPointer === topPointer;
            if (caughtInInfiniteLoop) {
                return midPointer;
            }

            oldBottomPointer = bottomPointer;
            oldTopPointer = topPointer;
        }
    }

    private isRowInPixel(rowNode: RowNode, pixelToMatch: number): boolean {
        const topPixel = rowNode.rowTop!;
        const bottomPixel = topPixel + rowNode.rowHeight!;
        return topPixel <= pixelToMatch && bottomPixel > pixelToMatch;
    }

    public forEachLeafNode(callback: ForEachNodeCallback): void {
        const allLeafs = this.rootNode?._leafs;
        if (allLeafs) {
            for (let i = 0, len = allLeafs.length; i < len; ++i) {
                callback(allLeafs[i], i);
            }
        }
    }

    public forEachNode(callback: ForEachNodeCallback, includeFooterNodes: boolean = false): void {
        this.depthFirstSearchRowNodes(callback, includeFooterNodes);
    }

    public forEachDisplayedNode(callback: ForEachNodeCallback): void {
        const rowsToRender = this.rowsToRender;
        for (let i = 0, len = rowsToRender.length; i < len; ++i) {
            callback(rowsToRender[i], i);
        }
    }

    public forEachNodeAfterFilter(callback: ForEachNodeCallback, includeFooterNodes: boolean = false): void {
        this.depthFirstSearchRowNodes(callback, includeFooterNodes, (node) => node.childrenAfterAggFilter);
    }

    public forEachNodeAfterFilterAndSort(callback: ForEachNodeCallback, includeFooterNodes: boolean = false): void {
        this.depthFirstSearchRowNodes(callback, includeFooterNodes, (node) => node.childrenAfterSort);
    }

    public forEachPivotNode(callback: ForEachNodeCallback, includeFooterNodes?: boolean, afterSort?: boolean): void {
        const { colModel, rowGroupColsSvc } = this.beans;
        if (!colModel.pivotMode) {
            return;
        }

        // without row grouping the root is the only row: exported while displayed, or for all rows while it holds any
        if (!rowGroupColsSvc?.columns.length) {
            const rootNode = this.rootNode!;
            if (afterSort ? this.rowsToDisplay[0] === rootNode : rootNode.childrenAfterGroup?.length) {
                callback(rootNode, 0);
            }
            return;
        }

        const childrenField = afterSort ? 'childrenAfterSort' : 'childrenAfterGroup';
        // for pivot, we don't go below leafGroup levels
        this.depthFirstSearchRowNodes(callback, includeFooterNodes, (node) =>
            !node.leafGroup ? node[childrenField] : null
        );
    }

    /**
     * Iterate through each node and all of its children
     * @param callback the function to execute for each node
     * @param includeFooterNodes whether to also iterate over footer nodes
     * @param node the node to start iterating over
     * @param getChildren a function to determine the recursion strategy
     * @param startIndex the index to start from
     * @returns the index ended at
     */
    private depthFirstSearchRowNodes(
        callback: ForEachNodeCallback,
        includeFooterNodes: boolean = false,
        getChildren: (node: RowNode) => RowNode[] | null = (node) => node.childrenAfterGroup,
        node: RowNode | null = this.rootNode,
        startIndex: number = 0
    ): number {
        let index = startIndex;
        if (!node) {
            return index;
        }

        const isRootNode = node === this.rootNode;
        if (!isRootNode) {
            callback(node, index++);
        }

        if (node.hasChildren() && !node.footer) {
            const children = isRootNode || this.hierarchical ? getChildren(node) : null;
            if (children) {
                const footerSvc = this.beans.footerSvc;
                index = footerSvc?.addTotalRows(index, node, callback, includeFooterNodes, isRootNode, 'top') ?? index;
                for (const node of children) {
                    index = this.depthFirstSearchRowNodes(callback, includeFooterNodes, getChildren, node, index);
                }
                return (
                    footerSvc?.addTotalRows(index, node, callback, includeFooterNodes, isRootNode, 'bottom') ?? index
                );
            }
        }
        return index;
    }

    // it's possible to recompute the aggregate without doing the other parts + api.refreshClientSideRowModel('aggregate')
    public doAggregate(changedPath: ChangedPath | undefined, groupsChanged?: boolean): void {
        const { rootNode, beans } = this;
        // isRowSelectable sees a group's final totals; without totals, only a regroup asks the path's groups again
        if (rootNode && (beans.aggStage?.execute(changedPath) || groupsChanged)) {
            beans.selectionSvc?.updateGroupsSelectable?.(changedPath);
        }
    }

    private doFilterAggregates(changedPath: ChangedPath | undefined): void {
        this.beans.filterManager?.reportFilterChanged();
        if (this.hierarchical) {
            const filterAggStage = this.beans.filterAggStage;
            if (filterAggStage) {
                filterAggStage.execute(changedPath);
                return;
            }
        }
        // Flat mode or no filterAggStage: no group nodes with aggregated values to filter.
        const rootNode = this.rootNode!;
        rootNode.childrenAfterAggFilter = rootNode.childrenAfterFilter;
        const sibling = rootNode.sibling;
        if (sibling) {
            sibling.childrenAfterAggFilter = rootNode.childrenAfterFilter;
        }
    }

    private doSort(changedPath: ChangedPath | undefined, changedRowNodes: ChangedRowNodes | undefined): void {
        const beans = this.beans;
        const sortSvc = beans.sortSvc;
        sortSvc.reportChangedSorts();
        this.sortedWith = sortSvc.getSortOptions();
        const stage = (this.hierarchical && beans.groupSortStage) || beans.sortStage!;
        stage.execute(changedPath, changedRowNodes);
    }

    /** Groups the rows; returns the path of the groups the later stages follow, undefined for every row. */
    private doGrouping(rootNode: RowNode, params: RefreshModelParams): ChangedPath | undefined {
        const { groupStage, colFilter, changedPathFactory } = this.beans;
        const reset = !!groupStage?.prepare(rootNode); // a grouping reset for another strategy is not animated
        if (reset) {
            params.animate = false;
        }
        let groupsChanged = false;
        let changedPath: ChangedPath | undefined;
        if (!groupStage?.active) {
            this.hierarchical = false;
            const allLeafs = rootNode._leafs!;
            rootNode.childrenAfterGroup = allLeafs;
            rootNode.updateHasChildren();
            const sibling = rootNode.sibling;
            if (sibling) {
                sibling.childrenAfterGroup = allLeafs;
            }
        } else {
            this.hierarchical = true; // before the strategy runs: code it calls reads it
            changedPath = params.changedRowNodes && !params.newData ? changedPathFactory?.newPath(false) : undefined;
            changedPath?.addRow(rootNode);
            const result = groupStage.execute(rootNode, params, changedPath);
            if (result === 'regrouped') {
                // every row grouped anew: no later stage follows only the changed rows, and nothing animates
                params.animate = false;
                params.changedRowNodes = undefined;
                changedPath = undefined;
            }
            groupsChanged = reset || result === 'changed'; // a regroup keeps the filter models
        }
        if (groupsChanged || params.rowDataUpdated) {
            colFilter?.refreshModel();
        }
        if (!this.rowsLoaded && this.rowNodesCountReady) {
            this.rowsLoaded = rootNode._leafs!.length > 0;
            if (!this.rowCountReady) {
                this.rowCountReady = true; // only if row data has been set
                this.eventSvc.dispatchEvent({ type: 'rowCountReady' });
                const beans = this.beans;
                beans.stateSvc?.onRowCountReady();
                beans.setFilterSvc?.onRowCountReady();
            } else if (this.rowsLoaded) {
                this.beans.stateSvc?.onRowsLoaded(); // the state held from an empty rowData
            }
        }
        return changedPath;
    }

    private doFilter(changedPath: ChangedPath | undefined): void {
        const beans = this.beans;
        const filterManager = beans.filterManager;
        filterManager?.reportFilterChanged();
        ((this.hierarchical && beans.groupFilterStage) || beans.filterStage!).execute(changedPath);
        filterManager?.onRowsFiltered();
        const rootNode = this.rootNode!;
        const sibling = rootNode.sibling;
        if (sibling) {
            sibling.childrenAfterFilter = rootNode.childrenAfterFilter;
        }
    }

    public getRowNode(id: string): RowNode | undefined {
        if (typeof id !== 'string') {
            id = String(id);
        }
        const found = this.nodeManager?.getRowNode(id);
        if (found) {
            return found;
        }
        const nonLeaf = this.beans.groupStage?.getNonLeaf(id);
        if (nonLeaf) {
            return nonLeaf;
        }
        return this.getSpecialRowNode(id);
    }

    private getSpecialRowNode(id: string): RowNode | undefined {
        if (id === ROOT_NODE_ID) {
            return this.rootNode ?? undefined;
        }
        if (id === GRAND_TOTAL_ROW_ID) {
            const sibling = this.rootNode?.sibling;
            return sibling?.footer ? sibling : undefined;
        }
        if (id.startsWith(GROUP_TOTAL_ROW_ID_PREFIX)) {
            const groupId = id.slice(GROUP_TOTAL_ROW_ID_PREFIX.length);
            const groupNode = this.getRowNode(groupId);
            return groupNode?.sibling?.footer ? groupNode.sibling : undefined;
        }
        if (id.startsWith(DETAIL_ROW_ID_PREFIX)) {
            const masterId = id.slice(DETAIL_ROW_ID_PREFIX.length);
            const masterNode = this.nodeManager?.getRowNode(masterId);
            if (masterNode?.detailNode?.id === id) {
                return masterNode.detailNode;
            }
        }
    }

    public batchUpdateRowData(
        rowDataTransaction: RowDataTransaction,
        callback?: (res: RowNodeTransaction) => void
    ): void {
        if (!this.asyncTransactionsTimer) {
            this.asyncTransactions = [];
            const waitMilliseconds = this.gos.get('asyncTransactionWaitMillis');
            this.asyncTransactionsTimer = setTimeout(() => this.executeBatchUpdateRowData(), waitMilliseconds);
        }
        this.asyncTransactions!.push({ rowDataTransaction: rowDataTransaction, callback });
    }

    public flushAsyncTransactions(): void {
        const asyncTransactionsTimer = this.asyncTransactionsTimer;
        if (asyncTransactionsTimer) {
            clearTimeout(asyncTransactionsTimer);
            this.executeBatchUpdateRowData();
        }
    }

    private executeBatchUpdateRowData(): void {
        const { nodeManager, beans, eventSvc, asyncTransactions } = this;
        if (!nodeManager) {
            return; // destroyed
        }
        beans.valueCache?.onDataChanged();
        const rowNodeTrans: RowNodeTransaction[] = [];
        const callbackFuncsBound: ((...args: any[]) => any)[] = [];
        const changedRowNodes = new ChangedRowNodes();
        const animate = !this.gos.get('suppressAnimationFrame');
        // an update: its refresh runs once as it ends, the rows it drops not refreshed on their new data first
        beans.syncSvc.beginUpdate();
        try {
            for (const { rowDataTransaction, callback } of asyncTransactions ?? []) {
                this.rowNodesCountReady = true;
                this.refreshingData = true; // indicate row data update in progress, this flag will be reset when refreshModel completes
                const rowNodeTransaction = nodeManager.updateRowData(rowDataTransaction, changedRowNodes, animate);
                rowNodeTrans.push(rowNodeTransaction);
                if (callback) {
                    callbackFuncsBound.push(callback.bind(null, rowNodeTransaction));
                }
            }
            this.commitTransactions(changedRowNodes, animate);
        } finally {
            beans.syncSvc.endUpdate();
        }

        // do callbacks in next VM turn so it's async
        if (callbackFuncsBound.length > 0) {
            setTimeout(() => {
                for (let i = 0, len = callbackFuncsBound.length; i < len; i++) {
                    callbackFuncsBound[i]();
                }
            }, 0);
        }

        if (rowNodeTrans.length > 0) {
            eventSvc.dispatchEvent({ type: 'asyncTransactionsFlushed', results: rowNodeTrans });
        }
        this.asyncTransactionsTimer = undefined;
        this.asyncTransactions = null;
    }

    /**
     * Used to apply transaction changes.
     * Called by gridApi & rowDragFeature
     */
    public updateRowData(rowDataTran: RowDataTransaction): RowNodeTransaction | null {
        const nodeManager = this.nodeManager;
        if (!nodeManager) {
            return null; // destroyed
        }
        this.beans.valueCache?.onDataChanged();

        this.rowNodesCountReady = true;
        const changedRowNodes = new ChangedRowNodes();
        const animate = !this.gos.get('suppressAnimationFrame');
        this.refreshingData = true; // indicate row data update in progress, this flag will be reset when refreshModel completes
        const syncSvc = this.beans.syncSvc;
        // an update: its refresh runs once as it ends, the rows it drops not refreshed on their new data first
        syncSvc.beginUpdate();
        try {
            const rowNodeTransaction = nodeManager.updateRowData(rowDataTran, changedRowNodes, animate);
            this.commitTransactions(changedRowNodes, animate);
            return rowNodeTransaction;
        } finally {
            syncSvc.endUpdate();
        }
    }

    /**
     * Common to:
     * - executeBatchUpdateRowData (batch transactions)
     * - updateRowData (single transaction)
     */
    private commitTransactions(changedRowNodes: ChangedRowNodes, animate: boolean): void {
        this.beans.syncSvc.tellRowsData();
        this.refreshModel({
            step: STAGE_GROUP,
            rowDataUpdated: true,
            keepRenderedRows: true,
            animate,
            changedRowNodes,
        });
    }

    /** 'map' stage */
    private doRowsToDisplay(): void {
        const { rootNode, beans } = this;
        const { formula, flattenStage } = beans;
        let rowsToDisplay: RowNode[];

        if (formula?.active) {
            const unfilteredRows = rootNode?.childrenAfterSort ?? [];
            this.formulaRows = unfilteredRows;
            rowsToDisplay = formulaRowsToDisplay(unfilteredRows);
        } else if (flattenStage) {
            rowsToDisplay = flattenStage.execute();
        } else {
            rowsToDisplay = rootNode?.childrenAfterSort ?? [];
            for (let i = 0, len = rowsToDisplay.length; i < len; ++i) {
                rowsToDisplay[i].setUiLevel(0);
            }
        }

        this.rowsToDisplay = rowsToDisplay;
        if (!formula?.active) {
            this.formulaRows = formula?.isEvaluationActive() ? rowsToDisplay : [];
        }
        if (!this.loadingRows) {
            this.rowsToRender = rowsToDisplay;
        }
    }

    public onRowHeightChanged(): void {
        this.refreshModel({ step: STAGE_MAP, keepRenderedRows: true, keepUndoRedoStack: true });
    }

    public resetRowHeights(): void {
        if (!this.estimateRowHeights()) {
            return;
        }
        this.onRowHeightChanged();
    }

    /** Marks every row's height estimated, for the rows' next positioning to work out again; whether a row is shown. */
    private estimateRowHeights(): boolean {
        const rootNode = this.rootNode;
        if (!rootNode) {
            return false; // destroyed
        }

        const atLeastOne = this.resetRowHeightsForAllRowNodes();
        const loadingRowHeight = _getRowHeightAsNumber(this.beans);
        const loadingRows = this.loadingRows;
        if (loadingRows) {
            for (const loadingRow of loadingRows) {
                loadingRow.setRowHeight(loadingRowHeight);
            }
        }

        rootNode.setRowHeight(rootNode.rowHeight, true);
        const sibling = rootNode.sibling;
        sibling?.setRowHeight(sibling.rowHeight, true);

        // when pivotMode but pivot not active, root node is displayed on its own
        // because it's only ever displayed alone, refreshing the model (onRowHeightChanged) is not required
        return atLeastOne || !!loadingRows;
    }

    private resetRowHeightsForAllRowNodes(): boolean {
        let atLeastOne = false;
        this.forEachNode((rowNode) => {
            rowNode.setRowHeight(rowNode.rowHeight, true);
            // we keep the height each row is at, however we set estimated=true rather than clear the height.
            // this means the grid will not reset the row heights back to defaults, rather it will re-calc
            // the height for each row as the row is displayed. otherwise the scroll will jump when heights are reset.
            const detailNode = rowNode.detailNode;
            detailNode?.setRowHeight(detailNode.rowHeight, true);

            const sibling = rowNode.sibling;
            sibling?.setRowHeight(sibling.rowHeight, true);
            atLeastOne = true;
        });

        return atLeastOne;
    }

    /** The API can add transactions before the columns start the rows, so the nodes hold the initial data. */
    public loadBeforeColumns(): void {
        const rowData = this.gos.get('rowData');
        this.loadAndRefresh({ rowData, allowImmutable: true, step: STAGE_NOTHING, loadingChanged: false }, false);
    }

    public override destroy(): void {
        super.destroy();
        const loadingRows = this.loadingRows;
        if (loadingRows) {
            for (const loadingRow of loadingRows) {
                loadingRow._destroy(null);
            }
        }
        this.loadingRows = null;
        this.nodeManager = this.destroyBean(this.nodeManager);
        this.started = false;
        this.rootNode = null;
        this.rowsToDisplay = [];
        this.rowsToRender = [];
        this.positionedRows.length = 0;
        this.positionedRowsNext.length = 0;
        this.asyncTransactions = null;
        clearTimeout(this.asyncTransactionsTimer);
    }

    private readonly onRowHeightChanged_debounced = _debounce(this, this.onRowHeightChanged.bind(this), 100);
    /**
     * @deprecated v33.1.0 - use `gridApi.onRowHeightChanged()` instead
     */
    public onRowHeightChangedDebounced(): void {
        this.onRowHeightChanged_debounced();
    }
}

/**
 * Displayed rows when formulas are active: every row except the soft-filtered ones.
 * Soft filtering is the exception, so the scan returns `unfilteredRows` itself until one turns up.
 */
const formulaRowsToDisplay = (unfilteredRows: RowNode[]): RowNode[] => {
    for (let i = 0, len = unfilteredRows.length; i < len; ++i) {
        const row = unfilteredRows[i];
        if (row.softFiltered) {
            return collectNotSoftFiltered(unfilteredRows, i, len);
        }
        row.setUiLevel(0);
    }
    return unfilteredRows;
};

/** Everything before `from` is displayed and already levelled; `from` itself is soft-filtered. */
const collectNotSoftFiltered = (unfilteredRows: RowNode[], from: number, len: number): RowNode[] => {
    const displayed = unfilteredRows.slice(0, from);
    for (let i = from + 1; i < len; ++i) {
        const row = unfilteredRows[i];
        if (!row.softFiltered) {
            row.setUiLevel(0);
            displayed.push(row);
        }
    }
    return displayed;
};

const addAllLeafs = (result: RowNode[], node: RowNode): void => {
    const childrenAfterGroup = node.childrenAfterGroup;
    if (childrenAfterGroup) {
        for (let i = 0, len = childrenAfterGroup.length; i < len; ++i) {
            const child = childrenAfterGroup[i];
            if (child.data) {
                result.push(child);
            }
            if (child.group) {
                addAllLeafs(result, child);
            }
        }
    }
};

/** A load of `rowData`, if any, with the refresh asked beside it: from `step` when the load changes no row. */
interface RowDataLoad {
    rowData: any[] | null | undefined;
    allowImmutable: boolean;
    step: ClientSideRowModelStage;
    loadingChanged: boolean;
}

/** A pending record owing nothing, or with `rowDataUpdated` a regroup on the data change. */
const newPending = (rowDataUpdated = false): RefreshModelParams => ({
    step: rowDataUpdated ? STAGE_GROUP : STAGE_NOTHING,
    rowDataUpdated,
    keepRenderedRows: true,
    animate: true,
    // a data change clears the undo stack
    keepUndoRedoStack: !rowDataUpdated,
});

const NO_PENDING: Readonly<RefreshModelParams> = newPending();

const REMAP_REQUEST: Readonly<RefreshModelParams> = {
    step: STAGE_MAP,
    keepRenderedRows: false,
    animate: false,
    keepUndoRedoStack: false,
};

/** How merged requests render: new data if either loads it; rows kept, animated, undo stack kept only if both. */
const mergeRenderFlags = (into: RefreshModelParams, from: Readonly<RefreshModelParams>): void => {
    into.newData = !!into.newData || !!from.newData;
    into.keepRenderedRows = !!into.keepRenderedRows && !!from.keepRenderedRows;
    into.animate = !!into.animate && !!from.animate;
    into.keepUndoRedoStack = !!into.keepUndoRedoStack && !!from.keepUndoRedoStack;
};

/** Merges a request whose stages another run executes anyway: its data change regroups, its render flags join. */
const mergeDataChange = (into: RefreshModelParams, from: Readonly<RefreshModelParams>): void => {
    if (from.rowDataUpdated) {
        into.rowDataUpdated = true;
        into.step = STAGE_GROUP;
    }
    mergeRenderFlags(into, from);
};

/** Merges a request owed at an update's end: the earlier step; changed rows kept only from its first request. */
const mergeOwedRefresh = (
    into: RefreshModelParams,
    from: Readonly<RefreshModelParams>,
    firstRequest: boolean
): void => {
    mergeDataChange(into, from);
    if (from.step < into.step) {
        into.step = from.step;
    }
    into.changedRowNodes = firstRequest ? from.changedRowNodes : undefined;
};
