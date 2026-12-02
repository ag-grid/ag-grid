import type { ColumnState, ColumnStateParams } from '../columns/columnStateUtils';
import type { AgColumn } from '../entities/agColumn';
import type { ColAggFunc, ColKey } from '../entities/colDef';
import type { ColumnEventType } from '../events';

/** `columnChanged`-family event dispatched by a cols service. @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type ColumnChangedEventType = 'columnValueChanged' | 'columnPivotChanged' | 'columnRowGroupChanged';

/** What one column state pass records for one role service, read when the pass ends; dropped with the pass.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ColsStatePass {
    /** The order index the state gives each column; `null`: none given. */
    order: Map<AgColumn, number> | null;
    /** Whether the pass changed the role's columns or their order. */
    changed: boolean;
    /** Hierarchy cols and sources the pass sets the role on or off, each to whether it changed it; `null`: none. */
    decided: Map<AgColumn, boolean> | null;
}

/** Shared base for all three cols services; service-specific ops live on sub-interfaces. @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IColsService {
    columns: AgColumn[];

    /** Cols staged since the last flush; non-null = awaiting dispatch when the column update ends. */
    readonly pendingChanged: Set<AgColumn> | null;

    /** Dispatch this service's staged change (if any); called when the column update that staged it ends. */
    dispatchColChange(source: ColumnEventType): void;

    /** Re-stamp active-col indexes once if a staged change moved the set; called when the column update ends. */
    flushReindex(): void;

    setColumns(colKeys: ColKey[] | undefined, source: ColumnEventType): void;
    addColumns(keys: (ColKey | null | undefined)[] | undefined, source: ColumnEventType): void;
    removeColumns(keys: (ColKey | null | undefined)[] | undefined, source: ColumnEventType): void;

    /** Recompute active cols with a shared scan: call {@link extractCol} per primary col the pass decides (each one
     *  for new definitions or a reset, else only new cols), then finalise via {@link commitExtract}, whose `keepPrior`
     *  keeps the rest. */
    extractCol(col: AgColumn, colIsNew: boolean, source: ColumnEventType): void;
    commitExtract(source: ColumnEventType, asNewGrid: boolean, keepPrior: boolean): void;

    syncColState(
        column: AgColumn,
        stateItem: ColumnState | null,
        defaultState: ColumnStateParams | undefined,
        source: ColumnEventType,
        pass: ColsStatePass
    ): void;
    /** Ends a state pass: re-orders by the indexes its `syncColState` calls recorded in `pass`. */
    sortByPendingState(source: ColumnEventType, pass: ColsStatePass): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.  */
export interface IOrderedColsService extends IColsService {
    /** Whether {@link IColsService.extractCol} would make `col` active, without staging it. */
    willExtractCol(col: AgColumn, colIsNew: boolean): boolean;
    /** Assigns synthetic indexes to `incoming` and adds new entries to `accumulator`; both mutated. */
    restoreColumnOrder(incoming: { [colId: string]: ColumnState }, accumulator: { [colId: string]: ColumnState }): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.  */
export interface IRowGroupColsService extends IOrderedColsService {
    moveColumn(fromIndex: number, toIndex: number, source: ColumnEventType): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.  */
export interface IPivotColsService extends IOrderedColsService {
    /** The pivot columns a columns tool panel update mode (`by`) cleared switching pivot mode off, which only that
     *  mode's switch back on restores; dropped by any later setting of the pivot columns. */
    cleared: { colIds: string[]; by: object } | null;
    isStrictColumnOrder(): boolean;
    /** True if any active pivot col has an interactive `pivotSort` direction set. */
    hasInteractivePivotSort(): boolean;
    /** Re-rank `stickyOrder` so its pivot groups follow the freshly-sorted `defColsList` group order, while
     *  keeping each group's within-group (user) column order. Stable: equal group rank keeps sticky order. */
    reRankByPivotGroupOrder(
        defColsList: AgColumn[],
        stickyOrder: AgColumn[],
        colsById: Record<string, AgColumn>
    ): AgColumn[];
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.  */
export interface IValueColsService extends IColsService {
    setColumnAggFunc(key: ColKey | undefined, aggFunc: ColAggFunc, source: ColumnEventType): void;
}
