import { _areEqual } from 'ag-stack';

import { doesMovePassMarryChildren, placeLockedColumns } from '../columnMove/columnMoveUtils';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import {
    _defaultPivotSort,
    _normalizeSortType,
    _resolvePivotSortFromColDef,
    getSortDefFromInput,
    isSortDirectionValid,
    isSortTypeValid,
    normalizeSortDirection,
} from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { ColAggFunc, IAggFunc } from '../entities/colDef';
import type { ShowValuesAsStateValue } from '../entities/colDef-showValuesAs';
import type { ColumnEventType, ColumnsResetEvent } from '../events';
import { _addGridCommonParams } from '../gridOptionsUtils';
import type { ColsStatePass } from '../interfaces/iColsService';
import type { ColumnPinnedSide, ColumnPinnedType } from '../interfaces/iColumn';
import type { SortDef, SortDirection, SortType } from '../interfaces/iSort';
import {
    _dispatchGroupHeaderNameChangedEvent,
    dispatchColumnPinnedEvent,
    dispatchColumnResizedEvent,
    dispatchColumnVisibleEvent,
} from './columnEventUtils';
import { _setColGroupHeaderNameOverride } from './columnGroups/columnGroupState';
import {
    GROUP_AUTO_COLUMN_ID,
    SELECTION_COLUMN_ID,
    _getColumnStateFromColDef,
    _toColumnId,
    getSortIndexFromColDef,
} from './columnUtils';

export interface ColumnStateParams {
    /** True if the column is hidden; a group column keeps the visibility the grid gives it */
    hide?: boolean | null;
    /** Width of the column in pixels */
    width?: number | null;
    /** Column's flex if flex is set */
    flex?: number | null;
    /** The sort direction of the column */
    sort?: SortDirection;
    /** The type of sort applied to the column */
    sortType?: SortType | null;
    /** The order of the sort, if sorting by many columns */
    sortIndex?: number | null;
    /** The aggregation function applied */
    aggFunc?: string | IAggFunc | null;
    /**
     * The position of this column in the order of value columns when aggregating in pivot mode.
     * When aggregating by a single column, any number can be used. When aggregating by multiple
     * columns, this determines the order (e.g. `0` for first, `1` for second).
     */
    valueIndex?: number | null;
    /** True if pivot active */
    pivot?: boolean | null;
    /** The order of the pivot, if pivoting by many columns */
    pivotIndex?: number | null;
    /** The sort direction applied to this column's pivot result columns. Isolated from `sort`. */
    pivotSort?: SortDirection;
    /** Set if column is pinned */
    pinned?: ColumnPinnedType;
    /** True if row group active */
    rowGroup?: boolean | null;
    /** The order of the row group, if grouping by many columns */
    rowGroupIndex?: number | null;
    /** The active "Show Values As" selection: the mode name, or the object form (with `params` / `precision`)
     *  for modes that take input. `null` clears it. */
    showValuesAs?: ShowValuesAsStateValue;
    /** User-edited header name overriding `colDef.headerName`. `null` reverts to the colDef value. */
    headerName?: string | null;
}

export interface ColumnState extends ColumnStateParams {
    /** ID of the column */
    colId: string;
}

export interface ApplyColumnStateParams {
    /** The state from `getColumnState` */
    state?: ColumnState[];
    /** Whether column order should be applied */
    applyOrder?: boolean;
    /** State to apply to columns where state is missing for those columns */
    defaultState?: ColumnStateParams;
}

/** Pre-mutation snapshot; `dispatchColStateChanges` diffs against it to fire the right column events. */
export interface ColumnStateChanges {
    /** The lists before the change, held as they are: a change replaces them, never edits one in place. */
    rowGroupColumns: AgColumn[] | undefined;
    pivotColumns: AgColumn[] | undefined;
    valueColumns: AgColumn[] | undefined;
    /** Per-column scalar snapshot keyed by colId; insertion order = capture order. */
    before: Map<string, ColumnStateBefore>;
    /** Pre-mutation `colsList` ref: unchanged ⇒ skip the O(n) diff (`moveColumns` reorders in place: `columnMoved`). */
    colsList: AgColumn[];
}

/** Minimal pre-apply snapshot: only the fields `dispatchColumnFieldChanges` diffs. */
interface ColumnStateBefore {
    width: number;
    hide: boolean;
    pinned: ColumnPinnedSide;
    sort: SortDirection;
    sortType: SortType | undefined;
    sortIndex: number | null;
    aggFunc: ColAggFunc;
    pivotSort: SortDirection | undefined;
}

/** One `applyColumnState` or reset: its options and its role services' records, new per call, so a throw leaks none. */
interface ColumnStatePass {
    readonly beans: BeanCollection;
    readonly defaultState: ColumnStateParams | undefined;
    readonly source: ColumnEventType;
    /** a width the state sets is not the user's */
    readonly leaveWidthOwnership: boolean;
    /** a primary column the state gives no `pivotSort` returns to its colDef's */
    readonly pivotSortFromColDef: boolean;
    readonly rowGroup: ColsStatePass;
    readonly pivot: ColsStatePass;
    readonly value: ColsStatePass;
}

function newColumnStatePass(
    beans: BeanCollection,
    defaultState: ColumnStateParams | undefined,
    source: ColumnEventType,
    leaveWidthOwnership: boolean,
    pivotSortFromColDef: boolean
): ColumnStatePass {
    return {
        beans,
        defaultState,
        source,
        leaveWidthOwnership,
        pivotSortFromColDef,
        rowGroup: { order: null, changed: false, decided: null },
        pivot: { order: null, changed: false, decided: null },
        value: { order: null, changed: false, decided: null },
    };
}

/** Updates hide/sort/sortIndex/pinned/flex. Per field: `null`/empty clears, only `undefined` is skipped. */
export const updateSomeColumnState = (
    beans: BeanCollection,
    column: AgColumn,
    hide: boolean | null | undefined,
    sort: SortDirection | SortDef | undefined,
    sortIndex: number | null | undefined,
    pinned: boolean | 'left' | 'right' | null | undefined,
    flex: number | null | undefined,
    source: ColumnEventType
): void => {
    const { sortSvc, pinnedCols, colFlex } = beans;
    // an auto group column's visibility is the grid's: always shown, or by groupHideColumnsUntilExpanded
    if (hide !== undefined && column.colKind !== 'auto-group') {
        column.setVisible(!hide, source);
    }
    sortSvc.updateColSort(column, sort, source);
    if (sortIndex !== undefined) {
        sortSvc.setColSortIndex(column, sortIndex, source);
    }
    if (pinned !== undefined) {
        pinnedCols?.setColPinned(column, pinned, source);
    }
    if (flex !== undefined) {
        colFlex?.setColFlex(column, flex, source);
    }
};

/** Show/hide columns — skips the full `_applyColumnState` rebuild (visibility can't change colsList membership/order).
 *  Never changes auto group cols; `filterLockedColumns` (UI paths) also skips `lockVisible` ones.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _setColsVisible(
    beans: BeanCollection,
    keys: (string | AgColumn)[],
    visible = false,
    source: ColumnEventType,
    filterLockedColumns = false
): void {
    const { colModel, syncSvc } = beans;
    let changed: AgColumn[] | null = null;
    syncSvc.beginUpdate();
    try {
        for (let i = 0, len = keys.length; i < len; ++i) {
            const key = keys[i];
            const col = typeof key === 'string' ? colModel.getCol(key) : key;
            if (
                col === undefined ||
                (filterLockedColumns ? isColVisibilityLockedInUi(col) : col.colKind === 'auto-group')
            ) {
                continue;
            }
            if (col.visible !== visible) {
                col.setVisible(visible, source);
                changed ??= [];
                changed.push(col);
            }
        }
        if (changed) {
            const { colAnimation, visibleCols } = beans;
            colAnimation?.start();
            colAnimation?.startWidthAnimation();
            colModel.refreshColsDerivedState();
            visibleCols.refresh(source, false);
            visibleCols.stageEverythingChanged(source);
            dispatchColumnVisibleEvent(beans.eventSvc, changed, source);
        }
    } finally {
        syncSvc.endUpdate();
    }
}

/** Whether a UI show or hide (`_setColsVisible` with `filterLockedColumns`) leaves the column as it is. */
export function isColVisibilityLockedInUi(col: AgColumn): boolean {
    return !!col.colDef.lockVisible || col.colKind === 'auto-group';
}

/** Apply `ColumnState` across two passes, then — once for the whole operation — re-order, refresh the
 *  visible cols and dispatch the resulting events. Returns `true` if every provided state matched a column.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _applyColumnState(
    beans: BeanCollection,
    params: ApplyColumnStateParams,
    source: ColumnEventType,
    leaveWidthOwnership = false,
    /** a primary column the state gives no `pivotSort` returns to its colDef's */
    pivotSortFromColDef = false,
    /** taken by a caller, in its column update, before the changes it made ahead of this state */
    taken?: ColumnStateChanges
): boolean {
    const syncSvc = beans.syncSvc;
    syncSvc.beginUpdate(source);
    try {
        const { colModel, calculatedColsSvc, selectionColSvc, autoColSvc, rowNumbersSvc, colAnimation } = beans;
        const state = params.state;
        if (state && !Array.isArray(state)) {
            beans.log.warn(32); // state is not an array
            return false;
        }
        colAnimation?.start();

        // Via the calc svc, re-add the calc cols this state names that a reset parked: a state op raises no calc events
        if (state && calculatedColsSvc?.restoreDynamicColumnDefs(state)) {
            calculatedColsSvc.refreshDynamicColumns(source);
        }

        const providedCols = colModel.colDefList;
        if (!providedCols.length && !selectionColSvc?.column && !rowNumbersSvc?.column && !autoColSvc?.columns.length) {
            return false;
        }

        colAnimation?.startWidthAnimation();
        // Capture once, before any mutation: the single dispatch below diffs the whole operation.
        const stateChanges = taken ?? captureColumnStateChanges(beans);
        const pass = newColumnStatePass(beans, params.defaultState, source, leaveWidthOwnership, pivotSortFromColDef);

        // Pass 1 — primary cols. Structural: the column model assembles the columns again where the state needs it.
        let unmatched = applyStateToCols(pass, state ?? null, providedCols, true);

        // Pass 2 — leftover states/defaults land on pass 1's pivot-result cols. Non-structural, no `refreshCols`.
        if (unmatched !== null || params.defaultState) {
            unmatched = applyStateToCols(pass, unmatched, beans.pivotResultCols?.pivotCols, false);
        }

        rankNewGroupColSorts(beans, params, stateChanges.before, source);

        // Finalize once: re-order, single visible-cols refresh, single everything-changed + dispatch.
        finalizeChange(beans, params, source, stateChanges);

        return unmatched === null; // true ⇒ every provided state matched a column
    } finally {
        syncSvc.endUpdate();
    }
}

/** Apply `states` to `existingColumns` (by colId); the primary pass also runs the structural changes.
 *  Ordering/refresh/dispatch happen once in the caller. Returns the unmatched states (`null` if all matched). */
function applyStateToCols(
    pass: ColumnStatePass,
    states: ColumnState[] | null,
    existingColumns: AgColumn[] | null | undefined,
    primaryPass: boolean
): ColumnState[] | null {
    const colModel = pass.beans.colModel;
    const defaultState = pass.defaultState;
    let autoColStates: ColumnState[] | null = null;
    let selectionColStates: ColumnState[] | null = null;
    let unmatchedStates: ColumnState[] | null = null;
    const matched: Set<AgColumn> | null = defaultState ? new Set() : null;

    if (states) {
        for (let i = 0, len = states.length; i < len; ++i) {
            const state = states[i];
            const colId = _toColumnId(state.colId);
            let column: AgColumn | null | undefined;

            if (colId != null) {
                if (primaryPass) {
                    column = colModel.getNonPivotColById(colId);
                } else {
                    // Pivot-result pass: only match generated pivot cols (those carrying pivotKeys).
                    const col = colModel.getCol(colId);
                    column = col?.colDef.pivotKeys == null ? null : col;
                }
                // Service cols are (re)created by the refresh: their states go to `syncServiceColumnsWithState`, not
                // `unmatchedStates` (which would force the pivot pass); a user col's id may share their prefix.
                const kind = column?.colKind;
                if (kind === undefined || kind === 'auto-group' || kind === 'selection') {
                    if (colId.startsWith(GROUP_AUTO_COLUMN_ID)) {
                        autoColStates ??= [];
                        autoColStates.push(state);
                        continue;
                    }
                    if (colId.startsWith(SELECTION_COLUMN_ID)) {
                        selectionColStates ??= [];
                        selectionColStates.push(state);
                        continue;
                    }
                }
            }

            if (!column) {
                unmatchedStates ??= [];
                unmatchedStates.push(state);
            } else {
                applyFieldState(pass, column, state);
                matched?.add(column);
            }
        }
    }

    // Cols not named in `state` get `defaultState` (loop skipped when none supplied or no cols).
    if (matched !== null && existingColumns) {
        for (let i = 0, len = existingColumns.length; i < len; ++i) {
            const col = existingColumns[i];
            if (!matched.has(col)) {
                applyFieldState(pass, col, null);
            }
        }
    }

    // Only the primary pass is structural (rowGroup/pivot membership, service cols, sort/refresh/sync).
    if (primaryPass) {
        applyStructuralStateChanges(pass, autoColStates, selectionColStates);
    }

    return unmatchedStates;
}

/** A group column the state sorts without a priority, unsorted before, ranks after the other sorts, as a click does. */
function rankNewGroupColSorts(
    beans: BeanCollection,
    params: ApplyColumnStateParams,
    before: Map<string, ColumnStateBefore>,
    source: ColumnEventType
): void {
    const { sortSvc, showRowGroupCols } = beans;
    const groupCols = showRowGroupCols?.columns;
    const { state, defaultState } = params;
    let last: AgColumn[] | null = null;
    for (let i = 0, len = groupCols?.length ?? 0; i < len; ++i) {
        const col = groupCols![i];
        const item = state?.find((s) => _toColumnId(s.colId) === col.colId);
        const sort = orDefault(item?.sort, defaultState?.sort);
        if (
            sort &&
            orDefault(item?.sortIndex, defaultState?.sortIndex) === undefined &&
            !before.get(col.colId)?.sort &&
            hasSortTakers(beans, col)
        ) {
            last ??= [];
            last.push(col);
        }
    }
    if (last !== null) {
        sortSvc.rankSorts(last, source);
    }
}

/** Whether a row grouped column has the group column's sort. */
const hasSortTakers = (beans: BeanCollection, groupCol: AgColumn): boolean =>
    !!beans.showRowGroupCols
        ?.getSourceColumnsForGroupColumn(groupCol)
        ?.some((col) => beans.sortSvc.getSortOwner(col) === groupCol);

/** Primary-pass tail: order row-group/pivot cols, refresh the cols, then sync the service cols. */
function applyStructuralStateChanges(
    pass: ColumnStatePass,
    autoColStates: ColumnState[] | null,
    selectionColStates: ColumnState[] | null
): void {
    const { beans, source } = pass;
    const { autoColSvc, selectionColSvc, rowGroupColsSvc, pivotColsSvc, valueColsSvc } = beans;

    // Before the columns are assembled: the auto cols and the pivot result order are read from `service.columns`.
    rowGroupColsSvc?.sortByPendingState(source, pass.rowGroup);
    pivotColsSvc?.sortByPendingState(source, pass.pivot);
    valueColsSvc?.sortByPendingState(source, pass.value);

    beans.colModel.refreshColsForState(source);

    const selectionCol = selectionColSvc?.column;
    const autoCols = autoColSvc?.columns ?? [];
    syncServiceColumnsWithState(pass, autoColStates, autoCols);
    syncServiceColumnsWithState(pass, selectionColStates, selectionCol ? [selectionCol] : []);
}

/** Sync service cols (auto/selection) post-refresh: apply each state to its matching `serviceCols` entry,
 *  and `defaultState` to the rest. `serviceCols` is read-only. */
function syncServiceColumnsWithState(
    pass: ColumnStatePass,
    colStates: ColumnState[] | null,
    serviceCols: readonly AgColumn[]
): void {
    let matched: Set<AgColumn> | null = null;
    if (colStates !== null) {
        matched = new Set<AgColumn>();
        for (let s = 0, sLen = colStates.length; s < sLen; ++s) {
            const stateItem = colStates[s];
            const stateColId = stateItem.colId;
            for (let i = 0, len = serviceCols.length; i < len; ++i) {
                const sc = serviceCols[i];
                if (sc.colId === stateColId) {
                    matched.add(sc);
                    applyFieldState(pass, sc, stateItem);
                    break;
                }
            }
        }
    }
    // Service cols with no matching state get `defaultState`; skipped entirely when none supplied.
    if (pass.defaultState) {
        for (let i = 0, len = serviceCols.length; i < len; ++i) {
            const c = serviceCols[i];
            if (!matched?.has(c)) {
                applyFieldState(pass, c, null);
            }
        }
    }
}

/** Applies each column's stateful attributes from its colDef; the caller's update refreshes and raises events. */
export function applyColDefStateToCols(
    beans: BeanCollection,
    cols: readonly AgColumn[],
    source: ColumnEventType
): void {
    const pass = newColumnStatePass(beans, undefined, source, true, false);
    for (let i = 0, len = cols.length; i < len; ++i) {
        const col = cols[i];
        applyFieldState(pass, col, _getColumnStateFromColDef(beans, col.colDef, col.colId));
    }
}

/** Apply one `ColumnState`/`defaultState` to a column: field state always; membership only for primary cols. */
function applyFieldState(pass: ColumnStatePass, column: AgColumn, stateItem: ColumnState | null): void {
    const { beans, defaultState, source } = pass;
    // `orDefault` falls back only on `undefined` — an explicit `null` is kept, so state can clear a property.
    const flex = orDefault(stateItem?.flex, defaultState?.flex);
    const maybeSortDir = orDefault(stateItem?.sort, defaultState?.sort);
    const maybeSortType = orDefault(stateItem?.sortType, defaultState?.sortType);
    const isSortUpdate = isSortDirectionValid(maybeSortDir) || isSortTypeValid(maybeSortType);
    // Direction alone → default sort type; both must be provided to preserve a specific sort type.
    const newSortDef = isSortUpdate
        ? { type: _normalizeSortType(maybeSortType), direction: normalizeSortDirection(maybeSortDir) }
        : undefined;

    updateSomeColumnState(
        beans,
        column,
        orDefault(stateItem?.hide, defaultState?.hide),
        newSortDef,
        orDefault(stateItem?.sortIndex, defaultState?.sortIndex),
        orDefault(stateItem?.pinned, defaultState?.pinned),
        undefined,
        source
    );

    // a pinned column never flexes, so it takes the width whatever its flex; the flex goes after, as a width clears it
    if (flex == null || column.pinned) {
        const width = orDefault(stateItem?.width, defaultState?.width);
        if (width != null) {
            // Apply width only if valid (>= min), else keep the old width.
            const minColWidth = column.colDef.minWidth ?? beans.environment.getDefaultColumnMinWidth();
            if (minColWidth != null && width >= minColWidth) {
                // a width is the user's, unless the caller applies a column definition's or keeps the column's own
                if (!pass.leaveWidthOwnership) {
                    column.setUserSized(true);
                }
                column.setActualWidth(width, source);
            }
        }
    }
    if (flex !== undefined) {
        beans.colFlex?.setColFlex(column, flex, source);
    }

    const headerName = orDefault(stateItem?.headerName, defaultState?.headerName);
    if (headerName !== undefined) {
        column.setHeaderNameOverride(headerName, source);
    }

    // Membership is for primary user cols only — never auto-group (primary, but generated) or non-primary cols.
    if (column.colKind === 'auto-group' || !column.primary) {
        return;
    }

    beans.valueColsSvc?.syncColState(column, stateItem, defaultState, source, pass.value);
    beans.rowGroupColsSvc?.syncColState(column, stateItem, defaultState, source, pass.rowGroup);
    beans.pivotColsSvc?.syncColState(column, stateItem, defaultState, source, pass.pivot);
    beans.showValuesAsSvc?.syncColState(column, stateItem, defaultState, source, pass.value);

    // Pivot sort is isolated from `sort` - applied directly, never routed through the sort service.
    const maybePivotSort = orDefault(stateItem?.pivotSort, defaultState?.pivotSort);
    if (maybePivotSort !== undefined) {
        column.pivotSort = normalizeSortDirection(maybePivotSort);
    } else if (pass.pivotSortFromColDef) {
        column.pivotSort = _resolvePivotSortFromColDef(column.colDef);
    }
}

/** Reset all columns to the state declared in their colDefs (`initial*`/explicit), re-apply the colDef
 *  order, and fire `columnsReset`.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _resetColumnState(beans: BeanCollection, source: ColumnEventType): void {
    const { syncSvc, rowNumbersSvc, eventSvc, gos } = beans;
    syncSvc.beginUpdate();
    try {
        beans.colAnimation?.start();
        const { colModel, autoColSvc, selectionColSvc, calculatedColsSvc } = beans;
        const { rowGroupColsSvc, pivotColsSvc, valueColsSvc } = beans;

        // Restores the original calc cols with no calc events, before `clear()`: parking reads its user-column entries
        const dynamicColsReset = calculatedColsSvc?.resetDynamicColumnDefs(true) ?? false;
        const userColumnsCleared = beans.userColumnSvc?.clear() ?? false;
        if (calculatedColsSvc) {
            if (dynamicColsReset || userColumnsCleared) {
                calculatedColsSvc.refreshDynamicColumns(source);
            }
        } else if (userColumnsCleared) {
            colModel.rebuildCols(source);
        }

        // One state per column: `colDefList` is `colDefTree`'s flat leaf set (same count), sizing the array exactly.
        const selectionCol = selectionColSvc?.column ?? null;
        const rowNumbersCol = rowNumbersSvc?.column ?? null;
        const serviceColsLen = (selectionCol ? 1 : 0) + (rowNumbersCol ? 1 : 0);
        const initialAutoCols = autoColSvc?.columns;
        const initialAutoLen = initialAutoCols?.length ?? 0;
        if (!colModel.colDefList.length && !serviceColsLen && !initialAutoLen) {
            return;
        }
        const columnStates: ColumnState[] = new Array(initialAutoLen + serviceColsLen + colModel.colDefList.length);
        let stateIdx = 0;
        const addColState = (col: AgColumn) => {
            const stateItem = getColumnStateFromColDef(beans, col);
            stateItem.sortIndex ??= null; // clears every index the colDef does not give, reported per column as before
            // row groups, pivots and value columns are extracted below, as on a new grid
            stateItem.rowGroup = undefined;
            stateItem.rowGroupIndex = undefined;
            stateItem.pivot = undefined;
            stateItem.pivotIndex = undefined;
            stateItem.aggFunc = undefined;
            stateItem.valueIndex = undefined;
            columnStates[stateIdx++] = stateItem;
        };

        if (initialAutoCols) {
            for (let i = 0; i < initialAutoLen; ++i) {
                addColState(initialAutoCols[i]);
            }
        }
        if (selectionCol) {
            addColState(selectionCol);
        }
        if (rowNumbersCol) {
            addColState(rowNumbersCol);
            // its width is the row numbers fit's: _resetColumnState refits it once this state is applied
            columnStates[stateIdx - 1].width = undefined;
        }
        // Captured before any mutation, the value extract's aggFunc writes included: one dispatch diffs the whole reset.
        const stateChanges = captureColumnStateChanges(beans);
        // Leaves in colDef declaration order (stable; colDefList can be permuted by a tool-panel reorder).
        forEachColTreeLeaf(colModel.colDefTree, (col) => {
            addColState(col);
            rowGroupColsSvc?.extractCol(col, true, source);
            pivotColsSvc?.extractCol(col, true, source);
            valueColsSvc?.extractCol(col, true, source);
        });

        beans.colAnimation?.startWidthAnimation();
        rowGroupColsSvc?.commitExtract(source, true, false);
        pivotColsSvc?.commitExtract(source, true, false);
        valueColsSvc?.commitExtract(source, true, false);

        // Apply field state; the structural pass (re)creates auto/service cols. No dispatch yet.
        applyStateToCols(
            newColumnStatePass(beans, undefined, source, true, true),
            columnStates,
            colModel.colDefList,
            true
        );

        // every column returns to its column definition, so no width the user sized stays theirs
        const allCols = colModel.getAllCols();
        for (let i = 0, len = allCols.length; i < len; ++i) {
            allCols[i].resetWidthOwnership();
        }

        // Order from the now-current service cols: auto cols may have been recreated above (their colIds change
        // with the row-group set), so use the post-apply instances, not the pre-apply ids in `columnStates`.
        const autoCols = autoColSvc?.columns;
        const autoColsLen = autoCols?.length ?? 0;
        const orderState = new Array<ColumnState>(serviceColsLen + autoColsLen + colModel.colDefList.length);
        let orderIdx = 0;
        if (rowNumbersCol) {
            orderState[orderIdx++] = { colId: rowNumbersCol.colId };
        }
        if (selectionCol) {
            orderState[orderIdx++] = { colId: selectionCol.colId };
        }
        for (let i = 0; i < autoColsLen; ++i) {
            orderState[orderIdx++] = { colId: autoCols![i].colId };
        }
        forEachColTreeLeaf(colModel.colDefTree, (col) => {
            orderState[orderIdx++] = { colId: col.colId };
        });

        // Group header names live outside column state, so clear their overrides here too.
        const groupOverrides = colModel.groupHeaderNameOverrides;
        if (groupOverrides.size) {
            for (const groupId of Array.from(groupOverrides.keys())) {
                _setColGroupHeaderNameOverride(beans, groupId, null);
            }
            _dispatchGroupHeaderNameChangedEvent(eventSvc, null, source);
        }

        // Re-order + refresh + dispatch once, over the final (ordered) structure.
        finalizeChange(beans, { state: orderState, applyOrder: true }, source, stateChanges);
        syncSvc.flushChanges();
        // fitted, as a new row numbers column is, to the rows the reset leaves: one resize, with its column events
        rowNumbersSvc?.resetColumnState(source);
    } finally {
        syncSvc.endUpdate();
    }
    // after the update's column and layout events: the reset's last event
    eventSvc.dispatchEvent(_addGridCommonParams<ColumnsResetEvent>(gos, { type: 'columnsReset', source }));
}

/** Shared tail of a state change: apply order, refresh visible cols once, dispatch the diffed events.
 *  Separate so {@link _resetColumnState} can build its order from the post-apply (recreated) service cols. */
function finalizeChange(
    beans: BeanCollection,
    params: ApplyColumnStateParams,
    source: ColumnEventType,
    changes: ColumnStateChanges
): void {
    orderLiveColsLikeState(beans, params);
    const visibleCols = beans.visibleCols;
    visibleCols.refresh(source, false);
    visibleCols.stageEverythingChanged(source);
    dispatchColStateChanges(beans, source, changes);
}

/** Reorder `colsList`: state-ordered cols first, rest after (auto-group at front), locked cols at the edges.
 *  Runs post-rebuild, so `col.inColsList` is the live-membership source (`false` for parked pivot primaries). */
function orderLiveColsLikeState(beans: BeanCollection, params: ApplyColumnStateParams): void {
    const colModel = beans.colModel;
    const state = params.state;
    if (!params.applyOrder || !state || !colModel.ready) {
        return;
    }

    const colsById = colModel.colsById;
    const currentList = colModel.colsList;
    const consumed = new Set<AgColumn>();
    const newOrder: AgColumn[] = [];

    // Pass 1: state-ordered cols that are currently displayed (deduped via `consumed`).
    for (let i = 0, len = state.length; i < len; ++i) {
        const colId = state[i].colId;
        if (colId == null) {
            continue;
        }
        const col = colsById[colId];
        if (col != null && col.inColsList && !consumed.has(col)) {
            newOrder.push(col);
            consumed.add(col);
        }
    }

    // Pass 2: remaining displayed cols in `colsList` order; auto-group cols collect separately to re-seat below.
    let autoGroupMissed: AgColumn[] | null = null;
    for (let i = 0, len = currentList.length; i < len; ++i) {
        const col = currentList[i];
        if (consumed.has(col)) {
            continue;
        }
        if (col.colKind === 'auto-group') {
            autoGroupMissed ??= [];
            autoGroupMissed.push(col);
        } else {
            newOrder.push(col);
        }
    }

    if (autoGroupMissed !== null) {
        insertMissedAutoGroupCols(newOrder, autoGroupMissed);
    }

    // The reorder above ignored lockPosition, so re-place locked cols here.
    const finalOrder = placeLockedColumns(newOrder, beans.gos);
    if (_areEqual(finalOrder, currentList)) {
        return;
    }
    if (colModel.hasMarryChildren && !doesMovePassMarryChildren(finalOrder, colModel.colsTree)) {
        beans.log.warn(39);
        return;
    }
    beans.calculatedColsSvc?.markPlacedByOrder(finalOrder, 0, finalOrder.length);
    colModel.colsList = finalOrder;
    colModel.markColsListIndexDirty();
}

/** In place: seat the missed auto-group cols right after `newOrder`'s last auto-group col (at the head
 *  when it has none), shifting the tail right — no new array. */
function insertMissedAutoGroupCols(newOrder: AgColumn[], autoGroupMissed: AgColumn[]): void {
    let insertAt = 0; // head when no auto-group col is present
    for (let i = 0, len = newOrder.length; i < len; ++i) {
        if (newOrder[i].colKind === 'auto-group') {
            insertAt = i + 1;
        }
    }
    const missedLen = autoGroupMissed.length;
    for (let i = newOrder.length - 1; i >= insertAt; --i) {
        newOrder[i + missedLen] = newOrder[i];
    }
    for (let i = 0; i < missedLen; ++i) {
        newOrder[insertAt + i] = autoGroupMissed[i];
    }
}

/** Snapshot column state before a mutation. Pair with {@link dispatchColStateChanges} after the
 *  mutation to fire the resulting events. Used by both apply-column-state and apply-new-column-defs.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function captureColumnStateChanges(beans: BeanCollection): ColumnStateChanges {
    const { rowGroupColsSvc, pivotColsSvc, valueColsSvc, colModel } = beans;
    beans.sortSvc.getSortedCols(); // the sort priority saved first, so the event diff compares saved priorities
    const cols = colModel.getColsInStateOrder();
    const before = new Map<string, ColumnStateBefore>();
    for (let i = 0, len = cols.length; i < len; ++i) {
        const column = cols[i];
        const sortDef = column.getSortDef();
        const direction = sortDef?.direction ?? null;
        before.set(column.colId, {
            width: column.actualWidth,
            hide: !column.visible,
            pinned: column.pinned,
            sort: direction,
            sortType: direction ? sortDef!.type : undefined,
            sortIndex: beans.sortSvc.getReportedSortIndex(column) ?? null,
            aggFunc: column.aggregationActive ? column.aggFunc : null,
            pivotSort: column.pivotSort,
        });
    }
    return {
        rowGroupColumns: rowGroupColsSvc?.columns,
        pivotColumns: pivotColsSvc?.columns,
        valueColumns: valueColsSvc?.columns,
        before,
        colsList: colModel.colsList,
    };
}

/** Diff current column state against a {@link captureColumnStateChanges} snapshot and dispatch the changed
 *  column events (value/resize/pin/visible/sort/rowGroup/pivot/moved). */
export function dispatchColStateChanges(
    beans: BeanCollection,
    source: ColumnEventType,
    changes: ColumnStateChanges
): void {
    const rowGroupCols = beans.rowGroupColsSvc?.columns;
    const pivotCols = beans.pivotColsSvc?.columns;
    dispatchColumnListChanged(beans, source, 'columnRowGroupChanged', changes.rowGroupColumns, rowGroupCols);
    dispatchColumnListChanged(beans, source, 'columnPivotChanged', changes.pivotColumns, pivotCols);
    const valueCols = beans.valueColsSvc?.columns;
    const valueListBefore = areSameColIds(changes.valueColumns, valueCols) ? null : (changes.valueColumns ?? []);
    dispatchColumnFieldChanges(beans, source, changes.before, valueListBefore, valueCols);
    // after the rows' refresh when it rebuilds the pivot result columns
    const rowChanges = beans.syncSvc.changes.rowChanges;
    if (beans.colModel.pivotMode && rowChanges.isColumnsChange()) {
        rowChanges.columnsMoved ??= { source, changes };
    } else {
        dispatchColumnMoved(beans, source, changes);
    }
}

/** Fire `columnRowGroupChanged`/`columnPivotChanged` with {@link addListChanges}' cols when the col list changed. */
function dispatchColumnListChanged(
    beans: BeanCollection,
    source: ColumnEventType,
    eventType: 'columnPivotChanged' | 'columnRowGroupChanged',
    before: AgColumn[] | undefined,
    after: AgColumn[] | undefined
): void {
    if (!areSameColIds(before, after)) {
        beans.colModel.dispatchColumnChangedEvent(eventType, addListChanges(null, before, after), source);
    }
}

/** Single pass over all cols, bucketing per-field changes against the before-snapshot, then firing one
 *  event per non-empty bucket (value/resize/pin/visible/sort). */
function dispatchColumnFieldChanges(
    beans: BeanCollection,
    source: ColumnEventType,
    before: Map<string, ColumnStateBefore>,
    valueListBefore: AgColumn[] | null,
    valueCols: AgColumn[] | undefined
): void {
    const { eventSvc, sortSvc } = beans;
    beans.visibleCols.flushLayout(); // the widths read below are the layout's flex widths
    sortSvc.getSortedCols(); // priorities saved first, so a state giving back the same one raises no sortChanged
    const allCols = beans.colModel.getAllCols();
    let changedValues: AgColumn[] | null = null;
    let changedResizes: AgColumn[] | null = null;
    let changedPinned: AgColumn[] | null = null;
    let changedVisible: AgColumn[] | null = null;
    let changedSort: AgColumn[] | null = null;
    let changedPivotSort: AgColumn[] | null = null;
    for (let i = 0, len = allCols.length; i < len; ++i) {
        const col = allCols[i];
        const cs = before.get(col.colId);
        if (!cs) {
            continue;
        }
        if (cs.width != col.actualWidth) {
            changedResizes ??= [];
            changedResizes.push(col);
        }
        if (cs.pinned != col.pinned) {
            changedPinned ??= [];
            changedPinned.push(col);
        }
        if (cs.hide == col.visible) {
            changedVisible ??= [];
            changedVisible.push(col);
        }
        if (isAggChanged(col, cs)) {
            changedValues ??= [];
            changedValues.push(col);
        }
        if (isSortChanged(col, cs)) {
            changedSort ??= [];
            changedSort.push(col);
        }
        if (cs.pivotSort !== col.pivotSort && col.pivotActive) {
            changedPivotSort ??= [];
            changedPivotSort.push(col);
        }
    }
    if (valueListBefore) {
        changedValues = addListChanges(changedValues, valueListBefore, valueCols);
    }
    if (changedValues) {
        beans.colModel.dispatchColumnChangedEvent('columnValueChanged', changedValues, source);
    }
    if (changedResizes) {
        dispatchColumnResizedEvent(eventSvc, changedResizes, true, source);
    }
    if (changedPinned) {
        dispatchColumnPinnedEvent(eventSvc, changedPinned, source);
        beans.pinnedCols?.keepPinnedColumnsNarrowerThanViewport(undefined);
    }
    if (changedVisible) {
        dispatchColumnVisibleEvent(eventSvc, changedVisible, source);
    }
    if (changedSort) {
        sortSvc.reportSortChanges(source, changedSort);
    }
    // Pivot sort is isolated from sort - a pivotSort change fires columnPivotChanged to rebuild pivot columns.
    if (changedPivotSort) {
        beans.colModel.dispatchColumnChangedEvent('columnPivotChanged', changedPivotSort, source);
    }
}

/** `changed` plus the role cols removed or at another index, then those added, as the role's set API lists them. */
function addListChanges(
    changed: AgColumn[] | null,
    before: AgColumn[] | undefined,
    after: AgColumn[] | undefined
): AgColumn[] {
    const res = new Set(changed);
    const beforeSet = new Set(before);
    let i = 0;
    for (const col of beforeSet) {
        if (after?.[i] !== col) {
            res.add(col);
        }
        ++i;
    }
    for (const col of after ?? []) {
        if (beforeSet.has(col)) {
            continue;
        }
        res.add(col);
    }
    return Array.from(res);
}

/** Fire `columnMoved` for cols whose position changed vs others in both snapshots: compares before-order
 *  (Map insertion order) against current order position-by-position; a slot mismatch means that col moved. */
export function dispatchColumnMoved(beans: BeanCollection, source: ColumnEventType, changes: ColumnStateChanges): void {
    const colModel = beans.colModel;
    const after = colModel.colsList;
    if (after === changes.colsList) {
        return; // Same array ref => order untouched (`moveColumns`, the one in-place reorder, raises `columnMoved`)
    }
    const before = changes.before;
    const colsById = colModel.colsById;

    // Intersection in before-order (Map insertion order = capture order).
    let beforeCommon: AgColumn[] | undefined;
    for (const colId of before.keys()) {
        const col = colsById[colId];
        if (col?.inColsList) {
            beforeCommon ??= [];
            beforeCommon.push(col);
        }
    }
    if (!beforeCommon) {
        return;
    }

    let commonIdx = 0;
    let movedColumns: AgColumn[] | undefined;
    const commonLen = beforeCommon.length;
    for (let i = 0, len = after.length; i < len && commonIdx < commonLen; ++i) {
        const col = after[i];
        if (before.has(col.colId)) {
            // Same intersection slot in before-order vs after-order — a ref mismatch means it moved.
            const beforeCol = beforeCommon[commonIdx++];
            if (beforeCol !== col) {
                movedColumns ??= [];
                movedColumns.push(beforeCol);
            }
        }
    }

    if (movedColumns) {
        beans.eventSvc.dispatchEvent({
            type: 'columnMoved',
            columns: movedColumns,
            column: movedColumns.length === 1 ? movedColumns[0] : null,
            finished: true,
            source,
        });
    }
}

export const _getColumnState = (beans: BeanCollection): ColumnState[] => {
    const colModel = beans.colModel;
    if (!colModel.isAlive()) {
        return [];
    }
    beans.sortSvc.getSortedCols(); // the sort priority saved first, so the first read reports it
    const cols = colModel.getColsInStateOrder();
    const defaultPivotSort = _defaultPivotSort(beans);
    const res = new Array<ColumnState>(cols.length);
    for (let i = 0, len = cols.length; i < len; ++i) {
        const column = cols[i];
        const rowGroupActive = column.rowGroupActive;
        const pivotActive = column.pivotActive;
        const sortDef = column.getSortDef();
        const direction = sortDef?.direction ?? null;
        res[i] = {
            colId: column.colId,
            width: column.actualWidth,
            hide: !column.visible,
            pinned: column.pinned,
            sort: direction,
            sortType: direction ? (sortDef!.type ?? null) : null,
            sortIndex: beans.sortSvc.getReportedSortIndex(column) ?? null,
            aggFunc: column.aggregationActive ? column.aggFunc : null,
            valueIndex: column.aggregationActive ? column.aggregationActiveIndex : null,
            rowGroup: rowGroupActive,
            rowGroupIndex: rowGroupActive ? column.rowGroupActiveIndex : null,
            pivot: pivotActive,
            pivotIndex: pivotActive ? column.pivotActiveIndex : null,
            pivotSort: column.pivotSort === undefined ? defaultPivotSort : column.pivotSort,
            flex: column.flex ?? null,
            showValuesAs: beans.showValuesAsSvc?.toColState(column) ?? null,
            headerName: column.headerNameOverride,
        };
    }
    return res;
};

export function getColumnStateFromColDef(beans: BeanCollection, column: AgColumn): ColumnState {
    const colDef = column.colDef;
    const sortDef = getSortDefFromInput(colDef.sort ?? colDef.initialSort ?? null);
    const rowGroupIndex: number | null = colDef.rowGroupIndex ?? colDef.initialRowGroupIndex ?? null;
    let rowGroup: boolean | null = colDef.rowGroup ?? colDef.initialRowGroup ?? null;
    if (rowGroupIndex == null && rowGroup === false) {
        rowGroup = null; // normalise: no index + not grouped → null
    }
    const pivotIndex: number | null = colDef.pivotIndex ?? colDef.initialPivotIndex ?? null;
    let pivot: boolean | null = colDef.pivot ?? colDef.initialPivot ?? null;
    if (pivotIndex == null && pivot === false) {
        pivot = null; // normalise: no index + not pivoted → null
    }
    return {
        colId: column.colId,
        sort: sortDef.direction,
        sortType: sortDef.type,
        sortIndex: getSortIndexFromColDef(colDef),
        hide: colDef.hide ?? colDef.initialHide ?? null,
        pinned: colDef.pinned ?? colDef.initialPinned ?? null,
        width: colDef.width ?? colDef.initialWidth ?? null,
        flex: colDef.flex ?? colDef.initialFlex ?? null,
        rowGroup,
        rowGroupIndex,
        pivot,
        pivotIndex,
        pivotSort: _resolvePivotSortFromColDef(colDef),
        aggFunc: colDef.aggFunc ?? colDef.initialAggFunc ?? null,
        valueIndex: colDef.valueIndex ?? colDef.initialValueIndex ?? null,
        showValuesAs: beans.showValuesAsSvc?.colDefSelection(colDef) ?? null,
        headerName: null,
    };
}

const orDefault = <T>(stateValue: T | null | undefined, defaultValue: T | undefined): T | null | undefined =>
    stateValue !== undefined ? stateValue : defaultValue;

/** Invoke `cb` for each leaf column of a built col tree, in declaration order. */
const forEachColTreeLeaf = (nodes: (AgColumn | AgProvidedColumnGroup)[], cb: (col: AgColumn) => void): void => {
    for (let i = 0, len = nodes.length; i < len; ++i) {
        const node = nodes[i];
        const children = (node as Partial<AgProvidedColumnGroup>).children;
        if (children) {
            forEachColTreeLeaf(children, cb);
        } else {
            cb(node as AgColumn);
        }
    }
};

const isAggChanged = (col: AgColumn, before: ColumnStateBefore): boolean => {
    const oldAggFunc = before.aggFunc;
    const wasActive = oldAggFunc != null;
    return wasActive !== col.aggregationActive || (wasActive && oldAggFunc != col.aggFunc);
};

const isSortChanged = (col: AgColumn, before: ColumnStateBefore): boolean => {
    if (before.sortIndex != col.getSortIndex()) {
        return true;
    }
    const sortDef = col.getSortDef();
    const beforeType = before.sortType ?? 'default';
    return sortDef ? sortDef.direction !== before.sort || sortDef.type !== beforeType : before.sort !== null;
};

const areSameColIds = (a: AgColumn[] | undefined, b: AgColumn[] | undefined): boolean => {
    if (a === b) {
        return true;
    }
    const len = a?.length ?? 0;
    if (len !== (b?.length ?? 0)) {
        return false;
    }
    for (let i = 0; i < len; ++i) {
        const colA = a![i];
        const colB = b![i];
        // Same instance ⇒ same colId; only string-compare when they differ.
        if (colA !== colB && colA.colId !== colB.colId) {
            return false;
        }
    }
    return true;
};
