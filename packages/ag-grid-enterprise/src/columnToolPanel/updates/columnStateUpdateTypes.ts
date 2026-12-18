import type {
    AgColumn,
    AgProvidedColumnGroup,
    CalculatedColumnUpdate,
    CalculatedExpressionError,
    ColAggFunc,
    ColumnEventType,
    ColumnState,
    ColumnToolPanelAction,
    ShowValuesAs,
    SortDef,
    SortDirection,
} from 'ag-grid-community';

export type ColumnStateUpdateParams = { buttons?: ColumnToolPanelAction[]; suppressSyncLayoutWithGrid?: boolean };

export interface ColumnStateConcreteUpdateStrategy {
    applyColumnState(state: ColumnState[], eventType: ColumnEventType): void;
    commit(): void;
    hasPendingChanges(): boolean;
    moveColumns(columns: AgColumn[], targetIndex: number, eventType: ColumnEventType): void;
    reset(): void;
    setColumnsVisible(columns: AgColumn[], visible: boolean, eventType: ColumnEventType): void;
    isColumnVisibleInToolPanel(column: AgColumn): boolean;
    setRowGroupColumns(columns: AgColumn[], eventType: ColumnEventType): void;
    /** Deactivate just these cols, leaving the rest of the active list alone — unlike
     *  {@link setRowGroupColumns}, which re-derives the list and so re-seats hierarchy levels. */
    removeRowGroupColumns(columns: AgColumn[], eventType: ColumnEventType): void;
    getRowGroupColumns(): AgColumn[];
    getPrimaryColumns(): AgColumn[];
    hasDeferredColumnOrder(): boolean;
    setValueColumns(columns: AgColumn[], eventType: ColumnEventType): void;
    getValueColumns(): AgColumn[];
    setColumnAggFunc(column: AgColumn, aggFunc: ColAggFunc, eventType: ColumnEventType): void;
    getColumnAggFunc(column: AgColumn): ColAggFunc;
    getColumnShowValuesAs(column: AgColumn): ShowValuesAs | null;
    setPivotColumns(columns: AgColumn[], eventType: ColumnEventType): void;
    /** Pivot counterpart of {@link removeRowGroupColumns}. */
    removePivotColumns(columns: AgColumn[], eventType: ColumnEventType): void;
    getPivotColumns(): AgColumn[];
    setPivotMode(pivotMode: boolean, eventType: ColumnEventType): void;
    getPivotMode(): boolean;
    isColumnSelectedInPivotModeToolPanel(column: AgColumn): boolean;
    progressSortFromEvent(column: AgColumn, event: MouseEvent | KeyboardEvent): void;
    getSortDef(column: AgColumn): SortDef | null;
    /** Sets `column`'s default sort as the column menu does; `null` clears it. */
    setColumnSort(column: AgColumn, direction: SortDirection, eventType: ColumnEventType): void;
    progressPivotSortFromEvent(column: AgColumn): void;
    getPivotSort(column: AgColumn): SortDirection | undefined;
}

type Seq = { seq: number; eventType: ColumnEventType };
type ColIdsDraft = { colIds: string[] } & Seq;
/** A role draft (`rowGroup` / `pivot`) also carries the columns the user explicitly removed. Commit
 *  replays `setColumns(colIds)`, which re-seats each source column's hierarchy virtuals, so an
 *  explicit removal has to be re-applied afterwards or the pill returns on Apply. */
export type RoleColIdsDraft = ColIdsDraft & { removedColIds?: string[] };
type ColumnStateDraft = { patches: Map<string, ColumnState> } & Seq;
type PivotModeDraft = { pivotMode: boolean } & Seq;
type SortDraft = { sortDefsByColId: Map<string, SortDef | null>; baselineCleared: boolean } & Seq;
type AggFuncsDraft = { values: Map<string, ColAggFunc> } & Seq;

/** A change to the columns users create, made at commit through the grid's own call, before the other drafts. */
export type UserColumnOp =
    | { type: 'remove'; colId: string; eventType: ColumnEventType }
    /** `column`, outside the grid until commit makes it with its colId, copies the column `sourceColId` names. */
    | { type: 'duplicate'; colId: string; sourceColId: string; column: AgColumn; eventType: ColumnEventType }
    | {
          type: 'updateCalculated';
          colId: string;
          update: CalculatedColumnUpdate;
          expressionError: CalculatedExpressionError | undefined;
          eventType: ColumnEventType;
      };

/** The staged changes to created columns in the order staged, and each kind by colId. */
type UserColumnsDraft = {
    ops: UserColumnOp[];
    copies: Map<string, Extract<UserColumnOp, { type: 'duplicate' }>>;
    removed: Set<string>;
    calculated: Map<string, Extract<UserColumnOp, { type: 'updateCalculated' }>>;
};

/** Names staged until Apply, by colId and groupId: Edit Column Name's, and a staged copy's starting one. */
export type HeaderNamesDraft = {
    columns: Map<string, string>;
    groups: Map<string, { group: AgProvidedColumnGroup; headerName: string }>;
} & Seq;

export type DeferredState = {
    userColumns?: UserColumnsDraft;
    headerNames?: HeaderNamesDraft;
    columnState?: ColumnStateDraft;
    columnOrder?: ColIdsDraft;
    rowGroup?: RoleColIdsDraft;
    aggregation?: ColIdsDraft;
    pivot?: RoleColIdsDraft;
    pivotMode?: PivotModeDraft;
    sort?: SortDraft;
    aggFuncs?: AggFuncsDraft;
};

export type CommitOperation =
    | ({ type: 'columnState' } & ColumnStateDraft)
    | ({ type: 'columnOrder' } & ColIdsDraft)
    | ({ type: 'rowGroup' } & RoleColIdsDraft)
    | ({ type: 'aggregation' } & ColIdsDraft)
    | ({ type: 'pivot' } & RoleColIdsDraft)
    | ({ type: 'pivotMode' } & PivotModeDraft)
    | ({ type: 'sort' } & SortDraft)
    | ({ type: 'aggFuncs' } & AggFuncsDraft)
    | ({ type: 'headerNames' } & HeaderNamesDraft);

export type CommitOperations = CommitOperation[];
