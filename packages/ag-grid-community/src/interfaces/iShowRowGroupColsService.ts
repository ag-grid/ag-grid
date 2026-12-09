import type { AgColumn } from '../entities/agColumn';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IShowRowGroupColsService {
    readonly columns: AgColumn[];

    refresh(): void;
    getSourceColumnsForGroupColumn(groupCol: AgColumn): AgColumn[] | null;
    /** The group columns showing `column`, in display order. */
    getGroupColsForSource(column: AgColumn): AgColumn[] | undefined;
    /** The row grouped columns `groupCol` showed at the last refresh, whose sorts it reports. */
    getSortSources(groupCol: AgColumn): AgColumn[] | undefined;
    isRowGroupDisplayed(column: AgColumn, colId: string): boolean;
    interleaveSortedColumns(sorted: AgColumn[]): AgColumn[];
    fillCoupledSortIndexMap(sortedCols: AgColumn[], map: Map<AgColumn, number>): number;
}
