import type {
    AgColumn,
    BeanCollection,
    ColDef,
    ColumnEventType,
    ColumnState,
    ColumnTreeBuild,
    IDuplicateColumnsService,
    NamedBean,
    UserColumnState,
    _GridOptionReactions,
    _ReactionSlot,
} from 'ag-grid-community';
import { BeanStub, _addGridCommonParams, _applyColumnState, _toColumnId } from 'ag-grid-community';

import type {
    UserColDefProcessor,
    UserColumnKind,
    UserColumnRecord,
    UserColumnsService,
} from '../userColumns/userColumnsService';
import { createRecord, setCreateOnlyAggregation } from '../userColumns/userColumnsService';

/** What a copy's definition never holds: sort, grouping, pivot, Values order, selection, drag and an expression. */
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

    // Guaranteed present: registered by SharedUserColumnsModule, which DuplicateColumnsModule depends on.
    private userColsSvc!: UserColumnsService;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(DUPLICATE_COLS_OPTION_REACTIONS, ['columns']);
    }

    public postConstruct(): void {
        const userColsSvc = this.beans.userColsSvc as UserColumnsService;
        this.userColsSvc = userColsSvc;
        userColsSvc.registerKind(this);
    }

    public isEnabled(): boolean {
        return true;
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
        if (!processDuplicateColDef) {
            return (record, colId) => this.resolveCopy(record, colId, colsById);
        }
        return (record, colId) => {
            const copy = this.resolveCopy(record, colId, colsById);
            const result = processDuplicateColDef(
                _addGridCommonParams(this.gos, {
                    colDef: { ...copy },
                    sourceColumn: copy.valueGetter === refError ? null : (colsById.get(record.sourceColId!) ?? null),
                })
            );
            return result == null ? copy : { ...result, colId };
        };
    }

    public getDuplicateSource(column: AgColumn): AgColumn | null {
        const source = column.primary ? column : column.pivotValueColumn;
        if (source == null) {
            return null;
        }
        const colDef = source.getColDef();
        return colDef.enableDuplicate === true &&
            source.colKind === 'user' &&
            !colDef.showRowGroup &&
            (colDef.calculatedExpression === undefined || source.isCalculatedCol)
            ? source
            : null;
    }

    public duplicateColumn(column: AgColumn, source: ColumnEventType): void {
        const beans = this.beans;
        const initialState: ColDef = {
            hide: !column.visible,
            pinned: column.pinned,
            width: column.actualWidth,
            flex: column.flex ?? null,
            aggFunc: column.aggregationActive ? column.aggFunc : null,
            showValuesAs: beans.showValuesAsSvc?.toColState(column) ?? null,
        };
        const syncSvc = beans.syncSvc;
        let copy: AgColumn | undefined;
        // one update: the copy is made with the source's live state, and its header and Values place follow
        syncSvc.beginUpdate();
        try {
            copy = column.isCalculatedCol
                ? beans.calculatedColsSvc!.duplicateCalculatedColumn(column, initialState)
                : this.addCopy(column, initialState, source);
            if (copy === undefined) {
                return;
            }
            const copyState: ColumnState = { colId: copy.colId, headerName: column.headerNameOverride };
            const state = [copyState];
            const valueCols = beans.valueColsSvc?.columns;
            if (column.aggregationActive && valueCols) {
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
        beans.ctrlsSvc.getScrollFeature().ensureColumnVisible(copy);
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
        // a destroyed copy, its record gone, is left as it is
        if (!this.userColsSvc.remove(column.colId)) {
            return;
        }
        this.beans.colModel.rebuildCols(source);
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

    /** Builds a copy of `column` right of it, starting with `initialState`; a copy of a copy names the original. */
    private addCopy(column: AgColumn, initialState: ColDef, source: ColumnEventType): AgColumn | undefined {
        const userColsSvc = this.userColsSvc;
        const colId = userColsSvc.createUniqueColId(this);
        const sourceRecord = userColsSvc.records.get(column.colId);
        const copy = sourceRecord?.sourceColId === undefined ? this.copyColumn(column, colId) : sourceRecord.colDef;
        if (copy === null) {
            return undefined;
        }
        const sourceColId = sourceRecord?.sourceColId ?? column.colId;
        userColsSvc.add(this, colId, { ...copy, colId }, column, sourceColId, initialState);
        const colModel = this.beans.colModel;
        colModel.rebuildCols(source);
        return colModel.colsById[colId];
    }

    /** The definition a copy first takes from its source as a build makes it, a `#REF!` column until then. */
    private resolveCopy(record: UserColumnRecord, colId: string, colsById: ReadonlyMap<string, AgColumn>): ColDef {
        const colDef = record.colDef;
        if (colDef.valueGetter !== refError) {
            return colDef;
        }
        const sourceColId = record.sourceColId!;
        const source = colsById.get(sourceColId);
        if (source === undefined) {
            return colDef;
        }
        record.anchorColId = sourceColId; // beside the column it names, copied or not
        const copy = this.copyColumn(source, colId);
        if (copy === null) {
            return colDef;
        }
        record.colDef = copy;
        record.instance = null; // a new column, which starts with the state its definition gives
        return copy;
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
function keepStateOutOfColDef(colDef: ColDef): void {
    for (let i = 0, len = DROPPED_PROPERTIES.length; i < len; ++i) {
        delete colDef[DROPPED_PROPERTIES[i]];
    }
    setCreateOnlyAggregation(colDef, colDef.aggFunc, colDef.showValuesAs);
}
