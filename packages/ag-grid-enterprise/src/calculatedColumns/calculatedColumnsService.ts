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
    AgProvidedColumnGroup,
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
    ColDef,
    ColKey,
    ColumnEventType,
    ColumnIdAllocator,
    ColumnIndicatorIcon,
    ColumnState,
    ColumnTreeBuild,
    ColumnTreePadder,
    HeaderPosition,
    ICalculatedColumnsService,
    NamedBean,
    RefreshCalculatedColumnsParams,
    UserColumnState,
    _GridOptionReactions,
    _ReactionSlot,
    _UserColumnService,
} from 'ag-grid-community';
import {
    BeanStub,
    _addColumnDefaultAndTypes,
    _addGridCommonParams,
    _createUserColumn,
    _isCalculatedColumnsEnabled,
    _mergedEqual,
    _normaliseCalculatedExpression,
    _toColumnId,
    _warnOnce,
} from 'ag-grid-community';

import {
    appendColumnToEmptyGroup,
    appendColumnToTree,
    findLastColumnInGroup,
    getBuildColumn,
} from '../columns/columnTreeEdit';
import { inspectFormulaExpression } from '../formula/ast/parsers';
import type { FormulaError } from '../formula/ast/utils';
import type { MenuRestoreFocusParams, MenuUtils } from '../menu/menuUtils';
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

function getParentGroupId(column: AgColumn | null | undefined): string | null {
    return column?.getFirstRealParent()?.groupId ?? null;
}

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
    eventSource?: HTMLElement;
    headerPosition: HeaderPosition | null;
};

type CalculatedColumnDialogContext = {
    colId: string;
    sourceColumn: AgColumn | null;
    liveApply: boolean;
    mapper: CalculatedColumnReferenceMapper;
    initialHeaderName?: string;
};

type DynamicCalculatedColumn = {
    colDef: ColDef;
    /** Authored definition merged with defaults and types, excluding `processColDef` output. */
    resolvedAuthoredColDef?: ColDef;
    /** Source col, or `null`: its tree slot when a leaf, its display seat when shown (the auto-group col too). */
    anchorColId: string | null;
    /** Source pinning applied once on creation, then persisted through normal column state. */
    initialPinned?: ColDef['pinned'];
    /** Owned AgColumn for stable identity across refreshes; `null` until built. The rebuild sweep destroys it. */
    instance: AgColumn | null;
    /** Group placement captured when `resetColumnState` parks the column (the instance is dropped at that
     *  point), so a later `applyColumnState` restore persists the column back into its group. */
    parentGroupId?: string | null;
    /** Validation metadata parked alongside the column by `resetColumnState`. */
    parkedExpressionError?: CalculatedExpressionError;
    /** A move of it, or the last ordered column state, left it away from its source: order-keeping rebuilds keep it. */
    placedByUser?: boolean;
};

type ProcessColDef = NonNullable<CalculatedColumnsOptions['processColDef']>;

type ColDefProcessor = {
    processColDef: ProcessColDef;
    hasCol: (colId: string) => boolean;
    getCol: (colId: string) => AgColumn | null;
};

type OpenCalculatedColumnDialog = {
    dialog: Dialog;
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

export class CalculatedColumnsService extends BeanStub implements NamedBean, ICalculatedColumnsService {
    public readonly beanName = 'calculatedColsSvc' as const;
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
        refresh: (column) => column.isCalculatedCol,
        getTooltip: (column) => (column.isCalculatedCol ? this.getExpressionTooltip(column) : null),
    };

    /** Dynamic calc cols (API/dialog added), keyed by colId. Insertion order = tree append order. */
    private readonly dynamicColumns = new Map<string, DynamicCalculatedColumn>();
    /** Added cols parked by `resetColumnState` so a later `applyColumnState` can restore them, by colId. */
    private readonly inactiveDynamicColumns = new Map<string, DynamicCalculatedColumn>();
    /** Highest `calculated_N` index handed out to this grid, so {@link createUniqueColId} never reuses one. */
    private lastCalculatedColIndex = 0;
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
    // Guaranteed present: registered by CalculatedColumnsModule alongside this service.
    private userColumnSvc!: _UserColumnService;
    private appliedCalculatedColumns: CalculatedColumnsGridOption | undefined;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(CALCULATED_COLS_OPTION_REACTIONS, ['columns']);
    }

    public postConstruct(): void {
        this.userColumnSvc = this.beans.userColumnSvc!;
        this.userColumnSvc.registerOwner(() => this.isEnabled(), USER_OWNED_PROPERTIES);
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
                this.adoptUserColumns();
            } else {
                this.clearDynamicColumnInstances();
            }
            if (turnedOn) {
                // the columns the user created tell their validity alone; the declared ones compare with the record
                for (const colId of this.dynamicColumns.keys()) {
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

    public getExpressionError(column: AgColumn): CalculatedExpressionError | undefined {
        const error = this.userColumnSvc.getEntry(column.colId)?.calculatedExpressionError;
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
        const targets = new Set(columns.filter((column): column is AgColumn => !!column?.isCalculatedCol));
        const updates: { colId: string; colDef: ColDef; validation: CalculatedColumnExpressionValidation }[] = [];
        for (const column of targets) {
            const colId = column.colId;
            const colDef = pickUserOwnedProperties(this.getResolvedAuthoredColDef(column));
            const validation = this.getExpressionValidation(
                colDef.calculatedExpression ?? '',
                this.getExpressionError(column)
            );
            const context = this.createDialogContext(colId, true, null);
            const result = this.validateDialogDraft(this.toDraft(column, context.mapper), context, true);
            const entry = this.userColumnSvc.getEntry(colId);
            if (_mergedEqual(entry?.calculatedExpressionError, result.expressionError)) {
                continue;
            }
            if (entry?.created) {
                this.userColumnSvc.setCreatedColumn(
                    colId,
                    entry.properties ?? {},
                    entry.parentGroupId ?? null,
                    result.expressionError
                );
            } else if (result.expressionError || Object.keys(entry?.properties ?? {}).length) {
                this.userColumnSvc.setOverride(colId, entry?.properties ?? {}, result.expressionError);
            } else {
                this.userColumnSvc.clearColumn(colId);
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
            if (column?.isCalculatedCol) {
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
        return this.dynamicColumns.get(column.colId)?.resolvedAuthoredColDef ?? column.colDef;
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

    private updateCalculatedColumn(
        column: ColKey,
        colDef: CalculatedColumnUpdate,
        expressionError?: CalculatedExpressionError
    ): void {
        if (!this.isEnabled()) {
            return;
        }
        const source: ColumnEventType = 'calculatedColumn';
        const { colModel } = this.beans;
        const targetColumn = colModel.getCol(column);
        if (!targetColumn?.isCalculatedCol || targetColumn.colDef.calculatedColumnReadOnly) {
            return;
        }
        const current = this.getResolvedAuthoredColDef(targetColumn);
        const oldColDef = pickUserOwnedProperties(current);
        const oldExpressionValidation = this.getExpressionValidation(
            current.calculatedExpression ?? '',
            this.getExpressionError(targetColumn)
        );
        const safeColDef: CalculatedColumnUpdate = { ...colDef };
        // the dialog shows a resolved title/type; do not persist these defaults on unrelated edits.
        if (safeColDef.headerName === this.getDraftHeaderName(targetColumn)) {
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
        const previousState = this.validationStatesByColId.get(targetColId);
        const entry = this.userColumnSvc.getEntry(targetColId);
        const nextExpressionError = calcExpr === undefined ? entry?.calculatedExpressionError : expressionError;
        const nextColDef = this.getUpdatedCalculatedColDef(targetColumn, safeColDef);
        const dynamicColumn = this.dynamicColumns.get(targetColId);
        // Error-only changes also invalidate evaluated values and update persisted state.
        const merged = _addColumnDefaultAndTypes(this.beans, nextColDef, targetColId);
        const changed =
            !_mergedEqual(merged, current) || !_mergedEqual(nextExpressionError, entry?.calculatedExpressionError);
        // Skip when unchanged: a redundant override entry would needlessly re-apply on every later rebuild.
        if (changed) {
            if (dynamicColumn) {
                dynamicColumn.colDef = nextColDef;
                this.recordCreatedColumn(targetColId, nextColDef, entry?.parentGroupId ?? null, nextExpressionError);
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
        restoreFocusParams?: CalculatedColumnDialogRestoreFocusParams
    ): void {
        if (!this.isEnabled()) {
            return;
        }
        const liveApply = this.isLiveApplyMode();
        if (mode === 'add') {
            const colId = this.createUniqueColId();
            const headerName = this.getLocaleTextFunc()('calculatedColumnDefaultTitle', 'Untitled');
            const draft: CalculatedColumnDraft = { colId, headerName, ...this.getDefaultDraft() };
            if (liveApply) {
                // Live apply adds the column up front, then opens the dialog over it.
                this.liveCreationColumnIds.add(colId);
                const newColumn = this.addDynamicCalculatedColumn(draft, column);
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
                    const newColumn = this.addDynamicCalculatedColumn(nextDraft, column);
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

        if (!column?.isCalculatedCol) {
            return;
        }
        // Built once and shared by toDraft + showDialog — both need the same column snapshot.
        const context = this.createDialogContext(column.colId, liveApply, null);
        const draft = this.toDraft(column, context.mapper);
        this.showDialog(
            draft,
            (nextDraft) => {
                const { colId: _, ...update } = this.toColDef(nextDraft);
                this.updateCalculatedColumn(column.colId, update);
            },
            context,
            column,
            focus,
            restoreFocusParams,
            column
        );
    }

    // Projects a new dynamic calculated column into the tree and emits the created event.
    private addDynamicCalculatedColumn(
        draft: CalculatedColumnDraft,
        anchorColumn: AgColumn | null | undefined
    ): AgColumn | undefined {
        const colId = draft.colId;
        const nextColDef = { ...this.toColDef(draft), calculatedColumnReadOnly: false };
        const columnGroupShow = anchorColumn?.colDef.columnGroupShow;
        if (columnGroupShow != null) {
            nextColDef.columnGroupShow = columnGroupShow;
        }
        this.inactiveDynamicColumns.delete(colId);
        this.dynamicColumns.set(colId, {
            colDef: nextColDef,
            anchorColId: anchorColumn?.colId ?? null,
            initialPinned: anchorColumn?.pinned,
            instance: null,
        });
        this.recordCreatedColumn(colId, nextColDef, getParentGroupId(anchorColumn));
        // the build that holds it tells it, after this one as it may be staged behind the build calling this
        this.opCols.set(colId, 'calculatedColumn');
        const colModel = this.beans.colModel;
        colModel.rebuildCols('calculatedColumn');
        return colModel.colsById[colId] ?? undefined;
    }

    public removeCalculatedColumn(column: AgColumn | null | undefined): void {
        if (!this.isEnabled()) {
            return;
        }
        if (!column?.isCalculatedCol || column.colDef.calculatedColumnReadOnly) {
            return;
        }
        const source: ColumnEventType = 'calculatedColumn';
        const colId = column.colId;
        this.closeCalculatedColumnDialog(colId);
        const wasDynamic = this.dynamicColumns.delete(colId);
        if (wasDynamic) {
            this.clearAnchorsOn(colId);
        }
        this.userColumnSvc.removeColumn(colId, !wasDynamic);
        this.opCols.set(colId, source);
        this.beans.colModel.rebuildCols(source);
    }

    /** Records a created (API/dialog-added) calc col in the user-column layer. */
    private recordCreatedColumn(
        colId: string,
        colDef: ColDef,
        parentGroupId: string | null,
        expressionError?: CalculatedExpressionError
    ): void {
        this.userColumnSvc.setCreatedColumn(colId, pickUserOwnedProperties(colDef), parentGroupId, expressionError);
    }

    private isLiveApplyMode(): boolean {
        return this.getOptions()?.applyMode !== 'deferred';
    }

    private getOptions(): CalculatedColumnsOptions | undefined {
        const calculatedColumns = this.gos.get('calculatedColumns');
        return typeof calculatedColumns === 'object' && calculatedColumns != null ? calculatedColumns : undefined;
    }

    /** Records the user's changes to a `columnDefs`-declared calc col in the user-column layer. Properties
     *  put back to the declared value are dropped, so reverting an edit persists nothing. */
    private setDeclaredColOverride(
        column: AgColumn,
        nextColDef: ColDef,
        expressionError?: CalculatedExpressionError
    ): void {
        const userColumnSvc = this.userColumnSvc;
        const colId = column.colId;
        // The declaration as the developer wrote it: the built column's own definition already has any
        // previous entry merged in, so diffing against it would drop the properties that entry carries.
        const declared = pickUserOwnedProperties(userColumnSvc.getDeclaredDef(colId) ?? {}) as Record<string, any>;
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
        if (Object.keys(properties).length || expressionError) {
            userColumnSvc.setOverride(colId, properties as ColDef, expressionError);
        } else {
            userColumnSvc.clearColumn(colId);
        }
    }

    /** Leaves the columns added from the deleted `colId` without a source, so none is built after a missing column. */
    private clearAnchorsOn(colId: string): void {
        const unanchor = (dc: DynamicCalculatedColumn): void => {
            if (dc.anchorColId !== colId) {
                return;
            }
            dc.anchorColId = null;
        };
        this.dynamicColumns.forEach(unanchor);
        this.inactiveDynamicColumns.forEach(unanchor);
    }

    public beginBuild(ids: ColumnIdAllocator): void {
        const dynamicColumns = this.dynamicColumns;
        if (dynamicColumns.size === 0 || !this.isEnabled()) {
            return;
        }
        for (const colId of dynamicColumns.keys()) {
            ids.claim(colId);
        }
    }

    public contributeTo(build: ColumnTreeBuild, padder: ColumnTreePadder): void {
        const dynamicColumns = this.dynamicColumns;
        // Overrides/removals of `columnDefs`-declared cols are applied by the build from the user-column
        // layer; here we only splice in dynamic (API/dialog-added) cols, so nothing to do without them.
        if (dynamicColumns.size === 0 || !this.isEnabled()) {
            return;
        }
        const userColumnSvc = this.userColumnSvc;

        // Each col goes into its entry's group, after its anchor when that is a leaf there, else after the group's
        // last col; `seatCalculatedCols` seats it after its anchor in display order, as a non-leaf anchor needs.
        const source = build.source;
        const buildToken = build.buildToken;
        const newColDefs = build.newColDefs;
        const processColDef = this.getOptions()?.processColDef;
        const colDefProcessor = processColDef ? this.createColDefProcessor(processColDef, build) : null;
        const placed = new Set<string>();
        // per group, the last column placed in it by group: one placed there next follows it
        const lastPlacedInGroup = new Map<AgProvidedColumnGroup, AgColumn>();
        const place = (dc: DynamicCalculatedColumn, colId: string): void => {
            if (placed.has(colId)) {
                return;
            }
            placed.add(colId); // before its source, so a source cycle ends
            const anchorId = dc.anchorColId;
            const anchorDc = anchorId == null ? undefined : dynamicColumns.get(anchorId);
            if (anchorDc !== undefined) {
                place(anchorDc, anchorId!); // a source later in the map first, so it is built to follow
            }
            const agCol = this.getOrCreateColumn(dc, colId, buildToken, source, newColDefs, colDefProcessor);
            const groupId = build.treeDepth === 0 ? null : (userColumnSvc.getEntry(colId)?.parentGroupId ?? null);
            const anchor = anchorId == null || anchorId === colId ? undefined : getBuildColumn(build, anchorId);
            if (anchor !== undefined && getParentGroupId(anchor) === groupId) {
                appendColumnToTree(build, agCol, anchorId!);
                return;
            }
            const group = groupId === null ? undefined : build.groupsById.get(groupId);
            if (group === undefined) {
                appendColumnToTree(build, agCol);
                return;
            }
            const afterColId = findLastColumnInGroup(build, group, lastPlacedInGroup.get(group));
            if (afterColId === undefined) {
                appendColumnToEmptyGroup(build, padder, agCol, group);
            } else {
                appendColumnToTree(build, agCol, afterColId);
            }
            lastPlacedInGroup.set(group, agCol);
        };
        dynamicColumns.forEach(place);
    }

    public seatCalculatedCols(
        colsList: AgColumn[],
        colsById: Record<string, AgColumn>,
        keptCols: ReadonlyMap<AgColumn, number> | null
    ): AgColumn[] {
        if (this.dynamicColumns.size === 0) {
            return colsList;
        }
        let followers: Map<AgColumn, AgColumn[]> | null = null;
        let seated: Set<AgColumn> | null = null;
        // Map order is add order, so each source's list ends with its newest follower.
        for (const dc of this.dynamicColumns.values()) {
            const col = dc.instance;
            if (col?.inColsList) {
                if (keptCols === null) {
                    dc.placedByUser = false; // an order from the definitions the column is in resets its move
                }
                if (this.isSeatedBySource(dc, colsById, keptCols)) {
                    followers ??= new Map();
                    seated ??= new Set();
                    const rootId = keptCols?.has(col) ? this.rootSourceId(dc) : null;
                    const source = (rootId === null ? undefined : colsById[rootId]) ?? colsById[dc.anchorColId!];
                    addFollower(followers, source, col, keptCols);
                    seated.add(col);
                }
            }
        }
        if (followers === null || seated === null) {
            return colsList;
        }
        const result: AgColumn[] = [];
        for (let i = 0, len = colsList.length; i < len; ++i) {
            const col = colsList[i];
            if (!seated.has(col)) {
                pushWithFollowers(result, col, followers);
            }
        }
        if (result.length < colsList.length) {
            const pushed = new Set(result);
            for (const col of seated) {
                if (pushed.has(col)) {
                    continue;
                }
                result.push(col); // a source cycle no shown column reaches
            }
        }
        return result;
    }

    /** The source a calculated col's chain of calculated sources starts from. */
    private rootSourceId(dc: DynamicCalculatedColumn | undefined): string | null {
        const dynamicColumns = this.dynamicColumns;
        let anchorId = dc?.anchorColId ?? null;
        for (let steps = dynamicColumns.size; anchorId != null && steps > 0; --steps) {
            const next = dynamicColumns.get(anchorId);
            if (next === undefined) {
                return anchorId;
            }
            anchorId = next.anchorColId ?? null;
        }
        return null; // no source, or a source cycle
    }

    /** Whether only cols sharing its chain's root stand between `cols[index]` and its source or that root. */
    private isAtSeat(cols: readonly AgColumn[], index: number, sourceId: string, rootId: string): boolean {
        const dynamicColumns = this.dynamicColumns;
        for (let i = index - 1; i >= 0; --i) {
            const colId = cols[i].colId;
            if (colId === sourceId || colId === rootId) {
                return true;
            }
            if (this.rootSourceId(dynamicColumns.get(colId)) !== rootId) {
                return false;
            }
        }
        return false;
    }

    public markPlacedByOrder(order: readonly AgColumn[], start: number, end: number): void {
        const dynamicColumns = this.dynamicColumns;
        for (let i = dynamicColumns.size === 0 ? end : start; i < end; ++i) {
            const col = order[i];
            const dc = col.isCalculatedCol ? dynamicColumns.get(col.colId) : undefined;
            const rootId = dc?.instance === col ? this.rootSourceId(dc) : null;
            if (rootId != null) {
                dc!.placedByUser = !this.isAtSeat(order, i, dc!.anchorColId!, rootId);
            }
        }
    }

    /** A col with a shown source moves; with `keptCols`, one not user-placed if it or a chain source lost its place. */
    private isSeatedBySource(
        dc: DynamicCalculatedColumn,
        colsById: Record<string, AgColumn>,
        keptCols: ReadonlyMap<AgColumn, number> | null
    ): boolean {
        const dynamicColumns = this.dynamicColumns;
        const col = dc.instance!;
        let current = col;
        let currentDc: DynamicCalculatedColumn | undefined = dc;
        for (let steps = dynamicColumns.size; steps > 0; --steps) {
            // a col kept ahead of a placed source of its chain still follows the chain's root
            if (
                keptCols !== null &&
                currentDc?.placedByUser &&
                (current === col || keptCols.get(col)! > keptCols.get(current)!)
            ) {
                return false;
            }
            const anchorId = currentDc?.anchorColId;
            const anchor = anchorId == null ? undefined : colsById[anchorId];
            if (anchor === undefined || anchor === current || !anchor.inColsList) {
                return false;
            }
            if (keptCols === null || !keptCols.has(current) || !keptCols.has(anchor)) {
                return true;
            }
            if (!anchor.isCalculatedCol) {
                return false;
            }
            current = anchor;
            currentDc = dynamicColumns.get(anchor.colId);
        }
        return false;
    }

    /** `colsById` is seeded after the build, so `processColDef` resolves columns against the ones built so far, the
     *  auto group columns the grouping declared before the callbacks run keeps, and the dynamic columns spliced in. */
    private createColDefProcessor(processColDef: ProcessColDef, build: ColumnTreeBuild): ColDefProcessor {
        const { colModel, autoColSvc } = this.beans;
        const previousCols = colModel.colsById;
        const dynamicColumns = this.dynamicColumns;
        // none to keep without a group column: the previous build's are the only ones a lookup can return
        const keptAutoCols = autoColSvc?.columns.length
            ? autoColSvc.getKeptCols(build, this.getDynamicInstances())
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
            return dynamicColumns.get(colId)?.instance ?? null;
        };
        return {
            processColDef,
            hasCol: (colId) => getCol(colId) !== null || dynamicColumns.has(colId),
            getCol,
        };
    }

    /** The calculated cols' previous instances, standing in for them in a build that has not made them yet. */
    private getDynamicInstances(): AgColumn[] {
        const instances: AgColumn[] = [];
        for (const dc of this.dynamicColumns.values()) {
            const col = dc.instance;
            if (col) {
                instances.push(col);
            }
        }
        return instances;
    }

    private clearDynamicColumnInstances(): void {
        this.dynamicColumns.forEach((dynamicColumn) => {
            dynamicColumn.instance = null;
        });
    }

    public resetDynamicColumnDefs(preserveCreatedColumns = false): boolean {
        if (preserveCreatedColumns) {
            this.markLayer(null); // before the caller clears the layer, so the columns it reverts are named
        } else {
            this.inactiveDynamicColumns.clear();
        }
        if (!this.dynamicColumns.size) {
            return false;
        }
        // Owned AgColumns are destroyed by the rebuild that always follows (colModel owns tree lifetime).
        // `resetColumnState` parks added cols for a later `applyColumnState`, dropping the about-to-be-swept instance ref.
        if (preserveCreatedColumns) {
            this.dynamicColumns.forEach((dynamicColumn, colId) => {
                dynamicColumn.parentGroupId = getParentGroupId(dynamicColumn.instance);
                dynamicColumn.parkedExpressionError = this.userColumnSvc.getEntry(colId)?.calculatedExpressionError;
                dynamicColumn.placedByUser = false;
                dynamicColumn.instance = null;
                this.inactiveDynamicColumns.set(colId, dynamicColumn);
            });
        }
        this.dynamicColumns.clear();
        return true;
    }

    /** Takes ownership of restored user-column entries that describe calculated columns, so the dialog,
     *  removal and event paths treat them exactly like ones added in this session. Entries the layer no
     *  longer holds take their columns with them. */
    private adoptUserColumns(): boolean {
        if (!this.isEnabled()) {
            return false;
        }
        const userColumnSvc = this.userColumnSvc;
        const dynamicColumns = this.dynamicColumns;
        // An entry of any other kind (a tombstone, an override, a created entry without an expression) names
        // the colId but does not define that column, so it cannot keep the column alive.
        const describesCalcCol = (colId: string): boolean => {
            const entry = userColumnSvc.getEntry(colId);
            return entry?.created === true && entry.properties?.calculatedExpression != null;
        };
        const deleteStaleColumns = (columns: Map<string, DynamicCalculatedColumn>): boolean => {
            let removed = false;
            columns.forEach((_dc, colId) => {
                if (!describesCalcCol(colId)) {
                    columns.delete(colId); // safe: Map iteration tolerates deleting the current key
                    this.clearAnchorsOn(colId);
                    removed = true;
                }
            });
            return removed;
        };
        let changed = deleteStaleColumns(dynamicColumns);
        // A column parked by `resetColumnState` and absent from the state is gone for good, so a later
        // `applyColumnState` cannot resurrect it.
        deleteStaleColumns(this.inactiveDynamicColumns);

        userColumnSvc.forEachEntry((entry, colId) => {
            const properties = entry.properties;
            if (!entry.created || properties?.calculatedExpression == null) {
                return;
            }
            const colDef = toCalculatedColDef({ ...properties, calculatedColumnReadOnly: false }, colId);
            const existing = dynamicColumns.get(colId);
            if (existing) {
                if (!_mergedEqual(colDef, existing.colDef)) {
                    existing.colDef = colDef;
                    changed = true;
                }
                // Group placement is part of what an entry describes, so a column already held must be
                // re-seated when the entry names a different group. Only decidable once built; before that
                // `anchorColId` was itself derived from the entry, and re-deriving it from a null instance
                // would read as a move to the top level.
                const instance = existing.instance;
                if (instance !== null && (entry.parentGroupId ?? null) !== getParentGroupId(instance)) {
                    existing.anchorColId = this.findAnchorInGroup(entry.parentGroupId);
                    changed = true;
                }
                return;
            }
            // `columnDefs` owns the colId, so the user column cannot take it without clobbering a real
            // column — including one currently hidden by a tombstone, which is not in the built columns.
            if (userColumnSvc.isDeclared(colId)) {
                _warnOnce(`userColumns: colId '${colId}' is declared in columnDefs; skipping.`);
                return;
            }
            this.inactiveDynamicColumns.delete(colId);
            const index = colId.startsWith('calculated_') ? Number(colId.slice('calculated_'.length)) : 0;
            // below 2 ** 52 only: from 2 ** 53 `++` stops changing an index, and createUniqueColId would never end
            if (Number.isInteger(index) && index < 2 ** 52 && index > this.lastCalculatedColIndex) {
                this.lastCalculatedColIndex = index; // a restored id is one handed out, never to reuse
            }
            dynamicColumns.set(colId, {
                colDef,
                anchorColId: this.findAnchorInGroup(entry.parentGroupId),
                instance: null,
            });
            changed = true;
        });
        return changed;
    }

    /** A leaf in `groupId` to append a restored column after, so it is built into that group. Only columns
     *  that survive the coming rebuild qualify: `colDefList` still holds the ones this restore dropped, and
     *  anchoring to one of those would strand the new column at the top level. */
    private findAnchorInGroup(groupId: string | null | undefined): string | null {
        if (groupId == null) {
            return null;
        }
        const { colModel } = this.beans;
        const userColumnSvc = this.userColumnSvc;
        const cols = colModel.colDefList;
        for (let i = cols.length - 1; i >= 0; --i) {
            const col = cols[i];
            if (getParentGroupId(col) !== groupId) {
                continue;
            }
            const colId = col.colId;
            const entry = userColumnSvc.getEntry(colId);
            if (entry?.removed) {
                continue;
            }
            if (userColumnSvc.isDeclared(colId) || this.dynamicColumns.has(colId)) {
                return colId;
            }
        }
        return null;
    }

    public restoreDynamicColumnDefs(state: ColumnState[]): boolean {
        if (!this.isEnabled()) {
            return false;
        }
        const inactive = this.inactiveDynamicColumns;
        if (!inactive.size) {
            return false;
        }
        const stateColIds = new Set<string | null>();
        for (let i = 0, len = state.length; i < len; ++i) {
            stateColIds.add(_toColumnId(state[i].colId));
        }
        let restored = false;
        // In parked order, not the state's: the map's order is the add order the placement reads.
        for (const [colId, dynamicColumn] of inactive) {
            if (!stateColIds.has(colId)) {
                continue;
            }
            inactive.delete(colId);
            this.dynamicColumns.set(colId, dynamicColumn);
            this.recordCreatedColumn(
                colId,
                dynamicColumn.colDef,
                dynamicColumn.parentGroupId ?? null,
                dynamicColumn.parkedExpressionError
            );
            dynamicColumn.parkedExpressionError = undefined;
            restored = true;
        }
        return restored;
    }

    private getOrCreateColumn(
        dc: DynamicCalculatedColumn,
        colId: string,
        buildToken: number,
        source: ColumnEventType,
        newColDefs: boolean,
        colDefProcessor: ColDefProcessor | null
    ): AgColumn {
        const beans = this.beans;
        const colDef = colDefProcessor ? this.processUserColDef(colDefProcessor, dc, colId) : dc.colDef;
        dc.resolvedAuthoredColDef = colDefProcessor ? _addColumnDefaultAndTypes(beans, dc.colDef, colId) : undefined;
        const existing = dc.instance;
        if (existing !== null) {
            // Reuse the owned instance (always alive: contributed/stamped every refresh, nulled when
            // parked/removed). Restamp + refresh colDef in case expression/cellDataType changed.
            existing.buildToken = buildToken;
            existing.reapplyColDef(colDef, source, newColDefs);
            return existing;
        }
        const agCol = _createUserColumn(beans, colDef, colId, true, buildToken);
        if (dc.initialPinned !== undefined && colDef.pinned === undefined && colDef.initialPinned === undefined) {
            beans.pinnedCols?.setColPinned(agCol, dc.initialPinned, source);
        }
        dc.initialPinned = undefined;
        dc.instance = agCol;
        return agCol;
    }

    /** Applies `calculatedColumns.processColDef` to a dialog-created column's stored colDef. The result becomes the
     *  column's own colDef (`userProvidedColDef`) on purpose, so data type and show-values-as reads see it; the
     *  stored colDef is left untouched so the dialog and grid state only ever see the user's values. */
    private processUserColDef(processor: ColDefProcessor, dc: DynamicCalculatedColumn, colId: string): ColDef {
        const storedColDef = dc.colDef;
        const anchorId = dc.anchorColId;
        const expression = storedColDef.calculatedExpression ?? '';
        const error = this.userColumnSvc.getEntry(colId)?.calculatedExpressionError;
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
        if (result == null) {
            return storedColDef;
        }
        const ignored = getIgnoredCalculatedColDefProperties(result, colId);
        if (ignored.length) {
            this.warn(336, { colId, properties: ignored });
        }
        // An omitted expression would silently stop the column being calculated, so keep the user's.
        const colDef = toCalculatedColDef(
            { ...result, calculatedExpression: result.calculatedExpression ?? storedColDef.calculatedExpression },
            colId
        );
        // only an explicit callback value can lock a created column, after its initial live dialog closes
        if (this.liveCreationColumnIds.has(colId) || colDef.calculatedColumnReadOnly == null) {
            colDef.calculatedColumnReadOnly = false;
        }
        return colDef;
    }

    public refreshDynamicColumns(source: ColumnEventType): void {
        this.markLayer(null);
        this.beans.colModel.rebuildCols(source);
    }

    /** In the caller's column update, whose end clears the marks also when nothing changed and no rebuild follows. */
    public setUserColumnsState(states: UserColumnState[] | undefined, source: ColumnEventType): void {
        this.markLayer(null); // the columns the state drops
        const changed = this.userColumnSvc.setState(states);
        // adopted so their edit/remove paths keep working; the held columns the state does not list are dropped
        const adopted = this.adoptUserColumns();
        if (changed || adopted) {
            this.refreshDynamicColumns(source);
        }
    }

    public endColUpdate(): void {
        this.opCols.clear();
    }

    /** Marks the columns the user-column layer and the added columns name, for the rest of the column update; with
     *  `null` (a state op), a declared column the layer overrides only by the properties it overrides. */
    private markLayer(events: 'validity' | null): void {
        const opCols = this.opCols;
        this.userColumnSvc.forEachEntry((entry, colId) => {
            const marked = opCols.get(colId);
            if (
                events === null &&
                !entry.created &&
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
        for (const colId of this.dynamicColumns.keys()) {
            opCols.set(colId, events);
        }
    }

    private createUniqueColId(): string {
        const { colModel } = this.beans;
        const userColumnSvc = this.userColumnSvc;
        // Resume above the highest index handed out: a freed colId is silently satisfied by whatever outlives
        // the column and names it by id — a saved sort, or another expression (they store colIds, not headers).
        let index = this.lastCalculatedColIndex;
        let colId: string;
        do {
            colId = `calculated_${++index}`;
            // The layer check covers tombstoned declared columns, which are absent from the built columns
            // but whose entry a new column with the same colId would overwrite.
        } while (
            colModel.getCol(colId) !== undefined ||
            colModel.getColGroup(colId) !== undefined || // column and group ids are one namespace
            userColumnSvc.getEntry(colId) !== undefined
        );
        this.lastCalculatedColIndex = index;
        return colId;
    }

    private getUpdatedCalculatedColDef(column: AgColumn, colDefUpdate: CalculatedColumnUpdate): ColDef {
        const colId = column.colId;
        const dynamicColumn = this.dynamicColumns.get(colId);
        const userColDef = column.getUserProvidedColDef();
        // A declared col the user already edited resolves against its entry merged over the declaration.
        const userColumnSvc = this.userColumnSvc;
        const override = userColumnSvc.getEntry(colId)?.properties;
        const declaredDef = userColumnSvc.getDeclaredDef(colId) ?? userColDef;
        const declaredColDef = override ? { ...declaredDef, ...override } : declaredDef;
        const baseColDef = dynamicColumn?.colDef ?? declaredColDef ?? column.colDef;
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
        sourceColumn: AgColumn | null
    ): CalculatedColumnDialogContext {
        const beans = this.beans;
        const calculatedColumn = beans.colModel.getCol(colId) ?? null;
        const isColumnReferenceable = this.getOptions()?.isColumnReferenceable;
        const originalError = calculatedColumn && this.getExpressionError(calculatedColumn);
        const mapper = createCalculatedColumnReferenceMapper(beans, beans.colModel.colDefList, colId, {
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
        });
        return {
            colId,
            sourceColumn,
            liveApply,
            mapper,
            initialHeaderName: calculatedColumn ? this.getDraftHeaderName(calculatedColumn) : undefined,
        };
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
        const column = this.beans.colModel.getCol(colId) ?? null;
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
            if (liveApply && !readOnly && this.isAlive() && !this.beans.context.isDestroyed()) {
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
        const { colId, liveApply, sourceColumn } = context;
        context.mapper = this.createDialogContext(colId, liveApply, sourceColumn).mapper;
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
        if (!this.isAlive() || this.beans.context.isDestroyed()) {
            return;
        }
        const eventSource = params?.eventSource;
        if (!eventSource) {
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
            getEventSource: () => eventSource,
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
        this.updateCalculatedColumn(colId, pending.colDef, pending.expressionError);
    }

    private cancelLiveApplyUpdate(colId: string): void {
        const pending = this.pendingLiveApplyUpdatesByColId.get(colId);
        if (pending?.timeout !== undefined) {
            window.clearTimeout(pending.timeout);
        }
        this.pendingLiveApplyUpdatesByColId.delete(colId);
    }

    private closeCalculatedColumnDialog(colId: string): void {
        this.liveCreationColumnIds.delete(colId);
        const openDialog = this.openDialogsByColId.get(colId);
        if (openDialog === undefined) {
            return;
        }

        this.cancelLiveApplyUpdate(colId);
        openDialog.dialog.close();
    }

    private finishLiveCreation(colId: string): void {
        const { context, colModel } = this.beans;
        if (
            this.liveCreationColumnIds.delete(colId) &&
            this.isAlive() &&
            !context.isDestroyed() &&
            colModel.getCol(colId)?.isCalculatedCol &&
            this.getOptions()?.processColDef
        ) {
            this.opCols.set(colId, null);
            colModel.rebuildCols('calculatedColumn');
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

    private toDraft(column: AgColumn, mapper: CalculatedColumnReferenceMapper): CalculatedColumnDraft {
        const colDef = this.getResolvedAuthoredColDef(column);
        return {
            colId: column.colId,
            headerName: this.getDraftHeaderName(column),
            cellDataType: colDef.cellDataType,
            calculatedExpression: mapper.toDisplayExpression(colDef.calculatedExpression ?? ''),
        };
    }

    /** The authored title: a `headerValueGetter` or `processColDef` name shown here would be saved back as the title. */
    private getDraftHeaderName(column: AgColumn): string {
        return column.headerNameOverride ?? this.getResolvedAuthoredColDef(column).headerName ?? column.colId;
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
            if (column.isCalculatedCol) {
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
        const userColumnSvc = this.userColumnSvc;
        const recorded = new Map<string, KnownCalculatedColumn>();
        for (const column of this.beans.colModel.colDefList) {
            const declared = column.userProvidedColDef;
            // null for a column the user removed
            const override = declared ? userColumnSvc.overrideFor(declared) : undefined;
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
            const colDef = _addColumnDefaultAndTypes(beans, entry.colDef, colId);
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

/** Lists `col` after `source`; kept cols in their kept order, before the new ones, as the list is pushed in reverse. */
const addFollower = (
    followers: Map<AgColumn, AgColumn[]>,
    source: AgColumn,
    col: AgColumn,
    keptCols: ReadonlyMap<AgColumn, number> | null
): void => {
    let cols = followers.get(source);
    if (cols === undefined) {
        cols = [];
        followers.set(source, cols);
    }
    const keptAt = keptCols?.get(col);
    if (keptCols === null || keptAt === undefined) {
        cols.push(col);
        return;
    }
    let at = cols.length;
    while (at > 0 && (keptCols.get(cols[at - 1]) ?? -1) < keptAt) {
        --at;
    }
    cols.splice(at, 0, col);
};

/** Pushes `col`, then each col seated after it, newest first, each followed by its own. */
const pushWithFollowers = (result: AgColumn[], col: AgColumn, followers: Map<AgColumn, AgColumn[]>): void => {
    result.push(col);
    const cols = followers.get(col);
    if (cols === undefined) {
        return;
    }
    for (let i = cols.length - 1; i >= 0; --i) {
        pushWithFollowers(result, cols[i], followers);
    }
};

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
