import { _areEqual, _jsonEquals } from 'ag-stack';

import type {
    AgColumn,
    AgProvidedColumnGroup,
    BeanCollection,
    CalculatedColumnUpdate,
    CalculatedExpressionError,
    ColAggFunc,
    ColDef,
    ColumnEventType,
    ColumnState,
    IColsService,
    IColumnStateUpdateStrategy,
    IDeferredColumnStaging,
    ShowValuesAs,
    ShowValuesAsStateValue,
    SortDef,
    SortDirection,
} from 'ag-grid-community';
import {
    BeanStub,
    _applyColumnState,
    _resolvePivotSort,
    _setColsVisible,
    isColumnGroupAutoCol,
    isProvidedColumnGroup,
    isSpecialCol,
} from 'ag-grid-community';

import { _removeUserColumn } from '../../menu/userColumnMenuItems';
import { refreshDeferredToolPanelNames, refreshDeferredToolPanels } from '../toolPanelDeferredUiUtils';
import type {
    ColumnStateConcreteUpdateStrategy,
    CommitOperation,
    CommitOperations,
    DeferredState,
    HeaderNamesDraft,
    RoleColIdsDraft,
    UserColumnOp,
} from './columnStateUpdateTypes';

const noop = () => {};
type StrategyBeans = BeanCollection;
type DuplicateOp = Extract<UserColumnOp, { type: 'duplicate' }>;
type UpdateCalculatedOp = Extract<UserColumnOp, { type: 'updateCalculated' }>;

function withoutColumns(columns: AgColumn[], toRemove: AgColumn[]): AgColumn[] {
    const removed = new Set(toRemove);
    return columns.filter((column) => !removed.has(column));
}

/** A fresh role draft (`rowGroup` / `pivot`) holding `columns`, plus the removals commit must re-apply.
 *
 *  `setColumns` honours a list that names hierarchy levels explicitly, so a draft that still holds some of a
 *  source col's levels needs no help. The one state a colId list cannot express is a source col with *none*
 *  of its levels — a bare `['date']` means "every configured level" by definition, so stripping the last
 *  level has to be recorded separately or it returns on Apply. `carriedRemovals` is the previous draft's
 *  removal set, which keeps consecutive pill removals accumulating; a colId named again in a later list is
 *  dropped from it. */
function roleColIdsDraft(
    columns: AgColumn[],
    removedColumns: AgColumn[],
    carriedRemovals: string[] | undefined,
    eventType: ColumnEventType,
    seq: number
): RoleColIdsDraft {
    const colIds = columns.map((column) => column.colId);
    const removed = new Set(carriedRemovals);
    for (const column of removedColumns) {
        removed.add(column.colId);
    }
    for (const colId of colIds) {
        removed.delete(colId); // re-added explicitly, so no longer a removal
    }
    return {
        colIds,
        removedColIds: removed.size > 0 ? Array.from(removed) : undefined,
        eventType,
        seq,
    };
}

/** Replay a role draft onto its service. `setColumns` re-seats the remaining source columns' hierarchy
 *  virtuals, so the explicit removals are deactivated after it — matching the immediate strategy, where
 *  each removal goes straight to `removeColumns`. */
function applyRoleColumns(svc: IColsService | undefined, operation: RoleColIdsDraft): void {
    svc?.setColumns(operation.colIds, operation.eventType);
    svc?.removeColumns(operation.removedColIds, operation.eventType);
}

/** Clears every pivot column for `by`'s switch-off of pivot mode; the pivot columns service keeps `colIds` for `by`. */
function clearPivotCols(
    beans: StrategyBeans,
    eventType: ColumnEventType,
    by: object,
    colIds: string[] = getColIds(beans.pivotColsSvc?.columns)
): void {
    const pivotColsSvc = beans.pivotColsSvc;
    const state = beans.colModel.colDefList.map((col) => ({ colId: col.colId, pivot: false, pivotIndex: null }));
    _applyColumnState(beans, { state }, eventType);
    if (pivotColsSvc) {
        pivotColsSvc.cleared = { colIds, by };
    }
}

/** The pivot columns `by` cleared, while pivot mode is off and nothing has set the pivot columns since. */
function getPivotColIdsToRestore(beans: StrategyBeans, by: object): string[] | undefined {
    const cleared = beans.pivotColsSvc?.cleared;
    return !beans.colModel.pivotMode && cleared?.by === by ? cleared.colIds : undefined;
}

/** Cycle: ascending -> descending -> `null` (no sort, natural order) -> ascending. `current` must already have
 *  the unset default resolved, so the first click moves away from what the pill actually shows. */
function getNextPivotSort(current: SortDirection): SortDirection {
    if (current === 'desc') {
        return null;
    }
    if (current === null) {
        return 'asc';
    }
    return 'desc';
}

export class ColumnStateUpdateExecutionStrategy extends BeanStub implements IColumnStateUpdateStrategy {
    public beanName = 'columnStateUpdateExecutionStrategy' as const;
    private syncUpdateStrategy?: SynchronousColumnStateUpdateStrategy;
    private deferredUpdateStrategy?: DeferredColumnStateUpdateStrategy;

    public applyColumnState(deferMode: boolean, state: ColumnState[], eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).applyColumnState(state, eventType);
    }
    public commit(deferMode: boolean): void {
        this.getUpdateStrategy(deferMode).commit();
    }
    public applyKeepingPendingChanges(change: () => void): void {
        this.getDeferredUpdateStrategy().applyKeepingPendingChanges(change);
    }
    public isApplyingChanges(): boolean {
        return this.getDeferredUpdateStrategy().isApplyingChanges();
    }
    public getDeferredStaging(): IDeferredColumnStaging {
        return this.getDeferredUpdateStrategy();
    }
    public hasPendingChanges(deferMode: boolean): boolean {
        return this.getUpdateStrategy(deferMode).hasPendingChanges();
    }
    public moveColumns(deferMode: boolean, columns: AgColumn[], targetIndex: number, eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).moveColumns(columns, targetIndex, eventType);
    }
    public reset(deferMode: boolean): void {
        this.getUpdateStrategy(deferMode).reset();
    }
    public setColumnsVisible(
        deferMode: boolean,
        columns: AgColumn[],
        visible: boolean,
        eventType: ColumnEventType
    ): void {
        this.getUpdateStrategy(deferMode).setColumnsVisible(columns, visible, eventType);
    }
    public isColumnVisibleInToolPanel(deferMode: boolean, column: AgColumn): boolean {
        return this.getUpdateStrategy(deferMode).isColumnVisibleInToolPanel(column);
    }
    public setRowGroupColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).setRowGroupColumns(columns, eventType);
    }
    public removeRowGroupColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).removeRowGroupColumns(columns, eventType);
    }
    public getRowGroupColumns(deferMode: boolean): AgColumn[] {
        return this.getUpdateStrategy(deferMode).getRowGroupColumns();
    }
    public getPrimaryColumns(deferMode: boolean): AgColumn[] {
        return this.getUpdateStrategy(deferMode).getPrimaryColumns();
    }
    public hasDeferredColumnOrder(deferMode: boolean): boolean {
        return this.getUpdateStrategy(deferMode).hasDeferredColumnOrder();
    }
    public setValueColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).setValueColumns(columns, eventType);
    }
    public getValueColumns(deferMode: boolean): AgColumn[] {
        return this.getUpdateStrategy(deferMode).getValueColumns();
    }
    public setColumnAggFunc(
        deferMode: boolean,
        column: AgColumn,
        aggFunc: ColAggFunc,
        eventType: ColumnEventType
    ): void {
        this.getUpdateStrategy(deferMode).setColumnAggFunc(column, aggFunc, eventType);
    }
    public getColumnAggFunc(deferMode: boolean, column: AgColumn): ColAggFunc {
        return this.getUpdateStrategy(deferMode).getColumnAggFunc(column);
    }
    public getColumnShowValuesAs(deferMode: boolean, column: AgColumn): ShowValuesAs | null {
        return this.getUpdateStrategy(deferMode).getColumnShowValuesAs(column);
    }
    public setPivotColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).setPivotColumns(columns, eventType);
    }
    public removePivotColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).removePivotColumns(columns, eventType);
    }
    public getPivotColumns(deferMode: boolean): AgColumn[] {
        return this.getUpdateStrategy(deferMode).getPivotColumns();
    }
    public setPivotMode(deferMode: boolean, pivotMode: boolean, eventType: ColumnEventType): void {
        this.getUpdateStrategy(deferMode).setPivotMode(pivotMode, eventType);
    }
    public getPivotMode(deferMode: boolean): boolean {
        return this.getUpdateStrategy(deferMode).getPivotMode();
    }
    public isColumnSelectedInPivotModeToolPanel(deferMode: boolean, column: AgColumn): boolean {
        return this.getUpdateStrategy(deferMode).isColumnSelectedInPivotModeToolPanel(column);
    }
    public progressSortFromEvent(deferMode: boolean, column: AgColumn, event: MouseEvent | KeyboardEvent): void {
        this.getUpdateStrategy(deferMode).progressSortFromEvent(column, event);
    }
    public getSortDef(deferMode: boolean, column: AgColumn): SortDef | null {
        return this.getUpdateStrategy(deferMode).getSortDef(column);
    }
    public setColumnSort(
        deferMode: boolean,
        column: AgColumn,
        direction: SortDirection,
        eventType: ColumnEventType
    ): void {
        this.getUpdateStrategy(deferMode).setColumnSort(column, direction, eventType);
    }
    public progressPivotSortFromEvent(deferMode: boolean, column: AgColumn): void {
        this.getUpdateStrategy(deferMode).progressPivotSortFromEvent(column);
    }
    public getPivotSort(deferMode: boolean, column: AgColumn): SortDirection | undefined {
        return this.getUpdateStrategy(deferMode).getPivotSort(column);
    }

    private getUpdateStrategy(deferApply: boolean): ColumnStateConcreteUpdateStrategy {
        return deferApply ? this.getDeferredUpdateStrategy() : this.getSyncUpdateStrategy();
    }

    private getSyncUpdateStrategy(): SynchronousColumnStateUpdateStrategy {
        return (this.syncUpdateStrategy ??= new SynchronousColumnStateUpdateStrategy(this.beans));
    }

    private getDeferredUpdateStrategy(): DeferredColumnStateUpdateStrategy {
        return (this.deferredUpdateStrategy ??= new DeferredColumnStateUpdateStrategy(this.beans));
    }
}

class SynchronousColumnStateUpdateStrategy implements ColumnStateConcreteUpdateStrategy {
    constructor(private readonly beans: StrategyBeans) {}

    public reset = noop;
    public commit = noop;
    public hasPendingChanges = () => false;
    public hasDeferredColumnOrder = () => false;

    public applyColumnState(state: ColumnState[], eventType: ColumnEventType): void {
        if (state.length) {
            _applyColumnState(this.beans, { state }, eventType);
        }
    }

    public moveColumns(columns: AgColumn[], targetIndex: number, eventType: ColumnEventType): void {
        this.beans.colMoves?.moveColumns(columns, targetIndex, eventType); // animation + dispatchEvent
        syncPrimaryColDefOrderFromCurrentColumns(this.beans);
    }

    public setColumnsVisible(columns: AgColumn[], visible: boolean, eventType: ColumnEventType): void {
        _setColsVisible(this.beans, columns, visible, eventType, true);
    }

    public setRowGroupColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.beans.rowGroupColsSvc?.setColumns(columns, eventType); // computes which columns actually changed + dispatchEvent
    }

    public removeRowGroupColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.beans.rowGroupColsSvc?.removeColumns(columns, eventType);
    }

    public getRowGroupColumns(): AgColumn[] {
        return this.beans.rowGroupColsSvc?.columns ?? [];
    }

    public getPrimaryColumns(): AgColumn[] {
        return getPrimaryColumns(this.beans);
    }

    public setValueColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.beans.valueColsSvc?.setColumns(columns, eventType); // computes which columns actually changed + dispatchEvent
    }

    public getValueColumns(): AgColumn[] {
        return this.beans.valueColsSvc?.columns ?? [];
    }

    public setColumnAggFunc(column: AgColumn, aggFunc: ColAggFunc, eventType: ColumnEventType): void {
        this.beans.valueColsSvc?.setColumnAggFunc(column, aggFunc, eventType); // dispatchEvent
    }

    public getColumnAggFunc(column: AgColumn): ColAggFunc {
        return column.aggFunc;
    }

    public getColumnShowValuesAs(column: AgColumn): ShowValuesAs | null {
        return getLiveShowValuesAs(this.beans, column);
    }

    public setPivotColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.beans.pivotColsSvc?.setColumns(columns, eventType); // computes which columns actually changed + dispatchEvent
    }

    public removePivotColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.beans.pivotColsSvc?.removeColumns(columns, eventType);
    }

    public getPivotColumns(): AgColumn[] {
        return this.beans.pivotColsSvc?.columns ?? [];
    }

    public setPivotMode(pivotMode: boolean, eventType: ColumnEventType): void {
        const { gos, colModel, syncSvc } = this.beans;
        if (pivotMode === colModel.pivotMode) {
            return;
        }

        const restoreColIds = pivotMode ? getPivotColIdsToRestore(this.beans, this) : undefined;
        syncSvc.beginUpdate();
        try {
            if (!pivotMode) {
                clearPivotCols(this.beans, eventType, this);
            }
            gos.updateGridOptions({ options: { pivotMode }, source: eventType }); // update grid option + refresh
            if (restoreColIds?.length) {
                this.beans.pivotColsSvc?.setColumns(restoreColIds, eventType);
            }
        } finally {
            syncSvc.endUpdate();
        }
    }

    public progressSortFromEvent(column: AgColumn, event: MouseEvent | KeyboardEvent): void {
        this.beans.sortSvc.progressSortFromEvent(column, event); // set sort + dispatch event
    }

    public isColumnVisibleInToolPanel(column: AgColumn): boolean {
        return column.isVisible();
    }

    public isColumnSelectedInPivotModeToolPanel(column: AgColumn): boolean {
        return column.isAnyFunctionActive();
    }

    public getPivotMode(): boolean {
        return this.beans.colModel.pivotMode;
    }

    public getSortDef(column: AgColumn): SortDef | null {
        return column.getSortDef();
    }

    public setColumnSort(column: AgColumn, direction: SortDirection, eventType: ColumnEventType): void {
        this.beans.sortSvc.setSortForColumn(column, { type: 'default', direction }, false, eventType);
    }

    public progressPivotSortFromEvent(column: AgColumn): void {
        column.pivotSort = getNextPivotSort(_resolvePivotSort(this.beans, column.pivotSort));
        // raised here as no column state apply runs: the update's end refreshes the rows from the pivot step
        const { colModel, syncSvc } = this.beans;
        syncSvc.beginUpdate();
        try {
            colModel.dispatchColumnChangedEvent('columnPivotChanged', [column], 'uiColumnSorted');
        } finally {
            syncSvc.endUpdate();
        }
    }

    public getPivotSort(column: AgColumn): SortDirection | undefined {
        return column.pivotSort;
    }
}

class DeferredColumnStateUpdateStrategy implements ColumnStateConcreteUpdateStrategy, IDeferredColumnStaging {
    private state: DeferredState = {};
    private sequence = 0;
    private applying = false;
    /** The colDefs {@link getStagedColDef} built by colId, `null` for none, until the staged updates change. */
    private readonly builtColDefs = new Map<string, ColDef | null>();

    constructor(private readonly beans: StrategyBeans) {}

    public reset() {
        this.clear();
        // an editor or dialog opened with staging would keep staging after the discard
        const beans = this.beans;
        beans.colHeaderEditSvc?.closeStagedEditor();
        beans.calculatedColsSvc?.closeStagedDialogs();
    }

    private clear(): void {
        const copies = this.state.userColumns?.copies;
        this.sequence = 0;
        this.state = {};
        this.builtColDefs.clear();
        if (copies) {
            const context = this.beans.context;
            for (const op of copies.values()) {
                context.destroyBean(op.column);
            }
        }
    }

    public hasPendingChanges(): boolean {
        const { state, beans } = this;
        const {
            userColumns,
            columnState,
            columnOrder,
            rowGroup,
            aggregation,
            pivot,
            pivotMode,
            sort,
            aggFuncs,
            headerNames,
        } = state;

        if (
            userColumns &&
            (userColumns.copies.size || userColumns.ops.some((op) => beans.colModel.getNonPivotColById(op.colId)))
        ) {
            return true;
        }
        if (columnState) {
            for (const [colId, patch] of columnState.patches) {
                const column = beans.colModel.getNonPivotColById(colId);
                if (!column) {
                    continue;
                }
                if (
                    (patch.hide !== undefined && patch.hide !== !column.visible) ||
                    (patch.rowGroup !== undefined && !!patch.rowGroup !== column.rowGroupActive) ||
                    (patch.pivot !== undefined && !!patch.pivot !== column.pivotActive) ||
                    (patch.pivotSort !== undefined &&
                        _resolvePivotSort(beans, patch.pivotSort) !== _resolvePivotSort(beans, column.pivotSort)) ||
                    (patch.aggFunc !== undefined &&
                        ((patch.aggFunc ?? null) !== (column.aggFunc ?? null) ||
                            (patch.aggFunc != null) !== column.isValueActive())) ||
                    (patch.showValuesAs !== undefined &&
                        !_jsonEquals(normaliseShowValuesAs(patch.showValuesAs), getLiveShowValuesAs(beans, column)))
                ) {
                    return true;
                }
            }
        }

        if (columnOrder && !_areEqual(columnOrder.colIds, getPrimaryColumnIds(beans))) {
            return true;
        }
        if (rowGroup && !_areEqual(rowGroup.colIds, getColIds(beans.rowGroupColsSvc?.columns))) {
            return true;
        }
        if (aggregation && !_areEqual(aggregation.colIds, getColIds(beans.valueColsSvc?.columns))) {
            return true;
        }
        if (pivot && !_areEqual(pivot.colIds, getColIds(beans.pivotColsSvc?.columns))) {
            return true;
        }
        if (pivotMode && pivotMode.pivotMode !== beans.colModel.pivotMode) {
            return true;
        }
        if (headerNames) {
            const colModel = beans.colModel;
            for (const [colId, headerName] of headerNames.columns) {
                const column = colModel.getNonPivotColById(colId);
                if (column && headerName !== column.headerNameOverride) {
                    return true;
                }
            }
            const overrides = colModel.groupHeaderNameOverrides;
            for (const [groupId, staged] of headerNames.groups) {
                if (staged.headerName === overrides.get(groupId)) {
                    continue;
                }
                return true;
            }
        }

        if (sort) {
            for (const [colId, sortDef] of sort.sortDefsByColId) {
                const column = beans.colModel.getNonPivotColById(colId);
                if (!column) {
                    continue;
                }
                const liveSortDef = column.getSortDef();
                const direction = sortDef?.direction ?? null;
                if (
                    direction !== (liveSortDef?.direction ?? null) ||
                    (direction && sortDef?.type !== liveSortDef?.type)
                ) {
                    return true;
                }
            }
            if (sort.baselineCleared) {
                const primaryColumns = getPrimaryColumns(beans);
                for (const col of primaryColumns) {
                    if (!sort.sortDefsByColId.has(col.colId) && col.getSortDef() !== null) {
                        return true;
                    }
                }
            }
        }

        if (aggFuncs) {
            for (const [colId, aggFunc] of aggFuncs.values) {
                const column = beans.colModel.getNonPivotColById(colId);
                if (!column) {
                    continue;
                }
                if (aggFunc !== column.aggFunc) {
                    return true;
                }
            }
        }

        return false;
    }

    public commit() {
        this.beans.calculatedColsSvc?.flushStagedDialogEdits();
        const { beans, state } = this;
        const { colModel, syncSvc } = beans;
        let copy: AgColumn | undefined;
        this.applying = true;
        try {
            // one update: each role change, row refresh and layout event once for the whole apply
            syncSvc.beginUpdate();
            try {
                const userColumns = state.userColumns;
                if (userColumns) {
                    // a made column's name comes from its own colDef, built after the other staged changes
                    userColumns.calculated.clear();
                    // first, so the drafts below can name the columns they make
                    copy = this.applyRebasingDrafts(() => applyUserColumnOps(beans, userColumns.ops));
                }
                const operations: CommitOperations = [];
                for (const type of Object.keys(state) as (keyof DeferredState)[]) {
                    const operation = state[type];
                    if (operation && type !== 'userColumns') {
                        operations.push({ type, ...operation } as CommitOperation);
                    }
                }
                const sortedEntries = operations.sort((a, b) => a.seq - b.seq);
                // read before any draft runs, as an earlier one setting the pivot columns ends the restore
                const pivotModeDraft = state.pivotMode;
                const pivotModeColIds =
                    pivotModeDraft &&
                    (pivotModeDraft.pivotMode ? this.getSwitchOnPivotColIds() : this.getSwitchOffPivotColIds());
                for (const operation of sortedEntries) {
                    const type = operation.type;
                    if (type === 'pivotMode' || type === 'columnOrder' || type === 'columnState' || type === 'sort') {
                        // these raise their events at once: the role changes staged before them are raised first
                        colModel.settleColChanges();
                    }
                    this.applyOperation(operation, pivotModeColIds);
                }
            } finally {
                syncSvc.endUpdate();
            }
        } finally {
            this.applying = false;
            this.clear();
        }
        // Duplicate Column shows its copy, which the staged column order may since have moved
        if (copy) {
            beans.ctrlsSvc.getScrollFeature().ensureColumnVisible(copy);
        }
    }

    public isApplyingChanges(): boolean {
        return this.applying;
    }

    public applyKeepingPendingChanges(change: () => void): void {
        if (this.applying) {
            change(); // the commit or keeping change running it rebases what is staged
            return;
        }
        const state = this.state;
        // with nothing staged, the change's own events refresh the panels
        if (Object.keys(state).length === 0) {
            change();
            return;
        }
        this.applying = true;
        try {
            this.applyRebasingDrafts(change);
        } finally {
            this.applying = false;
        }
        // processColDef builds a staged colDef from columns the change may alter, and the change may make it moot
        const colModel = this.beans.colModel;
        for (const op of state.userColumns?.calculated.values() ?? []) {
            const column = colModel.getNonPivotColById(op.colId) ?? this.getStagedColumn(op.colId);
            if (!column) {
                continue;
            }
            this.stageCalculatedUpdate(column, op.update, op.expressionError);
        }
        // the change may drop staged copies or make staged changes moot
        refreshDeferredToolPanels(this.beans);
    }

    public getStagedColumn(colId: string): AgColumn | undefined {
        return this.findStagedCopy(colId)?.column;
    }

    private findStagedCopy(colId: string): DuplicateOp | undefined {
        return this.state.userColumns?.copies.get(colId);
    }

    public removeUserColumn(column: AgColumn, eventType: ColumnEventType): void {
        const colId = column.colId;
        const staged = this.findStagedCopy(colId);
        if (staged) {
            this.dropStagedCopy(staged);
        } else {
            // the column stays until Apply, so its dialog closes as the user closes it
            this.beans.calculatedColsSvc?.closeCalculatedColumnDialogKeepingEdits(colId);
            this.addUserColumnOp({ type: 'remove', colId, eventType });
        }
    }

    /** Drops a staged copy as a build drops a column; the copies staged from it copy what it copied, in its place. */
    private dropStagedCopy(staged: DuplicateOp): void {
        const { beans, state } = this;
        const userColumns = state.userColumns!;
        const colId = staged.colId;
        beans.calculatedColsSvc?.closeCalculatedColumnDialog(colId);
        const copies = userColumns.copies;
        copies.delete(colId);
        userColumns.calculated.delete(colId);
        // the copies it leaves are built from another column
        this.builtColDefs.clear();
        const stagedOps = userColumns.ops;
        const ops: UserColumnOp[] = [];
        let index = 0;
        for (let i = 0, len = stagedOps.length; i < len; ++i) {
            const op = stagedOps[i];
            if (op === staged) {
                index = ops.length;
            } else if (op.colId !== colId && (op.type !== 'duplicate' || op.sourceColId !== colId)) {
                ops.push(op);
            }
        }
        // in staged order, as the panel shows them: an earlier drop moved ops, so ops can hold them in another order
        const sourceColId = staged.sourceColId;
        const moved: UserColumnOp[] = [];
        for (const op of copies.values()) {
            if (op.sourceColId !== colId) {
                continue;
            }
            op.sourceColId = sourceColId;
            moved.push(op);
        }
        // in its place, Apply makes them while the column they copy is there, before a later removal of it
        ops.splice(index, 0, ...moved);
        this.setUserColumnOps(ops);
        // the keyed drafts need no cleanup: their readers and commit's _applyColumnState skip a colId no column holds
        for (const key of COL_ID_LIST_DRAFTS) {
            const draft = state[key];
            if (draft) {
                draft.colIds = draft.colIds.filter((id) => id !== colId);
            }
        }
        beans.userColsSvc!.dropStaged(colId);
    }

    /** Keeps `ops` as the staged changes to the user columns, the draft dropped once none is left. */
    private setUserColumnOps(ops: UserColumnOp[]): void {
        const state = this.state;
        if (ops.length) {
            state.userColumns!.ops = ops;
        } else {
            delete state.userColumns;
        }
    }

    public stageCalculatedColumnUpdate(
        column: AgColumn,
        update: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): void {
        this.stageCalculatedUpdate(column, update, expressionError);
        refreshDeferredToolPanelNames(this.beans);
    }

    /** Stages `update` for the calculated `column`; the caller refreshes the panels. */
    private stageCalculatedUpdate(
        column: AgColumn,
        update: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): void {
        const colId = column.colId;
        const staged = this.findStagedCalculatedUpdate(colId);
        const beans = this.beans;
        // the colDefs built from the staged updates, this column's and those built from it
        this.builtColDefs.clear();
        // a field the update leaves out keeps its staged value, as the live column keeps its own
        const next = staged ? { ...staged.update, ...update } : update;
        // staged holds only what Apply changes: an update the live column equals (typed back, made outside) is dropped
        if (
            beans.colModel.getNonPivotColById(colId) &&
            !beans.calculatedColsSvc!.isUpdateChanging(column, next, expressionError)
        ) {
            if (staged) {
                this.unstageCalculatedUpdate(staged);
            }
            return;
        }
        if (staged) {
            staged.update = next;
            staged.expressionError = expressionError;
        } else {
            this.addUserColumnOp({
                type: 'updateCalculated',
                colId,
                update,
                expressionError,
                eventType: 'calculatedColumn',
            });
        }
    }

    private unstageCalculatedUpdate(staged: UpdateCalculatedOp): void {
        const userColumns = this.state.userColumns!;
        userColumns.calculated.delete(staged.colId);
        this.setUserColumnOps(userColumns.ops.filter((op) => op !== staged));
    }

    public getStagedCalculatedColumnUpdate(column: AgColumn): CalculatedColumnUpdate | undefined {
        return this.findStagedCalculatedUpdate(column.colId)?.update;
    }

    private findStagedCalculatedUpdate(colId: string): UpdateCalculatedOp | undefined {
        return this.state.userColumns?.calculated.get(colId);
    }

    public duplicateUserColumn(column: AgColumn, eventType: ColumnEventType): void {
        const copy = this.beans.duplicateColsSvc?.createStagedCopy(column);
        if (!copy) {
            return;
        }
        const state = this.state;
        const sourceColId = column.colId;
        const colId = copy.colId;
        this.addUserColumnOp({ type: 'duplicate', colId, sourceColId, column: copy, eventType });
        // the copy starts as the panel shows its source; commit makes it from the live one, then applies these
        const hide = !this.isColumnVisibleInToolPanel(column);
        const showValuesAs = state.columnState?.patches.get(sourceColId)?.showValuesAs;
        this.applyColumnState([{ colId, hide, showValuesAs }], eventType);
        const headerName = state.headerNames?.columns.get(sourceColId) ?? column.headerNameOverride;
        if (headerName != null) {
            this.nextHeaderNamesDraft().columns.set(colId, headerName);
        }
        const calculatedUpdate = this.findStagedCalculatedUpdate(sourceColId);
        if (calculatedUpdate) {
            this.stageCalculatedUpdate(copy, calculatedUpdate.update, calculatedUpdate.expressionError);
        }
        this.addCopyToDrafts(column, copy, eventType);
    }

    /** Puts a staged copy where commit makes it: after its source in the column order, and in Values with it. */
    private addCopyToDrafts(source: AgColumn, copy: AgColumn, eventType: ColumnEventType): void {
        const copyColId = copy.colId;
        const { beans, state } = this;
        const sourceColId = source.colId;
        const columnOrder = state.columnOrder;
        if (columnOrder) {
            insertCopyColId(columnOrder.colIds, getPrimaryColumnIds(beans), sourceColId, copyColId);
        }
        const valueColumns = this.getValueColumns();
        const sourceIndex = valueColumns.indexOf(source);
        if (sourceIndex === -1) {
            return;
        }
        valueColumns.splice(sourceIndex + 1, 0, copy);
        this.setValueColumns(valueColumns, eventType);
        // after the Values insert, which would give the copy its own colDef's aggregation
        this.setColumnAggFunc(copy, this.getColumnAggFunc(source), eventType);
    }

    private addUserColumnOp(op: UserColumnOp): void {
        const state = this.state;
        state.userColumns ??= { ops: [], copies: new Map(), removed: new Set(), calculated: new Map() };
        const userColumns = state.userColumns;
        userColumns.ops.push(op);
        if (op.type === 'duplicate') {
            userColumns.copies.set(op.colId, op);
        } else if (op.type === 'remove') {
            userColumns.removed.add(op.colId);
        } else {
            userColumns.calculated.set(op.colId, op);
        }
    }

    public stageHeaderName(target: AgColumn | AgProvidedColumnGroup, headerName: string): void {
        const headerNames = this.nextHeaderNamesDraft();
        if (isProvidedColumnGroup(target)) {
            headerNames.groups.set(target.groupId, { group: target, headerName });
        } else {
            headerNames.columns.set(target.colId, headerName);
        }
        refreshDeferredToolPanelNames(this.beans);
    }

    /** The headerNames draft, made the latest change staged. */
    private nextHeaderNamesDraft(): HeaderNamesDraft {
        const state = this.state;
        const draft: HeaderNamesDraft = state.headerNames ?? {
            columns: new Map(),
            groups: new Map(),
            seq: 0,
            eventType: 'uiColumnHeaderEdit',
        };
        draft.seq = nextSeq(this.sequence);
        this.sequence = draft.seq;
        state.headerNames = draft;
        return draft;
    }

    public getStagedHeaderName(target: AgColumn | AgProvidedColumnGroup): string | undefined {
        const headerNames = this.state.headerNames;
        return isProvidedColumnGroup(target)
            ? headerNames?.groups.get(target.groupId)?.headerName
            : headerNames?.columns.get(target.colId);
    }

    public getStagedColDef(column: AgColumn): ColDef | undefined {
        const calculated = this.state.userColumns?.calculated;
        // a colDef changes only with a staged update, its column's or that of the column processColDef reads
        if (!calculated?.size) {
            return undefined;
        }
        const colId = column.colId;
        const builtColDefs = this.builtColDefs;
        let colDef = builtColDefs.get(colId);
        if (colDef === undefined) {
            const op = calculated.get(colId);
            colDef =
                this.beans.calculatedColsSvc!.buildStagedColDef(column, op?.update, op?.expressionError, (source) =>
                    this.getStagedColDef(source)
                ) ?? null;
            builtColDefs.set(colId, colDef);
        }
        return colDef ?? undefined;
    }

    /** Runs `change` and moves the staged lists onto the columns it leaves; returns what `change` returns. */
    private applyRebasingDrafts<T>(change: () => T): T {
        const { beans, state } = this;
        const staged = COL_ID_LIST_DRAFTS.filter((key) => state[key]);
        const before = staged.map((key) => LIVE_COL_IDS[key](beans));
        const stagedColumns = state.userColumns?.copies;
        const result = change();
        this.dropOrphanedCopies();
        // the draft's lists name the columns from before the change
        for (let i = 0, len = staged.length; i < len; ++i) {
            const key = staged[i];
            const draft = state[key]!;
            draft.colIds = rebaseColIds(beans, draft.colIds, before[i], LIVE_COL_IDS[key](beans), stagedColumns);
        }
        return result;
    }

    /** Drops each staged copy whose column to copy is gone, live and staged. */
    private dropOrphanedCopies(): void {
        const copies = this.state.userColumns?.copies;
        if (!copies) {
            return;
        }
        const colModel = this.beans.colModel;
        // in staged order: a staged source comes first, and its drop has given its copies its own source
        for (const op of copies.values()) {
            if (
                colModel.getNonPivotColById(op.colId) ||
                colModel.getNonPivotColById(op.sourceColId) ||
                copies.has(op.sourceColId)
            ) {
                continue;
            }
            this.dropStagedCopy(op);
        }
    }

    private applyOperation(operation: CommitOperation, pivotModeColIds: string[] | undefined): void {
        const { beans } = this;
        switch (operation.type) {
            case 'columnState': {
                const patches = [...operation.patches.values()];
                // a staged switch-off keeps the pivot columns staged for pivot mode for its switch-on, unset
                const state =
                    this.state.pivotMode?.pivotMode === false
                        ? patches.map((patch) => ({ ...patch, pivot: undefined }))
                        : patches;
                _applyColumnState(beans, { state }, operation.eventType);
                break;
            }
            case 'columnOrder': {
                const orderedColumns = operation.colIds
                    .map((colId) => beans.colModel.getNonPivotColById(colId))
                    .filter((column): column is AgColumn => !!column && isPrimaryColDefColumn(column));
                if (!beans.colModel.pivotMode) {
                    const allColumns = beans.colModel.colsList;
                    const targetIndex = Math.max(0, allColumns.findIndex(isPrimaryColDefColumn));
                    if (orderedColumns.some((column, index) => allColumns[targetIndex + index] !== column)) {
                        // Apply together so intermediate moves cannot split married groups.
                        beans.colMoves?.moveColumns(orderedColumns, targetIndex, operation.eventType, true);
                    }
                }
                syncPrimaryColDefOrder(beans, orderedColumns);
                break;
            }
            case 'rowGroup': {
                applyRoleColumns(beans.rowGroupColsSvc, operation);
                break;
            }
            case 'aggregation': {
                beans.valueColsSvc?.setColumns(operation.colIds, operation.eventType);
                break;
            }
            case 'pivot': {
                if (this.state.pivotMode?.pivotMode !== false) {
                    applyRoleColumns(beans.pivotColsSvc, operation);
                }
                break;
            }
            case 'pivotMode': {
                const { colModel, gos } = beans;
                const { pivotMode, eventType } = operation;
                if (!pivotMode && pivotModeColIds) {
                    clearPivotCols(beans, eventType, this, pivotModeColIds);
                }
                if (pivotMode !== colModel.pivotMode) {
                    gos.updateGridOptions({ options: { pivotMode }, source: eventType });
                    if (pivotMode && pivotModeColIds?.length) {
                        beans.pivotColsSvc?.setColumns(pivotModeColIds, eventType);
                    }
                }
                break;
            }
            case 'sort': {
                const sortState: ColumnState[] = [];
                let sortIndex = 0;
                for (const [colId, sortDef] of operation.sortDefsByColId) {
                    sortState.push({
                        colId,
                        sort: sortDef?.direction ?? null,
                        sortIndex: sortDef?.direction ? sortIndex++ : null,
                        sortType: sortDef?.type ?? undefined,
                    });
                }

                _applyColumnState(
                    beans,
                    {
                        state: sortState,
                        defaultState: operation.baselineCleared
                            ? { sort: null, sortIndex: null, sortType: undefined }
                            : undefined,
                    },
                    operation.eventType
                );
                break;
            }
            case 'headerNames': {
                const { colHeaderEditSvc, colModel } = beans;
                for (const [colId, headerName] of operation.columns) {
                    colModel.getNonPivotColById(colId)?.setHeaderNameOverride(headerName, operation.eventType);
                }
                for (const staged of operation.groups.values()) {
                    colHeaderEditSvc?.applyHeaderName(staged.group, staged.headerName);
                }
                break;
            }
            case 'aggFuncs': {
                for (const [colId, aggFunc] of operation.values) {
                    const column = beans.colModel.getNonPivotColById(colId);
                    if (!column) {
                        continue;
                    }
                    beans.valueColsSvc?.setColumnAggFunc(column, aggFunc, operation.eventType);
                }
                break;
            }
        }
    }

    public applyColumnState(state: ColumnState[], eventType: ColumnEventType): void {
        for (const patch of state) {
            mergeColumnStatePatch(this.state, patch);
        }
        const columnState = ensureColumnStateDraft(this.state);
        columnState.seq = nextSeq(this.sequence);
        this.sequence = columnState.seq;
        columnState.eventType = eventType;
    }

    public moveColumns(columns: AgColumn[], targetIndex: number, eventType: ColumnEventType): void {
        const movingColIds = new Set(columns.map((column) => column.colId));
        // targetIndex indexes the list the panel shows, staged copies included
        const orderedColIds = this.getPrimaryColumns().map((column) => column.colId);

        const remaining = orderedColIds.filter((colId) => !movingColIds.has(colId));
        const movedIds = columns.map((column) => column.colId);
        const seq = nextSeq(this.sequence);
        this.sequence = seq;

        this.state.columnOrder = {
            colIds: [...remaining.slice(0, targetIndex), ...movedIds, ...remaining.slice(targetIndex)],
            eventType,
            seq,
        };
    }

    public setColumnsVisible(columns: AgColumn[], visible: boolean, eventType: ColumnEventType): void {
        for (const column of columns) {
            if (column.colDef.lockVisible) {
                continue;
            }
            mergeColumnStatePatch(this.state, { colId: column.colId, hide: !visible });
        }
        const columnState = ensureColumnStateDraft(this.state);
        columnState.seq = nextSeq(this.sequence);
        this.sequence = columnState.seq;
        columnState.eventType = eventType;
    }

    public setRowGroupColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.state.rowGroup = this.nextRoleDraft('rowGroup', columns, [], eventType);
    }

    public removeRowGroupColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.state.rowGroup = this.nextRoleDraft(
            'rowGroup',
            withoutColumns(this.getRowGroupColumns(), columns),
            columns,
            eventType
        );
    }

    /** Stage a role draft: clears the conflicting function patches, takes the next sequence number, and
     *  carries any pending removals forward (see {@link roleColIdsDraft}). */
    private nextRoleDraft(
        role: 'rowGroup' | 'pivot',
        columns: AgColumn[],
        removedColumns: AgColumn[],
        eventType: ColumnEventType
    ): RoleColIdsDraft {
        clearDeferredFunctionPatches(this.state, role);
        const seq = nextSeq(this.sequence);
        this.sequence = seq;
        return roleColIdsDraft(columns, removedColumns, this.state[role]?.removedColIds, eventType, seq);
    }

    public setValueColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        clearDeferredFunctionPatches(this.state, 'aggFunc');
        const liveValueColIds = new Set((this.beans.valueColsSvc?.columns ?? []).map((col) => col.colId));
        const aggFuncs = ensureAggFuncsDraft(this.state);
        const draftColIds = new Set(columns.map((col) => col.colId));
        for (const colId of aggFuncs.values.keys()) {
            // Commit replays each entry through `setColumnAggFunc`, which would make the column a value again.
            if (!draftColIds.has(colId)) {
                aggFuncs.values.delete(colId);
            }
        }
        for (const col of columns) {
            if (!liveValueColIds.has(col.colId) && !aggFuncs.values.has(col.colId)) {
                const existingAggFunc = col.aggFunc;
                const aggFunc = existingAggFunc ?? this.beans.aggFuncSvc?.getDefaultAggFunc(col);
                if (aggFunc != null) {
                    aggFuncs.values.set(col.colId, aggFunc);
                }
            }
        }
        const seq = nextSeq(this.sequence);
        this.sequence = seq;
        aggFuncs.seq = seq;
        aggFuncs.eventType = eventType;
        this.state.aggregation = {
            colIds: columns.map((column) => column.colId),
            eventType,
            seq,
        };
        // a staged mode with a defaultAggFunc would re-add a removed column when the column-state op replays
        clearDeferredFunctionPatches(
            this.state,
            'showValuesAs',
            (colId, patch) => patch.showValuesAs != null && !draftColIds.has(colId)
        );
    }

    public setColumnAggFunc(column: AgColumn, aggFunc: ColAggFunc, eventType: ColumnEventType): void {
        mergeColumnStatePatch(this.state, { colId: column.colId, aggFunc });
        const columnState = ensureColumnStateDraft(this.state);
        columnState.seq = nextSeq(this.sequence);
        this.sequence = columnState.seq;
        columnState.eventType = eventType;
        const aggFuncs = ensureAggFuncsDraft(this.state);
        aggFuncs.seq = columnState.seq;
        aggFuncs.eventType = eventType;
        aggFuncs.values.set(column.colId, aggFunc);
    }

    public getColumnAggFunc(column: AgColumn): ColAggFunc {
        const colId = column.colId;
        if (this.state.aggFuncs?.values.has(colId)) {
            return this.state.aggFuncs.values.get(colId);
        }
        return column.aggFunc;
    }

    public getColumnShowValuesAs(column: AgColumn): ShowValuesAs | null {
        const patch = this.state.columnState?.patches.get(column.colId);
        if (patch?.showValuesAs !== undefined) {
            return normaliseShowValuesAs(patch.showValuesAs);
        }
        return getLiveShowValuesAs(this.beans, column);
    }

    public isColumnVisibleInToolPanel(column: AgColumn): boolean {
        const columnState = this.state.columnState?.patches.get(column.colId);
        if (columnState?.hide !== undefined) {
            return !columnState.hide;
        }
        return column.visible;
    }

    public isColumnSelectedInPivotModeToolPanel(column: AgColumn): boolean {
        const colId = column.colId;
        const columnState = this.state.columnState?.patches.get(colId);

        let rowGroupActive: boolean;
        if (columnState?.rowGroup !== undefined) {
            rowGroupActive = !!columnState.rowGroup;
        } else if (this.state.rowGroup) {
            rowGroupActive = this.state.rowGroup.colIds.includes(colId);
        } else {
            rowGroupActive = column.rowGroupActive;
        }

        let pivotActive: boolean;
        const draftPivotColIds = this.state.pivot?.colIds ?? getPivotColIdsToRestore(this.beans, this);
        if (columnState?.pivot !== undefined) {
            pivotActive = !!columnState.pivot;
        } else if (draftPivotColIds) {
            pivotActive = draftPivotColIds.includes(colId);
        } else {
            pivotActive = column.pivotActive;
        }

        let valueActive: boolean;
        if (columnState?.aggFunc !== undefined) {
            valueActive = columnState.aggFunc != null;
        } else if (this.state.aggregation) {
            valueActive = this.state.aggregation.colIds.includes(colId);
        } else {
            valueActive = column.isValueActive();
        }

        return rowGroupActive || pivotActive || valueActive;
    }

    public setPivotColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.state.pivot = this.nextRoleDraft('pivot', columns, [], eventType);
    }

    public removePivotColumns(columns: AgColumn[], eventType: ColumnEventType): void {
        this.state.pivot = this.nextRoleDraft(
            'pivot',
            withoutColumns(this.getPivotColumns(), columns),
            columns,
            eventType
        );
    }

    public setPivotMode(pivotMode: boolean, eventType: ColumnEventType): void {
        const seq = nextSeq(this.sequence);
        this.sequence = seq;
        this.state.pivotMode = {
            pivotMode,
            eventType,
            seq,
        };
    }

    public getRowGroupColumns(): AgColumn[] {
        return getDraftColumns(
            this.beans,
            this.state,
            getDraftFunctionColumnIds(
                this.state.rowGroup?.colIds,
                this.beans.rowGroupColsSvc?.columns,
                this.state.columnState?.patches,
                (patch) => (patch.rowGroup == null ? undefined : !!patch.rowGroup)
            )
        );
    }

    public getPrimaryColumns(): AgColumn[] {
        const state = this.state;
        // every columnOrder writer keeps the staged copies in the draft
        const colIds =
            state.columnOrder?.colIds ?? withStagedCopies(getPrimaryColumnIds(this.beans), state.userColumns?.copies);
        return getDraftColumns(this.beans, state, colIds);
    }

    /** Whether the panel shows its own column order: a staged order, or columns staged in or out. */
    public hasDeferredColumnOrder(): boolean {
        const state = this.state;
        const userColumns = state.userColumns;
        return !!state.columnOrder || !!(userColumns && (userColumns.copies.size || userColumns.removed.size));
    }

    public getValueColumns(): AgColumn[] {
        return getDraftColumns(
            this.beans,
            this.state,
            getDraftFunctionColumnIds(
                this.state.aggregation?.colIds,
                this.beans.valueColsSvc?.columns,
                this.state.columnState?.patches,
                (patch) => (patch.aggFunc === undefined ? undefined : patch.aggFunc != null)
            )
        );
    }

    public getPivotColumns(): AgColumn[] {
        if (!this.getPivotMode()) {
            return [];
        }

        return getDraftColumns(this.beans, this.state, this.getStagedPivotColIds());
    }

    /** The pivot columns staged for pivot mode: the staged list, else the restored one, else the grid's, patched. */
    private getStagedPivotColIds(): string[] {
        const { beans, state } = this;
        return getDraftFunctionColumnIds(
            state.pivot?.colIds ?? getPivotColIdsToRestore(beans, this),
            beans.pivotColsSvc?.columns,
            state.columnState?.patches,
            getPivotPatchState
        );
    }

    /** What a staged switch-on sets the pivot columns to, as {@link getPivotColumns} shows; `undefined` keeps them. */
    private getSwitchOnPivotColIds(): string[] | undefined {
        const { beans, state } = this;
        const colIds = state.pivot?.colIds ?? getPivotColIdsToRestore(beans, this);
        return colIds && getDraftFunctionColumnIds(colIds, undefined, state.columnState?.patches, getPivotPatchState);
    }

    /** What a staged switch-off clears, kept for its switch-on; `undefined` with pivot mode off and none staged. */
    private getSwitchOffPivotColIds(): string[] | undefined {
        const beans = this.beans;
        const colIds = this.getStagedPivotColIds();
        return beans.colModel.pivotMode || !_areEqual(colIds, getColIds(beans.pivotColsSvc?.columns))
            ? colIds
            : undefined;
    }

    public getPivotMode(): boolean {
        return this.state.pivotMode?.pivotMode ?? this.beans.colModel.pivotMode;
    }

    public getSortDef(column: AgColumn): SortDef | null {
        const draftSortState = this.state.sort;
        const colId = column.colId;
        const sortDefsByColId = draftSortState?.sortDefsByColId;
        if (sortDefsByColId?.has(colId)) {
            return sortDefsByColId.get(colId) ?? null;
        }
        if (draftSortState?.baselineCleared) {
            return null;
        }
        return column.getSortDef();
    }

    public progressPivotSortFromEvent(column: AgColumn): void {
        const next = getNextPivotSort(_resolvePivotSort(this.beans, this.getPivotSort(column)));
        mergeColumnStatePatch(this.state, { colId: column.colId, pivotSort: next });
        const columnState = ensureColumnStateDraft(this.state);
        columnState.seq = nextSeq(this.sequence);
        this.sequence = columnState.seq;
        columnState.eventType = 'uiColumnSorted';
    }

    public getPivotSort(column: AgColumn): SortDirection | undefined {
        const patch = this.state.columnState?.patches.get(column.colId);
        if (patch?.pivotSort !== undefined) {
            return patch.pivotSort;
        }
        return column.pivotSort;
    }

    public progressSortFromEvent(column: AgColumn, event: MouseEvent | KeyboardEvent): void {
        const currentDraft = this.getSortDraft();
        const { sortSvc } = this.beans;
        const colId = column.colId;
        let currentSortDef: SortDef | null | undefined;
        if (currentDraft.sortDefsByColId.has(colId)) {
            currentSortDef = currentDraft.sortDefsByColId.get(colId);
        } else if (currentDraft.baselineCleared) {
            currentSortDef = null;
        } else {
            currentSortDef = column.getSortDef();
        }
        const nextSortDef = sortSvc.getNextSortDirection(column, currentSortDef);
        if (!nextSortDef) {
            return;
        }

        const sortUsingCtrl = this.beans.gos.get('multiSortKey') === 'ctrl';
        const multiSort = sortUsingCtrl ? event.ctrlKey || event.metaKey : event.shiftKey;
        this.stageSort(currentDraft, colId, nextSortDef.direction ? nextSortDef : null, multiSort);
    }

    public setColumnSort(column: AgColumn, direction: SortDirection, eventType: ColumnEventType): void {
        const draft = this.getSortDraft();
        draft.eventType = eventType;
        this.stageSort(draft, column.colId, direction ? { type: 'default', direction } : null, false);
    }

    private getSortDraft(): NonNullable<DeferredState['sort']> {
        return (
            this.state.sort ?? {
                sortDefsByColId: new Map<string, SortDef | null>(),
                baselineCleared: false,
                seq: 0,
                eventType: 'toolPanelUi',
            }
        );
    }

    /** Mirrors `SortService.setSortForColumn`: other sorts are replaced unless multi-sorting applies. */
    private stageSort(
        draft: NonNullable<DeferredState['sort']>,
        colId: string,
        sortDef: SortDef | null,
        multiSort: boolean
    ): void {
        const { gos } = this.beans;
        const doingMultiSort = (multiSort || gos.get('alwaysMultiSort')) && !gos.get('suppressMultiSort');

        if (!doingMultiSort) {
            draft.sortDefsByColId.clear();
            draft.baselineCleared = true;
        }

        draft.sortDefsByColId.set(colId, sortDef);
        draft.seq = nextSeq(this.sequence);
        this.sequence = draft.seq;
        this.state.sort = draft;
    }
}

/** The draft lists naming columns by id, each staging what a live list of the grid's will hold. */
const COL_ID_LIST_DRAFTS = ['columnOrder', 'rowGroup', 'aggregation', 'pivot'] as const;

/** Each draft list's live list. */
const LIVE_COL_IDS: Record<(typeof COL_ID_LIST_DRAFTS)[number], (beans: StrategyBeans) => string[]> = {
    columnOrder: getPrimaryColumnIds,
    rowGroup: (beans) => getColIds(beans.rowGroupColsSvc?.columns),
    aggregation: (beans) => getColIds(beans.valueColsSvc?.columns),
    pivot: (beans) => getColIds(beans.pivotColsSvc?.columns),
};

/** `colIds` less the columns gone, plus each new column no draft stages, after its nearest kept predecessor. */
function rebaseColIds(
    beans: StrategyBeans,
    colIds: string[],
    before: string[],
    after: string[],
    stagedColumns: ReadonlyMap<string, unknown> | undefined
): string[] {
    const colModel = beans.colModel;
    const result = colIds.filter(
        (colId) => colModel.getNonPivotColById(colId) != null || stagedColumns?.has(colId) === true
    );
    const wasLive = new Set(before);
    for (let i = 0, len = after.length; i < len; ++i) {
        const colId = after[i];
        if (!wasLive.has(colId) && !stagedColumns?.has(colId)) {
            let index = -1;
            for (let j = i - 1; j >= 0 && index === -1; --j) {
                index = result.indexOf(after[j]);
            }
            result.splice(index + 1, 0, colId);
        }
    }
    return result;
}

/** The columns `colIds` names, less those gone or staged for removal. */
function getDraftColumns(beans: StrategyBeans, state: DeferredState, colIds: string[] | undefined): AgColumn[] {
    if (!colIds) {
        return [];
    }
    const userColumns = state.userColumns;
    const removed = userColumns?.removed;
    const copies = userColumns?.copies;
    const colModel = beans.colModel;
    const columns: AgColumn[] = [];
    for (let i = 0, len = colIds.length; i < len; ++i) {
        const colId = colIds[i];
        const column = removed?.has(colId)
            ? undefined
            : (colModel.getNonPivotColById(colId) ?? copies?.get(colId)?.column);
        if (column) {
            columns.push(column);
        }
    }
    return columns;
}

/** Puts `copyColId` after its source in `colIds`, else after the nearest column before the source in `live`. */
function insertCopyColId(colIds: string[], live: string[], sourceColId: string, copyColId: string): void {
    let index = colIds.indexOf(sourceColId);
    for (let i = live.indexOf(sourceColId) - 1; i >= 0 && index === -1; --i) {
        index = colIds.indexOf(live[i]);
    }
    colIds.splice(index + 1, 0, copyColId);
}

/** `colIds` with each staged copy it lacks right after the column it copies, as Duplicate Column places it. */
function withStagedCopies(colIds: string[], copies: ReadonlyMap<string, DuplicateOp> | undefined): string[] {
    let result = colIds;
    if (copies) {
        for (const op of copies.values()) {
            if (result.includes(op.colId)) {
                continue;
            }
            // a copy whose column to copy is gone is dropped once the change removing it ends
            const sourceIndex = result.indexOf(op.sourceColId);
            if (sourceIndex === -1) {
                continue;
            }
            if (result === colIds) {
                result = colIds.slice();
            }
            result.splice(sourceIndex + 1, 0, op.colId);
        }
    }
    return result;
}

/** Makes each staged change to the user-created columns, in the order staged; returns the last copy made. */
function applyUserColumnOps(beans: StrategyBeans, userColumns: UserColumnOp[]): AgColumn | undefined {
    const colModel = beans.colModel;
    let lastCopy: AgColumn | undefined;
    let copyEventType: ColumnEventType | undefined;
    for (let i = 0, len = userColumns.length; i < len; ++i) {
        const op = userColumns[i];
        if (op.type === 'remove') {
            const column = colModel.getNonPivotColById(op.colId);
            if (column?.calculated) {
                beans.calculatedColsSvc?.applyStagedRemoval(column);
            } else if (column) {
                _removeUserColumn(beans, column, op.eventType);
            }
            continue;
        }
        if (op.type === 'updateCalculated') {
            beans.calculatedColsSvc?.updateCalculatedColumn(op.colId, op.update, op.expressionError);
            continue;
        }
        const source = colModel.getNonPivotColById(op.sourceColId);
        const copy = source && beans.duplicateColsSvc?.applyStagedCopy(source, op.eventType, op.colId);
        if (copy) {
            lastCopy = copy;
            copyEventType = op.eventType;
        }
    }
    if (copyEventType) {
        // made beside the column they copy, the copies a dropped copy left are then anchored as its removal leaves them
        beans.userColsSvc!.applyStagedAnchors(copyEventType);
    }
    return lastCopy;
}

function getColIds(columns: AgColumn[] | undefined): string[] {
    return columns ? columns.map((column) => column.colId) : [];
}

function getPivotPatchState(patch: ColumnState): boolean | undefined {
    return patch.pivot == null ? undefined : !!patch.pivot;
}

function getDraftFunctionColumnIds(
    draftColIds: string[] | undefined,
    liveColumns: AgColumn[] | undefined,
    columnStatePatches: Map<string, ColumnState> | undefined,
    getPatchState: (patch: ColumnState) => boolean | undefined
): string[] {
    const colIds = [...(draftColIds ?? liveColumns?.map((column) => column.colId) ?? [])];

    if (!columnStatePatches?.size) {
        return colIds;
    }

    const colIdsSet = new Set(colIds);
    for (const [colId, patch] of columnStatePatches) {
        const nextState = getPatchState(patch);
        if (nextState === undefined) {
            continue;
        }

        if (nextState) {
            if (!colIdsSet.has(colId)) {
                colIds.push(colId);
                colIdsSet.add(colId);
            }
            continue;
        }

        if (!colIdsSet.has(colId)) {
            continue;
        }

        colIdsSet.delete(colId);
        const index = colIds.indexOf(colId);
        if (index >= 0) {
            colIds.splice(index, 1);
        }
    }

    return colIds;
}

function syncPrimaryColDefOrderFromCurrentColumns(beans: BeanStub['beans']): void {
    const orderedPrimaryColumns = beans.colModel.colsList
        .filter((column) => isPrimaryColDefColumn(column))
        .map((column) => beans.colModel.getNonPivotCol(column.colId))
        .filter((column): column is AgColumn => !!column);
    syncPrimaryColDefOrder(beans, orderedPrimaryColumns);
}

function syncPrimaryColDefOrder(beans: BeanStub['beans'], orderedPrimaryColumns: AgColumn[]): void {
    const colDefList = beans.colModel.colDefList;
    if (colDefList.length === 0) {
        return;
    }

    const orderedSet = new Set(orderedPrimaryColumns);
    beans.colModel.replaceColDefList([
        ...orderedPrimaryColumns,
        ...colDefList.filter((col) => isPrimaryColDefColumn(col) && !orderedSet.has(col)),
    ]);
}

function getPrimaryColumnIds(beans: BeanStub['beans']): string[] {
    return getPrimaryColumns(beans).map((column) => column.colId);
}

function getPrimaryColumns(beans: BeanStub['beans']): AgColumn[] {
    return beans.colModel.colDefList.filter(isPrimaryColDefColumn);
}

function isPrimaryColDefColumn(column: AgColumn): boolean {
    if (!column.primary) {
        return false;
    }
    return !isColumnGroupAutoCol(column) && !isSpecialCol(column);
}

function nextSeq(sequence: number): number {
    return sequence + 1;
}

function mergeColumnStatePatch(state: DeferredState, patch: ColumnState): void {
    const columnState = ensureColumnStateDraft(state);
    const colId = patch.colId;
    const existing = columnState.patches.get(colId);
    columnState.patches.set(colId, existing ? { ...existing, ...patch } : patch);
    if (patch.aggFunc === null) {
        // a staged mode with a defaultAggFunc would re-add the column when the column-state op replays
        clearDeferredFunctionPatches(
            state,
            'showValuesAs',
            (patchColId, nextPatch) => patchColId === colId && nextPatch.showValuesAs != null
        );
    }
}

function normaliseShowValuesAs(value: ShowValuesAsStateValue): ShowValuesAs | null {
    if (value == null) {
        return null;
    }
    if (typeof value === 'string') {
        return { type: value };
    }
    const { type, params, precision } = value;
    const result: ShowValuesAs = { type };
    if (params !== undefined) {
        result.params = params;
    }
    if (precision !== undefined) {
        result.precision = precision;
    }
    return result;
}

function getLiveShowValuesAs(beans: StrategyBeans, column: AgColumn): ShowValuesAs | null {
    const showValuesAsSvc = beans.showValuesAsSvc;
    return showValuesAsSvc ? normaliseShowValuesAs(showValuesAsSvc.toColState(column)) : null;
}

function clearDeferredFunctionPatches(
    state: DeferredState,
    patchKey: 'rowGroup' | 'pivot' | 'aggFunc' | 'showValuesAs',
    shouldClear?: (colId: string, patch: ColumnState) => boolean
): void {
    const patches = state.columnState?.patches;
    if (!patches?.size) {
        return;
    }

    for (const [colId, patch] of patches) {
        if (!(patchKey in patch) || (shouldClear && !shouldClear(colId, patch))) {
            continue;
        }

        const nextPatch = { ...patch } as Partial<ColumnState>;
        delete nextPatch[patchKey];

        if (Object.keys(nextPatch).length === 1) {
            patches.delete(colId);
            continue;
        }

        patches.set(colId, nextPatch as ColumnState);
    }
}

function ensureColumnStateDraft(state: DeferredState): NonNullable<DeferredState['columnState']> {
    let { columnState } = state;
    if (!columnState) {
        columnState = {
            patches: new Map<string, ColumnState>(),
            seq: 0,
            eventType: 'toolPanelUi',
        };
        state.columnState = columnState;
    }
    return columnState;
}

function ensureAggFuncsDraft(state: DeferredState): NonNullable<DeferredState['aggFuncs']> {
    let { aggFuncs } = state;
    if (!aggFuncs) {
        aggFuncs = {
            values: new Map<string, ColAggFunc>(),
            seq: 0,
            eventType: 'toolPanelUi',
        };
        state.aggFuncs = aggFuncs;
    }
    return aggFuncs;
}
