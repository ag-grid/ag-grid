import { _translateTokens } from 'ag-stack';

import type {
    AgColumn,
    BeanCollection,
    ColDef,
    ColumnEventType,
    ColumnIndicatorIcon,
    ColumnState,
    ColumnTreeBuild,
    IDuplicateColumnsService,
    NamedBean,
    UserColumnState,
    _GridOptionReactions,
    _ReactionSlot,
} from 'ag-grid-community';
import {
    BeanStub,
    _addGridCommonParams,
    _applyColumnState,
    _isServerSideRowModel,
    _toColumnId,
} from 'ag-grid-community';

import type {
    UserColDefProcessor,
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

/** Never in a copy's definition: sort, grouping, pivot, Values order, selection, drag, expression, live aggregation. */
const DROPPED_PROPERTIES: readonly (keyof ColDef)[] = [
    'calculatedExpression',
    'checkboxSelection',
    'showDisabledCheckboxes',
    'headerCheckboxSelection',
    'headerCheckboxSelectionFilteredOnly',
    'headerCheckboxSelectionCurrentPageOnly',
    'pivot',
    'initialPivot',
    'pivotIndex',
    'initialPivotIndex',
    'rowDrag',
    'rowDragText',
    'dndSource',
    'dndSourceOnRowDrag',
    'rowGroup',
    'initialRowGroup',
    'rowGroupIndex',
    'initialRowGroupIndex',
    'valueIndex',
    'initialValueIndex',
    'sort',
    'initialSort',
    'sortIndex',
    'initialSortIndex',
    'pivotValueColumn',
    'pivotTotalColumnIds',
    'pivotKeys',
    'aggFunc',
    'showValuesAs',
];

/** The options that redefine the copies, applied by the column model's options pass. */
const DUPLICATE_COLS_OPTION_REACTIONS = {
    processDuplicateColDef: ['processDuplicateColDef'],
} satisfies _GridOptionReactions;

/** The value every cell of a copy without a source to copy shows, as a formula's missing reference does. */
function refError(): string {
    return '#REF!';
}

export class DuplicateColumnsService extends BeanStub implements NamedBean, IDuplicateColumnsService, UserColumnKind {
    public readonly beanName = 'duplicateColsSvc' as const;
    public readonly idPrefix = 'duplicate_';
    public readonly survivesColumnDefs = true;
    public readonly staysBySource = true;
    public readonly makesCopies = true;
    public readonly resolveColDef = keepStateOutOfColDef;
    public optionReactions: _ReactionSlot<typeof DUPLICATE_COLS_OPTION_REACTIONS>;

    public readonly indicatorIcon: ColumnIndicatorIcon = {
        iconName: 'columnDuplicate',
        cls: 'ag-duplicate-column-icon',
        tooltipLocation: 'duplicateColumnIndicator',
        // Browser tooltips are written on refresh, and the source's name changes with its header.
        addRefreshListeners: (bean, column, refresh) => {
            bean.addManagedListeners(column, { colDefChanged: refresh });
            bean.addManagedEventListeners({ newColumnsLoaded: refresh, columnHeaderNameChanged: refresh });
        },
        refresh: (column) => column.primaryColumn?.isDuplicate() === true,
        getTooltip: (column) => this.getSourceTooltip(column),
    };

    // Guaranteed present: registered by SharedUserColumnsModule, which DuplicateColumnsModule depends on.
    private userColsSvc!: UserColumnsService;
    // `rowModelType` is initial-only.
    private enabled = false;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(DUPLICATE_COLS_OPTION_REACTIONS, ['columns']);
    }

    public postConstruct(): void {
        const userColsSvc = this.beans.userColsSvc as UserColumnsService;
        this.userColsSvc = userColsSvc;
        this.enabled = !_isServerSideRowModel(this.gos);
        userColsSvc.registerKind(this);
    }

    public isEnabled(): boolean {
        return this.enabled;
    }

    public ownsState(state: UserColumnState): boolean {
        return state.type === 'duplicate';
    }

    public writeState(record: UserColumnRecord, colId: string): UserColumnState {
        const { sourceColId, parentGroupId } = record;
        return { colId, type: 'duplicate', created: true, sourceColId: sourceColId!, parentGroupId };
    }

    public createColDefProcessor(build: ColumnTreeBuild): UserColDefProcessor {
        const colsById = build.colsById;
        const processDuplicateColDef = this.gos.get('processDuplicateColDef');
        return (record, colId, resolved) => {
            const initialState = getInitialAggregation(record);
            const copy = initialState === undefined ? resolved : { ...resolved, ...initialState };
            const result = processDuplicateColDef?.(
                _addGridCommonParams(this.gos, {
                    colDef: { ...copy },
                    sourceColumn: copy.valueGetter === refError ? null : (colsById.get(record.sourceColId!) ?? null),
                })
            );
            // what the callback returns outranks the aggregation the copy starts with, as at a restore
            return result == null ? copy : { ...initialState, ...result, colId };
        };
    }

    /** A `#REF!` copy whose source the build has: that source's copy, a `#REF!` column still when it has none. */
    public resolveRecord(
        record: UserColumnRecord,
        colId: string,
        colsById: ReadonlyMap<string, AgColumn>
    ): ColDef | null | undefined {
        if (record.colDef.valueGetter !== refError) {
            return undefined;
        }
        const source = colsById.get(record.sourceColId!);
        return source === undefined ? undefined : this.copyColumn(source, colId);
    }

    private getSourceTooltip(column: AgColumn): string | null {
        const copy = column.primaryColumn;
        const sourceColId = copy && this.userColsSvc.getSourceColId(copy.colId);
        if (sourceColId == null) {
            return null;
        }
        const { colModel, colNames } = this.beans;
        const source = colModel.colsById[sourceColId];
        const name = (source && colNames.getDisplayNameForColumn(source, 'header')) || sourceColId;
        return _translateTokens(this.getLocaleTextFunc(), 'duplicateColumnTooltip', 'Duplicate of ${source}', {
            source: name,
        });
    }

    public getDuplicateSource(column: AgColumn): AgColumn | null {
        const source = column.primaryColumn;
        if (!source || !this.enabled) {
            return null;
        }
        const colDef = source.colDef;
        return colDef.enableDuplicate === true &&
            source.colKind === 'user' &&
            !colDef.showRowGroup &&
            (colDef.calculatedExpression === undefined || source.calculated)
            ? source
            : null;
    }

    public duplicateColumn(shownColumn: AgColumn, source: ColumnEventType): void {
        const column = this.getDuplicateSource(shownColumn);
        if (!column) {
            return;
        }
        this.userColsSvc.applyKeepingStagedChanges(() => {
            const copy = this.addDuplicate(column, source, undefined);
            if (copy) {
                const beans = this.beans;
                const shownCopy = shownColumn.primary
                    ? copy
                    : beans.pivotResultCols?.lookupPivotResultCol(shownColumn.colDef.pivotKeys ?? [], copy);
                beans.ctrlsSvc.getScrollFeature().ensureColumnVisible(shownCopy);
            }
        });
    }

    public applyStagedCopy(column: AgColumn, source: ColumnEventType, colId: string): AgColumn | undefined {
        const duplicateSource = this.getDuplicateSource(column);
        return duplicateSource ? this.addDuplicate(duplicateSource, source, colId) : undefined;
    }

    public createStagedCopy(column: AgColumn): AgColumn | null {
        if (column.calculated) {
            return this.beans.calculatedColsSvc!.createStagedCopy(column);
        }
        const userColsSvc = this.userColsSvc;
        const colId = userColsSvc.createUniqueColId(this);
        const copy = this.copyColDef(column, colId);
        return copy && userColsSvc.stage(this, colId, copy, column, this.getCopySourceColId(column), undefined);
    }

    /** Adds a copy of `column` right of it, with its live state; returns the copy, `undefined` when none is made. */
    private addDuplicate(column: AgColumn, source: ColumnEventType, colId: string | undefined): AgColumn | undefined {
        const beans = this.beans;
        const initialState: ColDef = {
            aggFunc: column.aggregationActive ? column.aggFunc : null,
            showValuesAs: beans.showValuesAsSvc?.toColState(column) ?? null,
        };
        const columnState: ColDef = {
            hide: !column.visible,
            pinned: column.pinned,
            width: column.actualWidth,
            flex: column.flex ?? null,
        };
        const syncSvc = beans.syncSvc;
        let copy: AgColumn | undefined;
        // one update: the copy is made with the source's live state, and its header and Values place follow
        syncSvc.beginUpdate();
        try {
            copy = column.calculated
                ? beans.calculatedColsSvc!.duplicateCalculatedColumn(column, initialState, columnState, colId)
                : this.addCopy(column, initialState, columnState, source, colId);
            if (copy === undefined) {
                return;
            }
            const copyState: ColumnState = { colId: copy.colId, headerName: column.headerNameOverride };
            const state = [copyState];
            const valueCols = beans.valueColsSvc?.columns;
            if (column.aggregationActive && copy.aggregationActive && valueCols) {
                // A state orders the value columns it indexes before the rest, so every one gets its index.
                const below = column.aggregationActiveIndex + 1;
                copyState.valueIndex = below;
                let position = 0;
                for (let i = 0, len = valueCols.length; i < len; ++i) {
                    const valueCol = valueCols[i];
                    if (valueCol !== copy) {
                        state.push({ colId: valueCol.colId, valueIndex: position < below ? position : position + 1 });
                        ++position;
                    }
                }
            }
            _applyColumnState(beans, { state }, source);
        } finally {
            syncSvc.endUpdate();
        }
        return copy;
    }

    /** Whether the options changed need the copies built again: only when there are copies. */
    public applyOptions(): boolean {
        for (const record of this.userColsSvc.records.values()) {
            if (record.kind !== this) {
                continue;
            }
            return true;
        }
        return false;
    }

    public removeDuplicate(column: AgColumn, source: ColumnEventType): void {
        const userColsSvc = this.userColsSvc;
        userColsSvc.applyKeepingStagedChanges(() => {
            // a destroyed copy, its record gone, is left as it is
            if (userColsSvc.remove(column.colId)) {
                this.beans.colModel.rebuildCols(source);
            }
        });
    }

    /** The copy `state` describes, a `#REF!` column until a build has its source; `null` when it names none. */
    public readState(state: UserColumnState, colId: string): UserColumnRecord | null {
        const sourceColId = state.type === 'duplicate' ? _toColumnId(state.sourceColId) : null;
        // A duplicate that is not created, names no source or is also a removal describes no column.
        if (sourceColId == null || !state.created || state.removed) {
            return null;
        }
        const colDef: ColDef = {
            colId,
            headerName: sourceColId,
            valueGetter: refError,
            editable: false,
            headerNameEditable: true,
        };
        return createRecord(this, colDef, sourceColId, _toColumnId(state.parentGroupId) ?? null);
    }

    /** Builds a copy of `column` right of it, starting with both states; a copy of a copy names the original. */
    private addCopy(
        column: AgColumn,
        initialState: ColDef,
        columnState: ColDef,
        source: ColumnEventType,
        stagedColId: string | undefined
    ): AgColumn | undefined {
        const userColsSvc = this.userColsSvc;
        const colId = stagedColId ?? userColsSvc.createUniqueColId(this);
        const copy = this.copyColDef(column, colId);
        if (copy === null) {
            return undefined;
        }
        const record = userColsSvc.add(this, colId, copy, column, this.getCopySourceColId(column));
        record.initialState = initialState;
        record.initialColumnState = columnState;
        const colModel = this.beans.colModel;
        colModel.rebuildCols(source);
        return colModel.colsById[colId];
    }

    /** The source a copy of `column` records, which a build passes `processDuplicateColDef`: a copy's own source. */
    private getCopySourceColId(column: AgColumn): string {
        return this.userColsSvc.getRecord(column.colId)?.sourceColId ?? column.colId;
    }

    /** The definition of the copy `colId` of `column`; a copy of a copy copies what its source copied. */
    private copyColDef(column: AgColumn, colId: string): ColDef | null {
        const sourceRecord = this.userColsSvc.getRecord(column.colId);
        const copy = sourceRecord?.sourceColId === undefined ? this.copyColumn(column, colId) : sourceRecord.colDef;
        return copy && { ...copy, colId };
    }

    private copyColumn(source: AgColumn, colId: string): ColDef | null {
        const sourceDef = source.getUserProvidedColDef();
        const colDef = source.getColDef();
        // Grid-owned columns have no definition, and created ones are never copied.
        if (
            sourceDef == null ||
            this.userColsSvc.records.has(source.colId) ||
            colDef.calculatedExpression !== undefined ||
            colDef.showRowGroup
        ) {
            return null;
        }
        return { ...sourceDef, colId, headerNameEditable: true };
    }
}

/** At each merge of a copy's definition, the callback's result and its column types too: drops what a copy never
 *  holds, and keeps aggregation and Show Values As for when its column is made. */
function keepStateOutOfColDef(colDef: ColDef): ColDef {
    const resolved = withoutProperties(colDef, DROPPED_PROPERTIES);
    setCreateOnlyAggregation(resolved, colDef.aggFunc, colDef.showValuesAs);
    return resolved;
}
