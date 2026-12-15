import type {
    AgColumn,
    BeanCollection,
    ColAggFunc,
    ColKey,
    ColsStatePass,
    ColumnEventType,
    ColumnState,
    ColumnStateParams,
    IAggFuncService,
    IShowValuesAsService,
    IValueColsService,
    NamedBean,
} from 'ag-grid-community';

import { BaseColsService } from '../columns/baseColsService';

/** {@link ValueColsSvc.applyAggFunc} outcome: nothing moved / func changed on an active col / (de)activated. */
const AGG_UNCHANGED = 0;
const AGG_FUNC_ONLY = 1;
const AGG_MEMBERSHIP = 2;
type AggFuncChange = typeof AGG_UNCHANGED | typeof AGG_FUNC_ONLY | typeof AGG_MEMBERSHIP;

/** A blank `aggFunc` deactivates the column rather than naming a function. */
const isAggFuncSet = (aggFunc: ColAggFunc): boolean => aggFunc != null && aggFunc !== '';

/** Write `aggFunc` onto `column` (dispatching the state event); returns whether it changed. */
const writeAggFunc = (column: AgColumn, aggFunc: ColAggFunc, source: ColumnEventType): boolean => {
    if (column.aggFunc === aggFunc) {
        return false;
    }
    column.aggFunc = aggFunc;
    column.dispatchStateUpdatedEvent('aggFunc', source);
    return true;
};

export class ValueColsSvc extends BaseColsService implements NamedBean, IValueColsService {
    beanName = 'valueColsSvc' as const;
    protected override eventName = 'columnValueChanged' as const;
    private aggFuncSvc?: IAggFuncService;
    private showValuesAsSvc?: IShowValuesAsService;

    public override wireBeans(beans: BeanCollection): void {
        super.wireBeans(beans);
        this.aggFuncSvc = beans.aggFuncSvc;
        this.showValuesAsSvc = beans.showValuesAsSvc;
    }

    /** Value cols are included from a truthy aggFunc; `undefined` falls back to `initialAggFunc` (new cols) or the
     *  current flag (existing). A new col (a reset's too) takes the definitions' aggFunc and mode, not its own. */
    public override extractCol(col: AgColumn, colIsNew: boolean, source: ColumnEventType): void {
        const colDef = col.colDef;
        const aggFunc = colDef.aggFunc;
        let include: boolean;
        if (aggFunc !== undefined) {
            include = aggFunc !== null && aggFunc !== '';
        } else if (colIsNew) {
            const initial = colDef.initialAggFunc;
            include = initial != null && initial !== '';
        } else {
            // At extract time the flag still mirrors the prior active state — read it directly.
            include = col.aggregationActive;
        }
        if (!include) {
            // Promote a column whose active "Show Values As" mode needs an aggregated total (e.g. % of grand
            // total) to a value column, using the mode's `defaultAggFunc`.
            const modeAggFunc = colIsNew ? this.colDefModeAggFunc(col) : col.showValuesAs?.def.defaultAggFunc;
            if (modeAggFunc) {
                this.bucketCol(col, colIsNew);
                if (colIsNew || !col.aggFunc) {
                    writeAggFunc(col, modeAggFunc, source);
                }
            }
            return;
        }
        this.bucketCol(col, colIsNew);
        if (aggFunc != null && aggFunc !== '') {
            writeAggFunc(col, aggFunc, source);
        } else if (colIsNew || !col.aggFunc) {
            writeAggFunc(col, colDef.initialAggFunc, source);
        }
    }

    /** The `defaultAggFunc` of the mode the column's definitions select. */
    private colDefModeAggFunc(col: AgColumn): ColAggFunc | undefined {
        const selection = this.showValuesAsSvc?.colDefSelection(col.colDef);
        const type = selection != null && typeof selection === 'object' ? selection.type : selection;
        return type == null ? undefined : col.showValuesAsDef?.modes[type]?.def.defaultAggFunc;
    }

    /** Seat an included value col: indexed (`valueIndex`, or `initialValueIndex` for new cols) cols are sorted by
     *  `commitExtract`; the rest keep their prior/col-def order. */
    private bucketCol(col: AgColumn, colIsNew: boolean): void {
        const colDef = col.colDef;
        const key = colDef.valueIndex ?? (colIsNew ? colDef.initialValueIndex : null);
        this.bucketByKey(col, key);
    }

    protected override onColActiveChanged(column: AgColumn, active: boolean, source: ColumnEventType): void {
        // A newly-active col with no agg-func picks up the default for its cell-data type.
        const aggFuncSvc = this.aggFuncSvc;
        if (active && aggFuncSvc && !column.aggFunc) {
            writeAggFunc(column, aggFuncSvc.getDefaultAggFunc(column), source);
        }
    }

    protected override writeColActive(col: AgColumn, active: boolean, source: ColumnEventType): boolean {
        if (col.aggregationActive === active) {
            return false;
        }
        col.aggregationActive = active;
        col.dispatchColEvent(this.eventName, source);
        return true;
    }

    public setColumnAggFunc(key: ColKey | undefined, aggFunc: ColAggFunc, source: ColumnEventType): void {
        if (!key) {
            return;
        }
        const colModel = this.colModel;
        const column = colModel.getNonPivotCol(key);
        if (!column) {
            return;
        }
        const syncSvc = this.beans.syncSvc;
        // read only for a removal, which reports the value cols it shifts up as removeColumns does
        const before = column.aggregationActive && !isAggFuncSet(aggFunc) ? this.columns : null;
        syncSvc.beginUpdate();
        try {
            const change = this.applyAggFunc(column, aggFunc, source);
            if (change === AGG_UNCHANGED) {
                return;
            }
            const membershipChanged = change === AGG_MEMBERSHIP;
            // (De)activation moves the value-column set → reindex + rebuild pivot result cols; a func-only change
            // keeps positions and re-aggregates event-driven, so just record it for dispatch (no reindex/rebuild).
            if (before !== null) {
                this.stageRemovedFrom(before);
            } else {
                this.recordColChange(column);
            }
            if (membershipChanged) {
                this.onColumnsChanged();
                colModel.stageMembershipChange(source);
            } else {
                colModel.stageColDispatch(source);
            }
        } finally {
            syncSvc.endUpdate();
        }
    }

    public override syncColState(
        column: AgColumn,
        stateItem: ColumnState | null,
        defaultState: ColumnStateParams | undefined,
        source: ColumnEventType,
        pass: ColsStatePass
    ): void {
        // Fall back to the default only when the state value is `undefined` (not `null`).
        const stateAggFunc = stateItem?.aggFunc;
        const aggFunc = stateAggFunc !== undefined ? stateAggFunc : defaultState?.aggFunc;
        const stateValueIndex = stateItem?.valueIndex;
        const valueIndex = stateValueIndex !== undefined ? stateValueIndex : defaultState?.valueIndex;
        if (aggFunc === undefined && valueIndex === undefined) {
            return;
        }
        if (aggFunc !== undefined) {
            if (typeof aggFunc !== 'string' && aggFunc != null) {
                this.warn(33); // stateItem.aggFunc must be a string — invalid (object / function) values.
                return;
            }
            if (this.applyAggFunc(column, aggFunc, source) === AGG_MEMBERSHIP) {
                pass.changed = true; // (de)activation moves the value columns' positions
            }
        } else if (typeof valueIndex === 'number' && !column.aggregationActive) {
            // An index without an aggFunc still activates the column (a default aggFunc is assigned on
            // activation), matching the `rowGroupIndex`/`pivotIndex` semantics where the index alone is enough.
            this.setColActive(column, true, source, true);
        }
        if (typeof valueIndex === 'number' && column.aggregationActive) {
            this.recordPendingStateOrder(pass, column, valueIndex);
        }
    }

    /** Stamps each active col's position as its value-column order (`aggregationActiveIndex`, valid only when active). */
    protected override onColumnsChanged(): void {
        const cols = this.columns;
        for (let i = 0, len = cols.length; i < len; ++i) {
            cols[i].aggregationActiveIndex = i;
        }
    }

    /** Apply `aggFunc` to `column` and report what moved: {@link AGG_MEMBERSHIP} ((de)activation — the
     *  value-column set changed, so dependent pivot result columns must rebuild), {@link AGG_FUNC_ONLY} (func
     *  changed on an already-active col — re-aggregates event-driven), or {@link AGG_UNCHANGED}. */
    private applyAggFunc(column: AgColumn, aggFunc: ColAggFunc, source: ColumnEventType): AggFuncChange {
        if (isAggFuncSet(aggFunc)) {
            const aggFuncChanged = writeAggFunc(column, aggFunc, source);
            const activeChanged = this.setColActive(column, true, source);
            if (activeChanged) {
                return AGG_MEMBERSHIP;
            }
            return aggFuncChanged ? AGG_FUNC_ONLY : AGG_UNCHANGED;
        }
        return this.setColActive(column, false, source) ? AGG_MEMBERSHIP : AGG_UNCHANGED;
    }
}
