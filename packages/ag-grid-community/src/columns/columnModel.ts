import type { AgEvent, StringComparator } from 'ag-stack';
import { _areEqual } from 'ag-stack';

import { placeLockedColumns } from '../columnMove/columnMoveUtils';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { ColDef, ColGroupDef, ColKey } from '../entities/colDef';
import type { GridOptions } from '../entities/gridOptions';
import type { ColumnEventType, ColumnStateUpdatedEvent } from '../events';
import type { PropertyChangedEvent, PropertyValueChangedEvent } from '../gridOptionsService';
import { _shouldMaintainColumnOrder } from '../gridOptionsUtils';
import { _mergedEqual } from '../utils/mergeDeep';
import { applyPrevColumnsOrder } from './colsApplyPrevOrder';
import { ColWrapperCache } from './columnGroups/colWrapperCache';
import { captureColumnStateChanges, dispatchColStateChanges } from './columnStateUtils';
import type { ColumnTreeBuild } from './columnTree/columnTreeBuilder';
import { _buildColumnTree } from './columnTree/columnTreeBuilder';
import { _convertColumnEventSourceType, _destroyColumnTreeAll, _firstFreeSuffix } from './columnUtils';
import { _startReorderingColumnWidthAnimation } from './columnWidthAnimation';

// Two parallel col representations:
//   colDefList / colDefTree  — PRIMARY cols (user-defined leaves + hierarchy virtuals).
//   colsList   / colsTree    — DISPLAY cols: [serviceCols, ...colDefList] (or pivot result).

/** What a {@link ColumnModel.stageColChanges} call must do: `'dispatch'` only dispatches the staged service changes;
 *  `'membership'` (a role add/remove/set) rebuilds, animates and raises the legacy `columnEverythingChanged`;
 *  `'reorder'` (a same-set move) rebuilds and animates, but keeps the set so skips the legacy event. */
type ColChangeKind = 'dispatch' | 'membership' | 'reorder';
/** A column or provided column group whose events a column update queues. */
export interface QueuedEventOwner {
    /** Its last entry in the queue, or a stale index into an emptied one; never negative, to read in bounds. */
    lastQueuedEventAt: number;
    raiseQueuedEvent(event: AgEvent<string>): void;
}
type QueuedColEvents = (QueuedEventOwner | AgEvent<string> | number)[];

/** A build asked for during another, run as the outermost {@link ColumnModel.endColUpdate} ends. */
interface PendingColBuild {
    source: ColumnEventType;
    newColDefs: boolean;
    resetOrder: boolean;
}

/** The builds one end pass runs; past it a callback's request keeps its definitions set, for the next build. */
const MAX_BUILDS_PER_SETTLE = 10;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class ColumnModel extends BeanStub implements NamedBean {
    beanName = 'colModel' as const;

    public pivotMode = false;
    public ready = false;
    /** Suppresses row model refreshes during batch column state dispatching. */
    public changeEventsDispatching = false;
    public showingPivotResult = false;

    /** Set when a staged change needs a display rebuild; consumed (cleared) once by {@link performRefresh}. */
    private pendingRefresh = false;
    /** A `buildFromColDefs` inside an enclosing update already raised `columnEverythingChanged`; stops that update's
     *  flush re-raising it. */
    private everythingChangedInUpdate = false;
    /** Accumulated across an update: a change that must raise the legacy `columnEverythingChanged` (anything but a lone reorder). */
    private pendingRaiseEverything = false;
    /** The source of the first change staged in an update, which its flush reports. */
    private pendingChangesSource: ColumnEventType | null = null;
    /** True while {@link buildFromColDefs} builds the tree and refreshes from it: a build asked for then is staged. */
    private buildingCols = false;
    /** Requests merged while a build runs: flags OR-ed, first source kept. */
    private pendingBuild: PendingColBuild | null = null;
    public colsList: AgColumn[] = [];
    public colsTree: (AgColumn | AgProvidedColumnGroup)[] = [];
    public colsTreeDepth = 0;
    public colDefList: AgColumn[] = [];
    /** Invalidation key for anything memoised off the colDefs. Mutating a live colDef in place doesn't register. */
    public colDefsVersion = 0;
    /** Bumped when the `accentedSort` grid option changes to an unequal value, so columns rebuild their string comparator. */
    public accentedSortVersion = 0;
    /** The comparator for the `accentedSort` grid option, shared by the columns without their own. */
    public gridStringComparator: StringComparator | undefined = undefined;
    /** The {@link accentedSortVersion} {@link gridStringComparator} was built for; `-1` until built. */
    public gridStringComparatorVersion = -1;
    /** Whether the `accentedSort` grid option changed since `stringComparatorsChanged` was last raised. */
    private gridAccentedSortChanged = false;
    /** The columns whose colDef `accentedSort` or `caseInsensitiveSort` changed since `stringComparatorsChanged` was last raised. */
    public accentedSortChangedCols: AgColumn[] = [];
    /** The columns whose colDef `sortMissingValues` changed since `stringComparatorsChanged` was last raised. */
    public sortMissingValuesChangedCols: AgColumn[] = [];
    /** >0 between {@link beginColUpdate} and {@link endColUpdate}, queueing the column events raised and deferring the
     *  role changes staged. */
    public colUpdateDepth = 0;
    /** Counts the outermost column updates: the one a sort was given in. */
    public colUpdateGen = 0;
    /** The current column update's source: the first one given to {@link beginColUpdate} or a role change staged. */
    public updateSource: ColumnEventType | null = null;
    /** Each queued column or group, its event and the index of its previous entry (`-1` for none): nothing allocated
     *  per event. */
    private readonly queuedColEvents: QueuedColEvents = [];
    /** While the queue is raised, the index past the event being raised, so a change to an owner already told queues
     *  anew. */
    private colEventsRaisingAt = 0;
    public colDefTree: (AgColumn | AgProvidedColumnGroup)[] = [];
    public colDefTreeDepth = 0;
    public hasMarryChildren = false;

    /** Single source of truth for `getCol`. Pivot result colIds are namespaced (`pivot_…`). */
    public colsById: { [id: string]: AgColumn } = Object.create(null);

    public colDefGroupsById: Map<string, AgProvidedColumnGroup> = new Map();
    /** The last build of the colDefs, set before `ready`: the next build's reuse input and its sweep's. */
    private colDefBuild: ColumnTreeBuild | null = null;

    /** Non-padding displayed groups by `groupId`. Pivot mode = pivot's groups; else = colDefGroupsById. */
    public colsGroupsById: Map<string, AgProvidedColumnGroup> = new Map();
    /** Every displayed group — padding groups carry `displayInstances` */
    public colsAllGroups: AgProvidedColumnGroup[] = [];

    /**
     * User-edited group header names keyed by `groupId` — the single source of truth shared by every
     * provided-group instance (header, columns tool panel, column chooser). Persisted in grid state.
     */
    public groupHeaderNameOverrides: Map<string, string> = new Map();

    /** Lazy fallback for ColDef-shaped keys not in `colsById`: by-ref (merged + user colDef) plus
     *  `field` when distinct from colId (first-write-wins). */
    private cachedColsByDef: Map<ColKey, AgColumn> | null = null;

    private cachedAllCols: AgColumn[] | null = null;

    /** Cache for getColsInStateOrder (pivot only). Invalidated on `colsList` mutation — ref equality
     *  can't substitute, as `moveColumns` reorders in place. */
    private cachedColsInStateOrder: AgColumn[] | null = null;

    /** Prior display order per mode, so the next refresh restores user moves; a column destroyed since stays listed:
     *  `_isSameCol` reads it to decide whether the column now at its id takes its place. */
    private lastOrder: AgColumn[] | null = null;
    private lastPivotOrder: AgColumn[] | null = null;
    /** True when `lastPivotOrder` came from a strictly-ordered (comparator/pivotSort) refresh, so it must not
     *  be treated as a user order to restore. */
    private prevPivotStrict = false;
    /** Set when colsList order changes; {@link ensureColsListIndex} re-stamps `colsListIndex` lazily. */
    private colsListIndexDirty = true;

    /** User provided column definitions */
    public colDefs: (ColDef | ColGroupDef)[] | undefined = undefined;

    private buildTokenCounter = 0;
    /** `buildTokenCounter` before the latest column definitions build: each column it made has a later token. */
    private tokenBeforeColDefsBuild = 0;

    /** Persistent padding-group cache for hierarchy virtual cols, read by each primary column-tree build
     *  so `(col, depth)`-stable wrappers survive rebuilds. Owns the padding-group bean lifecycle. */
    public hierarchyWrapperCache: ColWrapperCache;

    public postConstruct(): void {
        this.pivotMode = this.gos.get('pivotMode');
        this.hierarchyWrapperCache = new ColWrapperCache(this.beans);

        this.addManagedPropertyListeners(
            ['groupDisplayType', 'treeData', 'treeDataDisplayType', 'groupHideOpenParents', 'hidePaddedHeaderRows'],
            (event) => this.refreshAll(_convertColumnEventSourceType(event.source))
        );
        this.addManagedPropertyListeners(
            ['defaultColDef', 'defaultColGroupDef', 'columnTypes', 'suppressFieldDotNotation'],
            this.recreateColumnDefs.bind(this)
        );
        // the grid options compare by identity, so a framework re-creating them with an equal value keeps the comparators
        this.addManagedPropertyListener('accentedSort', ({ currentValue, previousValue }) => {
            if (!_mergedEqual(currentValue, previousValue)) {
                ++this.accentedSortVersion;
                this.gridAccentedSortChanged = true;
                this.raiseStringComparatorsChanged();
            }
        });
        this.addManagedPropertyListener('pivotMode', (event) =>
            this.setPivotMode(this.gos.get('pivotMode'), _convertColumnEventSourceType(event.source))
        );
    }

    public override destroy(): void {
        _destroyColumnTreeAll(this.colDefBuild);
        this.hierarchyWrapperCache.destroy();
        super.destroy();
    }

    public nextBuildToken(): number {
        return ++this.buildTokenCounter;
    }

    /** Whether `col` was created since the latest column definitions build began. */
    public isColNew(col: AgColumn): boolean {
        return col.createdBuildToken > this.tokenBeforeColDefsBuild;
    }

    public isPivotActive(): boolean {
        return this.pivotMode && !!this.beans.pivotColsSvc?.columns?.length;
    }

    public getCols(): AgColumn[] {
        return this.colsList;
    }

    /** Every column known to the grid (user, hierarchy, service, pivot result) in display (`colsList`)
     *  order, with parked pivot primaries appended. Lazily computed on first read after invalidation. */
    public getAllCols(): AgColumn[] {
        let allCols = this.cachedAllCols;
        if (!allCols) {
            // While pivoting, pivot result cols are the full set (primaries are parked); `??` keeps an empty result.
            const pivotAllCols = this.showingPivotResult ? this.beans.pivotResultCols?.buildAllCols() : undefined;
            allCols = pivotAllCols ?? this.colsList;
            this.cachedAllCols = allCols;
        }
        return allCols;
    }

    /** Resolve a provided group by id, falling back to parked primaries while pivoting (mirrors `getCol`). */
    public getColGroup(groupId: string): AgProvidedColumnGroup | undefined {
        return (
            this.colsGroupsById.get(groupId) ??
            (this.showingPivotResult ? this.colDefGroupsById.get(groupId) : undefined)
        );
    }

    /** Columns in column-state order: hidden pivot primaries first, then `colsList`. Must not be mutated. */
    public getColsInStateOrder(): AgColumn[] {
        // Only pivot has hidden primaries (built enterprise-side); cached on colsList.
        if (!this.showingPivotResult) {
            return this.colsList;
        }
        let ordered = this.cachedColsInStateOrder;
        if (ordered) {
            return ordered;
        }
        ordered = this.beans.pivotResultCols?.buildColsInStateOrder() ?? this.colsList;
        this.cachedColsInStateOrder = ordered;
        return ordered;
    }

    /** `newColDefs` re-derives the columns; `resetOrder` restores the definitions' order. */
    private buildFromColDefs(source: ColumnEventType, newColDefs: boolean, resetOrder: boolean): void {
        if (this.buildingCols) {
            // asked by a callback the build runs (a `dataTypeMatcher`): runs after it, reading `colDefs` then
            const pending = this.pendingBuild;
            if (pending === null) {
                this.pendingBuild = { source, newColDefs, resetOrder };
            } else {
                pending.newColDefs ||= newColDefs;
                pending.resetOrder ||= resetOrder;
            }
            return;
        }
        const beans = this.beans;
        const { valueCache, colAutosize, rowGroupColsSvc, pivotColsSvc, valueColsSvc, visibleCols, eventSvc } = beans;

        // only dispatch before/after events when updating an existing column model, not on first set.
        const colDefs = this.colDefs;
        const stateChanges = this.ready ? captureColumnStateChanges(beans) : undefined;
        valueCache?.expire(); // new ids may collide with old ids, so cached values would be wrong for new cols

        this.beginColUpdate(source);
        const finishWidthAnimation = stateChanges ? _startReorderingColumnWidthAnimation(beans) : null;
        try {
            this.buildingCols = true;
            this.tokenBeforeColDefsBuild = this.buildTokenCounter;
            const builder = _buildColumnTree(
                beans,
                /* defs */ colDefs!, // set by setColumnDefs before any build: the other callers wait for `ready`
                /* primaryColumns */ true,
                /* previous */ this.colDefBuild,
                /* source */ source,
                /* newColDefs */ newColDefs
            );

            const failure = builder.failure;
            if (failure !== null) {
                // a callback threw: `builder` is the last build again, so what was set since it is kept
                newColDefs = false;
                resetOrder = false;
            }

            const cols = builder.columns;
            this.colDefTree = builder.columnTree;
            this.colDefTreeDepth = builder.treeDepth;
            this.colDefList = cols;
            ++this.colDefsVersion;
            this.colDefGroupsById = builder.groupsById;
            this.colDefBuild = builder;

            // Seed colsById from the finalized primary cols (user leaves + hierarchy virtuals + calc cols).
            const colsById: { [id: string]: AgColumn } = Object.create(null);
            for (let i = 0, len = cols.length; i < len; ++i) {
                colsById[cols[i].colId] = cols[i];
            }
            this.colsById = colsById;

            this.invalidateColsDerivedState();

            // Single shared scan: each service classifies independently, bucketing lazily until commit. Only new
            // definitions decide an existing col's roles: without them only new cols extract, the rest keep theirs.
            for (let i = 0, len = cols.length; i < len; ++i) {
                const col = cols[i];
                const colIsNew = this.isColNew(col);
                if (colIsNew || newColDefs) {
                    rowGroupColsSvc?.extractCol(col, colIsNew, source);
                    pivotColsSvc?.extractCol(col, colIsNew, source);
                    valueColsSvc?.extractCol(col, colIsNew, source);
                }
            }
            rowGroupColsSvc?.commitExtract(source, false, !newColDefs);
            pivotColsSvc?.commitExtract(source, false, !newColDefs);
            valueColsSvc?.commitExtract(source, false, !newColDefs);

            this.ready = true;
            this.changeEventsDispatching = true;
            try {
                // the group columns built share their sorts with their row grouped columns as the options now say
                beans.sortSvc.updateCoupled(source);
                this.refreshCols(resetOrder, source);
                visibleCols.refresh(source, false);
            } finally {
                this.changeEventsDispatching = false;
            }
            // the model is whole again: a listener notified below may rebuild at once
            this.buildingCols = false;

            // unused by AG Grid but kept for backwards compatibility
            eventSvc.dispatchEvent({ type: 'columnEverythingChanged', source });
            if (this.colUpdateDepth > 1) {
                this.everythingChangedInUpdate = true; // the enclosing update's flush must not re-raise it
            }

            if (stateChanges) {
                this.changeEventsDispatching = true;
                try {
                    dispatchColStateChanges(beans, source, stateChanges);
                } finally {
                    this.changeEventsDispatching = false;
                }
            }

            eventSvc.dispatchEvent({ type: 'newColumnsLoaded', source });

            if (source === 'gridInitializing') {
                colAutosize?.applyAutosizeStrategy();
            }
            if (failure !== null) {
                throw failure.error;
            }
        } finally {
            this.buildingCols = false; // after a throw too
            finishWidthAnimation?.();
            this.endColUpdate();
        }
    }

    /** Queues the column events and defers the role changes until the matching {@link endColUpdate}; nested, the
     *  outermost end runs them, re-stamping `*ActiveIndex` (stale until then). `source`: what its events report. */
    public beginColUpdate(source?: ColumnEventType): void {
        if (this.colUpdateDepth++ === 0) {
            ++this.colUpdateGen;
            this.beans.sortSvc.beginColUpdate();
        }
        if (source !== undefined) {
            this.updateSource ??= source;
        }
    }

    /** Call from a `finally`, so a throw cannot leave the events queued for good. Each outermost end pass re-derives
     *  redefined filters' params, runs staged role changes and their grid events, then raises queued column events,
     *  until no listener stages more; then the layout events. A throw skips no step; the first is rethrown after. */
    public endColUpdate(): void {
        const depth = this.colUpdateDepth;
        if (depth > 1) {
            this.colUpdateDepth = depth - 1;
            return;
        }
        // held at 1 while it ends, so what a listener changes joins this update; an unmatched close still runs it
        this.colUpdateDepth = 1;
        let threw = false;
        let error: unknown;
        const colFilter = this.beans.colFilter;
        do {
            try {
                colFilter?.refreshRedefinedFilters();
                this.runColChanges();
                this.flushColEvents();
            } catch (e) {
                error = threw ? error : e;
                threw = true;
            }
        } while (this.queuedColEvents.length !== 0 || this.hasColChangesStaged() || !!colFilter?.hasRedefinedFilters());
        this.colUpdateDepth = 0;
        this.beans.calculatedColsSvc?.endColUpdate();
        this.everythingChangedInUpdate = false;
        const source = this.updateSource ?? 'api';
        this.updateSource = null;
        try {
            this.beans.sortSvc.endColUpdate(source);
            this.beans.visibleCols.raiseDeferredLayoutEvents();
            this.raiseStringComparatorsChanged();
        } catch (e) {
            error = threw ? error : e;
            threw = true;
        }
        if (threw) {
            throw error;
        }
    }

    /** Once raised, an owner's second event of a type (and state key) would report what its first does, so it replaces
     *  it: the owner is told once, in the first one's place, with the latest payload. */
    public queueColEvent(owner: QueuedEventOwner, event: AgEvent<string>): void {
        const queue = this.queuedColEvents;
        let prev = owner.lastQueuedEventAt;
        // a stale index from an emptied queue never lands on this owner: queuing it here would have moved the index
        if (prev < queue.length && queue[prev] === owner) {
            const type = event.type;
            for (let i = prev, told = this.colEventsRaisingAt; i >= told; i = queue[i + 2] as number) {
                const queued = queue[i + 1] as AgEvent<string>;
                if (
                    queued.type === type &&
                    (type !== 'columnStateUpdated' ||
                        (queued as ColumnStateUpdatedEvent).key === (event as ColumnStateUpdatedEvent).key)
                ) {
                    queue[i + 1] = event;
                    return;
                }
            }
        } else {
            prev = -1;
        }
        owner.lastQueuedEventAt = queue.length;
        queue.push(owner, event, prev);
    }

    /** Raises the queued events in order. A listener's update joins it, so an owner it changes again before being told
     *  is told once; a listener throwing stops none of the others, and its error follows them. */
    private flushColEvents(): void {
        const queue = this.queuedColEvents;
        if (queue.length === 0) {
            return;
        }
        let threw = false;
        let error: unknown;
        // `length` re-read: a listener's update appends to the queue being raised
        for (let i = 0; i < queue.length;) {
            try {
                // a role change a listener made, even one that then threw, runs before the next owner is told
                if (this.hasColChangesStaged()) {
                    this.runColChanges();
                } else {
                    const at = i;
                    i += 3;
                    this.colEventsRaisingAt = i;
                    (queue[at] as QueuedEventOwner).raiseQueuedEvent(queue[at + 1] as AgEvent<string>);
                }
            } catch (e) {
                error = threw ? error : e;
                threw = true;
            }
        }
        this.colEventsRaisingAt = 0;
        queue.length = 0;
        if (threw) {
            throw error;
        }
    }

    /** Call inside a column update: records the refresh and dispatch a role change needs, which the outermost
     *  {@link endColUpdate} runs once for the whole update. {@link ColChangeKind} selects the work: rebuild, legacy
     *  `columnEverythingChanged`, and/or a move animation. */
    public stageColChanges(source: ColumnEventType, kind: ColChangeKind): void {
        if (kind !== 'dispatch') {
            this.pendingRefresh = true;
            // a lone reorder keeps the set, so it alone skips the legacy event
            if (kind !== 'reorder') {
                this.pendingRaiseEverything = true;
            }
        }
        this.pendingChangesSource ??= source;
        this.updateSource ??= source;
    }

    private hasColChangesStaged(): boolean {
        const { rowGroupColsSvc, pivotColsSvc, valueColsSvc } = this.beans;
        return (
            this.pendingBuild !== null ||
            this.pendingRefresh ||
            !!rowGroupColsSvc?.pendingChanged ||
            !!pivotColsSvc?.pendingChanged ||
            !!valueColsSvc?.pendingChanged
        );
    }

    /** Refresh once (if needed) + dispatch each touched service; run by the outermost {@link endColUpdate}. */
    private runColChanges(): void {
        let pending = this.pendingBuild;
        // a request a callback makes in a build is built next, up to a cap: one asking in every build would never end
        for (let builds = 0; pending !== null && builds < MAX_BUILDS_PER_SETTLE; ++builds) {
            this.pendingBuild = null;
            try {
                this.buildFromColDefs(pending.source, pending.newColDefs, pending.resetOrder);
            } finally {
                pending = this.pendingBuild;
                this.pendingBuild = null; // its build dropped past the cap and after a throw; its definitions stay set
            }
        }
        // cleared even when nothing is staged, so a listener's follow-up update does not inherit it
        const everythingRaised = this.everythingChangedInUpdate;
        this.everythingChangedInUpdate = false;
        if (!this.hasColChangesStaged()) {
            this.pendingChangesSource = null;
            return;
        }
        const { rowGroupColsSvc, pivotColsSvc, valueColsSvc } = this.beans;
        const source = this.pendingChangesSource ?? 'api';
        const pendingRefresh = this.pendingRefresh;
        // an enclosed `buildFromColDefs` may already have raised it
        const raiseEverything = this.pendingRaiseEverything && !everythingRaised;
        this.pendingChangesSource = null;
        this.pendingRaiseEverything = false;
        // A rebuild slides its reflow (snapshot the pre-rebuild layout so cols animate from their old spots); when
        // nothing actually moves the animation is inert.
        const colAnimation = pendingRefresh ? this.beans.colAnimation : undefined;
        colAnimation?.start();
        try {
            // Re-stamp active-col indexes once, before refresh/dispatch (and their listeners) read them.
            rowGroupColsSvc?.flushReindex();
            pivotColsSvc?.flushReindex();
            valueColsSvc?.flushReindex();
            if (pendingRefresh) {
                this.performRefresh(source); // clears pendingRefresh
                if (raiseEverything) {
                    this.eventSvc.dispatchEvent({ type: 'columnEverythingChanged', source });
                }
            }
            rowGroupColsSvc?.dispatchColChange(source);
            pivotColsSvc?.dispatchColChange(source);
            valueColsSvc?.dispatchColChange(source);
        } finally {
            colAnimation?.finish();
        }
    }

    /** Once per change, so client-side sorting can re-sort: the sort model, and so `sortChanged`, stays the same. */
    private raiseStringComparatorsChanged(): void {
        const {
            gridAccentedSortChanged: gridOption,
            accentedSortChangedCols: columns,
            sortMissingValuesChangedCols: missingValuesColumns,
        } = this;
        if (gridOption || columns.length || missingValuesColumns.length) {
            this.gridAccentedSortChanged = false;
            this.accentedSortChangedCols = [];
            this.sortMissingValuesChangedCols = [];
            this.eventSvc.dispatchEvent({
                type: 'stringComparatorsChanged',
                gridOption,
                columns,
                missingValuesColumns,
            });
        }
    }

    /** `resetOrder`: the columns take their definitions' order, unless `maintainColumnOrder`. */
    public refreshCols(resetOrder: boolean, source: ColumnEventType): void {
        if (!this.ready) {
            return;
        }
        const beans = this.beans;
        const gos = this.gos;
        const formula = beans.formula;
        // Pivot-sort reorders existing columns, so reuse the column-move animation to slide them.
        const animatePivotSort = this.isPivotSortReorder();
        if (animatePivotSort) {
            beans.colAnimation?.start();
        }
        try {
            const colDefList = this.colDefList;
            const prevColTree = this.colsTree;
            const prevWasPivot = this.showingPivotResult;
            const resultColsSvc = this.pivotMode ? beans.pivotResultCols : null;
            // `pivotCols` is null while the pivot result columns are cleared, their build kept for reuse.
            const pivotBuild = resultColsSvc?.pivotCols != null ? resultColsSvc.pivotBuild : null;
            const showingPivotResult = pivotBuild !== null;
            this.showingPivotResult = showingPivotResult;
            // `colDefList` rather than its build's columns: `replaceColDefList` may have reordered it.
            const sourceList = pivotBuild ? pivotBuild.columns : colDefList;
            const sourceBuild = pivotBuild ?? this.colDefBuild!; // set before `ready`
            const sourceTree = sourceBuild.columnTree;
            const sourceTreeDepth = sourceBuild.treeDepth;
            this.colsTreeDepth = sourceTreeDepth;
            this.hasMarryChildren = sourceBuild.marryChildren;
            this.colsGroupsById = sourceBuild.groupsById;
            this.colsAllGroups = sourceBuild.allGroups;
            // Service refresh runs in dependency order; formulas operate on the primary cols (colDefList).
            formula?.setFormulasActive(colDefList);
            const autoCols = beans.autoColSvc?.refreshCols(source);
            const selectionCol = beans.selectionColSvc?.refreshCols();
            const rowNumberCol = beans.rowNumbersSvc?.refreshCols();
            // Snapshot prior colsList into the mode's lastOrder so the next refresh restores user moves.
            const oldColsList = this.colsList;
            this.snapshotOrder(oldColsList, prevWasPivot);
            this.prevPivotStrict = showingPivotResult && (beans.pivotColsSvc?.isStrictColumnOrder() ?? false);
            // Emit in display order: rowNumbers → selection → autoGroup → user/pivot body cols.
            const autoColsLen = autoCols?.length ?? 0;
            const sourceListLen = sourceList.length;
            const sourceTreeLen = sourceTree.length;
            const serviceColsLen = (rowNumberCol ? 1 : 0) + (selectionCol ? 1 : 0) + autoColsLen;
            // Pre-allocated at final size — the assemble loops below fill by index, not push.
            const colsList = new Array<AgColumn>(serviceColsLen + sourceListLen);
            const colsTree = new Array<AgColumn | AgProvidedColumnGroup>(serviceColsLen + sourceTreeLen);
            const colsById: { [id: string]: AgColumn } = Object.create(null);
            let colsIdx = 0;
            if (rowNumberCol) {
                colsList[colsIdx++] = rowNumberCol;
            }
            if (selectionCol) {
                colsList[colsIdx++] = selectionCol;
            }
            for (let i = 0; i < autoColsLen; ++i) {
                colsList[colsIdx++] = autoCols![i];
            }
            this.seatServiceCols(colsList, colsTree, colsById, serviceColsLen, sourceTreeDepth);

            if (showingPivotResult) {
                this.parkPrimaryCols(colDefList, colsById, prevWasPivot);
            }
            for (let i = 0; i < sourceListLen; ++i) {
                const col = sourceList[i];
                colsList[colsIdx++] = col;
                colsById[col.colId] = col;
                col.inColsList = true;
            }
            for (let i = 0; i < sourceTreeLen; ++i) {
                colsTree[serviceColsLen + i] = sourceTree[i];
            }
            // An active interactive pivotSort forces strict pivot column order, overriding sticky-order preservation.
            const restoreOrder = !resetOrder || _shouldMaintainColumnOrder(gos, showingPivotResult);
            const lastOrder = showingPivotResult ? this.lastPivotOrder : this.lastOrder;
            let prevOrder = restoreOrder ? lastOrder : null;
            // pivotSort reorders the groups but keeps the user's within-group order and widths: re-rank the
            // preserved order by the freshly-sorted group order rather than discarding it.
            const pivotColsSvc = beans.pivotColsSvc;
            if (prevOrder != null && showingPivotResult && !!pivotColsSvc?.hasInteractivePivotSort()) {
                prevOrder = pivotColsSvc.reRankByPivotGroupOrder(colsList, prevOrder, colsById);
            }
            const calculatedColsSvc = beans.calculatedColsSvc;
            const ordered =
                prevOrder == null
                    ? (calculatedColsSvc?.seatCalculatedCols(colsList, colsById, null) ?? colsList)
                    : applyPrevColumnsOrder(colsList, colsById, prevOrder, calculatedColsSvc);
            const finalColsList = placeLockedColumns(ordered, gos);
            const colsListChanged = !_areEqual(finalColsList, oldColsList);
            if (colsListChanged) {
                this.colsListIndexDirty = true;
            }
            this.colsList = colsListChanged ? finalColsList : oldColsList;
            this.colsTree = _areEqual(colsTree, prevColTree) ? prevColTree : colsTree;
            this.colsById = colsById;
            this.invalidateColsDerivedState();
            this.refreshColsDerivedState();
            formula?.onColsRefreshed();
            if (colsListChanged) {
                beans.rowSpanSvc?.refreshCols();
                // Last: the purge dispatches synchronously, so a listener must not see a half-rebuilt model.
                beans.editSvc?.releaseColumnsLeaving(finalColsList);
            }
            if (this.colsTree !== prevColTree || colsListChanged) {
                this.eventSvc.dispatchEvent({ type: 'gridColumnsChanged' });
            }
        } finally {
            if (animatePivotSort) {
                beans.colAnimation?.finish();
            }
        }
    }

    /** Keeps the order the user gave `oldColsList` for the next refresh in its mode. */
    private snapshotOrder(oldColsList: AgColumn[], wasPivot: boolean): void {
        if (!hasSourceCol(oldColsList)) {
            return;
        }
        if (!wasPivot) {
            this.lastOrder = snapshotCols(oldColsList, this.lastOrder);
        } else if (!this.prevPivotStrict) {
            // A strict pivot order (comparator/pivotSort) isn't a user arrangement to preserve - skip it so
            // clearing pivotSort restores the prior non-strict order rather than the transient asc/desc one.
            this.lastPivotOrder = snapshotCols(oldColsList, this.lastPivotOrder);
        }
    }

    /** Lists the service columns, `colsList`'s first `count`, by id and puts each in `colsTree`, padded to `depth`. */
    private seatServiceCols(
        colsList: AgColumn[],
        colsTree: (AgColumn | AgProvidedColumnGroup)[],
        colsById: { [id: string]: AgColumn },
        count: number,
        depth: number
    ): void {
        // At depth 0 the wrapper IS the col, so skip the wrap loop; still drop cached wrappers from
        // a prior depth>0 build so service cols don't point at a stale wrapper.
        const serviceWrapperCache = this.beans.colGroupSvc.wrapperCache;
        if (depth > 0) {
            const buildToken = this.nextBuildToken();
            for (let i = 0; i < count; ++i) {
                const col = colsList[i];
                colsById[col.colId] = col;
                col.inColsList = true;
                colsTree[i] = serviceWrapperCache.wrap(col, depth, buildToken);
            }
            serviceWrapperCache.evict(buildToken);
            return;
        }
        serviceWrapperCache.destroy();
        for (let i = 0; i < count; ++i) {
            const col = colsList[i];
            colsById[col.colId] = col;
            col.inColsList = true;
            col.originalParent = null;
            colsTree[i] = col;
        }
    }

    /** In pivot mode the primary columns (`colDefList`) are found by id but parked out of `colsList`. */
    private parkPrimaryCols(colDefList: AgColumn[], colsById: { [id: string]: AgColumn }, prevWasPivot: boolean): void {
        // Entering pivot: freeze the current display order so `getColumnDefs` keeps reporting it.
        if (!prevWasPivot) {
            this.ensureColsListIndex();
        }
        // A col added while pivoting has no frozen index (-1); seat it after its left colDef neighbour so
        // `getColumnDefs` reports it in colDef order (stable sort breaks the tie) without disturbing others.
        let lastIndex = -1;
        for (let i = 0, len = colDefList.length; i < len; ++i) {
            const col = colDefList[i];
            colsById[col.colId] = col;
            col.inColsList = false;
            if (col.colsListIndex < 0) {
                col.colsListIndex = lastIndex;
            } else {
                lastIndex = col.colsListIndex;
            }
        }
    }

    /** True when this refresh reorders pivot columns due to an interactive pivot sort - either a sort is active,
     *  or the prior refresh was a strict pivot-sort order being cleared (desc→null) back to the default order. */
    private isPivotSortReorder(): boolean {
        return !!this.beans.pivotColsSvc?.hasInteractivePivotSort() || this.prevPivotStrict;
    }

    /** Refresh state derived from `colsList` (group + quick-filter cols) and
     *  reset displayed-col + viewport caches, ahead of `visibleCols.refresh`. Shared by full refreshCols
     *  and by a visibility-only change (which leaves `colsList` unchanged, so skips the rebuild). */
    public refreshColsDerivedState(): void {
        const beans = this.beans;
        beans.showRowGroupCols?.refresh();
        beans.quickFilter?.refreshCols();
        beans.visibleCols.clear();
        beans.colViewport.clear();
    }

    /** Full refresh (rebuild cols + recompute visible); immediate, or deferred to the outermost {@link endColUpdate}. */
    public refreshAll(source: ColumnEventType): void {
        if (!this.ready) {
            return;
        }
        if (this.colUpdateDepth > 0) {
            this.pendingRefresh = true;
            this.pendingChangesSource ??= source;
            return;
        }
        this.performRefresh(source);
    }

    private performRefresh(source: ColumnEventType): void {
        this.pendingRefresh = false; // consumed: this refresh satisfies the pending request
        if (!this.ready) {
            return;
        }
        // one update, so the auto columns it redefines are told once laid out
        this.beginColUpdate(source);
        try {
            this.refreshCols(false, source);
            this.beans.visibleCols.refresh(source, false);
        } finally {
            this.endColUpdate();
        }
    }

    /** Reorder `colDefList` only — `newList` MUST be a permutation of the existing col instances
     *  (caller owns the invariant). A full refresh should follow to propagate to display cols.
     *  `colsById` unchanged; `getAllCols` is order-agnostic. */
    public replaceColDefList(newList: AgColumn[]): void {
        if (this.ready) {
            this.colDefList = newList;
        }
    }

    private setPivotMode(pivotMode: boolean, source: ColumnEventType): void {
        if (pivotMode === this.pivotMode) {
            return;
        }
        this.pivotMode = pivotMode;
        if (this.ready) {
            // Refresh in case the auto-group col must be added/removed: with `groupDisplayType: 'custom'`
            // it's only used in pivot mode (where it's mandatory).
            this.beginColUpdate(source);
            try {
                this.refreshCols(false, source);
                this.beans.visibleCols.refresh(source, false);
                this.eventSvc.dispatchEvent({ type: 'columnPivotModeChanged' });
            } finally {
                this.endColUpdate();
            }
        }
    }

    public recreateColumnDefs(e: PropertyChangedEvent | PropertyValueChangedEvent<keyof GridOptions>): void {
        if (this.ready) {
            const source = _convertColumnEventSourceType(e.source);
            this.beginColUpdate(source);
            try {
                // Auto cols aren't in `colDefs`, so refresh their derived defs before the rebuild re-reads user colDefs.
                this.beans.autoColSvc?.updateColumns(e);
                // a strict pivot order is reset by a configuration change; any other order the user made is kept
                const resetOrder = this.showingPivotResult && !!this.gos.get('enableStrictPivotColumnOrder');
                this.buildFromColDefs(source, true, resetOrder);
            } finally {
                this.endColUpdate();
            }
        }
    }

    public setColumnDefs(columnDefs: (ColDef | ColGroupDef)[], source: ColumnEventType) {
        const beans = this.beans;
        // Declaring the column set afresh reclaims the columns from the user: the layer goes with it, and
        // is cleared here rather than by an owning service so it also clears with no owner registered.
        beans.userColumnSvc?.clear();
        beans.calculatedColsSvc?.resetDynamicColumnDefs();
        this.colDefs = columnDefs;
        this.buildFromColDefs(source, true, true);
    }

    /** The id a grid column created now takes: `colId`, or its first free `_1`, `_2`… suffix when a defined or pivot
     *  result column, or one of `claimed`, holds it (warning 273). The column created first keeps its id. */
    public getServiceColId(colId: string, claimed: ReadonlySet<string> | null): string {
        const isTaken = (id: string): boolean => this.isDefinedColId(id) || claimed?.has(id) === true;
        if (!isTaken(colId)) {
            return colId;
        }
        const id = `${colId}_${_firstFreeSuffix(colId, 1, isTaken)}`;
        this.beans.log.warn(273, { providedId: colId, usedId: id });
        return id;
    }

    /** Whether a column of the definitions or a pivot result column holds `colId`: a grid column at it gives way. */
    public isDefinedColId(colId: string): boolean {
        const colDefBuild = this.colDefBuild;
        if (colDefBuild !== null && buildHasColId(colDefBuild, colId)) {
            return true;
        }
        const pivotResultCols = this.beans.pivotResultCols;
        const pivotBuild = pivotResultCols?.pivotCols != null ? pivotResultCols.pivotBuild : null;
        return pivotBuild != null && buildHasColId(pivotBuild, colId);
    }

    /** Full structural rebuild from current `colDefs` + all contributors (hierarchy, calc cols, …). */
    public rebuildCols(source: ColumnEventType): void {
        if (this.ready) {
            this.buildFromColDefs(source, false, false);
        }
    }

    /** True while a build asked for during another waits to run. */
    public hasStagedBuild(): boolean {
        return this.pendingBuild !== null;
    }

    /** Mark `AgColumn.colsListIndex` stale — called when `colsList`'s order changes outside a refresh
     *  (`moveColumns`, `applyColumnState` with `applyOrder`); next `ensureColsListIndex` re-stamps. */
    public markColsListIndexDirty(): void {
        this.colsListIndexDirty = true;
        // Both order-derived views snapshot `colsList` order while pivoting (parked-primary concat) — drop both.
        this.cachedColsInStateOrder = null;
        this.cachedAllCols = null;
    }

    /** Drop all col-set/order-derived state after a structural (`colsList`) rebuild — this model's caches plus
     *  the sort service's column-derived cache. (An order-only move uses {@link markColsListIndexDirty} instead.) */
    private invalidateColsDerivedState(): void {
        this.cachedColsByDef = null;
        this.cachedAllCols = null;
        this.cachedColsInStateOrder = null;
        this.beans.sortSvc.invalidate();
    }

    /** Lazily stamp each col's index in `colsList` onto `AgColumn.colsListIndex`, once per order change.
     *  Readers (e.g. `getColumnDefs`) call this before reading `col.colsListIndex`, so a burst of moves
     *  costs one O(N) pass on the next read, not one per move. */
    public ensureColsListIndex(): void {
        if (this.colsListIndexDirty) {
            const colsList = this.colsList;
            for (let i = 0, len = colsList.length; i < len; ++i) {
                colsList[i].colsListIndex = i;
            }
            this.colsListIndexDirty = false;
        }
    }

    /** Resolve any key (colId string, AgColumn, or ColDef) to its current AgColumn. Fast path inline:
     *  string colId, or object whose `colId` hits `colsById` (O(1)); misses delegate to `getColFallback`. */
    public getCol(key: ColKey | null | undefined): AgColumn | undefined {
        if (typeof key === 'string') {
            return this.colsById[key] ?? this.getColFallback(key);
        }
        // `?.colId` collapses the null/undefined + non-object checks into one access: both yield
        // `undefined`, falling through to the slow path.
        const id = (key as { colId?: unknown } | null | undefined)?.colId;
        if (typeof id === 'string') {
            const col = this.colsById[id];
            if (col !== undefined) {
                return col;
            }
        }
        return key == null ? undefined : this.getColFallback(key);
    }

    /** Slow-path fallback for `getCol`: ColDef/ColGroupDef ref lookup + `field`-string fallback, building
     *  the lazy `colsByDef` map on first use. Stale AgColumn refs return `undefined` (unregistered, no `field`). */
    private getColFallback(key: ColKey): AgColumn | undefined {
        const map = this.cachedColsByDef ?? this.loadColsByDef();
        const byRef = map.get(key);
        if (byRef !== undefined) {
            return byRef;
        }
        if (typeof key !== 'object') {
            return undefined;
        }
        const field = (key as { field?: string }).field;
        return typeof field === 'string' ? map.get(field) : undefined;
    }

    /** Find a column excluding pivot result cols. `pivotKeys` (grid-set) is an O(1) discriminator
     *  standing in for a `pivotCols`-membership test, so `getColumnDefs()` doesn't round-trip them. */
    public getNonPivotCol(key: ColKey): AgColumn | undefined {
        const col = this.getCol(key);
        return col !== undefined && col.colDef.pivotKeys == null ? col : undefined;
    }

    /** Like `getNonPivotCol` for hot paths where the key is a known colId string — skips the type-check + field-fallback. */
    public getNonPivotColById(key: string): AgColumn | undefined {
        const col = this.colsById[key];
        return col !== undefined && col.colDef.pivotKeys == null ? col : undefined;
    }

    private loadColsByDef(): Map<ColKey, AgColumn> {
        const map = new Map<ColKey, AgColumn>();
        addColsToDefMap(map, this.colsList);
        // In pivot mode colDefList cols are in colsById but not colsList — include them too
        if (this.showingPivotResult) {
            addColsToDefMap(map, this.colDefList);
        }
        this.cachedColsByDef = map;
        return map;
    }
}

/** Whether `list` holds a column besides the service ones: only such a list is an order to restore. */
const hasSourceCol = (list: AgColumn[]): boolean => {
    for (let i = 0, len = list.length; i < len; ++i) {
        const colKind = list[i].colKind;
        if (colKind !== 'auto-group' && colKind !== 'selection' && colKind !== 'row-number') {
            return true;
        }
    }
    return false;
};

const snapshotCols = (list: AgColumn[], out?: AgColumn[] | null): AgColumn[] => {
    const len = list.length;
    out ??= [];
    out.length = len;
    for (let i = 0; i < len; ++i) {
        out[i] = list[i];
    }
    return out;
};

const buildHasColId = (build: ColumnTreeBuild, colId: string): boolean => (build.colIds ?? build.colsById).has(colId);

/** Indexes each col by its colDef, its user-provided colDef and (as a fallback) its field. */
const addColsToDefMap = (map: Map<ColKey, AgColumn>, list: AgColumn[]): void => {
    for (let i = 0, len = list.length; i < len; ++i) {
        const col = list[i];
        const colDef = col.colDef;
        map.set(colDef, col);
        const provided = col.userProvidedColDef;
        if (provided != null) {
            map.set(provided, col);
        }
        const field = colDef.field;
        if (field && field !== col.colId && !map.has(field)) {
            map.set(field, col);
        }
    }
};
