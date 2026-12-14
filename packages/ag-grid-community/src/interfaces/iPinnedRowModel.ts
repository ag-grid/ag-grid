import type { AgColumn } from '../entities/agColumn';
import type { RowNode } from '../entities/rowNode';
import type { FiredReactions, GridOptionReactions } from '../reactions';
import type { RowPinningState } from './gridState';
import type { RowPinnedType } from './iRowNode';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IPinnedRowModel {
    /** Applies changed pinned row data once a column update built its columns; whether rows changed. Static only. */
    applyFired?(fired: FiredReactions<GridOptionReactions>): boolean;

    /** Unpins manually pinned rows, keeping the grand total row and queued ids. Manual model only. */
    reset?(): void;

    /** Unpins every row, the grand total too, as the model is replaced. Manual model only. */
    unpinAll?(): void;

    /** Unpins the group rows a row grouping change removes, owing the report to the rows refresh. Manual model only. */
    unpinGroupRows?(): void;

    /** Pins the queued rows and the grand total the refreshed rows show, then lays them out. Manual model only. */
    refreshAfterRows?(): void;

    /** Unpins `node` when `isRowPinnable` refuses it now its data changed. Manual model only. */
    onRowDataChanged?(node: RowNode): void;

    /** Pins the loaded rows where `isRowPinned` says. Manual model only. */
    applyIsRowPinned?(): void;

    /**
     * Pin a row from the main viewport into one of the floating containers. Pass a `column`
     * to have the model check for spanned cells. Manual model only.
     */
    pinRow?(node: RowNode, float: RowPinnedType, column?: AgColumn | null): void;

    /**
     * Returns `true` when the underlying implementation is the manual row pinning model.
     * Otherwise `false`.
     */
    isManual(): boolean;

    isEmpty(float: NonNullable<RowPinnedType>): boolean;

    isRowsToRender(float: NonNullable<RowPinnedType>): boolean;

    /**
     * Marks every pinned row's height estimated, for {@link ensureRowHeightsValid} to redo.
     * The static and manual models implement it.
     */
    estimateRowHeights?(): void;

    ensureRowHeightsValid(): boolean;

    getPinnedTopTotalHeight(): number;

    getPinnedBottomTotalHeight(): number;

    getPinnedTopRowCount(): number;

    getPinnedBottomRowCount(): number;

    getPinnedTopRow(index: number): RowNode | undefined;

    getPinnedBottomRow(index: number): RowNode | undefined;

    getPinnedRowById(id: string, float: NonNullable<RowPinnedType>): RowNode | undefined;

    /** Iterate over the displayed pinned rows in a particular floating container. */
    forEachPinnedRow(float: NonNullable<RowPinnedType>, callback: (node: RowNode, index: number) => void): void;

    /** Used by the state service. Manual model only. */
    getPinnedState?(): RowPinningState;

    /** Replaces the manually pinned rows with `state`, keeping rows already where it lists them. Manual model only. */
    setPinnedState?(state: RowPinningState): void;

    /** Where the user pinned the grand total row, which then also stays in the body. Manual model only. */
    getUserGrandTotalPinned?(): RowPinnedType;

    /** Forgets the user's pin: the shown grand total goes where `grandTotalRow` says, reported. Manual model only. */
    resetGrandTotalPin?(): void;
}
