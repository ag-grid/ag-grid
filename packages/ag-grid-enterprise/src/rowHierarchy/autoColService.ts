import type {
    ColDef,
    ColumnEventType,
    ColumnHeaderNameChangedEvent,
    ColumnState,
    IAutoColService,
    IRowNode,
    ITooltipParams,
    NamedBean,
    PropertyValueChangedEvent,
    RowNode,
    SortDef,
    TooltipCallbackParams,
    TooltipComponentSelectorResult,
} from 'ag-grid-community';
import {
    AgColumn,
    BeanStub,
    GROUP_AUTO_COLUMN_ID,
    _addColumnDefaultAndTypes,
    _applyColumnState,
    _convertColumnEventSourceType,
    _getColumnStateFromColDef,
    _getLegacyTooltipFieldValue,
    _isCellTooltipConfigured,
    _isClientSideRowModel,
    _isColumnsSortingCoupledToGroup,
    _isGroupHideColumnsUntilExpanded,
    _isGroupMultiAutoColumn,
    _isGroupUseEntireRow,
    _mergeDeep,
    _mergedEqual,
    _resolveGroupTooltipValue,
    _resolveSortComparator,
} from 'ag-grid-community';

import { isGroupFilterDef } from './rowHierarchyUtils';

const hasTooltipComponent = (colDef: ColDef | undefined): colDef is ColDef =>
    !!colDef && (colDef.tooltipComponent != null || colDef.tooltipComponentSelector != null);

const getGroupedColDef = (node: IRowNode | undefined): ColDef | undefined =>
    node?.group ? (node.rowGroupColumn as AgColumn | null)?.colDef : undefined;

export class AutoColService extends BeanStub implements NamedBean, IAutoColService {
    beanName = 'autoColSvc' as const;

    /** Generated auto-group columns; empty when no auto-cols are active. Wrappers around these
     *  leaves are built/destroyed by `colGroupSvc.serviceWrapperCache`. */
    public columns: AgColumn[] = [];

    private singleColumnTooltipDef?: ColDef;
    private singleColumnLeafTooltipDef?: ColDef;

    /** Flips true on the first `modelUpdated` — used to detect the CSRM-no-rowData edge case
     *  where the modelUpdated hook (and therefore the visibility update) never fires. */
    private modelEverUpdated = false;

    public postConstruct(): void {
        this.addManagedPropertyListener('autoGroupColumnDef', this.updateColumns.bind(this));
        this.addManagedEventListeners({ columnHeaderNameChanged: this.onHeaderNameChanged.bind(this) });

        this.setupGroupHideColumnsUntilExpanded();
    }

    /** A multi auto col copies its row-group column's name into its colDef, so re-derive it on a rename. */
    private onHeaderNameChanged({ column, source }: ColumnHeaderNameChangedEvent): void {
        if (!column) {
            return;
        }
        const cols = this.columns;
        for (let i = 0, len = cols.length; i < len; ++i) {
            const col = cols[i];
            if (col.colDef.showRowGroup === column.getColId()) {
                // setColDef alone, as refreshCols does: re-applying colDef state would reset width and sort.
                col.setColDef(this.createAutoColDef(col.colId, column as AgColumn, i), null, source);
            }
        }
    }

    private setupGroupHideColumnsUntilExpanded() {
        const updateGroupColumnVisibility = () => {
            this.modelEverUpdated = true;
            this.updateGroupColumnVisibility(true);
        };
        this.addManagedEventListeners({
            // modelUpdated is fired when rowGroup events are fired so we do not duplicate work by also listening to "rowGroupOpened" and "expandOrCollapseAll"
            modelUpdated: updateGroupColumnVisibility,
        });
        // Ensure the properties are reactive.
        this.addManagedPropertyListeners(
            ['groupHideColumnsUntilExpanded', 'groupDisplayType', 'groupHideOpenParents'],
            updateGroupColumnVisibility
        );
    }

    /** Generates or destroys auto-group columns based on grouping state. ColumnGroupService owns
     *  the balanced-tree wrappers and catches depth-only changes. */
    public refreshCols(source: ColumnEventType): AgColumn[] | null {
        const beans = this.beans;
        const { colModel, gos, rowGroupColsSvc } = beans;
        const isPivotMode = colModel.pivotMode;
        const groupFullWidthRow = _isGroupUseEntireRow(gos, isPivotMode);
        // Suppress auto-col separately for group vs pivot: in CSRM the user provides their own group
        // column for the normal view, but pivot columns are grid-generated (no chance to provide one),
        // so grouping must be suppressible independently. With Viewport/SSRM the user may also want
        // full control of the group column.
        const suppressAutoColumn = isPivotMode ? gos.get('pivotSuppressAutoColumn') : this.isSuppressAutoCol();

        const treeData = gos.get('treeData');
        const rowGroupCols = rowGroupColsSvc?.columns;
        const groupingActive = (rowGroupCols && rowGroupCols.length > 0) || treeData;
        const noAutoCols = !groupingActive || suppressAutoColumn || groupFullWidthRow;
        const currentCols = this.columns;

        if (noAutoCols) {
            if (currentCols.length > 0) {
                this.destroyColumns();
            }
            return null;
        }

        const multiRequested = _isGroupMultiAutoColumn(gos);
        const doingMultiAutoColumn = !treeData && multiRequested;
        if (treeData && multiRequested) {
            this.warn(182); // multipleColumns isn't supported with tree data — a single auto col is used
        }

        // Cheap "same as before?" check — bench-critical: refreshCols runs on every pivot / grouping
        // transaction. Matches colIds element-by-element (no intermediate array); reuse the instances in place.
        if (autoColsInOrder(currentCols, rowGroupCols, doingMultiAutoColumn)) {
            // Existing col instances stay; refresh their colDefs so options changes propagate.
            for (let i = 0, len = currentCols.length; i < len; ++i) {
                const col = currentCols[i];
                const rowGroupCol = doingMultiAutoColumn ? rowGroupCols![i] : undefined;
                col.setColDef(this.createAutoColDef(col.colId, rowGroupCol, i), null, source);
            }
            return currentCols;
        }

        // Set and/or order changed: reconcile — reuse surviving instances (so they keep their state and
        // slide), creating only genuinely new cols and destroying only removed ones.
        const newCols = this.reconcileAutoCols(currentCols, doingMultiAutoColumn ? rowGroupCols! : undefined, source);
        this.columns = newCols;
        if (!this.modelEverUpdated && _isClientSideRowModel(this.gos)) {
            // Mid-refreshCols: set visibility flags only; the enclosing refresh does the display refresh.
            this.updateGroupColumnVisibility(false);
        }
        return newCols;
    }

    public updateColumns(event: PropertyValueChangedEvent<'autoGroupColumnDef'>) {
        const cols = this.columns;
        const len = cols.length;
        const beans = this.beans;
        const { colModel, gos, rowModel } = beans;
        // nested in a column defs rebuild, whose own end refreshes the rows and expires the caches
        const nested = colModel.colUpdateDepth > 0;
        // the client-side row model refreshes here, the others on their own
        const csrm = !nested && _isClientSideRowModel(gos, rowModel) ? rowModel : undefined;
        const treeData = gos.get('treeData');
        const hadComparator = !!event.previousValue?.comparator;
        let rowsStep: 'filter' | 'sort' | undefined;
        if (len === 0) {
            // with no auto column and no tree data, the comparator decides whether row groups sort by their column
            if (!treeData && hadComparator !== !!event.currentValue?.comparator) {
                beans.sortSvc.invalidate();
                rowsStep = beans.rowGroupColsSvc?.columns.length ? 'sort' : undefined;
            }
        } else {
            const source = _convertColumnEventSourceType(event.source);
            const state = new Array<ColumnState>(len);
            const sortDefs = new Array<SortDef | null>(len);
            const sortIndexes = new Array<number | null | undefined>(len);
            let quickTextChanged = false;
            // a comparator added or removed flips the coupling, and the rows follow either side's
            const coupled = !treeData && !(hadComparator && event.currentValue?.comparator);
            colModel.beginColUpdate();
            try {
                for (let i = 0; i < len; ++i) {
                    const col = cols[i];
                    const oldColDef = col.colDef;
                    const sortDef = col.getSortDef();
                    sortDefs[i] = sortDef;
                    sortIndexes[i] = col.sortIndex;
                    state[i] = this.updateOneAutoCol(col, i, source);
                    const colDef = col.colDef;
                    const valueChanged =
                        colDef.field !== oldColDef.field || colDef.valueGetter !== oldColDef.valueGetter;
                    if (valueChanged && !nested) {
                        beans.valueCache?.expire();
                    }
                    const filterValueChanged = valueChanged || colDef.filterValueGetter !== oldColDef.filterValueGetter;
                    const colQuickTextChanged =
                        filterValueChanged || colDef.getQuickFilterText !== oldColDef.getQuickFilterText;
                    quickTextChanged ||= colQuickTextChanged;
                    if (!csrm || rowsStep === 'filter') {
                        continue;
                    }
                    // a filter step re-sorts too, so it wins over a sort step
                    if (
                        (colQuickTextChanged && beans.quickFilter?.isFilterPresent()) ||
                        (col.isFilterActive() &&
                            (filterValueChanged || !_mergedEqual(colDef.filterParams, oldColDef.filterParams)))
                    ) {
                        rowsStep = 'filter';
                    } else if (
                        !rowsStep &&
                        (((valueChanged || !_mergedEqual(colDef.comparator, oldColDef.comparator)) &&
                            (sortDef?.direction ||
                                (coupled &&
                                    beans.showRowGroupCols
                                        ?.getSourceColumnsForGroupColumn(col)
                                        ?.some((src) => src.getSortDef()?.direction)))) ||
                            // its strings sort differently, unless the comparator for its sort type orders them
                            (sortDef &&
                                colModel.accentedSortChangedCols.includes(col) &&
                                !_resolveSortComparator(colDef.comparator, sortDef.type)))
                    ) {
                        rowsStep = 'sort';
                    }
                }
                // the filter step below sorts too, so the row model holds a sortChanged refresh for it
                colModel.changeEventsDispatching = rowsStep === 'filter';
                // one state pass lays the auto cols out once, and tells them together
                _applyColumnState(beans, { state }, source, true);
                // a sort changed re-sorted the rows already, through the row model's sortChanged refresh
                for (let i = 0; rowsStep === 'sort' && i < len; ++i) {
                    const col = cols[i];
                    const sortSame = col.getSortDef() === sortDefs[i] && col.sortIndex == sortIndexes[i];
                    rowsStep = sortSame ? rowsStep : undefined;
                }
            } finally {
                try {
                    colModel.endColUpdate();
                } finally {
                    colModel.changeEventsDispatching = false;
                }
            }
            if (quickTextChanged && !nested) {
                beans.quickFilter?.resetCache();
            }
        }
        if (rowsStep && csrm) {
            csrm.refreshModel({ step: rowsStep, keepRenderedRows: true, animate: !gos.get('suppressAnimationFrame') });
        }
    }

    public override destroy(): void {
        this.destroyColumns();
        super.destroy();
    }

    private destroyColumns(): void {
        const list = this.columns;
        this.columns = [];
        for (let i = 0, len = list.length; i < len; ++i) {
            const col = list[i];
            if (col.isAlive()) {
                col.destroy();
            }
        }
    }

    /** Reconcile the auto-col set to `rowGroupCols` (undefined ⇒ the single shared auto col): reuse existing
     *  instances by colId, create only genuinely new cols, and destroy only the ones no longer present. */
    private reconcileAutoCols(
        currentCols: AgColumn[],
        rowGroupCols: readonly AgColumn[] | undefined,
        source: ColumnEventType
    ): AgColumn[] {
        const survivors = new Map<string, AgColumn>();
        for (let i = 0, len = currentCols.length; i < len; ++i) {
            const col = currentCols[i];
            survivors.set(col.colId, col);
        }
        let result: AgColumn[];
        if (rowGroupCols) {
            const len = rowGroupCols.length;
            result = new Array<AgColumn>(len);
            for (let i = 0; i < len; ++i) {
                result[i] = this.reuseOrCreateAutoCol(survivors, rowGroupCols[i], i, source);
            }
        } else {
            result = [this.reuseOrCreateAutoCol(survivors, undefined, undefined, source)];
        }
        // Whatever's left in `survivors` was removed from the grouping — destroy those instances.
        for (const col of survivors.values()) {
            if (col.isAlive()) {
                col.destroy();
            }
        }
        return result;
    }

    /** Reuse the existing auto col for `rowGroupCol` (refreshing its colDef + index) if present, else create it. */
    private reuseOrCreateAutoCol(
        survivors: Map<string, AgColumn>,
        rowGroupCol: AgColumn | undefined,
        index: number | undefined,
        source: ColumnEventType
    ): AgColumn {
        const colId = autoColId(rowGroupCol);
        const existing = survivors.get(colId);
        if (existing !== undefined) {
            survivors.delete(colId);
            existing.setColDef(this.createAutoColDef(colId, rowGroupCol, index), null, source);
            return existing;
        }
        return this.createOneAutoCol(colId, rowGroupCol, index);
    }

    private isSuppressAutoCol() {
        const gos = this.gos;
        const groupDisplayType = gos.get('groupDisplayType');
        const isCustomRowGroups = groupDisplayType === 'custom';
        if (isCustomRowGroups) {
            return true;
        }
        return gos.get('treeDataDisplayType') === 'custom';
    }

    // rowGroupCol and index are missing if groupDisplayType != "multipleColumns"
    private createOneAutoCol(colId: string, rowGroupCol: AgColumn | undefined, index: number | undefined): AgColumn {
        const colDef = this.createAutoColDef(colId, rowGroupCol, index);
        const newCol = new AgColumn(colDef, null, colId, true, 'auto-group');
        this.beans.context.createBean(newCol);
        return newCol;
    }

    /** Refreshes an auto group col to load changes from defaultColDef or autoGroupColDef, returning the state to apply */
    private updateOneAutoCol(colToUpdate: AgColumn, index: number, source: ColumnEventType): ColumnState {
        const beans = this.beans;
        const oldColDef = colToUpdate.colDef;
        const underlyingColId = typeof oldColDef.showRowGroup == 'string' ? oldColDef.showRowGroup : undefined;
        const underlyingColumn = underlyingColId != null ? beans.colModel.getNonPivotCol(underlyingColId) : undefined;
        const colId = colToUpdate.colId;
        const colDef = this.createAutoColDef(colId, underlyingColumn ?? undefined, index);
        colToUpdate.setColDef(colDef, null, source);
        return _getColumnStateFromColDef(beans, colDef, colId);
    }

    private createAutoColDef(colId: string, underlyingColumn?: AgColumn, index?: number): ColDef {
        // if one provided by user, use it, otherwise create one
        let res: ColDef = this.createBaseColDef(underlyingColumn);

        const autoGroupColumnDef = this.gos.get('autoGroupColumnDef');
        _mergeDeep(res, autoGroupColumnDef);

        res = _addColumnDefaultAndTypes(this.beans, res, colId, true);
        res.colId = colId;

        // TODO: Remove this guard once auto-group-column editing is properly supported.
        // Don't inherit groupRowEditable / groupRowValueSetter from defaultColDef — only honour
        // them when explicitly set on autoGroupColumnDef.
        if (autoGroupColumnDef?.groupRowEditable == null) {
            res.groupRowEditable = undefined;
        }
        if (autoGroupColumnDef?.groupRowValueSetter == null) {
            res.groupRowValueSetter = undefined;
        }

        // For tree data the filter is always allowed
        if (!this.gos.get('treeData')) {
            // we would only allow filter if the user has provided field or value getter. otherwise the filter
            // would not be able to work.
            const noFieldOrValueGetter =
                !res.field && !res.valueGetter && !res.filterValueGetter && !isGroupFilterDef(res.filter);
            if (noFieldOrValueGetter) {
                res.filter = false;
            }
        }

        // if showing many cols, we don't want to show more than one with a checkbox for selection
        if (index && index > 0) {
            res.headerCheckboxSelection = false;
        }

        const isSortingCoupled = _isColumnsSortingCoupledToGroup(this.gos);
        const hasOwnData = res.valueGetter || res.field != null;
        if (isSortingCoupled && !hasOwnData) {
            // if col is coupled sorting, and has sort attribute, we want to ignore this
            // because we only accept the sort on creation of the col
            res.sortIndex = undefined;
            res.initialSort = undefined;
        }

        if (!underlyingColumn) {
            this.applyDynamicSingleColumnTooltips(res);
        }

        return res;
    }

    public getTooltipColDef(column: AgColumn, node: IRowNode): ColDef {
        const colDef = column.colDef;
        if (colDef !== this.singleColumnTooltipDef || colDef.tooltip === false) {
            return colDef;
        }
        return getGroupedColDef(node) ?? this.singleColumnLeafTooltipDef ?? colDef;
    }

    // Each group row's `rowGroupColumn` differs per row, so tooltips must dispatch at render time.
    private applyDynamicSingleColumnTooltips(res: ColDef): void {
        this.singleColumnTooltipDef = res;
        this.singleColumnLeafTooltipDef = res;
        const rowGroupCols = this.beans.rowGroupColsSvc?.columns ?? [];
        const anyGroupColHasTooltip = rowGroupCols.some((col) => _isCellTooltipConfigured(col.colDef));
        const anyGroupColHasTooltipComponent = rowGroupCols.some(({ colDef }) => hasTooltipComponent(colDef));
        const leafHasTooltip = _isCellTooltipConfigured(res);
        const leafHasTooltipComponent = hasTooltipComponent(res);

        if (!anyGroupColHasTooltip && !anyGroupColHasTooltipComponent && !leafHasTooltip && !leafHasTooltipComponent) {
            return;
        }

        // Preserve merged leaf settings before replacing them with the per-row dispatcher.
        const leafColDef = { ...res };
        this.singleColumnLeafTooltipDef = leafColDef;
        res.tooltip = undefined;
        res.tooltipField = undefined;
        res.tooltipValueGetter = undefined;
        res.tooltipComponent = undefined;
        res.tooltipComponentParams = undefined;
        res.tooltipComponentSelector = undefined;

        if (anyGroupColHasTooltip || leafHasTooltip) {
            res.tooltip = (params) => this.resolveDynamicSingleColumnTooltip(params, leafColDef);
        }

        if (!anyGroupColHasTooltipComponent && !leafHasTooltipComponent) {
            return;
        }

        res.tooltipComponentSelector = (params) => this.resolveDynamicSingleColumnTooltipComponent(params, leafColDef);
    }

    private resolveDynamicSingleColumnTooltip(params: TooltipCallbackParams, leafColDef: ColDef): any {
        const groupedColDef = getGroupedColDef(params.node);
        const colDef = groupedColDef ?? leafColDef;

        return _resolveGroupTooltipValue(colDef, params, () => {
            if (groupedColDef) {
                return { resolved: true, value: params.value };
            }
            const { tooltipField } = colDef;
            if (!tooltipField || !params.data) {
                return { resolved: false };
            }
            const containsDots = !this.gos.get('suppressFieldDotNotation') && tooltipField.includes('.');
            return {
                resolved: true,
                value: _getLegacyTooltipFieldValue(params.data, tooltipField, containsDots),
            };
        });
    }

    private resolveDynamicSingleColumnTooltipComponent(
        params: ITooltipParams,
        leafColDef: ColDef
    ): TooltipComponentSelectorResult | undefined {
        const colDef = getGroupedColDef(params.node) ?? leafColDef;
        if (!hasTooltipComponent(colDef)) {
            return undefined;
        }
        if (colDef.tooltipComponentSelector) {
            return colDef.tooltipComponentSelector(params);
        }
        return { component: colDef.tooltipComponent, params: colDef.tooltipComponentParams };
    }

    private createBaseColDef(rowGroupCol?: AgColumn): ColDef {
        const userDef = this.gos.get('autoGroupColumnDef');
        const localeTextFunc = this.getLocaleTextFunc();
        const res: ColDef = {
            headerName: localeTextFunc('group', 'Group'),
            showRowGroup: rowGroupCol?.colId ?? true,
        };
        // only add the default group cell renderer if user hasn't provided one
        const userHasProvidedGroupCellRenderer = userDef && (userDef.cellRenderer || userDef.cellRendererSelector);
        if (!userHasProvidedGroupCellRenderer) {
            res.cellRenderer = 'agGroupCellRenderer';
        }
        if (rowGroupCol) {
            res.headerName = this.beans.colNames.getDisplayNameForColumn(rowGroupCol, 'header') ?? undefined;
            res.headerValueGetter = rowGroupCol.colDef.headerValueGetter;
            res.headerTooltip = rowGroupCol.colDef.headerTooltip;
            res.headerTooltipValueGetter = rowGroupCol.colDef.headerTooltipValueGetter;
            res.tooltip = rowGroupCol.colDef.tooltip;
            res.tooltipField = rowGroupCol.colDef.tooltipField;
            res.tooltipValueGetter = rowGroupCol.colDef.tooltipValueGetter;
            res.tooltipComponent = rowGroupCol.colDef.tooltipComponent;
            res.tooltipComponentParams = rowGroupCol.colDef.tooltipComponentParams;
            res.tooltipComponentSelector = rowGroupCol.colDef.tooltipComponentSelector;
        }
        return res;
    }

    private getDeepestExpandedLevel(nodes: RowNode[] | null | undefined, maxLevel: number): number {
        let deepest = -1;
        if (!nodes) {
            return deepest;
        }
        for (let i = 0, len = nodes.length; i < len; ++i) {
            const node = nodes[i];
            if (!node.group || !node.expanded) {
                continue;
            }
            if (node.level > deepest) {
                deepest = node.level;
            }
            if (deepest >= maxLevel) {
                return deepest;
            }
            // only expanded nodes recurse into their child groups; collapsed branches are skipped.
            const childDeepest = this.getDeepestExpandedLevel(node.childrenAfterGroup, maxLevel);
            if (childDeepest > deepest) {
                deepest = childDeepest;
            }
            if (deepest >= maxLevel) {
                return deepest;
            }
        }
        return deepest;
    }

    /** Sets auto-col visibility flags for the "group hide columns until expanded" feature. When called
     *  mid-`refreshCols` (`canRefresh=false`), only the flags are set — the enclosing refresh assembles
     *  the new colsList and runs `visibleCols.refresh` itself, so refreshing here would run against the
     *  stale colsList and dispatch a premature `displayedColumnsChanged`. */
    private updateGroupColumnVisibility(canRefresh: boolean): void {
        const columns = this.columns;
        if (columns.length === 0) {
            return;
        }
        const { gos, visibleCols, rowModel, colModel } = this.beans;
        const isFeatureEnabled = _isGroupHideColumnsUntilExpanded(gos);
        let changed = false;
        colModel.beginColUpdate();
        try {
            if (!isFeatureEnabled) {
                if (setAllColumnsVisible(columns)) {
                    changed = true;
                }
            } else if (columns.length > 1) {
                // Only applies with multiple columns: the first is always visible, so a single
                // column needs no adjustment.
                const maxLevel = columns.length - 2;
                const rootChildren = rowModel?.rootNode?.childrenAfterGroup;
                const deepestExpandedLevel = this.getDeepestExpandedLevel(rootChildren, maxLevel);

                if (deepestExpandedLevel >= maxLevel) {
                    if (setAllColumnsVisible(columns)) {
                        changed = true;
                    }
                } else {
                    for (let level = 0; level < columns.length - 1; level++) {
                        if (setColumnVisible(columns[level + 1], deepestExpandedLevel >= level)) {
                            changed = true;
                        }
                    }
                }
            }
            if (changed && canRefresh) {
                // skipTreeBuild=false: visibility changed, so the displayed-col partition must be rebuilt.
                visibleCols.refresh('api', false);
            }
        } finally {
            colModel.endColUpdate();
        }
    }
}

/** Auto-col colId for a grouped col (or the shared single auto col when none). */
const autoColId = (rowGroupCol?: AgColumn): string =>
    rowGroupCol ? `${GROUP_AUTO_COLUMN_ID}-${rowGroupCol.colId}` : GROUP_AUTO_COLUMN_ID;

/** True when `currentCols` already matches the colIds `rowGroupCols` implies, in order — the no-allocation
 *  fast path skipping the reconcile. */
const autoColsInOrder = (
    currentCols: readonly AgColumn[],
    rowGroupCols: readonly AgColumn[] | undefined,
    doingMultiAutoColumn: boolean
): boolean => {
    if (!doingMultiAutoColumn || !rowGroupCols) {
        return currentCols.length === 1 && currentCols[0].colId === GROUP_AUTO_COLUMN_ID;
    }
    const len = rowGroupCols.length;
    if (currentCols.length !== len) {
        return false;
    }
    for (let i = 0; i < len; ++i) {
        if (currentCols[i].colId !== autoColId(rowGroupCols[i])) {
            return false;
        }
    }
    return true;
};

const setColumnVisible = (col: AgColumn, visible: boolean): boolean => {
    if (visible !== col.visible) {
        col.setVisible(visible, 'api');
        return true;
    }
    return false;
};

const setAllColumnsVisible = (columns: AgColumn[]): boolean => {
    let changed = false;
    for (let i = 0, len = columns.length; i < len; ++i) {
        if (setColumnVisible(columns[i], true)) {
            changed = true;
        }
    }
    return changed;
};
