import { _areEqual, _debounce, _jsonEquals } from 'ag-stack';

import type {
    AdvancedFilterModel,
    AgColumn,
    BeanCollection,
    ColumnEventType,
    ColumnModel,
    ColumnNameService,
    ColumnVO,
    FilterManager,
    FilterModel,
    IColsService,
    IPivotColDefService,
    IPivotResultColsService,
    IServerSideDatasource,
    IServerSideRowModel,
    LoadSuccessParams,
    NamedBean,
    OverlayType,
    RefreshServerSideParams,
    RowBounds,
    RowModelType,
    RowRenderer,
    ServerSideGroupLevelState,
    SortModelItem,
    SortService,
    StoreRefreshAfterParams,
    _RowChanges,
} from 'ag-grid-community';
import {
    BeanStub,
    GRAND_TOTAL_ROW_ID,
    GROUP_TOTAL_ROW_ID_PREFIX,
    ROOT_NODE_ID,
    RowNode,
    _addRowHeightChangedListener,
    _getRowHeightAsNumber,
    _getRowHeightForNode,
    _getSortModel,
    _isGetRowHeightFunction,
    _isRowSelection,
} from 'ag-grid-community';

import type { NodeManager } from './nodeManager';
import type { LazyStore } from './stores/lazy/lazyStore';
import type { StoreFactory } from './stores/storeFactory';

export interface SSRMParams {
    sortModel: SortModelItem[];
    filterModel: FilterModel | AdvancedFilterModel | null;
    lastAccessedSequence: { value: number };
    dynamicRowHeight: boolean;
    rowGroupCols: ColumnVO[];
    valueCols: ColumnVO[];
    pivotCols: ColumnVO[];
    pivotMode: boolean;
    datasource?: IServerSideDatasource;
}

export class ServerSideRowModel extends BeanStub implements NamedBean, IServerSideRowModel {
    beanName = 'rowModel' as const;

    public readonly hierarchical: boolean = true;

    private colModel: ColumnModel;
    private colNames: ColumnNameService;
    private pivotResultCols?: IPivotResultColsService;
    private rowGroupColsSvc?: IColsService;
    private pivotColsSvc?: IColsService;
    private valueColsSvc?: IColsService;
    private filterManager?: FilterManager;
    private sortSvc: SortService;
    private rowRenderer: RowRenderer;
    private nodeManager: NodeManager;
    private storeFactory: StoreFactory;
    private pivotColDefSvc?: IPivotColDefService;

    public wireBeans(beans: BeanCollection) {
        this.colModel = beans.colModel;
        this.colNames = beans.colNames;
        this.pivotResultCols = beans.pivotResultCols;
        this.rowGroupColsSvc = beans.rowGroupColsSvc;
        this.pivotColsSvc = beans.pivotColsSvc;
        this.valueColsSvc = beans.valueColsSvc;
        this.filterManager = beans.filterManager;
        this.sortSvc = beans.sortSvc;
        this.rowRenderer = beans.rowRenderer;
        this.nodeManager = beans.ssrmNodeManager as NodeManager;
        this.storeFactory = beans.ssrmStoreFactory as StoreFactory;
        this.pivotColDefSvc = beans.pivotColDefSvc;
    }

    public rootNode: RowNode;
    public refreshingData = false;
    private datasource: IServerSideDatasource | undefined;

    private storeParams: SSRMParams;
    /** Whether `storeParams.filterModel` is an Advanced Filter model: the flag may have turned since it was read. */
    private advancedFilterModel = false;

    private started = false;
    private rowCountReady = false;

    private lastRowHeight?: number;

    private managingPivotResultColumns = false;

    private pivotResultFields?: string[];

    // we don't implement as lazy row heights is not supported in this row model
    public ensureRowHeightsValid(): boolean {
        return false;
    }

    public start(): void {
        this.started = true;
        this.updateDatasource();
    }

    private destroyDatasource(): void {
        if (!this.datasource) {
            return;
        }

        if (this.datasource.destroy) {
            this.datasource.destroy();
        }

        this.rowRenderer.datasourceChanged();
        this.datasource = undefined;
    }

    public postConstruct(): void {
        const onRowHeightStyleChanged = this.onRowHeightStyleChanged.bind(this);
        _addRowHeightChangedListener(this, onRowHeightStyleChanged);
        this.addManagedPropertyListener('rowHeight', onRowHeightStyleChanged);

        this.addManagedPropertyListeners(
            [
                /**
                 * Following properties omitted as they are likely to come with undesired  side effects.
                 * 'getRowId', 'isRowMaster', 'getRowHeight', 'isServerSideGroup', 'getServerSideGroupKey',
                 * */
                'masterDetail',
                'treeData',
                'removePivotHeaderRowWhenSingleValueColumn',
                'cacheBlockSize',
            ],
            this.resetRootStore.bind(this)
        );
        this.addManagedPropertyListeners(
            ['groupAllowUnbalanced', 'groupTotalRow', 'grandTotalRow', 'alwaysShowGrandTotalRow'],
            () => this.onStoreUpdated()
        );
        this.verifyProps();

        this.addManagedPropertyListener('serverSideDatasource', () => this.updateDatasource());
    }

    private updateDatasource(): void {
        const datasource = this.gos.get('serverSideDatasource');

        if (datasource) {
            this.setDatasource(datasource);
        }
    }

    private verifyProps(): void {
        if (_isRowSelection(this.gos) && !this.gos.exists('getRowId')) {
            this.warn(188, { feature: 'Server Side Row Model selection' });
        }
    }

    public setDatasource(datasource: IServerSideDatasource): void {
        // sometimes React, due to async, can call gridApi.setDatasource() before we have started.
        // this happens when React app does this:
        //      useEffect(() => setDatasource(ds), []);
        // thus if we set the datasource before the grid UI has finished initialising, we do not set it,
        // and the ssrm.start() method will set the datasoure when the grid is ready.
        if (!this.started) {
            return;
        }

        this.destroyDatasource();
        this.datasource = datasource;
        this.resetRootStore();
    }

    public applyRowData(rowDataParams: LoadSuccessParams, startRow: number, route: string[]) {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return;
        }

        const storeToExecuteOn = rootStore.getChildStore(route);

        if (!storeToExecuteOn) {
            return;
        }

        storeToExecuteOn.applyRowData(rowDataParams, startRow, rowDataParams.rowData.length);
    }

    public isLastRowIndexKnown(): boolean {
        const cache = this.getRootStore();
        if (!cache) {
            return false;
        }
        return cache.isLastRowIndexKnown();
    }

    public refreshAfterChange(change: _RowChanges): void {
        // before the stores ask the datasource for them
        this.filterManager?.reportFilterChanged();
        this.sortSvc.reportChangedSorts();
        if (change.rowGroups || change.values || change.pivotMode) {
            this.resetRootStore();
            return;
        }
        let reset = false;
        // a pivot change raised with new columns (a columnDefs pivotSort) is re-derived before they are compared
        if (change.pivot || change.pivotResultNames) {
            reset = this.onPivotChanged(change.pivotSource);
        }
        if (change.columnsLoaded && !reset) {
            reset = this.onColumnEverything(change.sort);
        }
        if (reset) {
            // a new store reads the sort and filter models as it starts
            return;
        }
        // one display-index walk and one modelUpdated per update, whatever mix of filter and sort it carries
        let refreshed = false;
        if (change.filter) {
            refreshed = this.refreshAfterFilter();
        }
        if (change.sort) {
            refreshed = this.refreshAfterSort() || refreshed;
        }
        if (change.sortComparators && this.gos.get('serverSideEnableClientSideSort')) {
            refreshed = this.getRootStore()?.clientSideResort() || refreshed;
        }
        if (refreshed) {
            this.onStoreUpdated();
        }
    }

    public onAdvancedFilterEnabledChanged(): void {
        if (!this.refreshAfterFilter()) {
            return;
        }
        this.onStoreUpdated();
    }

    /** Whether it reset the store. A sort changed by the same update reaches the store through `refreshAfterSort`. */
    private onColumnEverything(sortChanged: boolean): boolean {
        // if first time, always reset
        if (!this.storeParams) {
            this.resetRootStore();
            return true;
        }

        // check if anything pertaining to fetching data has changed, and if it has, reset, but if
        // it has not, don't reset
        const rowGroupColumnVos = this.columnsToValueObjects(this.rowGroupColsSvc?.columns);
        const valueColumnVos = this.columnsToValueObjects(this.valueColsSvc?.columns);
        const pivotColumnVos = this.columnsToValueObjects(this.pivotColsSvc?.columns);

        // compares two sets of columns, ensuring no columns have been added or removed (unless specified via allowRemovedColumns)
        // if the columns are found, also ensures the field and aggFunc properties have not been changed.
        const areColsSame = (params: { oldCols: ColumnVO[]; newCols: ColumnVO[]; allowRemovedColumns?: boolean }) => {
            const oldColsMap: { [key: string]: ColumnVO } = {};
            for (const col of params.oldCols) {
                oldColsMap[col.id] = col;
            }

            const allColsUnchanged = params.newCols.every((col) => {
                const equivalentCol = oldColsMap[col.id];
                if (equivalentCol) {
                    delete oldColsMap[col.id];
                }
                return equivalentCol && equivalentCol.field === col.field && equivalentCol.aggFunc === col.aggFunc;
            });

            const missingCols = !params.allowRemovedColumns && !!Object.values(oldColsMap).length;
            return allColsUnchanged && !missingCols;
        };

        const sortModelDifferent =
            !sortChanged && !_jsonEquals(this.storeParams.sortModel, _getSortModel(this.sortSvc));
        const rowGroupDifferent = !areColsSame({
            oldCols: this.storeParams.rowGroupCols,
            newCols: rowGroupColumnVos,
        });
        const pivotDifferent = !areColsSame({
            oldCols: this.storeParams.pivotCols,
            newCols: pivotColumnVos,
        });
        const valuesDifferent =
            !!rowGroupColumnVos?.length &&
            !areColsSame({
                oldCols: this.storeParams.valueCols,
                newCols: valueColumnVos,
                allowRemovedColumns: true,
            });

        const resetRequired = sortModelDifferent || rowGroupDifferent || pivotDifferent || valuesDifferent;

        if (resetRequired) {
            this.resetRootStore();
        } else {
            // cols may have changed even if we didn't do a reset. storeParams ref will be provided when getRows
            // is called, so it's important to keep it up to date.
            this.storeParams.rowGroupCols = rowGroupColumnVos;
            this.storeParams.pivotCols = pivotColumnVos;
            this.storeParams.valueCols = valueColumnVos;
        }
        return resetRequired;
    }

    /** A `pivotSort` toggle re-derives the pivot result columns from the fields loaded; whether it reset the store. */
    private onPivotChanged(source: ColumnEventType): boolean {
        if (!this.arePivotColsUnchanged()) {
            this.resetRootStore();
            return true;
        }
        const pivotResultCols = this.pivotResultCols;
        // Application-supplied columns win: `setPivotResultColumns` hands the order to the application, even if
        // this row model generated columns from `pivotResultFields` earlier. Re-order the applied ones in place.
        if (pivotResultCols?.suppliedColDefs) {
            pivotResultCols.resortPivotResultCols(source);
            return false;
        }
        const pivotResultFields = this.pivotResultFields;
        if (this.managingPivotResultColumns && pivotResultFields) {
            this.generateSecondaryColumns(pivotResultFields);
        }
        return false;
    }

    /** True when the active pivot columns, in order, match the ones the current store was built with. */
    private arePivotColsUnchanged(): boolean {
        const oldCols = this.storeParams?.pivotCols;
        if (!oldCols) {
            return false;
        }
        const newCols = this.columnsToValueObjects(this.pivotColsSvc?.columns);
        return _areEqual(
            oldCols,
            newCols,
            (oldCol, newCol) =>
                oldCol.id === newCol.id && oldCol.field === newCol.field && oldCol.aggFunc === newCol.aggFunc
        );
    }

    private destroyRootStore(): void {
        if (!this.rootNode?.childStore) {
            return;
        }
        this.rootNode.childStore = this.destroyBean(this.rootNode.childStore)!;
        this.nodeManager.clear();
    }

    /** Whether it refreshed the store, leaving its display indexes to the caller. */
    private refreshAfterSort(): boolean {
        const storeParams = this.storeParams;
        if (!storeParams) {
            return false; // no datasource set
        }
        const newSortModel = _getSortModel(this.sortSvc);
        const changedColumns = findChangedColumnsInSort(newSortModel, storeParams.sortModel);
        storeParams.sortModel = newSortModel;

        const rootStore = this.getRootStore();
        if (!rootStore) {
            return false;
        }

        rootStore.refreshAfterSort(this.storeRefreshParams(changedColumns));
        return true;
    }

    private storeRefreshParams(changedColumns: string[]): StoreRefreshAfterParams {
        return {
            valueColChanged: isAnyColIdIn(this.valueColsSvc?.columns, changedColumns),
            secondaryColChanged: isAnyColIdIn(this.pivotResultCols?.pivotCols, changedColumns),
            changedColumns,
        };
    }

    public generateSecondaryColumns(pivotFields: string[]) {
        if (!this.pivotColDefSvc) {
            this.gos.assertModuleRegistered('SharedPivot', 2);
            return;
        }

        this.pivotResultFields = pivotFields;
        const pivotResultCols = this.pivotResultCols;
        // `setPivotResultColumns` hands the pivot result columns to the application until it clears them again, so
        // an ordinary refresh, filter, sort or block response must not put server-derived columns back in their place.
        if (pivotResultCols?.suppliedColDefs) {
            return;
        }
        const pivotColumnGroupDefs = this.pivotColDefSvc.createColDefsFromFields(pivotFields);
        this.managingPivotResultColumns = true;
        pivotResultCols?.setPivotResultCols(pivotColumnGroupDefs, 'rowModelUpdated');
    }

    private onRowHeightStyleChanged(): void {
        if (!this.rootNode) {
            return;
        }
        // `resetRowHeights` walks every node, so skip a change that leaves the configured uniform height alone.
        const rowHeight = _getRowHeightAsNumber(this.beans);
        if (rowHeight === this.lastRowHeight) {
            return;
        }
        this.lastRowHeight = rowHeight;
        this.resetRowHeights();
    }

    public resetRowHeights(): void {
        if (!this.rootNode) {
            return;
        }

        const atLeastOne = this.resetRowHeightsForAllRowNodes();

        // The dummy root is never displayed, but its sibling is the grand total row.
        const grandTotal = this.rootNode.sibling;
        if (grandTotal) {
            this.resetRowHeight(grandTotal);
        }

        if (atLeastOne) {
            this.onRowHeightChanged();
        }
    }

    private resetRowHeightsForAllRowNodes(): boolean {
        let atLeastOne = false;
        // A loading row has no data to answer `getRowHeight` for, so it takes the uniform height, as when it was made.
        const loadingRowHeight = _getRowHeightAsNumber(this.beans);
        this.forEachNode((rowNode) => {
            atLeastOne = true;
            if (rowNode.stub) {
                rowNode.setRowHeight(loadingRowHeight);
                return;
            }
            this.resetRowHeight(rowNode);
            const detailNode = rowNode.detailNode;
            if (detailNode) {
                this.resetRowHeight(detailNode);
            }

            const sibling = rowNode.sibling;
            if (sibling) {
                this.resetRowHeight(sibling);
            }
        });

        return atLeastOne;
    }

    private resetRowHeight(rowNode: RowNode): void {
        const rowHeight = _getRowHeightForNode(this.beans, rowNode);
        rowNode.setRowHeight(rowHeight.height, rowHeight.estimated);
    }

    /** Called by the root store as it is constructed: dispatches `rowCountReady` once per grid. */
    public onRootStoreCreated(): void {
        if (!this.rowCountReady) {
            this.rowCountReady = true;
            this.eventSvc.dispatchEvent({ type: 'rowCountReady' });
            this.beans.stateSvc?.onRowCountReady();
        }
    }

    public resetRootStore(): void {
        this.destroyRootStore();

        this.rootNode = new RowNode(this.beans);
        this.rootNode.id = ROOT_NODE_ID;
        this.rootNode.group = true;
        this.rootNode.level = -1;
        this.beans.selectionSvc?.syncInRowNode(this.rootNode);
        this.lastRowHeight = _getRowHeightAsNumber(this.beans);

        if (this.datasource) {
            this.storeParams = this.createStoreParams();
            this.rootNode.childStore = this.createBean(this.storeFactory.createStore(this.storeParams, this.rootNode));
            this.updateRowIndexesAndBounds();
        }

        if (this.managingPivotResultColumns) {
            // if managing pivot columns, also reset secondary columns.
            this.pivotResultCols?.setPivotResultCols(null, 'api');
            this.managingPivotResultColumns = false;
            this.pivotResultFields = undefined;
        }

        // this gets the row to render rows (or remove the previously rendered rows, as it's blank to start).
        // important to NOT pass in an event with keepRenderedRows or animate, as we want the renderer
        // to treat the rows as new rows, as it's all new data
        this.dispatchModelUpdated(true);
    }

    public columnsToValueObjects(columns: AgColumn[] = []): ColumnVO[] {
        return columns.map(
            (col) =>
                ({
                    id: col.getId(),
                    aggFunc: col.aggFunc,
                    displayName: this.colNames.getDisplayNameForColumn(col, 'model'),
                    field: col.field,
                }) as ColumnVO
        );
    }

    private createStoreParams(): SSRMParams {
        const rowGroupColumnVos = this.columnsToValueObjects(this.rowGroupColsSvc?.columns);
        const valueColumnVos = this.columnsToValueObjects(this.valueColsSvc?.columns);
        const pivotColumnVos = this.columnsToValueObjects(this.pivotColsSvc?.columns);

        const dynamicRowHeight = _isGetRowHeightFunction(this.gos);
        const filterManager = this.filterManager;
        const advancedFilter = !!filterManager?.isAdvFilterEnabled();
        this.advancedFilterModel = advancedFilter;

        const params: SSRMParams = {
            // the columns the user has grouped and aggregated by
            valueCols: valueColumnVos,
            rowGroupCols: rowGroupColumnVos,
            pivotCols: pivotColumnVos,
            pivotMode: this.colModel.pivotMode,

            // sort and filter model
            filterModel: advancedFilter ? filterManager!.getAdvFilterModel() : (filterManager?.getFilterModel() ?? {}),
            sortModel: _getSortModel(this.sortSvc),

            datasource: this.datasource,
            lastAccessedSequence: { value: 0 },
            // blockSize: blockSize == null ? 100 : blockSize,
            dynamicRowHeight: dynamicRowHeight,
        };

        return params;
    }

    public getParams(): SSRMParams {
        return this.storeParams;
    }

    private dispatchModelUpdated(reset = false): void {
        this.beans.syncSvc.onRowsRefreshed({
            type: 'modelUpdated',
            animate: !reset,
            keepRenderedRows: !reset,
            newPage: false,
            newData: false,
        });
    }

    /** Called by its stores, transactions and expansion once their rows changed. */
    public onStoreUpdated(): void {
        this.updateRowIndexesAndBounds();
        this.dispatchModelUpdated();
    }

    public onRowHeightChanged(): void {
        this.updateRowIndexesAndBounds();
        this.dispatchModelUpdated();
    }

    public updateRowIndexesAndBounds(): void {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return;
        }
        rootStore.setDisplayIndexes({ value: 0 }, { value: 0 }, 0);
    }

    public retryLoads(): void {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return;
        }
        rootStore.retryLoads();
        this.onStoreUpdated();
    }

    public getRow(index: number): RowNode | undefined {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return undefined;
        }
        return rootStore.getRowUsingDisplayIndex(index) as RowNode;
    }

    /** Whether it refreshed the store, leaving its display indexes to the caller. */
    private refreshAfterFilter(): boolean {
        const storeParams = this.storeParams;
        if (!storeParams) {
            return false; // no datasource set
        }

        const oldModel = storeParams.filterModel;
        const oldAdvanced = this.advancedFilterModel;
        const filterManager = this.filterManager!;
        const advanced = filterManager.isAdvFilterEnabled();
        const newModel = advanced ? filterManager.getAdvFilterModel() : filterManager.getFilterModel();
        let changedColumns: string[];
        if (advanced || oldAdvanced) {
            // each model read as the kind it was taken as: a toggle's filter change arrives before its event
            const columns = new Set<string>();
            addFilterModelColumns(columns, oldModel, oldAdvanced);
            addFilterModelColumns(columns, newModel, advanced);
            changedColumns = Array.from(columns);
        } else {
            changedColumns = findChangedFilterColumns(oldModel as FilterModel, newModel as FilterModel);
        }
        storeParams.filterModel = newModel;
        this.advancedFilterModel = advanced;

        const rootStore = this.getRootStore();
        if (!rootStore) {
            return false;
        }

        rootStore.refreshAfterFilter(this.storeRefreshParams(changedColumns));
        return true;
    }

    public getRootStore(): LazyStore | undefined {
        return this.rootNode?.childStore as LazyStore | undefined;
    }

    public getRowCount(): number {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return 0;
        }

        return rootStore.getDisplayIndexEnd()!;
    }

    public getTopLevelRowCount(): number {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return 1;
        }
        return rootStore.getRowCount();
    }

    public getTopLevelRowDisplayedIndex(topLevelIndex: number): number {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return topLevelIndex;
        }
        return rootStore.getTopLevelRowDisplayedIndex(topLevelIndex);
    }

    public getRowBounds(index: number): RowBounds {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            const rowHeight = _getRowHeightAsNumber(this.beans);
            return {
                rowTop: 0,
                rowHeight: rowHeight,
            };
        }
        return rootStore.getRowBounds(index)!;
    }

    public getBlockStates() {
        const root = this.getRootStore();
        if (!root) {
            return undefined;
        }

        const states: any = {};
        root.forEachStoreDeep((store) => {
            const blockStates = store.getBlockStates();
            for (const block of Object.keys(blockStates)) {
                states[block] = blockStates[block];
            }
        });
        return states;
    }

    public getRowIndexAtPixel(pixel: number): number {
        const rootStore = this.getRootStore();
        if (pixel <= 0 || !rootStore) {
            return 0;
        }

        return rootStore.getRowIndexAtPixel(pixel)!;
    }

    public isEmpty(): boolean {
        return false;
    }

    public getOverlayType(): OverlayType | null {
        // server side does not use the loading overlay as it has its own mechanism
        const rootStore = this.getRootStore();
        // the display indexes count an inline grand total row, which is not a data row
        const grandTotalRowCount = this.rootNode?.sibling?.displayed ? 1 : 0;
        if (rootStore?.getDisplayIndexEnd() === grandTotalRowCount) {
            return this.filterManager?.isAnyFilterPresent() ? 'noMatchingRows' : 'noRows';
        }
        return null;
    }

    public isRowsToRender(): boolean {
        return this.getRootStore() != null && this.getRowCount() > 0;
    }

    public getType(): RowModelType {
        return 'serverSide';
    }

    public forEachNode(callback: (rowNode: RowNode, index: number) => void): void {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return;
        }
        rootStore.forEachNodeDeep(callback);
    }

    public forEachDisplayedNode(callback: (rowNode: RowNode<any>, index: number) => void): void {
        const wrappedCallback = (node: RowNode, index: number) => {
            if (node.stub || !node.displayed) {
                return;
            }
            callback(node, index);
        };
        this.forEachNodeAfterFilterAndSort(wrappedCallback, true);
    }

    public forEachNodeAfterFilterAndSort(
        callback: (node: RowNode, index: number) => void,
        includeFooterNodes = false
    ): void {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return;
        }
        rootStore.forEachNodeDeepAfterFilterAndSort(callback, undefined, includeFooterNodes);
    }

    /** @returns false if store hasn't started */
    public executeOnStore(route: string[], callback: (cache: LazyStore) => void): boolean {
        if (!this.started) {
            return false;
        }
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return true;
        }

        const storeToExecuteOn = rootStore.getChildStore(route);

        if (storeToExecuteOn) {
            callback(storeToExecuteOn);
        }
        return true;
    }

    public refreshStore(params: RefreshServerSideParams = {}): void {
        const route = params.route ?? [];
        this.executeOnStore(route, (store) => store.refreshStore(params.purge === true));
    }

    public getStoreState(): ServerSideGroupLevelState[] {
        const res: ServerSideGroupLevelState[] = [];
        const rootStore = this.getRootStore();
        if (rootStore) {
            rootStore.addStoreStates(res);
        }
        return res;
    }

    public getNodesInRangeForSelection(firstInRange: RowNode, lastInRange: RowNode): RowNode[] | null {
        const startIndex = firstInRange.rowIndex;
        const endIndex = lastInRange.rowIndex;

        if (startIndex === null && endIndex === null) {
            return [];
        }

        if (endIndex === null) {
            return firstInRange ? [firstInRange] : [];
        }

        if (startIndex === null) {
            return [lastInRange];
        }

        const nodeRange: RowNode[] = [];
        const [firstIndex, lastIndex] = [startIndex, endIndex].sort((a, b) => a - b);
        this.forEachNode((node) => {
            const thisRowIndex = node.rowIndex;
            if (thisRowIndex == null || node.stub) {
                return;
            }

            if (thisRowIndex >= firstIndex && thisRowIndex <= lastIndex) {
                nodeRange.push(node);
            }
        });

        // don't allow range selection if we don't have the full range of rows
        if (nodeRange.length !== lastIndex - firstIndex + 1) {
            return null;
        }

        return nodeRange;
    }

    public getRowNode(id: string): RowNode | undefined {
        if (typeof id !== 'string') {
            id = String(id);
        }
        if (id === GRAND_TOTAL_ROW_ID) {
            return this.getRootStore()?.getGrandTotalNode();
        }
        let result: RowNode | undefined;
        this.forEachNode((rowNode) => {
            if (rowNode.id === id) {
                result = rowNode;
            }
            if (rowNode.detailNode?.id === id) {
                result = rowNode.detailNode;
            }
        });
        // the root is not in its stores, so it is looked up last, letting a data row with this id win, as client-side
        if (!result && id === ROOT_NODE_ID) {
            return this.rootNode;
        }
        if (!result && id.startsWith(GROUP_TOTAL_ROW_ID_PREFIX)) {
            const groupId = id.slice(GROUP_TOTAL_ROW_ID_PREFIX.length);
            const groupNode = this.getRowNode(groupId);
            result = groupNode?.sibling?.footer ? groupNode.sibling : undefined;
        }
        return result;
    }

    public isRowPresent(rowNode: RowNode): boolean {
        const foundRowNode = this.getRowNode(rowNode.id!);
        return !!foundRowNode;
    }

    public setRowCount(rowCount: number, lastRowIndexKnown?: boolean): void {
        const rootStore = this.getRootStore();
        if (!rootStore) {
            return;
        }
        rootStore.setRowCount(rowCount, lastRowIndexKnown);
    }

    public override destroy(): void {
        this.destroyDatasource();
        this.destroyRootStore();
        super.destroy();
    }

    private readonly onRowHeightChanged_debounced = _debounce(this, this.onRowHeightChanged.bind(this), 100);
    /**
     * @deprecated v33.1.0 - use `gridApi.onRowHeightChanged()` instead
     */
    public onRowHeightChangedDebounced(): void {
        this.onRowHeightChanged_debounced();
    }
}

function findChangedFilterColumns(oldModel: FilterModel, newModel: FilterModel): string[] {
    const colIds = new Set(Object.keys(oldModel).concat(Object.keys(newModel)));
    return Array.from(colIds).filter((colId) => !_jsonEquals(oldModel[colId], newModel[colId]));
}

/** Adds the columns a filter model filters: an advanced one's conditions, else a column filter model's keys. */
function addFilterModelColumns(
    columns: Set<string>,
    model: FilterModel | AdvancedFilterModel | null,
    advanced: boolean
): void {
    if (!model) {
        return;
    }
    if (!advanced) {
        for (const colId of Object.keys(model)) {
            columns.add(colId);
        }
        return;
    }
    const advancedModel = model as AdvancedFilterModel;
    if (advancedModel.filterType === 'join') {
        for (const condition of advancedModel.conditions) {
            addFilterModelColumns(columns, condition, true);
        }
    } else {
        columns.add(advancedModel.colId);
    }
}

function isAnyColIdIn(cols: AgColumn[] | null | undefined, colIds: string[]): boolean {
    if (!cols) {
        return false;
    }
    const len = cols.length;
    let i = 0;
    while (i < len && !colIds.includes(cols[i].colId)) {
        ++i;
    }
    return i < len;
}

/** The columns of either model whose sort, sort type or place in the sort differs, once per model listing it. */
function findChangedColumnsInSort(newSortModel: SortModelItem[], oldSortModel: SortModelItem[]): string[] {
    const allColsInBothSorts = newSortModel.map((sm) => sm.colId).concat(oldSortModel.map((sm) => sm.colId));
    return allColsInBothSorts.filter((colId) => {
        const oldIndex = oldSortModel.findIndex((sm) => sm.colId === colId);
        const newIndex = newSortModel.findIndex((sm) => sm.colId === colId);
        if (oldIndex !== newIndex) {
            return true;
        }
        if (oldIndex === -1) {
            return false;
        }
        const oldItem = oldSortModel[oldIndex];
        const newItem = newSortModel[newIndex];
        return oldItem.sort !== newItem.sort || oldItem.type !== newItem.type;
    });
}
