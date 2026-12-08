import type { ColumnState } from '../columns/columnStateUtils';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { ColAggFunc, ColDef } from '../entities/colDef';
import type { ShowValuesAs } from '../entities/colDef-showValuesAs';
import type { ColumnEventType } from '../events';
import type { CalculatedColumnUpdate, CalculatedExpressionError } from '../interfaces/iCalculatedColumns';
import type { SortDef, SortDirection } from '../interfaces/iSort';

/**
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 * What a deferred Columns Tool Panel stages beyond the column state, until its Apply.
 */
export interface IDeferredColumnStaging {
    /** Stages `headerName` for the column or group. */
    stageHeaderName(target: AgColumn | AgProvidedColumnGroup, headerName: string): void;
    /** The name staged for the column or group, a header name override once applied, else `undefined`. */
    getStagedHeaderName(target: AgColumn | AgProvidedColumnGroup): string | undefined;
    /** The colDef the build gives `column` once its staged calculated update applies, else `undefined`. */
    getStagedColDef(column: AgColumn): ColDef | undefined;
    /** A copy the panel shows until Apply makes it, by its colId. */
    getStagedColumn(colId: string): AgColumn | undefined;
    /** The primary columns as Apply makes them: staged copies in, staged removals out. */
    getPrimaryColumns(): AgColumn[];
    /** Stages `update`, the Edit Calculated Column dialog's, for the calculated `column`, and shows its name in the
     *  Columns tool panels. */
    stageCalculatedColumnUpdate(
        column: AgColumn,
        update: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): void;
    /** The update staged for the calculated `column`, else `undefined`. */
    getStagedCalculatedColumnUpdate(column: AgColumn): CalculatedColumnUpdate | undefined;
    /** Stages a copy of `column`, as Duplicate Column makes it on Apply. */
    duplicateUserColumn(column: AgColumn, eventType: ColumnEventType): void;
    /** Stages the removal of `column`, a copy or a calculated column, as Remove Column makes it on Apply. */
    removeUserColumn(column: AgColumn, eventType: ColumnEventType): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IColumnStateUpdateStrategy {
    applyColumnState(deferMode: boolean, state: ColumnState[], eventType: ColumnEventType): void;
    commit(deferMode: boolean): void;
    /** Runs `change`, a change to the created columns, keeping what is staged over the columns it adds or removes;
     *  a deferred panel's Apply reaches it from inside its commit. */
    applyKeepingPendingChanges(change: () => void): void;
    /** What the deferred tool panels stage beyond the column state. */
    getDeferredStaging(): IDeferredColumnStaging;
    /** Whether the deferred `commit`, or `applyKeepingPendingChanges` with changes staged, is changing the columns:
     *  their events are no outside change. */
    isApplyingChanges(): boolean;
    hasPendingChanges(deferMode: boolean): boolean;
    moveColumns(deferMode: boolean, columns: AgColumn[], targetIndex: number, eventType: ColumnEventType): void;
    reset(deferMode: boolean): void;
    setColumnsVisible(deferMode: boolean, columns: AgColumn[], visible: boolean, eventType: ColumnEventType): void;
    isColumnVisibleInToolPanel(deferMode: boolean, column: AgColumn): boolean;
    setRowGroupColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void;
    removeRowGroupColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void;
    getRowGroupColumns(deferMode: boolean): AgColumn[];
    getPrimaryColumns(deferMode: boolean): AgColumn[];
    hasDeferredColumnOrder(deferMode: boolean): boolean;
    setValueColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void;
    getValueColumns(deferMode: boolean): AgColumn[];
    setColumnAggFunc(deferMode: boolean, column: AgColumn, aggFunc: ColAggFunc, eventType: ColumnEventType): void;
    getColumnAggFunc(deferMode: boolean, column: AgColumn): ColAggFunc;
    getColumnShowValuesAs(deferMode: boolean, column: AgColumn): ShowValuesAs | null;
    setPivotColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void;
    removePivotColumns(deferMode: boolean, columns: AgColumn[], eventType: ColumnEventType): void;
    getPivotColumns(deferMode: boolean): AgColumn[];
    setPivotMode(deferMode: boolean, pivotMode: boolean, eventType: ColumnEventType): void;
    getPivotMode(deferMode: boolean): boolean;
    isColumnSelectedInPivotModeToolPanel(deferMode: boolean, column: AgColumn): boolean;
    progressSortFromEvent(deferMode: boolean, column: AgColumn, event: MouseEvent | KeyboardEvent): void;
    getSortDef(deferMode: boolean, column: AgColumn): SortDef | null;
    setColumnSort(deferMode: boolean, column: AgColumn, direction: SortDirection, eventType: ColumnEventType): void;
    progressPivotSortFromEvent(deferMode: boolean, column: AgColumn): void;
    getPivotSort(deferMode: boolean, column: AgColumn): SortDirection | undefined;
}
