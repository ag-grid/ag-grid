import {
    _addManagedElementListeners,
    _camelCaseToHumanText,
    _findFocusableElements,
    _isNothingFocused,
    _isStringLargerThan,
    _requestAnimationFrame,
    _translateTokens,
} from 'ag-stack';

import type {
    AgColumn,
    BeanCollection,
    CalculatedColumnExpressionPicker,
    CalculatedColumnExpressionValidation,
    CalculatedColumnUpdate,
    CalculatedColumnValidationErrors,
    CalculatedColumnValidationReason,
    CalculatedColumnValidationState,
    CalculatedColumnsGridOption,
    CalculatedColumnsOptions,
    CalculatedExpressionError,
    CalculatedUserColumnState,
    ColDef,
    ColKey,
    ColumnEventType,
    ColumnIndicatorIcon,
    ColumnTreeBuild,
    HeaderPosition,
    ICalculatedColumnsService,
    IDeferredColumnStaging,
    MenuItemDef,
    NamedBean,
    RefreshCalculatedColumnsParams,
    UserColumnProperty,
    UserColumnPropertyKey,
    UserColumnState,
    _GridOptionReactions,
    _ReactionSlot,
} from 'ag-grid-community';
import {
    BeanStub,
    _addColumnDefaultAndTypes,
    _addGridCommonParams,
    _createIconNoSpan,
    _isCalculatedColumnsEnabled,
    _mergedEqual,
    _normaliseCalculatedExpression,
    _toColumnId,
} from 'ag-grid-community';

import { getBuildColumn } from '../columns/columnTreeEdit';
import { inspectFormulaExpression } from '../formula/ast/parsers';
import type { FormulaError } from '../formula/ast/utils';
import type { MenuRestoreFocusParams, MenuUtils } from '../menu/menuUtils';
import type {
    DeclaredColumnEntry,
    UserColDefProcessor,
    UserColumnEntry,
    UserColumnKind,
    UserColumnRecord,
    UserColumnsService,
} from '../userColumns/userColumnsService';
import {
    createRecord,
    getInitialAggregation,
    setCreateOnlyAggregation,
    withoutProperties,
} from '../userColumns/userColumnsService';
import { Dialog } from '../widgets/dialog';
import type { CalculatedColumnExpressionPresentation } from './calculatedColumnExpressionEditor';
import {
    CalculatedColumnForm,
    DEFAULT_CALCULATED_COLUMN_DATA_TYPES,
    DEFAULT_CALCULATED_COLUMN_EXPRESSION_PICKERS,
    DEFAULT_DRAFT,
} from './calculatedColumnForm';
import type {
    CalculatedColumnDataTypeOption,
    CalculatedColumnDraft,
    ColumnSuggestion,
} from './calculatedColumnFormTypes';
import type { CalculatedColumnReferenceMapper } from './calculatedColumnReferenceMapper';
import {
    createCalculatedColumnReferenceMapper,
    getCalculatedColumnReferences,
    translateCalculatedColumnReferenceError,
} from './calculatedColumnReferenceMapper';
import {
    USER_OWNED_PROPERTIES,
    clearInheritedValueSource,
    clearStaleDataTypeProperties,
    getCalculatedColumnChanges,
    getIgnoredCalculatedColDefProperties,
    pickUserOwnedProperties,
    replaceBracketReferences,
    toCalculatedColDef,
    toFormulaString,
} from './calculatedColumnUtils';

interface DialogValidation {
    expression: string;
    errors: CalculatedColumnValidationErrors | null;
    expressionError?: CalculatedExpressionError;
}

// bounds the parse-error memo; dialog keystrokes feed it one entry per expression variant.
const FORMULA_ERROR_CACHE_LIMIT = 256;
const AGGREGATION_KEYS: readonly (keyof ColDef)[] = ['aggFunc', 'showValuesAs'];

const BASE_DATA_TYPE_LOCALE_KEYS: Record<string, string> = {
    text: 'dataTypeText',
    number: 'dataTypeNumber',
    bigint: 'dataTypeBigInt',
    boolean: 'dataTypeBoolean',
    date: 'dataTypeDate',
    dateString: 'dataTypeDateString',
    dateTime: 'dataTypeDateTime',
    dateTimeString: 'dataTypeDateTimeString',
    object: 'dataTypeObject',
};

type CalcColEventCommonParams = {
    column: AgColumn;
    columns: AgColumn[];
    expression: string;
    source: ColumnEventType;
};

type CalculatedColumnDialogRestoreFocusParams = {
    getEventSource?: () => HTMLElement;
    headerPosition: HeaderPosition | null;
};

type CalculatedColumnDialogContext = {
    colId: string;
    sourceColumn: AgColumn | null;
    liveApply: boolean;
    mapper: CalculatedColumnReferenceMapper;
    initialHeaderName?: string;
    /** Set when the dialog edits for a deferred Columns Tool Panel, which keeps its updates until Apply. */
    staging?: IDeferredColumnStaging;
};

type ProcessColDef = NonNullable<CalculatedColumnsOptions['processColDef']>;

type ColDefProcessor = {
    processColDef: ProcessColDef;
    hasCol: (colId: string) => boolean;
    getCol: (colId: string) => AgColumn | null;
};

type OpenCalculatedColumnDialog = {
    dialog: Dialog;
    staging: IDeferredColumnStaging | undefined;
    highlight: boolean;
    readOnly: boolean;
    refreshValidation: () => void;
};

/** How the builds of a column update tell a column an operation changed: `null`, not at all; a set, but its changes to
 *  those properties; `'validity'`, its validity alone; else its lifecycle and validity, with that source. */
type OpColEvents = ColumnEventType | 'validity' | Set<string> | null;

type KnownCalculatedColumn = {
    column: AgColumn;
    colDef: ColDef;
};

type PendingLiveApplyUpdate = {
    colDef: CalculatedColumnUpdate;
    expressionError?: CalculatedExpressionError;
    timeout?: number;
};

/** The options {@link CalculatedColumnsService.applyOptions} follows, applied by the column model's options pass. */
const CALCULATED_COLS_OPTION_REACTIONS = { calculatedColumns: ['calculatedColumns'] } satisfies _GridOptionReactions;

export class CalculatedColumnsService extends BeanStub implements NamedBean, ICalculatedColumnsService, UserColumnKind {
    public readonly beanName = 'calculatedColsSvc' as const;
    public readonly idPrefix = 'calculated_';
    public readonly survivesColumnDefs = false;
    public readonly staysBySource = false;
    public readonly makesCopies = false;
    public readonly resolveColDef = resolveCalculatedColDef;
    public readonly writeState = writeCalculatedState;
    public optionReactions: _ReactionSlot<typeof CALCULATED_COLS_OPTION_REACTIONS>;

    public readonly indicatorIcon: ColumnIndicatorIcon = {
        iconName: 'calculatedColumnsHeader',
        cls: 'ag-calculated-column-icon',
        tooltipLocation: 'calculatedColumnIndicator',
        // Browser tooltips are written on refresh, and the expression names the columns it references.
        addRefreshListeners: (bean, column, refresh) => {
            bean.addManagedListeners(column, { colDefChanged: refresh });
            bean.addManagedEventListeners({ newColumnsLoaded: refresh, columnHeaderNameChanged: refresh });
        },
        refresh: (column) => column.primaryColumn?.calculated === true,
        getTooltip: (column) => {
            const primaryColumn = column.primaryColumn;
            return primaryColumn?.calculated ? this.getExpressionTooltip(primaryColumn) : null;
        },
    };

    private validationStatesByColId = new Map<string, CalculatedColumnValidationState>();
    private validationStatesInitialised = false;
    // Guards the first lifecycle pass so the initial column set establishes a baseline without emitting events.
    private lifecycleInitialised = false;
    private knownCalculatedColumns = new Map<string, KnownCalculatedColumn>();
    /** The declared columns as authored when the option turned on: the next lifecycle check compares with them. */
    private turnedOnColumns: Map<string, KnownCalculatedColumn> | null = null;
    /** The columns operations changed in the current column update (a fact of the update, not the baselines'). */
    private readonly opCols = new Map<string, OpColEvents>();
    private readonly openDialogsByColId = new Map<string, OpenCalculatedColumnDialog>();
    private readonly liveCreationColumnIds = new Set<string>();
    private readonly pendingLiveApplyUpdatesByColId = new Map<string, PendingLiveApplyUpdate>();
    // Memoised parse results keyed by expression; see getFormulaError.
    private readonly formulaErrorsByExpression = new Map<string, FormulaError | null>();
    // Guaranteed present: registered by SharedUserColumnsModule, which CalculatedColumnsModule depends on.
    private userColsSvc!: UserColumnsService;
    private appliedCalculatedColumns: CalculatedColumnsGridOption | undefined;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(CALCULATED_COLS_OPTION_REACTIONS, ['columns']);
    }

    public postConstruct(): void {
        const userColsSvc = this.beans.userColsSvc as UserColumnsService;
        this.userColsSvc = userColsSvc;
        userColsSvc.registerKind(this);
        this.appliedCalculatedColumns = this.gos.get('calculatedColumns');
    }

    public applyOptions(): boolean {
        const previousValue = this.appliedCalculatedColumns;
        const currentValue = this.gos.get('calculatedColumns');
        this.appliedCalculatedColumns = currentValue;
        const enabled = _isCalculatedColumnsEnabled(currentValue);
        const enablementChanged = enabled !== _isCalculatedColumnsEnabled(previousValue);
        const previousOptions = typeof previousValue === 'object' ? previousValue : undefined;
        const options = typeof currentValue === 'object' ? currentValue : undefined;
        const rebuild = enablementChanged || (enabled && previousOptions?.processColDef !== options?.processColDef);

        const turnedOn = enablementChanged && enabled;
        this.turnedOnColumns = turnedOn ? this.recordColumnsTurnedOn() : null;
        if (rebuild) {
            if (enabled) {
                this.userColsSvc.adoptUserColumns();
            }
            if (turnedOn) {
                // the columns the user created tell their validity alone; the declared ones compare with the record
                for (const [colId, record] of this.userColsSvc.records) {
                    if (record.kind !== this) {
                        continue;
                    }
                    this.opCols.set(colId, 'validity');
                }
            } else {
                // the columns turned off, or processed anew, tell their validity alone in the build that follows
                for (const column of this.beans.colModel.colDefList) {
                    this.opCols.set(column.colId, 'validity');
                }
                this.markLayer('validity');
            }
        }
        if ((previousOptions?.suppressColumnHighlighting === true) !== (options?.suppressColumnHighlighting === true)) {
            this.refreshOpenDialogHighlights();
        }
        return rebuild;
    }

    public isEnabled(): boolean {
        return _isCalculatedColumnsEnabled(this.gos.get('calculatedColumns'));
    }

    public ownsState(state: UserColumnState): boolean {
        return state.type === undefined || state.type === 'calculated';
    }

    public markStateOp(): void {
        this.markLayer(null);
    }

    public getExpressionError(column: AgColumn): CalculatedExpressionError | undefined {
        const error = this.getOwnEntry(column.colId)?.expressionError;
        return error && error.expression === this.getResolvedAuthoredColDef(column).calculatedExpression
            ? error
            : undefined;
    }

    public refreshCalculatedColumns(params?: RefreshCalculatedColumnsParams): void {
        if (!this.isEnabled()) {
            return;
        }
        const { colModel, formula } = this.beans;
        const columns = params?.columns?.map((key) => colModel.getCol(key)) ?? colModel.colDefList;
        const targets = new Set(columns.filter((column): column is AgColumn => !!column?.calculated));
        const updates: { colId: string; colDef: ColDef; validation: CalculatedColumnExpressionValidation }[] = [];
        for (const column of targets) {
            const colId = column.colId;
            const colDef = pickUserOwnedProperties(this.getResolvedAuthoredColDef(column));
            const validation = this.getExpressionValidation(
                colDef.calculatedExpression ?? '',
                this.getExpressionError(column)
            );
            const context = this.createDialogContext(colId, true, null);
            const result = this.validateDialogDraft(this.toDraft(column, context), context, true);
            const ownEntry = this.getOwnEntry(colId);
            if (_mergedEqual(ownEntry?.expressionError, result.expressionError)) {
                continue;
            }
            if (ownEntry?.declared === false) {
                ownEntry.expressionError = result.expressionError;
            } else {
                this.setDeclaredEntry(colId, ownEntry?.properties ?? {}, result.expressionError);
            }
            updates.push({ colId, colDef, validation });
            this.opCols.set(colId, null); // told below
        }
        if (updates.length) {
            colModel.rebuildCols('api');
        }
        if (params?.columns == null) {
            for (const dialog of this.openDialogsByColId.values()) {
                dialog.refreshValidation();
            }
        } else {
            for (const column of targets) {
                this.openDialogsByColId.get(column.colId)?.refreshValidation();
            }
        }
        if (!targets.size) {
            return;
        }
        // dependencies may be outside the requested columns, so refresh their cached values too
        formula?.refreshFormulas(true);
        for (const { colId, colDef, validation } of updates) {
            const column = colModel.getCol(colId);
            if (column?.calculated) {
                this.dispatchChangedEvents(
                    column,
                    colDef,
                    pickUserOwnedProperties(this.getResolvedAuthoredColDef(column)),
                    'api',
                    validation
                );
            }
        }
    }

    /** The column's definition as the user authored it. The dialog, the reference mapper, saved validation errors and
     *  the created/changed/removed events all read this, so `processColDef` output never shows as, or hides, a user
     *  edit. Validation state events read the built expression instead, as that is the one the grid evaluates. */
    private getResolvedAuthoredColDef(column: AgColumn): ColDef {
        return this.userColsSvc.getRecord(column.colId)?.resolvedAuthoredColDef ?? column.colDef;
    }

    /** The expression as the dialog shows it, with references by header name, after the dialog's field label. */
    private getExpressionTooltip(column: AgColumn): string {
        const beans = this.beans;
        const mapper = createCalculatedColumnReferenceMapper(beans, beans.colModel.colDefList, column.colId);
        const localeTextFunc = this.getLocaleTextFunc();
        return _translateTokens(localeTextFunc, 'calculatedColumnExpressionTooltip', '${label}: ${expression}', {
            label: localeTextFunc('calculatedColumnExpression', 'Expression'),
            expression: mapper.toDisplayExpression(this.getResolvedAuthoredColDef(column).calculatedExpression ?? ''),
        });
    }

    public isHighlightedColumn(column: AgColumn | null): boolean {
        return (
            column != null &&
            this.isEnabled() &&
            this.getOptions()?.suppressColumnHighlighting !== true &&
            this.openDialogsByColId.get(column.colId)?.highlight === true
        );
    }

    private refreshCalculatedColumnHighlight(column: AgColumn | null): void {
        if (column == null) {
            return;
        }

        const cellCtrls = this.beans.rowRenderer.getCellCtrls(null, [column]);
        for (const cellCtrl of cellCtrls) {
            cellCtrl.refreshCalculatedColumnCss();
        }
        this.beans.ctrlsSvc.getHeaderRowContainerCtrl()?.onHeaderClassesChanged(column);
    }

    private refreshOpenDialogHighlights(): void {
        const colsById = this.beans.colModel.colsById;
        for (const [colId, openDialog] of this.openDialogsByColId) {
            if (openDialog.highlight) {
                this.refreshCalculatedColumnHighlight(colsById[colId] ?? null);
            }
        }
    }

    /** The dialog's update to the column `colId`, kept by a deferred Columns Tool Panel when it opened the dialog. */
    private applyDialogUpdate(
        colId: string,
        colDef: CalculatedColumnUpdate,
        expressionError?: CalculatedExpressionError
    ): void {
        const staging = this.openDialogsByColId.get(colId)?.staging;
        if (!staging) {
            this.updateCalculatedColumn(colId, colDef, expressionError);
            return;
        }
        const column = this.getDialogColumn(colId);
        if (column) {
            staging.stageCalculatedColumnUpdate(column, colDef, expressionError);
        }
    }

    public getEditMenuItem(
        column: AgColumn | null,
        getEventSource: () => HTMLElement,
        staging?: IDeferredColumnStaging
    ): MenuItemDef | null {
        if (!this.isEnabled() || !column?.calculated) {
            return null;
        }
        const beans = this.beans;
        const headerPosition = beans.focusSvc.focusedHeader ?? { headerRowIndex: 0, column };
        const localeTextFunc = this.getLocaleTextFunc();
        return {
            name: column.colDef.calculatedColumnReadOnly
                ? localeTextFunc('calculatedColumnView', 'View Calculated Column')
                : localeTextFunc('calculatedColumnEdit', 'Edit Calculated Column'),
            icon: _createIconNoSpan('calculatedColumnEdit', beans, null),
            action: () =>
                this.openCalculatedColumnDialog(column, 'edit', true, { getEventSource, headerPosition }, staging),
        };
    }

    public updateCalculatedColumn(
        colId: string,
        colDef: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): void {
        this.userColsSvc.applyKeepingStagedChanges(() =>
            this.applyCalculatedColumnUpdate(colId, colDef, expressionError)
        );
    }

    public isUpdateChanging(
        column: AgColumn,
        colDef: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): boolean {
        return this.resolveUpdate(column, colDef, expressionError).changed;
    }

    public buildStagedColDef(
        column: AgColumn,
        update: CalculatedColumnUpdate | undefined,
        expressionError: CalculatedExpressionError | undefined,
        getStagedColDef: (column: AgColumn) => ColDef | undefined
    ): ColDef | undefined {
        const colId = column.colId;
        const record = this.userColsSvc.getRecord(colId);
        const anchorColId = record?.anchorColId;
        // processColDef builds a created column from the column it was made beside
        const source = anchorColId == null ? null : this.getDialogColumn(anchorColId);
        const sourceColDef = source ? getStagedColDef(source) : undefined;
        if (!update && !sourceColDef) {
            return undefined;
        }
        const resolved = update ? this.resolveUpdate(column, update, expressionError) : undefined;
        // the build processes a created column's definition; a declared one's is built as stored
        if (!record) {
            return resolved?.merged;
        }
        let builtColDef: ColDef;
        const nextRecord = resolved
            ? { ...record, colDef: resolved.nextColDef, expressionError: resolved.nextExpressionError }
            : { ...record };
        const process = this.createColDefProcessor(this.beans.colModel.colDefBuild!);
        if (source && sourceColDef) {
            // processColDef reads the source as Apply makes it: the same column, holding its staged colDef
            const sourceLiveColDef = source.colDef;
            source.colDef = sourceColDef;
            try {
                builtColDef = process(nextRecord, colId, nextRecord.colDef);
            } finally {
                source.colDef = sourceLiveColDef;
            }
        } else {
            builtColDef = process(nextRecord, colId, nextRecord.colDef);
        }
        return _addColumnDefaultAndTypes(this.beans, builtColDef, colId, false);
    }

    public flushStagedDialogEdits(): void {
        for (const [colId, openDialog] of this.openDialogsByColId) {
            if (!openDialog.staging) {
                continue;
            }
            this.flushLiveApplyUpdate(colId);
        }
    }

    public closeStagedDialogs(): void {
        for (const [colId, openDialog] of this.openDialogsByColId) {
            if (!openDialog.staging) {
                continue;
            }
            this.closeCalculatedColumnDialog(colId);
        }
    }

    /** The calculated column an update can change, else `null`. */
    private getUpdatableColumn(column: ColKey): AgColumn | null {
        if (!this.isEnabled()) {
            return null;
        }
        const targetColumn = this.beans.colModel.getCol(column);
        return targetColumn?.calculated && !targetColumn.colDef.calculatedColumnReadOnly ? targetColumn : null;
    }

    private applyCalculatedColumnUpdate(
        column: ColKey,
        colDef: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ): void {
        const targetColumn = this.getUpdatableColumn(column);
        if (!targetColumn) {
            return;
        }
        const source: ColumnEventType = 'calculatedColumn';
        const colModel = this.beans.colModel;
        const targetColId = targetColumn.colId;
        const previousState = this.validationStatesByColId.get(targetColId);
        const { current, ownEntry, nextColDef, nextExpressionError, changed } = this.resolveUpdate(
            targetColumn,
            colDef,
            expressionError
        );
        const oldColDef = pickUserOwnedProperties(current);
        const oldExpressionValidation = this.getExpressionValidation(
            current.calculatedExpression ?? '',
            this.getExpressionError(targetColumn)
        );
        // Skip when unchanged: a redundant override entry would needlessly re-apply on every later rebuild.
        if (changed) {
            if (ownEntry?.declared === false) {
                ownEntry.colDef = withSavedPropertiesFirst(nextColDef);
                ownEntry.expressionError = nextExpressionError;
            } else {
                this.setDeclaredColOverride(targetColumn, nextColDef, nextExpressionError);
            }
            this.opCols.set(targetColId, null); // told below
            colModel.rebuildCols(source);
        }
        const nextColumn = colModel.colsById[targetColId] ?? targetColumn;
        this.dispatchChangedEvents(
            nextColumn,
            oldColDef,
            pickUserOwnedProperties(this.getResolvedAuthoredColDef(nextColumn)),
            source,
            oldExpressionValidation
        );
        const state = this.validationStatesByColId.get(targetColId);
        if (changed && state !== undefined) {
            const expression = nextColumn.colDef.calculatedExpression ?? '';
            this.dispatchValidationChange(nextColumn, expression, previousState, state, source);
        }
    }

    /** What `colDef` and `expressionError` make of `targetColumn`'s definition and error, and whether it changes. */
    private resolveUpdate(
        targetColumn: AgColumn,
        colDef: CalculatedColumnUpdate,
        expressionError: CalculatedExpressionError | undefined
    ) {
        const current = this.getResolvedAuthoredColDef(targetColumn);
        const safeColDef: CalculatedColumnUpdate = { ...colDef };
        // the dialog shows a resolved title/type; do not persist these defaults on unrelated edits.
        if (safeColDef.headerName === this.getDraftHeaderName(targetColumn, undefined)) {
            delete safeColDef.headerName;
        }
        if (safeColDef.cellDataType === current.cellDataType) {
            delete safeColDef.cellDataType;
        }
        const calcExpr = _normaliseCalculatedExpression(safeColDef.calculatedExpression);
        if (calcExpr !== undefined) {
            safeColDef.calculatedExpression = calcExpr;
        }

        const targetColId = targetColumn.colId;
        const ownEntry = this.getOwnEntry(targetColId);
        const savedError = ownEntry?.expressionError;
        const nextExpressionError = calcExpr === undefined ? savedError : expressionError;
        const nextColDef = this.getUpdatedCalculatedColDef(targetColumn, safeColDef, ownEntry);
        // built as `current` is: without an authored definition, a copy's column holds its initial aggregation
        const record = this.userColsSvc.records.get(targetColId);
        const builtColDef =
            record !== undefined && record.resolvedAuthoredColDef === undefined
                ? withInitialAggregation(nextColDef, getInitialAggregation(record))
                : nextColDef;
        // Error-only changes also invalidate evaluated values and update persisted state.
        const merged = _addColumnDefaultAndTypes(this.beans, builtColDef, targetColId, false);
        // compared as calculated columns, which are never edited or pasted into whatever their definition says
        const changed =
            !_mergedEqual(toCalculatedColDef(merged, targetColId), toCalculatedColDef(current, targetColId)) ||
            !_mergedEqual(nextExpressionError, savedError);
        return { current, ownEntry, nextColDef, nextExpressionError, merged, changed };
    }

    private getFormulaError(expression: string): FormulaError | null {
        const cache = this.formulaErrorsByExpression;
        const cached = cache.get(expression);
        if (cached !== undefined) {
            return cached;
        }
        if (cache.size >= FORMULA_ERROR_CACHE_LIMIT) {
            cache.clear();
        }
        const error = (this.beans.formula?.validateExpression(toFormulaString(expression)) ??
            null) as FormulaError | null;
        cache.set(expression, error);
        return error;
    }

    private getFormulaExpressionError(expression: string): string | null {
        return this.getFormulaError(expression)?.getTranslatedMessage(this.getLocaleTextFunc()) ?? null;
    }

    /** `hasCol` defaults to the built columns; a build in progress passes its own, as `colsById` is only seeded
     *  once the build finishes. */
    private getInvalidColumnReference(
        expression: string,
        hasCol: (colId: string) => boolean = (colId) => !!this.beans.colModel.colsById[colId]
    ): string | undefined {
        let invalidReference: string | undefined;
        replaceBracketReferences(expression, (ref) => {
            if (invalidReference == null && !hasCol(ref)) {
                invalidReference = ref;
            }
            return ref;
        });

        return invalidReference;
    }

    public openCalculatedColumnDialog(
        column: AgColumn | null | undefined,
        mode: 'add' | 'edit',
        focus = true,
        restoreFocusParams?: CalculatedColumnDialogRestoreFocusParams,
        staging?: IDeferredColumnStaging
    ): void {
        if (!this.isEnabled()) {
            return;
        }
        const liveApply = this.isLiveApplyMode();
        if (mode === 'add') {
            const colId = this.userColsSvc.createUniqueColId(this);
            const headerName = this.getLocaleTextFunc()('calculatedColumnDefaultTitle', 'Untitled');
            const draft: CalculatedColumnDraft = { colId, headerName, ...this.getDefaultDraft() };
            if (liveApply) {
                // Live apply adds the column up front, then opens the dialog over it.
                this.liveCreationColumnIds.add(colId);
                const newColumn = this.addUserCalculatedColumn(colId, this.toColDef(draft), column, undefined);
                if (newColumn) {
                    const context = this.createDialogContext(colId, liveApply, column ?? null);
                    this.showDialog(draft, () => null, context, newColumn, focus, restoreFocusParams, column);
                } else {
                    this.liveCreationColumnIds.delete(colId);
                }
                return;
            }
            this.showDialog(
                draft,
                (nextDraft) => {
                    const newColumn = this.addUserCalculatedColumn(
                        nextDraft.colId,
                        this.toColDef(nextDraft),
                        column,
                        undefined
                    );
                    if (newColumn && restoreFocusParams) {
                        this.focusCalculatedColumn(nextDraft.colId);
                    }
                },
                this.createDialogContext(colId, liveApply, column ?? null),
                undefined,
                focus,
                restoreFocusParams,
                column
            );
            return;
        }

        if (!column?.calculated) {
            return;
        }
        // Built once and shared by toDraft + showDialog — both need the same column snapshot.
        const context = this.createDialogContext(column.colId, liveApply, null, staging);
        const draft = this.toDraft(column, context);
        this.showDialog(
            draft,
            (nextDraft) => {
                const { colId: _, ...update } = this.toColDef(nextDraft);
                this.applyDialogUpdate(column.colId, update);
            },
            context,
            column,
            focus,
            restoreFocusParams,
            column
        );
    }

    /** Adds a calculated column with `column`'s expression right of it, as its saved entry would rebuild it. */
    public duplicateCalculatedColumn(
        column: AgColumn,
        initialState: ColDef,
        initialColumnState: ColDef,
        stagedColId: string | undefined
    ): AgColumn | undefined {
        const colId = stagedColId ?? this.userColsSvc.createUniqueColId(this);
        const colDef = this.copyColDef(column, colId);
        const expressionError = this.getExpressionError(column);
        return this.addUserCalculatedColumn(colId, colDef, column, expressionError, initialState, initialColumnState);
    }

    public createStagedCopy(column: AgColumn): AgColumn {
        const userColsSvc = this.userColsSvc;
        const colId = userColsSvc.createUniqueColId(this);
        const colDef = this.toAddedColDef(this.copyColDef(column, colId), column);
        return userColsSvc.stage(this, colId, colDef, column, undefined, this.getExpressionError(column));
    }

    private copyColDef(column: AgColumn, colId: string): ColDef {
        return toCalculatedColDef(pickUserOwnedProperties(this.getResolvedAuthoredColDef(column)), colId);
    }

    // Adds a created calculated column beside `anchorColumn` and builds it; that build raises its created event.
    private addUserCalculatedColumn(
        colId: string,
        colDef: ColDef,
        anchorColumn: AgColumn | null | undefined,
        expressionError: CalculatedExpressionError | undefined,
        initialState?: ColDef,
        initialColumnState?: ColDef
    ): AgColumn | undefined {
        const userColsSvc = this.userColsSvc;
        const colModel = this.beans.colModel;
        userColsSvc.applyKeepingStagedChanges(() => {
            const record = userColsSvc.add(
                this,
                colId,
                this.toAddedColDef(colDef, anchorColumn),
                anchorColumn,
                undefined
            );
            record.expressionError = expressionError;
            record.initialState = initialState;
            record.initialColumnState = initialColumnState;
            // set before the build: the first one holding the column, maybe one this waits behind, raises its events
            this.opCols.set(colId, 'calculatedColumn');
            colModel.rebuildCols('calculatedColumn');
        });
        return colModel.colsById[colId] ?? undefined;
    }

    /** `colDef` as a column added beside `anchorColumn` keeps it: editable, shown with the anchor in its group. */
    private toAddedColDef(colDef: ColDef, anchorColumn: AgColumn | null | undefined): ColDef {
        const nextColDef = { ...colDef, calculatedColumnReadOnly: false };
        const columnGroupShow = anchorColumn?.colDef.columnGroupShow;
        if (columnGroupShow != null) {
            nextColDef.columnGroupShow = columnGroupShow;
        }
        return withSavedPropertiesFirst(nextColDef);
    }

    public removeCalculatedColumn(column: AgColumn | null | undefined): void {
        if (!this.isEnabled()) {
            return;
        }
        if (!column?.calculated || column.colDef.calculatedColumnReadOnly) {
            return;
        }
        this.removeColumn(column);
    }

    public applyStagedRemoval(column: AgColumn): void {
        if (!this.isEnabled()) {
            return;
        }
        this.removeColumn(column);
    }

    private removeColumn(column: AgColumn): void {
        const source: ColumnEventType = 'calculatedColumn';
        const colId = column.colId;
        this.closeCalculatedColumnDialog(colId);
        const userColsSvc = this.userColsSvc;
        userColsSvc.applyKeepingStagedChanges(() => {
            if (!userColsSvc.remove(colId)) {
                // a removal of a declared column is saved, so it stays removed across restores
                userColsSvc.setDeclaredEntry(colId, { kind: this, declared: true, removed: true });
            }
            this.opCols.set(colId, source);
            this.beans.colModel.rebuildCols(source);
        });
    }

    /** This kind's entry for `colId`: a column the user created, changed, or a deferred Columns Tool Panel stages. */
    private getOwnEntry(colId: string): UserColumnRecord | DeclaredColumnEntry | undefined {
        const userColsSvc = this.userColsSvc;
        const entry = userColsSvc.entries.get(colId) ?? userColsSvc.staged.get(colId);
        return entry?.kind === this ? entry : undefined;
    }

    /** What `state` (never a duplicate: `ownsState`) describes: a column, a declared one's change or removal. */
    public readState(state: CalculatedUserColumnState, colId: string): UserColumnEntry | null {
        if (state.removed) {
            return { kind: this, declared: true, removed: true };
        }
        const properties = acceptProperties(state.properties);
        const expressionError = state.calculatedExpressionError;
        if (state.created) {
            const describesColumn = properties.calculatedExpression != null;
            const colDef = describesColumn
                ? toCalculatedColDef({ ...properties, calculatedColumnReadOnly: false }, colId)
                : properties;
            const record = createRecord(this, colDef, undefined, _toColumnId(state.parentGroupId) ?? null);
            record.expressionError = expressionError;
            // one without an expression describes no column, but is saved back as read
            return describesColumn ? record : { kind: null, state: writeCalculatedState(record, colId) };
        }
        // State configures the developer's columns: it cannot reinstate one they no longer declare.
        return this.userColsSvc.isDeclared(colId) ? { kind: this, declared: true, properties, expressionError } : null;
    }

    /** Saves the declared column's changed properties and rejection, or drops its entry when it has neither. */
    private setDeclaredEntry(
        colId: string,
        properties: ColDef,
        expressionError: CalculatedExpressionError | undefined
    ): void {
        const changed = expressionError !== undefined || Object.keys(properties).length !== 0;
        this.userColsSvc.setDeclaredEntry(
            colId,
            changed ? { kind: this, declared: true, properties, expressionError } : null
        );
    }

    private isLiveApplyMode(): boolean {
        return this.getOptions()?.applyMode !== 'deferred';
    }

    private getOptions(): CalculatedColumnsOptions | undefined {
        const calculatedColumns = this.gos.get('calculatedColumns');
        return typeof calculatedColumns === 'object' && calculatedColumns != null ? calculatedColumns : undefined;
    }

    /** Saves the user's changes to a `columnDefs`-declared calc col in `userColumns`. Properties
     *  put back to the declared value are dropped, so reverting an edit persists nothing. */
    private setDeclaredColOverride(
        column: AgColumn,
        nextColDef: ColDef,
        expressionError?: CalculatedExpressionError
    ): void {
        const colId = column.colId;
        // The declaration as the developer wrote it: the built column's own definition already has any
        // previous entry merged in, so diffing against it would drop the properties that entry carries.
        const declaredDef = this.userColsSvc.getDeclaredDef(colId) ?? {};
        const declared = pickUserOwnedProperties(declaredDef) as Record<string, any>;
        const next = pickUserOwnedProperties(nextColDef) as Record<string, any>;
        const properties: Record<string, any> = {};
        const nextKeys = Object.keys(next);
        for (let i = 0, len = nextKeys.length; i < len; ++i) {
            const key = nextKeys[i];
            if (next[key] !== declared[key]) {
                properties[key] = next[key];
            }
        }
        const declaredKeys = Object.keys(declared);
        for (let i = 0, len = declaredKeys.length; i < len; ++i) {
            const key = declaredKeys[i];
            if (!(key in next)) {
                properties[key] = undefined; // the update cleared a declared property
            }
        }
        this.setDeclaredEntry(colId, properties as ColDef, expressionError);
    }

    /** The build's `processColDef` applier. `colsById` is seeded after the build, so `processColDef` resolves columns
     *  against the ones built so far, the auto group columns the grouping keeps, and the user columns spliced in. */
    public createColDefProcessor(build: ColumnTreeBuild): UserColDefProcessor {
        const processColDef = this.getOptions()?.processColDef;
        if (!processColDef) {
            return buildStoredColDef;
        }
        const { colModel, autoColSvc } = this.beans;
        const previousCols = colModel.colsById;
        const userColsSvc = this.userColsSvc;
        // none to keep without a group column: the previous build's are the only ones a lookup can return
        const keptAutoCols = autoColSvc?.columns.length
            ? autoColSvc.getKeptCols(build, userColsSvc.getInstances())
            : null;
        const getCol = (colId: string): AgColumn | null => {
            const col = getBuildColumn(build, colId);
            if (col) {
                return col;
            }
            const autoCol = previousCols[colId];
            if (keptAutoCols !== null && autoCol?.colKind === 'auto-group') {
                return keptAutoCols.has(autoCol) ? autoCol : null;
            }
            return userColsSvc.getRecord(colId)?.instance ?? null;
        };
        const processor: ColDefProcessor = {
            processColDef,
            hasCol: (colId) => getCol(colId) !== null || userColsSvc.records.has(colId),
            getCol,
        };
        return (record, colId) => this.processUserColDef(processor, record, colId);
    }

    /** Applies `calculatedColumns.processColDef` to a dialog-created column's stored colDef. The result becomes the
     *  column's own colDef (`userProvidedColDef`) on purpose, so data type and show-values-as reads see it; the
     *  stored colDef is left untouched so the dialog and grid state only ever see the user's values. */
    private processUserColDef(processor: ColDefProcessor, dc: UserColumnRecord, colId: string): ColDef {
        const storedColDef = dc.colDef;
        const anchorId = dc.anchorColId;
        const expression = storedColDef.calculatedExpression ?? '';
        const error = dc.expressionError;
        const result = processor.processColDef(
            _addGridCommonParams(this.gos, {
                colDef: { ...storedColDef },
                sourceColumn: anchorId == null ? null : processor.getCol(anchorId),
                expressionValidation: this.getExpressionValidation(
                    expression,
                    error?.expression === expression ? error : undefined,
                    processor.hasCol
                ),
            })
        );
        let colDef = storedColDef;
        if (result != null) {
            const ignored = getIgnoredCalculatedColDefProperties(result, colId);
            if (ignored.length) {
                this.warn(336, { colId, properties: ignored });
            }
            // An omitted expression would silently stop the column being calculated, so keep the user's.
            colDef = toCalculatedColDef(
                { ...result, calculatedExpression: result.calculatedExpression ?? storedColDef.calculatedExpression },
                colId
            );
            // only an explicit callback value can lock a created column, after its initial live dialog closes
            if (this.liveCreationColumnIds.has(colId) || colDef.calculatedColumnReadOnly == null) {
                colDef.calculatedColumnReadOnly = false;
            }
        }
        dc.resolvedAuthoredColDef = _addColumnDefaultAndTypes(this.beans, storedColDef, colId, false);
        return withInitialAggregation(colDef, getInitialAggregation(dc));
    }

    public endColUpdate(): void {
        this.opCols.clear();
    }

    /** Marks the columns the kinds' `userColumns` entries name for the column update; with `null` (a state op), a
     *  declared column the user changed only by the properties changed. */
    private markLayer(events: 'validity' | null): void {
        const opCols = this.opCols;
        this.userColsSvc.entries.forEach((entry, colId) => {
            if (entry.kind === null) {
                return;
            }
            const marked = opCols.get(colId);
            if (
                events === null &&
                entry.declared &&
                !entry.removed &&
                (marked === undefined || marked instanceof Set)
            ) {
                const properties = marked ?? new Set<string>();
                for (const property of Object.keys(entry.properties ?? {})) {
                    properties.add(property);
                }
                opCols.set(colId, properties);
            } else {
                opCols.set(colId, events);
            }
        });
    }

    /** The definition `column` takes from `colDefUpdate` over its own entry `ownEntry`, else over its declaration. */
    private getUpdatedCalculatedColDef(
        column: AgColumn,
        colDefUpdate: CalculatedColumnUpdate,
        ownEntry: UserColumnRecord | DeclaredColumnEntry | undefined
    ): ColDef {
        const colId = column.colId;
        const userColDef = column.getUserProvidedColDef();
        // A declared col the user already edited resolves against its entry merged over the declaration.
        const override = ownEntry?.declared ? ownEntry.properties : undefined;
        const declaredDef = this.userColsSvc.getDeclaredDef(colId) ?? userColDef;
        const declaredColDef = override ? { ...declaredDef, ...override } : declaredDef;
        const baseColDef = (ownEntry?.declared === false ? ownEntry.colDef : declaredColDef) ?? column.colDef;
        const safeUpdate: ColDef = { ...colDefUpdate };
        delete safeUpdate.colId;

        const nextColDef = {
            ...clearStaleDataTypeProperties(baseColDef, userColDef, safeUpdate),
            ...safeUpdate,
        };
        nextColDef.calculatedExpression ??= baseColDef.calculatedExpression;

        return toCalculatedColDef(nextColDef, colId);
    }

    private createDialogContext(
        colId: string,
        liveApply: boolean,
        sourceColumn: AgColumn | null,
        staging?: IDeferredColumnStaging
    ): CalculatedColumnDialogContext {
        const beans = this.beans;
        const calculatedColumn = this.getDialogColumn(colId);
        const isColumnReferenceable = this.getOptions()?.isColumnReferenceable;
        const originalError = calculatedColumn && this.getExpressionError(calculatedColumn);
        const columns = staging?.getPrimaryColumns() ?? beans.colModel.colDefList;
        const mapper = createCalculatedColumnReferenceMapper(beans, columns, colId, {
            originalExpression: calculatedColumn
                ? (this.getResolvedAuthoredColDef(calculatedColumn).calculatedExpression ?? '')
                : undefined,
            originalError:
                originalError?.reason === 'restrictedReference'
                    ? { type: 'restricted', reference: originalError.reference }
                    : undefined,
            isColumnReferenceable: isColumnReferenceable
                ? (column) =>
                      isColumnReferenceable(
                          _addGridCommonParams(this.gos, {
                              column,
                              colDef: column.colDef,
                              calculatedColumn,
                              sourceColumn,
                          })
                      )
                : undefined,
            staging,
        });
        return {
            colId,
            sourceColumn,
            liveApply,
            mapper,
            initialHeaderName: calculatedColumn
                ? (staging?.getStagedHeaderName(calculatedColumn) ??
                  this.getDraftHeaderName(calculatedColumn, staging?.getStagedCalculatedColumnUpdate(calculatedColumn)))
                : undefined,
            staging,
        };
    }

    /** The column a dialog edits: the grid's, else a copy a deferred Columns Tool Panel stages, else none yet. */
    private getDialogColumn(colId: string): AgColumn | null {
        return this.beans.colModel.getCol(colId) ?? this.userColsSvc.staged.get(colId)?.instance ?? null;
    }

    private validateDialogDraft(
        draft: CalculatedColumnDraft,
        context: CalculatedColumnDialogContext,
        revalidate = false
    ): DialogValidation {
        const { colId, mapper, liveApply, sourceColumn } = context;
        const { expression, error } = mapper.toInternalExpression(
            draft.calculatedExpression,
            revalidate ? 'revalidate' : undefined
        );
        const restricted = error?.type === 'restricted';
        const column = this.getDialogColumn(colId);
        const getValidationErrors = this.getOptions()?.getValidationErrors;
        const savedError = column && this.getExpressionError(column);
        const savedCustomError =
            !revalidate && savedError?.reason === 'customValidation' && savedError.expression === expression
                ? savedError
                : undefined;
        const savedMessages = savedCustomError?.messages ?? null;
        // fast path: without a callback, live mode can only surface the saved messages below
        if (liveApply && !getValidationErrors && !restricted) {
            return {
                expression,
                errors: savedMessages ? { calculatedExpression: savedMessages } : null,
                expressionError: savedCustomError,
            };
        }
        let internalError: string | null = null;
        if (error) {
            internalError = translateCalculatedColumnReferenceError(error, this.getLocaleTextFunc());
        } else if (!_isStringLargerThan(expression, 0, true)) {
            if (!liveApply) {
                internalError = this.getLocaleTextFunc()('calculatedColumnExpressionEmpty', 'Enter an expression');
            }
        } else {
            internalError =
                this.inspectDialogExpression(
                    draft.calculatedExpression,
                    mapper,
                    revalidate ? 'revalidate' : 'diagnostics'
                ).diagnostic?.message ?? null;
        }
        const internalErrors = this.normaliseValidationErrors({
            headerName:
                !liveApply && !draft.headerName.trim()
                    ? [this.getLocaleTextFunc()('calculatedColumnTitleEmpty', 'Enter a title')]
                    : undefined,
            calculatedExpression: internalError ? [internalError] : undefined,
        });

        // saved errors survive state restoration; application callbacks are never run during restore
        let errors: CalculatedColumnValidationErrors | null = {
            ...internalErrors,
            calculatedExpression: internalErrors?.calculatedExpression ?? savedMessages ?? undefined,
        };
        if (getValidationErrors) {
            errors = getValidationErrors(
                _addGridCommonParams(this.gos, {
                    colDef: {
                        ...(column && this.getResolvedAuthoredColDef(column)),
                        ...this.toColDef(draft),
                        calculatedExpression: expression,
                    },
                    displayExpression: draft.calculatedExpression,
                    referencedColumns: getCalculatedColumnReferences(this.beans, expression),
                    internalErrors,
                    column,
                    sourceColumn,
                })
            );
        }
        errors = this.normaliseValidationErrors(errors);
        if (restricted && !errors?.calculatedExpression) {
            errors = { ...errors, calculatedExpression: [internalError!] };
        }
        const messages = errors?.calculatedExpression;
        return {
            expression,
            errors,
            expressionError: restricted
                ? { expression, reason: 'restrictedReference', reference: error.reference }
                : messages && (getValidationErrors || savedCustomError)
                  ? { expression, reason: 'customValidation', messages }
                  : undefined,
        };
    }

    private normaliseValidationErrors(
        errors: CalculatedColumnValidationErrors | null
    ): CalculatedColumnValidationErrors | null {
        const result: CalculatedColumnValidationErrors = {};
        for (const field of ['headerName', 'cellDataType', 'calculatedExpression'] as const) {
            const messages = errors?.[field];
            if (messages?.length) {
                result[field] = [...messages];
            }
        }
        return Object.keys(result).length ? result : null;
    }

    private inspectDialogExpression(
        expression: string,
        mapper: CalculatedColumnReferenceMapper,
        mode: 'diagnostics' | 'revalidate' = 'diagnostics'
    ): CalculatedColumnExpressionPresentation {
        const { tokens, references, error, range } = inspectFormulaExpression(this.beans, expression);
        const referenceError = mapper.toInternalExpression(expression, mode, references).error;
        if (referenceError) {
            return {
                tokens,
                diagnostic: {
                    message: translateCalculatedColumnReferenceError(referenceError, this.getLocaleTextFunc()),
                    range: referenceError.range,
                },
            };
        }
        return {
            tokens,
            diagnostic: error ? { message: error.getTranslatedMessage(this.getLocaleTextFunc()), range } : undefined,
        };
    }

    private showDialog(
        draft: CalculatedColumnDraft,
        onApply: (draft: CalculatedColumnDraft) => void,
        context: CalculatedColumnDialogContext,
        columnToHighlight?: AgColumn | null,
        focusDialog = true,
        restoreFocusParams?: CalculatedColumnDialogRestoreFocusParams,
        restoreFocusColumn?: AgColumn | null
    ): void {
        const { colId, liveApply } = context;
        const openDialogState = this.openDialogsByColId.get(colId);
        if (openDialogState) {
            this.beans.menuSvc?.hidePopupMenu();
            if (focusDialog) {
                openDialogState.dialog.getGui().focus({ preventScroll: true });
            }
            return;
        }

        const state: { close?: () => void; resolved: boolean } = { resolved: false };
        const readOnly = !!columnToHighlight?.colDef.calculatedColumnReadOnly;
        const handleValidate = (nextDraft: CalculatedColumnDraft): CalculatedColumnValidationErrors | null => {
            const result = this.validateDialogDraft(nextDraft, context);
            if (liveApply && !readOnly && columnToHighlight) {
                const savedError = this.getExpressionError(columnToHighlight);
                // reconcile both new and cleared rejections when reopening
                if (!_mergedEqual(savedError, result.expressionError)) {
                    this.scheduleLiveApplyUpdate(nextDraft, context, result);
                }
            }
            return result.errors;
        };
        const handleApply = (nextDraft: CalculatedColumnDraft): CalculatedColumnValidationErrors | null => {
            if (state.resolved) {
                return null;
            }
            const result = this.validateDialogDraft(nextDraft, context);
            if (result.errors) {
                return result.errors;
            }
            state.resolved = true;
            onApply({ ...nextDraft, calculatedExpression: result.expression });
            state.close?.();
            return null;
        };
        const handleCancel = () => {
            if (state.resolved) {
                return;
            }
            state.resolved = true;
            state.close?.();
        };
        const handleDraftChange = liveApply
            ? (nextDraft: CalculatedColumnDraft) => this.scheduleLiveApplyUpdate(nextDraft, context)
            : undefined;
        const dataTypeOptions = this.getDataTypeOptions(draft.cellDataType);

        const form = this.createManagedBean(
            new CalculatedColumnForm(
                draft,
                dataTypeOptions,
                this.getExpressionPickers(),
                () => context.mapper.suggestions,
                () => this.getFunctionSuggestions(),
                (expression, errors) => {
                    const presentation = this.inspectDialogExpression(expression, context.mapper);
                    // live diagnostics do not block updates; custom feedback still controls which errors are shown
                    const showLiveDiagnostic =
                        liveApply && !!expression.trim() && !this.getOptions()?.getValidationErrors && !errors?.length;
                    if (
                        presentation.diagnostic &&
                        !showLiveDiagnostic &&
                        !errors?.includes(presentation.diagnostic.message)
                    ) {
                        presentation.diagnostic = undefined;
                    }
                    return presentation;
                },
                handleValidate,
                handleApply,
                handleCancel,
                liveApply,
                handleDraftChange,
                readOnly
            )
        );
        const dialog = this.createManagedBean(
            new Dialog({
                title: readOnly
                    ? this.getLocaleTextFunc()('calculatedColumnView', 'View Calculated Column')
                    : this.getLocaleTextFunc()('calculatedColumn', 'Calculated Column'),
                component: form,
                minWidth: 320,
                width: 400,
                minHeight: 380,
                height: 380,
                centered: true,
                movable: true,
                resizable: true,
                modal: false,
                cssIdentifier: 'calculated-column',
                closedCallback: (event) => {
                    const column = restoreFocusParams
                        ? restoreFocusColumn
                        : (this.beans.colModel.getCol(colId) ?? restoreFocusColumn);
                    if (focusDialog && column) {
                        this.restoreFocusOnDialogClose(column, form.getGui(), event, restoreFocusParams);
                    }
                },
            })
        );
        state.close = () => dialog.close();
        this.openDialogsByColId.set(colId, {
            dialog,
            staging: context.staging,
            highlight: columnToHighlight != null,
            readOnly,
            refreshValidation: () => this.refreshDialogValidation(form, context),
        });
        this.refreshCalculatedColumnHighlight(columnToHighlight ?? null);
        if (focusDialog) {
            const focusableElements = _findFocusableElements(form.getGui());
            (focusableElements[0] ?? dialog.getGui()).focus({ preventScroll: true });
        }
        const destroyDialogMouseListeners = _addManagedElementListeners(this, dialog.getGui(), {
            mousedown: () => form.hideSuggestions(),
        });
        dialog.addDestroyFunc(() => {
            for (let i = 0, len = destroyDialogMouseListeners.length; i < len; ++i) {
                destroyDialogMouseListeners[i]();
            }
        });
        dialog.addDestroyFunc(() => {
            if (!this.beans.context.isDestroyed()) {
                this.flushLiveApplyUpdate(colId);
            } else {
                this.cancelLiveApplyUpdate(colId);
            }
            if (this.openDialogsByColId.get(colId)?.dialog === dialog) {
                this.openDialogsByColId.delete(colId);
                this.refreshCalculatedColumnHighlight(columnToHighlight ?? null);
            }
            this.finishLiveCreation(colId);
        });
        dialog.addEventListener('destroyed', () => this.destroyBean(form));
    }

    private refreshDialogValidation(form: CalculatedColumnForm, context: CalculatedColumnDialogContext): void {
        const { colId, liveApply, sourceColumn, staging } = context;
        context.mapper = this.createDialogContext(colId, liveApply, sourceColumn, staging).mapper;
        form.refreshValidation((draft) => {
            const result = this.validateDialogDraft(draft, context, true);
            const pending = this.pendingLiveApplyUpdatesByColId.get(colId);
            if (pending) {
                // keep the draft and its deadline; only replace the cached validation and reference conversion
                pending.colDef = this.getLiveApplyColDef(draft, result, context.initialHeaderName);
                pending.expressionError = result.expressionError;
            }
            return result.errors;
        });
    }

    private restoreFocusOnDialogClose(
        column: AgColumn,
        eComp: HTMLElement,
        event: MouseEvent | TouchEvent | KeyboardEvent | undefined,
        params: CalculatedColumnDialogRestoreFocusParams | undefined
    ): void {
        if (this.beans.context.isDestroyed()) {
            return;
        }
        const getEventSource = params?.getEventSource;
        if (!getEventSource) {
            if (column.isAlive() && _isNothingFocused(this.beans)) {
                const headerPosition = this.beans.headerNavigation?.getHeaderPositionForColumn(column, false);
                if (headerPosition) {
                    this.beans.focusSvc.focusHeaderPosition({ headerPosition });
                }
            }
            return;
        }

        const restoreFocusParams: MenuRestoreFocusParams = {
            column,
            columnIndex: column.allColsIndex,
            headerPosition: params.headerPosition,
            getEventSource,
        };

        (this.beans.menuUtils as MenuUtils | undefined)?.restoreFocusOnClose(restoreFocusParams, eComp, event, true);
        if (_isNothingFocused(this.beans) && params.headerPosition) {
            this.beans.focusSvc.focusHeaderPosition({ headerPosition: params.headerPosition });
        }
    }

    private scheduleLiveApplyUpdate(
        draft: CalculatedColumnDraft,
        context: CalculatedColumnDialogContext,
        validation = this.validateDialogDraft(draft, context)
    ): CalculatedColumnValidationErrors | null {
        const colId = context.colId;
        const { errors, expressionError } = validation;
        const update = this.getLiveApplyColDef(draft, validation, context.initialHeaderName);
        const configuredDelay = this.getOptions()?.applyDebounce ?? 0;
        const delay = Number.isInteger(configuredDelay) && configuredDelay >= 0 ? configuredDelay : 0;
        const previous = this.pendingLiveApplyUpdatesByColId.get(colId);
        if (delay === 0 && previous && previous.timeout === undefined) {
            previous.colDef = update;
            previous.expressionError = expressionError;
            return errors;
        }

        this.cancelLiveApplyUpdate(colId);
        const pending: PendingLiveApplyUpdate = { colDef: update, expressionError };
        this.pendingLiveApplyUpdatesByColId.set(colId, pending);
        const apply = () => {
            // a cancelled frame must not flush an edit from a later dialog or schedule
            if (this.isAlive() && this.pendingLiveApplyUpdatesByColId.get(colId) === pending) {
                this.flushLiveApplyUpdate(colId);
            }
        };
        if (delay > 0) {
            pending.timeout = window.setTimeout(apply, delay);
        } else {
            _requestAnimationFrame(this.beans, apply);
        }
        return errors;
    }

    private getLiveApplyColDef(
        draft: CalculatedColumnDraft,
        validation: DialogValidation,
        initialHeaderName: string | undefined
    ): CalculatedColumnUpdate {
        const { colId: _, ...update } = this.toColDef({ ...draft, calculatedExpression: validation.expression });
        // validate the raw title, but preserve the existing live-mode fallback for an accepted empty title
        update.headerName ||= initialHeaderName;
        // rejected drafts stay in the form, not in the pending or committed column definition
        if (validation.errors?.headerName) {
            delete update.headerName;
        }
        if (validation.errors?.cellDataType) {
            delete update.cellDataType;
        }
        return update;
    }

    private flushLiveApplyUpdate(colId: string): void {
        const pending = this.pendingLiveApplyUpdatesByColId.get(colId);
        if (pending === undefined) {
            return;
        }

        this.cancelLiveApplyUpdate(colId);
        this.applyDialogUpdate(colId, pending.colDef, pending.expressionError);
    }

    private cancelLiveApplyUpdate(colId: string): void {
        const pending = this.pendingLiveApplyUpdatesByColId.get(colId);
        if (pending?.timeout !== undefined) {
            window.clearTimeout(pending.timeout);
        }
        this.pendingLiveApplyUpdatesByColId.delete(colId);
    }

    public closeCalculatedColumnDialog(colId: string): void {
        this.liveCreationColumnIds.delete(colId);
        const openDialog = this.openDialogsByColId.get(colId);
        if (openDialog === undefined) {
            return;
        }

        this.cancelLiveApplyUpdate(colId);
        openDialog.dialog.close();
    }

    public closeCalculatedColumnDialogKeepingEdits(colId: string): void {
        this.openDialogsByColId.get(colId)?.dialog.close();
    }

    private finishLiveCreation(colId: string): void {
        const { context, colModel } = this.beans;
        if (
            this.liveCreationColumnIds.delete(colId) &&
            !context.isDestroyed() &&
            colModel.getCol(colId)?.calculated &&
            this.getOptions()?.processColDef
        ) {
            this.opCols.set(colId, null);
            this.userColsSvc.applyKeepingStagedChanges(() => colModel.rebuildCols('calculatedColumn'));
        }
    }

    private getDefaultDraft(): Omit<CalculatedColumnDraft, 'colId' | 'headerName'> {
        const firstDataType = this.getDataTypeOptions()[0]?.value ?? DEFAULT_DRAFT.cellDataType;
        return {
            ...DEFAULT_DRAFT,
            cellDataType: firstDataType,
        };
    }

    private getDataTypeOptions(currentDataType?: ColDef['cellDataType']): CalculatedColumnDataTypeOption[] {
        const configuredDataTypes = this.getOptions()?.dataTypes;
        const dataTypes = configuredDataTypes
            ? this.getValidConfiguredDataTypes(configuredDataTypes)
            : [...DEFAULT_CALCULATED_COLUMN_DATA_TYPES];

        if (typeof currentDataType === 'string' && dataTypes.indexOf(currentDataType) < 0) {
            dataTypes.push(currentDataType);
        }

        return dataTypes.map((dataType) => ({
            value: dataType,
            text: this.getDataTypeDisplayName(dataType),
        }));
    }

    private getValidConfiguredDataTypes(dataTypes: string[]): string[] {
        const dataTypeSvc = this.beans.dataTypeSvc;
        if (!dataTypeSvc) {
            return [...dataTypes];
        }

        const validDataTypes: string[] = [];
        for (const dataType of dataTypes) {
            if (dataTypeSvc.isDataTypeRegistered(dataType)) {
                validDataTypes.push(dataType);
            } else {
                this.warn(304, { dataType });
            }
        }
        return validDataTypes;
    }

    private getDataTypeDisplayName(dataType: string): string {
        const localeKey = BASE_DATA_TYPE_LOCALE_KEYS[dataType];
        if (localeKey != null) {
            return this.getLocaleTextFunc()(localeKey, this.formatDataTypeName(dataType));
        }

        return this.formatDataTypeName(dataType);
    }

    private formatDataTypeName(dataType: string): string {
        return _camelCaseToHumanText(dataType.replace(/[_-]+/g, '.')) ?? dataType;
    }

    private getExpressionPickers(): CalculatedColumnExpressionPicker[] {
        const expressionPickers = this.getOptions()?.expressionPickers;
        return expressionPickers === undefined
            ? [...DEFAULT_CALCULATED_COLUMN_EXPRESSION_PICKERS]
            : (expressionPickers ?? []);
    }

    /** The dialog's values for `column`, with the update the context's staging holds over its own. */
    private toDraft(column: AgColumn, context: CalculatedColumnDialogContext): CalculatedColumnDraft {
        const authored = this.getResolvedAuthoredColDef(column);
        const update = context.staging?.getStagedCalculatedColumnUpdate(column);
        const colDef = update ? { ...authored, ...update } : authored;
        return {
            colId: column.colId,
            headerName: context.initialHeaderName ?? this.getDraftHeaderName(column, undefined),
            cellDataType: colDef.cellDataType,
            calculatedExpression: context.mapper.toDisplayExpression(colDef.calculatedExpression ?? ''),
        };
    }

    /** The title the dialog edits: the header name override, else `update`'s, else the authored one, else the colId. */
    private getDraftHeaderName(column: AgColumn, update: CalculatedColumnUpdate | undefined): string {
        return (
            column.headerNameOverride ??
            update?.headerName ??
            this.getResolvedAuthoredColDef(column).headerName ??
            column.colId
        );
    }

    private focusCalculatedColumn(colId: string): void {
        window.setTimeout(() => {
            const beans = this.beans;
            const headerPos = this.isAlive() && beans.headerNavigation?.getHeaderPositionForColumn(colId, false);
            if (headerPos) {
                beans.focusSvc.focusHeaderPosition({ headerPosition: headerPos });
            }
        }, 0);
    }

    private toColDef(draft: CalculatedColumnDraft): ColDef {
        return {
            colId: draft.colId,
            headerName: draft.headerName,
            calculatedExpression: _normaliseCalculatedExpression(draft.calculatedExpression) ?? '',
            cellDataType: draft.cellDataType,
            editable: false,
            suppressPaste: true,
        };
    }

    private getExpressionValidationState(
        expression: string,
        hasCol?: (colId: string) => boolean
    ): CalculatedColumnValidationState {
        if (!_isStringLargerThan(expression, 0, true)) {
            return 'valid';
        }
        if (this.getInvalidColumnReference(expression, hasCol) != null) {
            return 'unknownReference';
        }
        return this.getFormulaExpressionError(expression) == null ? 'valid' : 'invalidExpression';
    }

    private getExpressionValidation(
        expression: string,
        error?: CalculatedExpressionError,
        hasCol?: (colId: string) => boolean
    ): CalculatedColumnExpressionValidation {
        if (error) {
            return { valid: false, reason: error.reason };
        }
        const state = this.getExpressionValidationState(expression, hasCol);
        return state === 'valid' ? { valid: true } : { valid: false, reason: state };
    }

    private forEachCalculatedColumn(callback: (column: AgColumn, colId: string, expression: string) => void): void {
        const cols = this.beans.colModel.colDefList;
        for (let i = 0, len = cols.length; i < len; ++i) {
            const column = cols[i];
            if (column.calculated) {
                callback(column, column.colId, column.colDef.calculatedExpression ?? '');
            }
        }
    }

    public onColumnsLoaded(source: ColumnEventType): void {
        this.checkColumnLifecycle(source);
        this.checkValidationStates(source);
    }

    /** Tells each column's lifecycle change since the baseline, but for those {@link opCols} takes in silently. */
    private checkColumnLifecycle(source: ColumnEventType): void {
        const previousColumns = this.takeColumnsTurnedOn() ?? this.knownCalculatedColumns;
        const nextColumns = new Map<string, KnownCalculatedColumn>();
        const shouldDispatch = this.lifecycleInitialised;
        const opCols = this.opCols;

        this.forEachCalculatedColumn((column, colId) => {
            nextColumns.set(colId, { column, colDef: pickUserOwnedProperties(this.getResolvedAuthoredColDef(column)) });
        });
        // establish the baseline before dispatch, the columns taken in silently included
        this.knownCalculatedColumns = nextColumns;
        this.lifecycleInitialised = true;

        nextColumns.forEach(({ column, colDef }, colId) => {
            const expression = colDef.calculatedExpression ?? '';
            const openDialog = this.openDialogsByColId.get(colId);
            if (openDialog && openDialog.readOnly !== !!column.colDef.calculatedColumnReadOnly) {
                this.closeCalculatedColumnDialog(colId);
            }
            const opSource = opCols.get(colId);
            if (!shouldDispatch || opSource === null || opSource === 'validity') {
                return;
            }
            const eventSource = typeof opSource === 'string' ? opSource : source;
            const previousColumn = previousColumns.get(colId);
            if (previousColumn == null) {
                this.dispatchCreatedOrRemovedEvent(
                    'calculatedColumnCreated',
                    this.getEventCommonParams(column, expression, eventSource)
                );
            } else {
                const previousColDef = previousColumn.colDef;
                const oldColDef =
                    opSource instanceof Set ? withProperties(previousColDef, colDef, opSource) : previousColDef;
                this.dispatchChangedEvents(column, oldColDef, colDef, eventSource);
            }
        });

        previousColumns.forEach((previousColumn, colId) => {
            if (nextColumns.has(colId)) {
                return;
            }
            // The column is gone, so a dialog editing it has nothing left to edit — regardless of whether
            // it was the user, a `columnDefs` change or a state restore that took it away.
            this.closeCalculatedColumnDialog(colId);
            const opSource = opCols.get(colId);
            if (shouldDispatch && opSource !== null && opSource !== 'validity') {
                this.dispatchCreatedOrRemovedEvent(
                    'calculatedColumnRemoved',
                    this.getEventCommonParams(
                        previousColumn.column,
                        previousColumn.colDef.calculatedExpression ?? '',
                        typeof opSource === 'string' ? opSource : source
                    )
                );
            }
        });
    }

    private dispatchChangedEvents(
        column: AgColumn,
        oldColDef: ColDef,
        colDef: ColDef,
        source: ColumnEventType,
        oldExpressionValidation?: CalculatedColumnExpressionValidation
    ): void {
        const changes = getCalculatedColumnChanges(oldColDef, colDef);
        if (!changes && !oldExpressionValidation) {
            return;
        }
        const expressionValidation = this.getExpressionValidation(
            colDef.calculatedExpression ?? '',
            this.getExpressionError(column)
        );
        if (!changes && _mergedEqual(oldExpressionValidation, expressionValidation)) {
            return;
        }
        const commonParams = this.getEventCommonParams(column, colDef.calculatedExpression ?? '', source);
        this.eventSvc.dispatchEvent({
            type: 'calculatedColumnChanged',
            ...commonParams,
            changes: changes ?? {},
            expressionValidation,
        });
        if (changes?.calculatedExpression) {
            this.dispatchExpressionChangedEvent(commonParams, oldColDef.calculatedExpression ?? '');
        }
    }

    /** Each declared column the user did not remove, as authored, the user's change of it applied. */
    private recordColumnsTurnedOn(): Map<string, KnownCalculatedColumn> {
        const userColsSvc = this.userColsSvc;
        const recorded = new Map<string, KnownCalculatedColumn>();
        for (const column of this.beans.colModel.colDefList) {
            const declared = column.userProvidedColDef;
            // null for a column the user removed
            const override = declared ? userColsSvc.overrideFor(declared) : undefined;
            if (override === null) {
                continue;
            }
            const colDef = override ?? declared ?? column.colDef;
            const authoredType = colDef.cellDataType;
            // the type the column inferred, so resolving it reads no row again
            const inferred = authoredType == null || authoredType === true;
            recorded.set(column.colId, {
                column,
                colDef: inferred ? { ...colDef, cellDataType: column.colDef.cellDataType } : colDef,
            });
        }
        return recorded;
    }

    /** The {@link turnedOnColumns} with the defaults and types the build used, those with an expression only. */
    private takeColumnsTurnedOn(): Map<string, KnownCalculatedColumn> | null {
        const turnedOn = this.turnedOnColumns;
        if (turnedOn === null) {
            return null;
        }
        this.turnedOnColumns = null;
        const beans = this.beans;
        turnedOn.forEach((entry, colId) => {
            const colDef = _addColumnDefaultAndTypes(beans, entry.colDef, colId, false);
            if (colDef.calculatedExpression === undefined) {
                turnedOn.delete(colId);
            } else {
                entry.colDef = pickUserOwnedProperties(colDef);
            }
        });
        return turnedOn;
    }

    /** Tells each column's validity change since the baseline, but those {@link opCols} takes in silently. */
    private checkValidationStates(source: ColumnEventType): void {
        const shouldDispatch = this.validationStatesInitialised;
        const previousStates = this.validationStatesByColId;
        const nextStates = new Map<string, CalculatedColumnValidationState>();
        const opCols = this.opCols;

        this.forEachCalculatedColumn((column, colId, expression) => {
            const state = this.getExpressionValidationState(expression);
            nextStates.set(colId, state);
            const opSource = opCols.get(colId);
            // a column's validity follows its expression alone
            if (
                shouldDispatch &&
                opSource !== null &&
                !(opSource instanceof Set && opSource.has('calculatedExpression'))
            ) {
                const eventSource = typeof opSource === 'string' && opSource !== 'validity' ? opSource : source;
                this.dispatchValidationChange(column, expression, previousStates.get(colId), state, eventSource);
            }
        });

        this.validationStatesByColId = nextStates;
        this.validationStatesInitialised = true;
    }

    /** Tells a change of the column's validity from `previousState`; a column without one counts as valid. */
    private dispatchValidationChange(
        column: AgColumn,
        expression: string,
        previousState: CalculatedColumnValidationState | undefined,
        state: CalculatedColumnValidationState,
        source: ColumnEventType
    ): void {
        if (previousState === undefined ? state === 'valid' : previousState === state) {
            return;
        }
        const valid = state === 'valid';
        this.dispatchValidationStateChangedEvent(
            this.getEventCommonParams(column, expression, source),
            valid,
            valid ? undefined : state
        );
    }

    private getEventCommonParams(
        column: AgColumn,
        expression: string,
        source: ColumnEventType
    ): CalcColEventCommonParams {
        return { column, columns: [column], expression, source };
    }

    private dispatchCreatedOrRemovedEvent(
        type: 'calculatedColumnCreated' | 'calculatedColumnRemoved',
        commonParams: CalcColEventCommonParams
    ): void {
        this.eventSvc.dispatchEvent({ type, ...commonParams } as Parameters<typeof this.eventSvc.dispatchEvent>[0]);
    }

    private dispatchExpressionChangedEvent(commonParams: CalcColEventCommonParams, oldExpression: string): void {
        this.eventSvc.dispatchEvent({
            type: 'calculatedColumnExpressionChanged',
            ...commonParams,
            oldExpression,
        });
    }

    private dispatchValidationStateChangedEvent(
        commonParams: CalcColEventCommonParams,
        valid: boolean,
        reason?: CalculatedColumnValidationReason
    ): void {
        this.eventSvc.dispatchEvent({
            type: 'calculatedColumnValidationStateChanged',
            ...commonParams,
            valid,
            reason,
        });
    }

    private getFunctionSuggestions(): ColumnSuggestion[] {
        return (this.beans.formula?.getFunctionNames() ?? []).map((name) => ({
            type: 'function',
            value: name,
            label: name,
        }));
    }
}

/** A build's definition of a record without `processColDef`: the stored one, with a copy's initial aggregation. */
const buildStoredColDef: UserColDefProcessor = (record) => {
    record.resolvedAuthoredColDef = undefined;
    return withInitialAggregation(record.colDef, getInitialAggregation(record));
};

/** `colDef` with the aggregation and Show Values As a copy starts with, under any its definition gives itself. */
function withInitialAggregation(colDef: ColDef, initialState: ColDef | undefined): ColDef {
    if (initialState === undefined) {
        return colDef;
    }
    return { aggFunc: initialState.aggFunc, showValuesAs: initialState.showValuesAs, ...colDef };
}

/** A copy's aggregation and Show Values As are create-only, as a plain copy's: a later build leaves its column's. */
function resolveCalculatedColDef(colDef: ColDef, record: UserColumnRecord): ColDef {
    const resolved = clearInheritedValueSource(colDef);
    if (getInitialAggregation(record) === undefined) {
        return resolved;
    }
    const result = withoutProperties(resolved, AGGREGATION_KEYS);
    setCreateOnlyAggregation(result, colDef.aggFunc, colDef.showValuesAs);
    return result;
}

/** `oldColDef` with `properties` as `colDef` has them, so their changes are taken in silently. */
function withProperties(oldColDef: ColDef, colDef: ColDef, properties: ReadonlySet<string>): ColDef {
    const result: Record<string, unknown> = { ...oldColDef };
    for (const property of properties) {
        if (property in colDef) {
            result[property] = colDef[property as keyof ColDef];
        } else {
            delete result[property];
        }
    }
    return result;
}

const SAVED_PROPERTIES: ReadonlySet<string> = new Set<string>(USER_OWNED_PROPERTIES);

/** `colDef` with its saved properties first, in the order `userColumns` saves them. */
function withSavedPropertiesFirst(colDef: ColDef): ColDef {
    return { ...pickUserOwnedProperties(colDef), ...colDef };
}

/** A saved entry's properties as a definition, keeping only those the dialog sets, with a serialisable value: what
 *  reaches here is untyped state, a stored payload or hand-written JavaScript, so the rest is dropped silently. */
function acceptProperties(properties: UserColumnProperty[] | undefined): ColDef {
    const result: Record<string, unknown> = {};
    for (let i = 0, len = properties?.length ?? 0; i < len; ++i) {
        const { property, value } = properties![i];
        if (SAVED_PROPERTIES.has(property) && typeof value !== 'function') {
            result[property] = value;
        }
    }
    return result;
}

/** The properties of `colDef` the dialog sets, in its order, as `userColumns` saves them. */
function toSavedProperties(colDef: ColDef): UserColumnProperty[] {
    const keys = Object.keys(colDef);
    const result: UserColumnProperty[] = [];
    for (let i = 0, len = keys.length; i < len; ++i) {
        const key = keys[i];
        const value = (colDef as Record<string, unknown>)[key];
        if (SAVED_PROPERTIES.has(key) && typeof value !== 'function') {
            // the key is one of the saved properties, so the pair is one `UserColumnProperty` names
            result.push({ property: key as UserColumnPropertyKey, value } as UserColumnProperty);
        }
    }
    return result;
}

function writeCalculatedState(entry: UserColumnRecord | DeclaredColumnEntry, colId: string): UserColumnState {
    let state: UserColumnState;
    if (!entry.declared) {
        const properties = toSavedProperties(entry.colDef);
        state = { colId, type: 'calculated', created: true, parentGroupId: entry.parentGroupId, properties };
    } else if (entry.removed) {
        return { colId, type: 'calculated', removed: true };
    } else {
        state = { colId, type: 'calculated', properties: toSavedProperties(entry.properties ?? {}) };
    }
    const expressionError = entry.expressionError;
    if (expressionError) {
        state.calculatedExpressionError = expressionError;
    }
    return state;
}
