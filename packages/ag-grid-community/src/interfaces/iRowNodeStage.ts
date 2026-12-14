import type { ChangedRowNodes } from '../clientSideRowModel/changedRowNodes';
import type { RowNode } from '../entities/rowNode';
import type { ColumnEventType } from '../events';
import type { ReactionSlot } from '../reactions';
import type { ChangedPath } from '../utils/changedPath';
import type { RefreshModelParams } from './iClientSideRowModel';

// The client-side row model's stages in pipeline order: a refresh from one runs every later one
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const STAGE_GROUP = 0;
export const STAGE_FILTER = 1;
export const STAGE_PIVOT = 2;
export const STAGE_AGGREGATE = 3;
export const STAGE_FILTER_AGGREGATES = 4;
export const STAGE_SORT = 5;
export const STAGE_MAP = 6;
/** No stage runs: the rows are positioned again and `modelUpdated` raised. */
export const STAGE_NOTHING = 7;

/** One of the `STAGE_*` constants. */
export type ClientSideRowModelStage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** What grouping rows did: `'changed'` groups changed, `'regrouped'` every row was grouped anew, `null` neither.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type GroupingResult = 'changed' | 'regrouped' | null;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodeSortStage<TData = any> {
    readonly optionReactions: ReactionSlot;
    execute(changedPath: ChangedPath | undefined, changedRowNodes: ChangedRowNodes<TData> | undefined): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodeFilterStage {
    /** None for a stage no option refreshes from. */
    readonly optionReactions?: ReactionSlot;
    execute(changedPath: ChangedPath | undefined): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodePivotStage {
    readonly optionReactions: ReactionSlot;
    /** Follows its reactions an options call fired: an option the pivot result columns are built from changed. */
    applyOptions(): void;
    /** Returns `true` if the changedPath should be deactivated (e.g. pivot columns changed). */
    execute(changedPath: ChangedPath | undefined): boolean;
    /** Regenerates the pivot result columns from the pivot values last bucketed, the rows left as they are. */
    refreshColDefs(source: ColumnEventType): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodeAggregationStage {
    readonly optionReactions: ReactionSlot;
    /** Returns `false` when no group's `aggData` can have changed: nothing to aggregate, and nothing cleared. */
    execute(changedPath: ChangedPath | undefined): boolean;
    /** Re-aggregates only the root node, leaving group aggregates untouched — for when a feature needs the root
     *  total switched on without the cost of a full re-aggregation (the groups are already correct). */
    aggregateRootOnly(): void;
    /** Repaints the rendered cells whose value can depend on an aggregate. Every path that re-aggregates
     *  owes this call, once its rows exist: a row created later has no ctrl to refresh yet. Rows the
     *  caller already refreshed are named by `excludeNodes`/`excludePath`, and must be refreshed in full
     *  (a node can be rendered more than once). */
    refreshAggregateDependentCells(excludeNodes?: Set<RowNode> | null, excludePath?: ChangedPath | null): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodeFilterAggregateStage {
    execute(changedPath: ChangedPath | undefined): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodeFlattenStage<TData = any> {
    readonly optionReactions: ReactionSlot;
    execute(): RowNode<TData>[];
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type NestedDataGetter<TData = any> = (data: TData) => TData[] | null | undefined;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowNodeGroupStage<TData = any> {
    readonly optionReactions: ReactionSlot;
    readonly treeData: boolean;
    readonly grouping: boolean;
    /** Whether the TreeData / RowGrouping module is registered — lets callers distinguish "not available"
     *  (undefined) from "available but inactive" (false). */
    readonly hasTreeData: boolean;
    readonly hasRowGrouping: boolean;

    /** Whether the rows are grouped, by tree data or row grouping, as the last {@link prepare} settled. */
    readonly active: boolean;
    /** Settles the strategy the columns ask for; returns whether it reset the grouping for another strategy. */
    prepare(rootNode: RowNode<TData>): boolean;
    /** Groups the rows of a grouped grid, `changedPath` the path of the groups an update by row id changes. */
    execute(
        rootNode: RowNode<TData>,
        params: Readonly<RefreshModelParams<TData>>,
        changedPath: ChangedPath | undefined
    ): GroupingResult;

    getNestedDataGetter(): NestedDataGetter<TData> | null | undefined;
    /** The group columns shown are another set: the group rows' cells follow. */
    onShowRowGroupColsSetChanged(): void;
    /** Follows its reactions the options call fired; whether the nested data getter changed. */
    applyOptions(): boolean;
    extractData(): TData[];
    /** Gets a tree data filler or row grouping group row by id */
    getNonLeaf(id: string): RowNode<TData> | undefined;
    /** Used to lazily compute and store allLeafChildren for a row node */
    loadLeafs(node: RowNode<TData>): RowNode<TData>[] | null;
    /** Used to lazily compute and store groupData for a row node - not for siblings */
    loadGroupData(node: RowNode<TData>): Record<string, any> | null;

    /** Clears all stored group rows / tree data fillers without dispatching position events. */
    clearNonLeafs(): void;

    /** Called when row group columns might have changed */
    invalidateGroupCols(): void;

    /** Whether the columns group the rows differently from how they are grouped. */
    isRegroupOwed(): boolean;
}
