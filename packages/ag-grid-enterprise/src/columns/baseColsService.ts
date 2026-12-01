import { _areEqual, _indexMap } from 'ag-stack';

import type {
    AgColumn,
    BeanCollection,
    ColKey,
    ColsStatePass,
    ColumnEventType,
    ColumnModel,
    ColumnState,
    ColumnStateParams,
    IColsService,
    _ColumnChangedEventType,
} from 'ag-grid-community';
import { BeanStub, _dispatchColumnChangedEvent } from 'ag-grid-community';

export abstract class BaseColsService extends BeanStub implements IColsService {
    protected colModel: ColumnModel;

    protected abstract eventName: _ColumnChangedEventType;

    /** Membership + insertion order; the single source of truth (O(1), idempotent add). The per-col flag
     *  (`rowGroupActive`/…) is a denormalised copy of `has(col)` for the public `Column` API. */
    protected activeColSet = new Set<AgColumn>();

    /** Lazy array view of {@link activeColSet}; `null` when stale. */
    private colsCache: AgColumn[] | null = null;

    /** Extract-pass buckets, opened lazily per pass and released by {@link commitExtract} (no stale carry-over).
     *  `…WithIndex` = cols with an order key (sorted first in commit); `…WithValue` = the rest. */
    private extractColsWithIndex: { col: AgColumn; key: number }[] | null = null;
    private extractColsWithValue: Set<AgColumn> | null = null;

    /** Cols changed since the last flush; non-null = dirty. Dispatched once by {@link dispatchColChange}. */
    public pendingChanged: Set<AgColumn> | null = null;

    /** A staged change moved the active set/order → re-stamp indexes once at flush ({@link flushReindex}). */
    private reindexPending = false;

    /** Bucket an indexed col, opening {@link extractColsWithIndex} lazily. */
    protected extractAddColWithIndex(col: AgColumn, key: number): void {
        let bucket = this.extractColsWithIndex;
        if (bucket === null) {
            bucket = [];
            this.extractColsWithIndex = bucket;
        }
        bucket.push({ col, key });
    }

    /** Bucket a non-indexed (value) col, opening {@link extractColsWithValue} lazily. */
    protected extractAddColWithValue(col: AgColumn): void {
        let bucket = this.extractColsWithValue;
        if (bucket === null) {
            bucket = new Set();
            this.extractColsWithValue = bucket;
        }
        bucket.add(col);
    }

    /** Bucket `col` by its resolved order `key`: indexed (non-null) cols sort in `commitExtract`, the rest keep order. */
    protected bucketByKey(col: AgColumn, key: number | null | undefined): void {
        if (key != null) {
            this.extractAddColWithIndex(col, key);
        } else {
            this.extractAddColWithValue(col);
        }
    }

    /** Active columns, in order. Never changed in place: a new array after a change to them, even one later undone. */
    public get columns(): AgColumn[] {
        let cache = this.colsCache;
        if (cache === null) {
            cache = Array.from(this.activeColSet);
            this.colsCache = cache;
        }
        return cache;
    }

    public wireBeans(beans: BeanCollection): void {
        this.colModel = beans.colModel;
    }

    /** Replace the active cols with `cols` (must be dup-free); `cols` doubles as the cached view. */
    protected resetActiveCols(cols: AgColumn[]): void {
        this.activeColSet = new Set(cols);
        this.colsCache = cols;
    }

    /** Activate/deactivate a col (O(1)): flag + per-col events via {@link writeColActive}, membership here, and
     *  the `runSideEffects`-gated {@link onColActiveChanged}. `OrderedColsService` overrides to seat virtuals. */
    protected setColActive(col: AgColumn, active: boolean, source: ColumnEventType, runSideEffects = false): boolean {
        if (!this.writeColActive(col, active, source)) {
            return false;
        }
        if (active) {
            this.activeColSet.add(col);
        } else {
            this.activeColSet.delete(col);
        }
        if (runSideEffects) {
            this.onColActiveChanged(col, active, source);
        }
        this.colsCache = null;
        return true;
    }

    /** Per-subclass: set the col's role flag and, if it changed, dispatch its per-col events; returns whether it
     *  flipped. Only this col's state — not the active set (that's {@link setColActive}). */
    protected abstract writeColActive(col: AgColumn, active: boolean, source: ColumnEventType): boolean;

    /** Auto side-effects of (de)activate (rowGroup auto-hide, value default agg-func); only on `runSideEffects`
     *  (imperative paths). Default no-op. */
    protected onColActiveChanged(_col: AgColumn, _active: boolean, _source: ColumnEventType): void {}

    /** Bulk diff: flip flags to match `targetSet` (insertion order = active order); `runSideEffects` runs
     *  {@link onColActiveChanged}. Reuses `targetSet` as the active set; `targetArr` seeds the cache, else lazy. */
    private applyActiveCols(
        before: AgColumn[],
        targetSet: Set<AgColumn>,
        targetArr: AgColumn[] | null,
        source: ColumnEventType,
        runSideEffects: boolean
    ): void {
        for (let i = 0, len = before.length; i < len; ++i) {
            const col = before[i];
            if (!targetSet.has(col) && this.writeColActive(col, false, source) && runSideEffects) {
                this.onColActiveChanged(col, false, source);
            }
        }
        let at = 0;
        let sameOrder = targetArr === null && before.length === targetSet.size;
        for (const col of targetSet) {
            sameOrder &&= before[at++] === col;
            if (this.writeColActive(col, true, source) && runSideEffects) {
                this.onColActiveChanged(col, true, source);
            }
        }
        this.activeColSet = targetSet;
        this.colsCache = targetArr ?? (sameOrder ? before : null); // an unchanged result keeps its array
    }

    /** After a flush, dispatch batched per-col side-effects (rowGroup `columnVisible`). Default no-op. */
    protected onColActiveChangesComplete(_source: ColumnEventType): void {}

    /** React to a `this.columns` order/content change; `rowGroupColsSvc` stamps `rowGroupActiveIndex`. Default no-op. */
    protected onColumnsChanged(): void {}

    /** Diff `before`→`after`, staging every changed col straight into `pendingChanged` (no intermediate array,
     *  left null when nothing changed): `'none'` identical, `'reorder'` same set moved, `'membership'` added/removed. */
    private stageChangedColsBetween(before: AgColumn[], after: AgColumn[]): 'none' | 'membership' | 'reorder' {
        const afterIndex = _indexMap(after);
        const beforeSet = before.length > 0 ? new Set(before) : null;
        let pending: Set<AgColumn> | null = null;
        let membership = false;
        for (let i = 0, len = before.length; i < len; ++i) {
            const col = before[i];
            const newIndex = afterIndex.get(col);
            if (newIndex === undefined) {
                membership = true; // removed
                pending ??= this.pendingColChangeSet();
                pending.add(col);
            } else if (newIndex !== i) {
                pending ??= this.pendingColChangeSet(); // moved
                pending.add(col);
            }
        }
        for (let i = 0, len = after.length; i < len; ++i) {
            const col = after[i];
            if (!beforeSet?.has(col)) {
                membership = true; // added
                pending ??= this.pendingColChangeSet();
                pending.add(col);
            }
        }
        if (pending === null) {
            return 'none';
        }
        this.reindexPending = true;
        return membership ? 'membership' : 'reorder';
    }

    public setColumns(colKeys: ColKey[] | undefined, source: ColumnEventType): void {
        this.onColsSet();
        const providedColKeys = colKeys ?? [];
        const colModel = this.colModel;
        if (colModel.colsList.length === 0) {
            return;
        }
        // `before` stays ref-stable: `applyActiveCols` reassigns the order array wholesale.
        const before = this.columns;

        const newCols: AgColumn[] = [];
        for (let i = 0, keysLen = providedColKeys.length; i < keysLen; ++i) {
            const column = colModel.getNonPivotCol(providedColKeys[i]);
            if (column) {
                newCols.push(column);
            }
        }
        // Provided keys, hierarchy virtuals expanded before each source.
        const orderedSet = this.expandActiveCols(newCols);
        const orderedArr = Array.from(orderedSet);
        const change = this.stageChangedColsBetween(before, orderedArr);
        if (change === 'none') {
            return; // identical membership + order — nothing to refresh or dispatch
        }
        colModel.beginColUpdate();
        try {
            this.applyActiveCols(before, orderedSet, orderedArr, source, true);
            colModel.stageColChanges(source, change); // animated refresh, run when the update ends
        } finally {
            colModel.endColUpdate();
        }
    }

    /** Seat a col into `res`; base adds just the col, `OrderedColsService` seats its virtuals first.
     *  `provided`, when given, is the caller's own resolved list — `OrderedColsService` reads it to tell an
     *  explicit level selection apart from a bare source col. */
    protected seatActiveCol(
        res: Set<AgColumn>,
        col: AgColumn,
        _provided: Set<AgColumn> | undefined,
        _asNewGrid: boolean,
        _keepPrior: boolean
    ): void {
        res.add(col);
    }

    /** Expand to active order via {@link seatActiveCol}; dedupes into a fresh Set (insertion order = active order). */
    private expandActiveCols(cols: AgColumn[]): Set<AgColumn> {
        const res = new Set<AgColumn>();
        const provided = new Set(cols);
        for (let i = 0, len = cols.length; i < len; ++i) {
            this.seatActiveCol(res, cols[i], provided, false, false);
        }
        return res;
    }

    /** Stage a membership/order change of one col: mark the set for re-index at flush + record for dispatch. */
    protected stageColChange(col: AgColumn): void {
        this.reindexPending = true;
        this.pendingColChangeSet().add(col);
    }

    /** Stages, in their order in `before`, the cols a removal moved: the first removed one and every one after it. */
    protected stageRemovedFrom(before: AgColumn[]): void {
        const active = this.activeColSet;
        const len = before.length;
        let i = 0;
        while (i < len && active.has(before[i])) {
            ++i;
        }
        this.stageColsFrom(before, i);
    }

    /** {@link stageColChange} for `cols` from `start` on, in their order. */
    private stageColsFrom(cols: AgColumn[], start: number): void {
        const len = cols.length;
        if (start >= len) {
            return;
        }
        this.reindexPending = true;
        const pending = this.pendingColChangeSet();
        for (let i = start; i < len; ++i) {
            pending.add(cols[i]);
        }
    }

    /** Record a col for the next {@link dispatchColChange} WITHOUT a re-index — for value-only changes that
     *  keep the active set/order unchanged (a `Set` dedupes the payload). */
    protected recordColChange(col: AgColumn): void {
        this.pendingColChangeSet().add(col);
    }

    private pendingColChangeSet(): Set<AgColumn> {
        let pending = this.pendingChanged;
        if (pending === null) {
            pending = new Set();
            this.pendingChanged = pending;
        }
        return pending;
    }

    /** Re-stamp active-col indexes once if a staged change moved the set; called when the column update ends, before
     *  refresh/dispatch read the stamped positions. */
    public flushReindex(): void {
        if (this.reindexPending) {
            this.reindexPending = false;
            this.onColumnsChanged();
        }
    }

    /** Dispatch this service's staged change (if any); called when the column update that staged it ends. */
    public dispatchColChange(source: ColumnEventType): void {
        // Drain batched side-effects (rowGroup visibility) unconditionally, so they're never stranded.
        this.onColActiveChangesComplete(source);
        const pending = this.pendingChanged;
        if (pending) {
            this.pendingChanged = null;
            _dispatchColumnChangedEvent(this.eventSvc, this.eventName, Array.from(pending), source);
        }
    }

    public addColumns(keys: (ColKey | null | undefined)[] | undefined, source: ColumnEventType): void {
        this.updateColList(keys, true, source);
    }

    public removeColumns(keys: (ColKey | null | undefined)[] | undefined, source: ColumnEventType): void {
        this.updateColList(keys, false, source);
    }

    private updateColList(keys: (ColKey | null | undefined)[] | undefined, add: boolean, src: ColumnEventType): void {
        if (!keys || keys.length === 0) {
            return;
        }
        this.onColsSet();

        const colModel = this.colModel;
        // a removal reports the cols it moves up, so it needs the order before it
        const before = add ? null : this.columns;
        const sizeBefore = this.activeColSet.size;
        colModel.beginColUpdate();
        try {
            let changed = false;
            for (let i = 0, len = keys.length; i < len; ++i) {
                const key = keys[i];
                const col = key ? colModel.getNonPivotCol(key) : null;
                if (col && this.setColActive(col, add, src, true)) {
                    changed = true;
                }
            }
            if (!changed) {
                return;
            }
            if (before === null) {
                // activating only appends, so the added cols are the tail, in their order
                this.stageColsFrom(this.columns, sizeBefore);
            } else {
                this.stageRemovedFrom(before);
            }
            colModel.stageColChanges(src, 'membership'); // add/remove → animated refresh, run when the update ends
        } finally {
            colModel.endColUpdate();
        }
    }

    /** Bucket one primary col for the pass; no-op if not in this role. `colIsNew` ⇒ `initial*` props apply. */
    public abstract extractCol(col: AgColumn, colIsNew: boolean, source: ColumnEventType): void;

    /** Finalise the pass: order the buckets, diff vs the previous active cols, re-seat, release the buckets.
     *  `keepPrior`: only new cols were extracted; every active col the build still has keeps its role and place. */
    public commitExtract(source: ColumnEventType, asNewGrid: boolean, keepPrior: boolean): void {
        const extractColsWithIndex = this.extractColsWithIndex;
        const extractColsWithValue = this.extractColsWithValue;
        const activeColSet = this.activeColSet;
        // Prior active cols, in prior order; flags still hold the OLD state until the diff below.
        const previousCols = this.columns;

        // Order: indexed cols (sorted), then prior-order value cols, then the rest. `Set` keeps order + dedupes.
        const res = new Set<AgColumn>();
        if (extractColsWithIndex !== null) {
            if (extractColsWithIndex.length > 1) {
                extractColsWithIndex.sort((a, b) => a.key - b.key);
            }
            for (let i = 0, len = extractColsWithIndex.length; i < len; ++i) {
                this.seatActiveCol(res, extractColsWithIndex[i].col, undefined, asNewGrid, keepPrior);
            }
        }
        // Existing value cols keep their prior order (none as new)...
        if (keepPrior || extractColsWithValue !== null) {
            const colsById = this.colModel.colsById;
            for (let i = 0, len = asNewGrid ? 0 : previousCols.length; i < len; ++i) {
                const col = previousCols[i];
                if (keepPrior ? colsById[col.colId] === col : extractColsWithValue!.has(col)) {
                    this.seatActiveCol(res, col, undefined, false, keepPrior);
                }
            }
        }
        if (extractColsWithValue !== null) {
            // ...then newly-included value cols in col-def order.
            for (const col of extractColsWithValue) {
                if (!asNewGrid && activeColSet.has(col)) {
                    continue;
                }
                this.seatActiveCol(res, col, undefined, asNewGrid, keepPrior);
            }
        }

        // Rebuild path (no side-effects); reuse `res` as the active set, the previous array kept when unchanged.
        this.applyActiveCols(previousCols, res, null, source, false);
        if (asNewGrid || this.colsCache !== previousCols) {
            this.onColsSet(); // a reset, or a build changing them
        }
        this.onColumnsChanged();
        this.extractColsWithIndex = null;
        this.extractColsWithValue = null;
    }

    /** Each call setting this role's columns (a no-op one too, not `moveColumn`), and a build changing them. */
    protected onColsSet(): void {}

    /** Records in `pass` a col's target order index for {@link sortByPendingState}, marking the pass changed. */
    protected recordPendingStateOrder(pass: ColsStatePass, col: AgColumn, index: number): void {
        let idxMap = pass.order;
        if (idxMap === null) {
            idxMap = new Map();
            pass.order = idxMap;
        }
        idxMap.set(col, index);
        pass.changed = true;
    }

    public sortByPendingState(_source: ColumnEventType, pass: ColsStatePass): void {
        if (pass.changed) {
            const cols = this.columns;
            const sorted = cols.length > 0 ? this.sortPendingCols(cols, pass) : null;
            if (sorted !== null && !_areEqual(sorted, cols)) {
                this.resetActiveCols(sorted);
            }
        }
        this.onColumnsChanged();
    }

    /** A sorted copy of `cols`, or null to keep their order; never sorts `cols`, which callers may hold. */
    protected sortPendingCols(cols: readonly AgColumn[], pass: ColsStatePass): AgColumn[] | null {
        const order = pass.order;
        return order ? cols.slice().sort((a, b) => compareByStateIndex(order, a, b)) : null;
    }

    /** Apply one `ColumnState` entry to this service; ordered services share the impl, `valueColsSvc` overrides. */
    public abstract syncColState(
        column: AgColumn,
        stateItem: ColumnState | null,
        defaultState: ColumnStateParams | undefined,
        source: ColumnEventType,
        pass: ColsStatePass
    ): void;
}

/** Orders by the index a state pass gave; a col given none goes after those given one, keeping its place. */
export function compareByStateIndex(order: ReadonlyMap<AgColumn, number> | null, a: AgColumn, b: AgColumn): number {
    if (order === null) {
        return 0;
    }
    const aIdx = order.get(a);
    const bIdx = order.get(b);
    if (aIdx == null) {
        return bIdx == null ? 0 : 1;
    }
    return bIdx == null ? -1 : aIdx - bIdx;
}
