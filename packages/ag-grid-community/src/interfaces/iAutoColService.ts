import type { ColumnTreeBuild } from '../columns/columnTree/columnTreeBuilder';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef } from '../entities/colDef';
import type { GridOptions } from '../entities/gridOptions';
import type { ColumnEventType } from '../events';
import type { PropertyChangedEvent, PropertyValueChangedEvent } from '../gridOptionsService';
import type { IRowNode } from './iRowNode';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IAutoColService {
    /** Generated auto-group columns. Flat-array — empty when no auto-cols are active. */
    columns: AgColumn[];

    /** Sync internal cols against current row-group state. */
    refreshCols(source: ColumnEventType): AgColumn[] | null;

    /** Those of `columns` the next `refreshCols` keeps for the grouping `build` declares before its callbacks run,
     *  `extraCols` (columns the build has not made yet) grouped as they declare. */
    getKeptCols(build: ColumnTreeBuild, extraCols: readonly AgColumn[]): Set<AgColumn>;

    getTooltipColDef(column: AgColumn, node: IRowNode): ColDef;

    updateColumns(event: PropertyChangedEvent | PropertyValueChangedEvent<keyof GridOptions>): void;
}
