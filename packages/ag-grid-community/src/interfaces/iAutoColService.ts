import type { ColumnTreeBuild } from '../columns/columnTree/columnTreeBuilder';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef } from '../entities/colDef';
import type { RowNode } from '../entities/rowNode';
import type { ColumnEventType } from '../events';
import type { ReactionSlot } from '../reactions';
import type { TooltipSource } from '../tooltip/tooltipFeature';
import type { IRowNode } from './iRowNode';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IAutoColService {
    readonly optionReactions: ReactionSlot;

    /** Generated auto-group columns. Flat-array — empty when no auto-cols are active. */
    columns: AgColumn[];

    /** Sync internal cols against current row-group state. */
    refreshCols(source: ColumnEventType): AgColumn[] | null;

    /** Those of `columns` the next `refreshCols` keeps for the grouping `build` declares before its callbacks run,
     *  `extraCols` (columns the build has not made yet) grouped as they declare. */
    getKeptCols(build: ColumnTreeBuild, extraCols: readonly AgColumn[] | null): Set<AgColumn>;

    /** Re-derives the multi auto col of `column`, whose header name it copies, after `column` was renamed. */
    onHeaderNameChanged(column: AgColumn, source: ColumnEventType): void;

    /** Redefines the auto cols from a new `autoGroupColumnDef`; the rows follow its new comparator or filter params. */
    applyAutoGroupColumnDef(source: ColumnEventType): void;

    /** Applies the state the auto cols' definitions hold (width, sort, pinning), once the call's columns are final. */
    applyColDefState(source: ColumnEventType): void;

    /** Whether auto cols are hidden until their group is expanded: a rows refresh may show or hide some. */
    isHidingUntilExpanded(): boolean;

    /** Shows the auto cols the rows expand to, every one without `groupHideColumnsUntilExpanded`; call in a column
     *  update. */
    updateColumnVisibility(): void;

    getTooltipColDef(column: AgColumn, node: IRowNode): ColDef;

    /** A full-width group row's tooltip source: `rendererValue` when set, else its group column's tooltip. */
    createGroupRowTooltipSource(
        eGui: HTMLElement,
        rowNode: RowNode,
        rendererValue: string | undefined,
        rendererShouldDisplay: (() => boolean) | undefined
    ): TooltipSource | undefined;
}
