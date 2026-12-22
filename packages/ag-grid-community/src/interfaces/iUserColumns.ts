import type { ColumnState } from '../columns/columnStateUtils';
import type { ColumnTreeBuild, ColumnTreePadder } from '../columns/columnTree/columnTreeBuilder';
import type { ColumnIdAllocator } from '../columns/columnTree/matching/columnIdAllocator';
import type { Bean } from '../context/bean';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef } from '../entities/colDef';
import type { ColumnEventType } from '../events';
import type { UserColumnState } from './gridState';

/** The `userColumns` grid state section and the columns users create at runtime: kept across rebuilds, seated after
 *  their source column, parked by `resetColumnState` and restored from grid state.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IUserColumnsService extends Bean {
    /** Whether the section holds an entry, so the build asks {@link overrideFor}. */
    hasUserColumns(): boolean;
    /** Build hook for a `columnDefs`-declared column: `null` when the user removed it (never built), the merged
     *  definition when the user changed properties, else `undefined`. */
    overrideFor(def: ColDef): ColDef | null | undefined;
    /** Merge hook: a created column's definition, defaults and column types merged in, as its kind resolves it. */
    resolveColDef(colDef: ColDef, colId: string): ColDef;
    getUserColumnsState(): UserColumnState[] | undefined;
    /** Whether `colId` is a column the user created. */
    isCreated(colId: string): boolean;
    /** Drops the staged copy `colId`; the copies staged from it lose it as their anchor, as on a removal. */
    dropStaged(colId: string): void;
    /** After Apply made the staged copies, gives each the anchor its staged copy held, as a removal leaves it. */
    applyStagedAnchors(source: ColumnEventType): void;
    /** The colId of the column `colId` copies; `null` when `colId` is no copy. */
    getSourceColId(colId: string): string | null;
    /** The created columns' previous instances, standing in for them in a build that has not made them yet. */
    getInstances(): readonly AgColumn[] | null;
    /** As a build starts: reserves in `ids` the colIds {@link contributeTo} builds. */
    beginBuild(ids: ColumnIdAllocator): void;
    /** Build hook: keeps the created columns alive and splices them at their anchors; a grid column at one's id gives
     *  way. Returns the copies among them. */
    contributeTo(build: ColumnTreeBuild, padder: ColumnTreePadder): readonly AgColumn[] | null;
    /** After the build's last callback: keeps what {@link contributeTo} made in the records. */
    commitBuild(): void;
    /** Records where a move or ordered state left `order[start..end)`: one away from its source stays there. */
    markPlacedByOrder(order: readonly AgColumn[], start: number, end: number): void;
    /** `colsList` with each created col right after its source, the newest nearest. Without `keptCols` (an order
     *  from the definitions) the user's moves of them are forgotten; with it, only cols the user did not place move,
     *  and only when the rebuild did not keep them, or a source up their chain, in place. */
    seatUserCols(
        colsList: AgColumn[],
        colsById: Record<string, AgColumn>,
        keptCols: ReadonlyMap<AgColumn, number> | null
    ): AgColumn[];
    /** For a `columnDefs` update, drops the section but the created columns of kinds outliving it. */
    resetUserColumnDefs(): void;
    /** For a column state reset, clears the section, parking the created columns for {@link restoreUserColumnDefs},
     *  and rebuilds, raising no calc event for what it reverts. */
    parkUserColumns(source: ColumnEventType): void;
    /** Sets the section from grid state, building the created columns it describes, and rebuilds when the section or
     *  its columns changed, raising no calc event for what the section sets. */
    setUserColumnsState(states: UserColumnState[] | undefined, source: ColumnEventType): void;
    /** Brings back the parked columns `state` names, rebuilding when any came back, raising no calc event for them. */
    restoreUserColumnDefs(state: ColumnState[], source: ColumnEventType): void;
}
