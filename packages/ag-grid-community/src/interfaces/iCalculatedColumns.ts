import type { ColumnState } from '../columns/columnStateUtils';
import type { ColumnTreeBuild, ColumnTreePadder } from '../columns/columnTree/columnTreeBuilder';
import type { ColumnIdAllocator } from '../columns/columnTree/matching/columnIdAllocator';
import type { Bean } from '../context/bean';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef, ColKey } from '../entities/colDef';
import type { CalculatedColumnExpressionValidation, ColumnEventType } from '../events';
import type { ReactionSlot } from '../reactions';
import type { UserColumnState } from './gridState';
import type { Column } from './iColumn';
import type { ColumnIndicatorIcon } from './iColumnIndicatorIcon';
import type { AgGridCommon } from './iCommon';
import type { HeaderPosition } from './iHeaderPosition';

export type CalculatedColumnExpressionPicker = 'columns' | 'functions' | 'operators';

type CalculatedColumnApplyMode = 'live' | 'deferred';

export interface CalculatedColumnProcessColDefParams<TData = any, TContext = any> extends AgGridCommon<
    TData,
    TContext
> {
    /**
     * The column's own definition: the properties set in the Calculated Column dialog, before `defaultColDef`
     * and column types are merged in. A fresh copy is passed on every call.
     */
    colDef: ColDef<TData>;
    /**
     * The column the calculated column was added from, i.e. the one its menu was opened on. `null` when it was added
     * from no column, when that column is gone, or, for a generated column such as a group column, in the build
     * that creates it. A column restored from Grid State is not tied to the column it was added from: it gets the
     * last column of its group, or `null` if it is not in a group.
     */
    sourceColumn: Column | null;
    /**
     * Validation of `colDef.calculatedExpression`, including syntax, direct column references and saved dialog
     * rejections from `getValidationErrors` or `isColumnReferenceable`. Does not rerun application callbacks or
     * check row-specific evaluation errors. In `'live'` apply mode, the expression may be incomplete.
     */
    expressionValidation: CalculatedColumnExpressionValidation;
}

export interface IsColumnReferenceableParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /** The candidate source column. */
    column: Column;
    /** The candidate source column's definition. */
    colDef: ColDef<TData>;
    /** The column being edited, including a newly created column in live mode. `null` when adding in deferred mode. */
    calculatedColumn: Column | null;
    /**
     * The column whose menu initiated Add Calculated Column. Only provided while adding a column, in either apply
     * mode. `null` when editing an existing column or when there is no source column.
     */
    sourceColumn: Column | null;
}

/** Errors for individual Calculated Column dialog fields. Omitted fields and empty arrays are valid. */
export interface CalculatedColumnValidationErrors {
    headerName?: string[];
    cellDataType?: string[];
    calculatedExpression?: string[];
}

export interface CalculatedColumnValidationParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /** A copy of the draft definition, with recognised references converted to stored `[colId]` references. */
    colDef: CalculatedColumnDef<TData>;
    /** The expression displayed in the dialog, using column header references. */
    displayExpression: string;
    /**
     * Unique columns directly referenced by the expression, including hidden columns.
     * For invalid syntax, includes recognised complete bracket references.
     */
    referencedColumns: readonly Column[];
    /** Built-in validation errors, or `null`. Include these in the callback result to retain built-in validation. */
    internalErrors: CalculatedColumnValidationErrors | null;
    /** The calculated column, or `null` when adding a column in deferred mode. */
    column: Column | null;
    /**
     * The column whose menu initiated Add Calculated Column. Only provided while adding a column, in either apply
     * mode. `null` when editing an existing column or when there is no source column.
     */
    sourceColumn: Column | null;
}

export interface CalculatedColumnsOptions<TData = any, TContext = any> {
    /**
     * Cell data types shown in the Calculated Column dialog type selector.
     * Values must be built-in cell data types or custom types defined in `dataTypeDefinitions`.
     * @default ['text', 'number', 'date', 'boolean']
     */
    dataTypes?: string[];
    /**
     * Expression pickers shown in the Calculated Column dialog expression editor.
     * @default ['columns', 'functions', 'operators']
     */
    expressionPickers?: CalculatedColumnExpressionPicker[] | null;
    /**
     * Return `false` to exclude a source column from the dialog's picker and manually entered references.
     * Called when the dialog opens. Does not restrict programmatic `calculatedExpression` values.
     * Existing expressions can be kept unchanged; expression edits are checked against the restriction.
     * Live edits with restricted references are saved with an error and do not evaluate until corrected.
     * `api.refreshCalculatedColumns()` explicitly rechecks existing expressions against this rule.
     */
    isColumnReferenceable?: (params: IsColumnReferenceableParams<TData, TContext>) => boolean;
    /**
     * Synchronous validation for the dialog's title, type and expression, including drafts with built-in errors.
     * Receives `internalErrors`; the returned messages replace built-in validation feedback.
     * Column restrictions from `isColumnReferenceable` remain enforced.
     * Return messages keyed by field to reject its value; `null`, omitted fields and empty arrays accept it.
     * Deferred mode blocks Apply for any error. Live mode retains the committed title/type when rejected,
     * while accepted fields still apply. Rejected expressions are saved with an error and do not evaluate.
     * Unlike `isColumnReferenceable`, unchanged expressions are revalidated on title/type edits and deferred Apply.
     * Opening an editable live dialog also revalidates the expression, saving new rejections or clearing resolved ones.
     * Not called during cell evaluation, when setting definitions, or when restoring state.
     * Call `api.refreshCalculatedColumns()` to explicitly revalidate committed expressions.
     */
    getValidationErrors?: (
        params: CalculatedColumnValidationParams<TData, TContext>
    ) => CalculatedColumnValidationErrors | null;
    /**
     * Suppress highlighting the calculated column currently being edited by the dialog.
     * @default false
     */
    suppressColumnHighlighting?: boolean;
    /**
     * When Calculated Column dialog edits are applied: `'live'` applies every change immediately;
     * `'deferred'` validates the expression and applies changes via Apply and Cancel buttons.
     * @default 'live'
     */
    applyMode?: CalculatedColumnApplyMode;
    /**
     * Quiet period in milliseconds before live dialog edits update the column and raise change events.
     * Must be a non-negative integer. `0` applies on the next animation frame.
     * Closing the dialog applies any pending edit immediately. Ignored in `'deferred'` apply mode.
     * @default 0
     */
    applyDebounce?: number;
    /**
     * Customise the Column Definition of calculated columns created in the Calculated Column dialog, for example
     * to add a filter, enable aggregation or set a value formatter. Not called for calculated columns defined in
     * `columnDefs`.
     *
     * Called every time the column is built. Return the full Column Definition to use; returning `params.colDef`
     * or `undefined` leaves the column unchanged. Spread `params.colDef` to preserve the user's settings: omitted
     * properties use normal column defaults, except `calculatedExpression`, which retains the user's expression.
     * The returned definition takes precedence over `defaultColDef` and column types. `colId`, `editable`,
     * `suppressPaste`, `field`, `valueGetter`, `valueSetter`, `cellEditor` and `cellEditorSelector` are always
     * overridden for calculated columns.
     *
     * In `'live'` `applyMode` it is also called while the user types in the dialog, so keep it cheap and use
     * `params.expressionValidation` to check the expression's validation status.
     * `calculatedColumnReadOnly` takes effect after the initial Add dialog closes, including any pending live edit.
     * In `'live'` `applyMode`, a returned `calculatedColumnReadOnly: true` locks the column when the Add dialog closes,
     * even if its expression is empty or unfinished.
     *
     * The returned definition is not shown in the dialog and is not saved in grid state. Stateful properties
     * such as `width`, `sort` and `hide` apply when the column is created; prefer the `initial*` forms.
     * Replacing this callback rebuilds the columns; replacing only the containing options object does not.
     * Do not call column APIs from this callback.
     */
    processColDef?: (params: CalculatedColumnProcessColDefParams<TData, TContext>) => ColDef<TData> | undefined;
}

export type CalculatedColumnsGridOption<TData = any, TContext = any> =
    boolean | CalculatedColumnsOptions<TData, TContext>;

export interface RefreshCalculatedColumnsParams {
    /** Columns to revalidate. Omit to revalidate all calculated columns. Non-calculated and unknown columns are ignored. */
    columns?: ColKey[];
}

/** Grid-managed validation state for a `calculatedExpression`, persisted in Grid State. */
export type CalculatedExpressionError = {
    /** The `calculatedExpression` value the error applies to; the error is ignored once the expression changes. */
    expression: string;
} & (
    | {
          reason: 'restrictedReference';
          /** The display reference that was blocked. */
          reference: string;
      }
    | {
          reason: 'customValidation';
          /** Application-provided validation messages. */
          messages: string[];
      }
);

/** The `ColDef` properties a user can change on a calculated column. */
export type CalculatedColumnProperty = 'calculatedExpression' | 'cellDataType' | 'columnGroupShow' | 'headerName';

export type CalculatedColumnDef<TData = any, TValue = any> = ColDef<TData, TValue> & {
    calculatedExpression: string;
};

export type CalculatedColumnUpdate<TData = any, TValue = any> = Partial<ColDef<TData, TValue>> & {
    colId?: never;
    calculatedExpression?: string;
};

export interface ICalculatedColumnsService extends Bean {
    readonly optionReactions: ReactionSlot;

    refreshCalculatedColumns(params?: RefreshCalculatedColumnsParams): void;
    removeCalculatedColumn(column: AgColumn | null | undefined): void;
    openCalculatedColumnDialog(
        column: AgColumn | null | undefined,
        mode: 'add' | 'edit',
        focusDialog?: boolean,
        restoreFocusParams?: {
            eventSource?: HTMLElement;
            headerPosition: HeaderPosition | null;
        }
    ): void;
    /** Build-time dynamic calc-col hook: keep owned AgColumns alive and splice them at anchors (the user-column
     *  layer handles overrides/removals of `columnDefs`-declared cols); a grid column at one's id gives way. */
    contributeTo(build: ColumnTreeBuild, padder: ColumnTreePadder): void;
    /** Raises the calculated column events a build's new columns owe, after `newColumnsLoaded`; not called while a
     *  build staged behind it waits, as that one replaces its columns. */
    onColumnsLoaded(source: ColumnEventType): void;
    /** Follows an options change, reading `calculatedColumns`; whether the columns need a build for it. */
    applyOptions(): boolean;
    /** As a build starts: reserves in `ids` the colIds `contributeTo` builds. */
    beginBuild(ids: ColumnIdAllocator): void;
    /** Records where a move or ordered state left `order[start..end)`: one away from its source stays there. */
    markPlacedByOrder(order: readonly AgColumn[], start: number, end: number): void;
    /** `colsList` with each dynamic col right after its source, the newest nearest. Without `keptCols` (an order
     *  from the definitions) the user's moves of them are forgotten; with it, only cols the user did not place move,
     *  and only when the rebuild did not keep them, or a source up their chain, in place. */
    seatCalculatedCols(
        colsList: AgColumn[],
        colsById: Record<string, AgColumn>,
        keptCols: ReadonlyMap<AgColumn, number> | null
    ): AgColumn[];
    /** Clear dynamic calc-col state; with `preserveCreatedColumns` (a column state reset, which raises no calc event),
     *  park added cols for `restoreDynamicColumnDefs`. Returns whether the caller must rebuild. */
    resetDynamicColumnDefs(preserveCreatedColumns?: boolean): boolean;
    /** Sets the user-column layer from grid state, adopting the calc cols it describes, and rebuilds when that changed
     *  them, raising no calc event for what the layer sets. */
    setUserColumnsState(states: UserColumnState[] | undefined, source: ColumnEventType): void;
    /** Re-add parked dynamic cols referenced by `state` and return whether any were restored (caller rebuilds). */
    restoreDynamicColumnDefs(state: ColumnState[]): boolean;
    /** Rebuilds after a column state op changed the user-column layer, raising no calc event for what the layer sets on
     *  the columns it names. */
    refreshDynamicColumns(source: ColumnEventType): void;
    /** The outermost column update ended: the columns its operations changed are no longer theirs. */
    endColUpdate(): void;
    isEnabled(): boolean;
    isHighlightedColumn(column: AgColumn | null): boolean;
    getExpressionError(column: AgColumn): CalculatedExpressionError | undefined;
    /** The ƒx icon shown before the column name outside the header. */
    readonly indicatorIcon: ColumnIndicatorIcon;
}
