import type { Bean } from '../context/bean';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef, ColKey } from '../entities/colDef';
import type { CalculatedColumnExpressionValidation, ColumnEventType } from '../events';
import type { ReactionSlot } from '../reactions';
import type { Column } from './iColumn';
import type { ColumnIndicatorIcon } from './iColumnIndicatorIcon';
import type { IDeferredColumnStaging } from './iColumnStateUpdateStrategy';
import type { AgGridCommon } from './iCommon';
import type { HeaderPosition } from './iHeaderPosition';
import type { MenuItemDef } from './menuItem';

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
     * The column whose menu initiated Create Calculated Column. Only provided while adding a column, in either apply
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
     * The column whose menu initiated Create Calculated Column. Only provided while adding a column, in either apply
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
    /** Removes `column` as Remove Column staged it: a lock it gained once staged does not keep it. */
    applyStagedRemoval(column: AgColumn): void;
    /** Adds a calculated column with `column`'s expression right of it, starting with both states; the new column, once
     *  built. */
    duplicateCalculatedColumn(
        column: AgColumn,
        initialState: ColDef,
        initialColumnState: ColDef,
        colId: string | undefined
    ): AgColumn | undefined;
    /** Applies `colDef` to the calculated column `colId`, as the Edit Calculated Column dialog does. */
    updateCalculatedColumn(
        colId: string,
        colDef: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): void;
    /** Whether {@link updateCalculatedColumn} with `colDef` changes the live calculated `column`. */
    isUpdateChanging(
        column: AgColumn,
        colDef: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): boolean;
    /** The colDef the build gives `column`, live or a staged copy, once Apply makes `update` and the column it is
     *  built from holds the colDef `getStagedColDef` gives it; `undefined` when neither changes it. */
    buildStagedColDef(
        column: AgColumn,
        update: CalculatedColumnUpdate | undefined,
        expressionError: CalculatedExpressionError | undefined,
        getStagedColDef: (column: AgColumn) => ColDef | undefined
    ): ColDef | undefined;
    /** Stages the edits each dialog opened with staging holds for `applyDebounce`, before Apply applies them. */
    flushStagedDialogEdits(): void;
    /** Closes each dialog opened with staging, as what they staged is discarded. */
    closeStagedDialogs(): void;
    /** Closes the dialog open on the column `colId`, as its removal does. */
    closeCalculatedColumnDialog(colId: string): void;
    /** Closes the dialog open on the column `colId` as the user does: its latest edit is kept. */
    closeCalculatedColumnDialogKeepingEdits(colId: string): void;
    /** The calculated counterpart of {@link IDuplicateColumnsService.createStagedCopy}. */
    createStagedCopy(column: AgColumn): AgColumn;
    openCalculatedColumnDialog(
        column: AgColumn | null | undefined,
        mode: 'add' | 'edit',
        focusDialog?: boolean,
        restoreFocusParams?: {
            getEventSource?: () => HTMLElement;
            headerPosition: HeaderPosition | null;
        },
        staging?: IDeferredColumnStaging
    ): void;
    /** The Edit (or View) Calculated Column item for `column`, its dialog giving focus back to `getEventSource`;
     *  `null` when `column` is not calculated or calculated columns are off. */
    getEditMenuItem(
        column: AgColumn | null,
        getEventSource: () => HTMLElement,
        staging?: IDeferredColumnStaging
    ): MenuItemDef | null;
    /** Raises the calculated column events a build's new columns owe, after `newColumnsLoaded`; not called while a
     *  build staged behind it waits, as that one replaces its columns. */
    onColumnsLoaded(source: ColumnEventType): void;
    /** Follows an options change, reading `calculatedColumns`; whether the columns need a build for it. */
    applyOptions(): boolean;
    /** The outermost column update ended: the columns its operations changed are no longer theirs. */
    endColUpdate(): void;
    isEnabled(): boolean;
    isHighlightedColumn(column: AgColumn | null): boolean;
    getExpressionError(column: AgColumn): CalculatedExpressionError | undefined;
    /** The ƒx icon shown before the column name outside the header. */
    readonly indicatorIcon: ColumnIndicatorIcon;
}
