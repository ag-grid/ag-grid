import type { StringComparator } from 'ag-stack';
import { _areEqual } from 'ag-stack';

import { placeLockedColumns } from '../columnMove/columnMoveUtils';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { ColDef, ColGroupDef, ColKey } from '../entities/colDef';
import type { ColumnEvent, ColumnEventType } from '../events';
import type { GridChanges } from '../gridChanges';
import type { PropertyChangedSource } from '../gridOptionsService';
import { _isClientSideRowModel, _shouldMaintainColumnOrder } from '../gridOptionsUtils';
import type { ColumnChangedEventType } from '../interfaces/iColsService';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { AccentedSortOptions } from '../interfaces/iSort';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import { _mergedEqual } from '../utils/mergeDeep';
import { applyPrevColumnsOrder } from './colsApplyPrevOrder';
import { _dispatchGroupHeaderNameChangedEvent } from './columnEventUtils';
import { ColWrapperCache } from './columnGroups/colWrapperCache';
import { applyColDefStateToCols, captureColumnStateChanges, dispatchColStateChanges } from './columnStateUtils';
import type { ColumnTreeBuild } from './columnTree/columnTreeBuilder';
import { _buildColumnTree } from './columnTree/columnTreeBuilder';
import { _convertColumnEventSourceType, _destroyColumnTreeAll, _firstFreeSuffix } from './columnUtils';

// Two parallel col representations:
//   colDefList / colDefTree  — PRIMARY cols (user-defined leaves + hierarchy virtuals).
//   colsList   / colsTree    — DISPLAY cols: [serviceCols, ...colDefList] (or pivot result).

/** A build asked for during another, run by the {@link SyncService.endUpdate} that settles the update. */
interface PendingColBuild {
    source: ColumnEventType;
    newColDefs: boolean;
    defaultsChanged: boolean;
    resetOrder: boolean;
}

/** The builds one settle pass runs; past it a callback's request keeps its definitions set, for the next build. */
const MAX_BUILDS_PER_SETTLE = 10;

/** The reactions of {@link ColumnModel.applyOptions}; each service it applies declares its own beside it. */
const COLUMN_OPTION_REACTIONS = {
    // redefines every column from its definition
    rebuild: ['dataTypeDefinitions', 'defaultColDef', 'defaultColGroupDef', 'columnTypes', 'suppressFieldDotNotation'],
    // reassembles the columns shown
    refresh: ['treeData', 'groupDisplayType', 'treeDataDisplayType', 'groupHideOpenParents', 'hidePaddedHeaderRows'],
    columnDefs: ['columnDefs'],
    pivotMode: ['pivotMode'],
    accentedSort: ['accentedSort'],
    autoGroupColumnDef: ['autoGroupColumnDef'],
} satisfies GridOptionReactions;

export type ColumnOptionReactions = typeof COLUMN_OPTION_REACTIONS;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class ColumnModel extends BeanStub implements NamedBean {
    beanName = 'colModel' as const;

    public pivotMode = false;
    public showingPivotResult = false;
    public optionReactions: ReactionSlot<ColumnOptionReactions>;

    /** Set when a staged change needs a display rebuild; cleared by `refreshAll` and by a definitions build. */
    private pendingRefresh = false;
    /** Set by a refresh changing the grid's columns: raised after the call's column events, before `modelUpdated`. */
    private gridColumnsChangedOwed = false;
    /** The source of the first change staged in an update, which its flush reports. */
    private pendingChangesSource: ColumnEventType | null = null;
    /** True while {@link buildFromColDefs} builds the tree and refreshes from it: a build asked for then is staged. */
    public buildingCols = false;
    /** Requests merged while a build runs: flags OR-ed, first source kept. */
    private pendingBuild: PendingColBuild | null = null;
    public colsList: AgColumn[] = [];
    public colsTree: (AgColumn | AgProvidedColumnGroup)[] = [];
    public colsTreeDepth = 0;
    public colDefList: AgColumn[] = [];
    /** Invalidation key for anything memoised off the colDefs. Mutating a live colDef in place doesn't register. */
    public colDefsVersion = 0;
    /** Bumped when `colsList` is reordered outside a refresh (a move, a state order). */
    public colsMovedVersion = 0;
    /** Bumped when the `accentedSort` grid option changes to an unequal value, so columns rebuild their string comparator. */
    public accentedSortVersion = 0;
    /** The `accentedSort` the version was last bumped for. */
    private appliedAccentedSort: boolean | AccentedSortOptions | undefined;
    /** The comparator for the `accentedSort` grid option, shared by the columns without their own. */
    public gridStringComparator: StringComparator | undefined = undefined;
    /** The {@link accentedSortVersion} {@link gridStringComparator} was built for; `-1` until built. */
    public gridStringComparatorVersion = -1;
    public colDefTree: (AgColumn | AgProvidedColumnGroup)[] = [];
    public colDefTreeDepth = 0;
    public hasMarryChildren = false;

    /** Single source of truth for `getCol`. Pivot result colIds are namespaced (`pivot_…`). */
    public colsById: { [id: string]: AgColumn } = Object.create(null);

    public colDefGroupsById: Map<string, AgProvidedColumnGroup> = new Map();
    public ready = false;
    /** The last build of the colDefs, set before `ready`: the next build's reuse input and its sweep's. */
    private colDefBuild: ColumnTreeBuild | null = null;

    /** The row group columns the last {@link refreshCols} made the auto columns from: a new array once they change. */
    private assembledRowGroupCols: readonly AgColumn[] | undefined = undefined;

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

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(COLUMN_OPTION_REACTIONS, ['columns']);
    }

    public postConstruct(): void {
        this.pivotMode = this.gos.get('pivotMode');
        this.hierarchyWrapperCache = new ColWrapperCache(this.beans);

        this.appliedAccentedSort = this.gos.get('accentedSort');
    }

    /** Applies an options change that fired its or its services' reactions, or `formulaRefresh`. */
    public applyOptions(eventSource: PropertyChangedSource, formulaRefresh: boolean, changes: GridChanges): void {
        const beans = this.beans;
        const {
            autoColSvc,
            selectionColSvc,
            rowNumbersSvc,
            rowNodeSorter,
            dataTypeSvc,
            calculatedColsSvc,
            duplicateColsSvc,
        } = beans;
        // all false when only its services' reactions fired
        const fired = this.optionReactions.take();
        const gos = this.gos;
        const source = _convertColumnEventSourceType(eventSource);
        const colDefs = fired.columnDefs ? gos.get('columnDefs') : undefined;
        if (fired.pivotMode) {
            // first in every call, refreshed and told at once, as the other options read the mode
            this.setPivotMode(gos.get('pivotMode'), source, !colDefs, changes);
        }
        if (fired.accentedSort) {
            // before the rows sort; an equal value a framework re-creates keeps the comparators
            const accentedSort = gos.get('accentedSort');
            if (!_mergedEqual(accentedSort, this.appliedAccentedSort)) {
                ++this.accentedSortVersion;
                changes.rowChanges.sortComparators = true;
            }
            this.appliedAccentedSort = accentedSort;
        }
        const autoGroupColumnDef = fired.autoGroupColumnDef;
        const sorterFired = rowNodeSorter.optionReactions.fired !== 0;
        if (sorterFired) {
            // before the build: the definitions it makes read whether sorting a grouped column sorts its groups
            rowNodeSorter.applyOptions();
        }
        if (dataTypeSvc?.optionReactions.fired) {
            dataTypeSvc.applyOptions();
        }
        const rebuild = fired.rebuild;
        // a build of new definitions re-derives the auto columns and applies their state itself
        const autoColDefApplied = autoGroupColumnDef && !rebuild && !colDefs;
        if (autoColDefApplied) {
            // before any step below redefines them: the rows follow what the option changed of their sort and filter
            autoColSvc?.applyAutoGroupColumnDef(source);
        }
        // taken once: its two reactions are read at their places in the pass
        const selectionFired = selectionColSvc ? selectionColSvc.optionReactions.take() : null;
        const selectionChanged = !!selectionFired?.rowSelection && !!selectionColSvc?.applyOptions();
        // before the definitions' build: its calculated column events compare with the definitions before the call
        const calculatedRebuild = !!calculatedColsSvc?.optionReactions.fired && calculatedColsSvc.applyOptions();
        const duplicateRebuild = !!duplicateColsSvc?.optionReactions.fired && duplicateColsSvc.applyOptions();
        // a build of the definitions, or the calculated or duplicate columns' own, reassembles them as a refresh would
        let refresh = !colDefs && (selectionChanged || fired.refresh || formulaRefresh);
        if (colDefs) {
            // the first build initialises the grid; a later one, new defaults too, redefines every column from both
            const ready = this.ready;
            this.setColumnDefs(colDefs, ready ? source : 'gridInitializing', ready && (rebuild || autoGroupColumnDef));
        }
        refresh = (!!rowNumbersSvc?.optionReactions.fired && rowNumbersSvc.applyColumnOptions(source)) || refresh;
        if (rebuild && !colDefs && this.ready) {
            // a strict pivot order is reset by a configuration change; any other order the user made is kept
            const resetOrder = this.showingPivotResult && !!gos.get('enableStrictPivotColumnOrder');
            this.buildFromColDefs(source, true, true, resetOrder);
        } else if ((calculatedRebuild || duplicateRebuild) && !colDefs) {
            // the options' own build, told as an options change however they were set
            this.rebuildCols('gridOptionsChanged');
        } else if (refresh) {
            this.refreshAll(source);
        }
        // after the columns are final: their state pass slides them, which must not hold the refresh above
        if (autoColDefApplied) {
            autoColSvc?.applyColDefState(source);
        }
        if (selectionFired?.selectionColumnDef) {
            selectionColSvc?.refreshColDef(source);
        }
        if (autoColSvc?.optionReactions.fired) {
            autoColSvc.updateColumnVisibility();
        }
        if (sorterFired) {
            // once the columns are final: the group columns share their sorts as `treeData` now says
            beans.sortSvc.updateCoupled(source);
        }
        if (autoGroupColumnDef) {
            beans.tooltipSourceSvc?.followAutoGroupColumnDef();
        }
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

    /** `newColDefs` re-derives each column from its definition; `resetOrder` (set definitions) restores their order. */
    private buildFromColDefs(
        source: ColumnEventType,
        newColDefs: boolean,
        defaultsChanged: boolean,
        resetOrder: boolean
    ): void {
        if (this.buildingCols) {
            // asked by a callback the build runs (a `dataTypeMatcher`): runs after it, reading `colDefs` then
            const pending = this.pendingBuild;
            if (pending === null) {
                this.pendingBuild = { source, newColDefs, defaultsChanged, resetOrder };
            } else {
                pending.newColDefs ||= newColDefs;
                pending.defaultsChanged ||= defaultsChanged;
                pending.resetOrder ||= resetOrder;
            }
            return;
        }
        const beans = this.beans;
        const {
            valueCache,
            colAutosize,
            rowGroupColsSvc,
            pivotColsSvc,
            valueColsSvc,
            visibleCols,
            eventSvc,
            calculatedColsSvc,
            syncSvc,
        } = beans;

        // only dispatch before/after events when updating an existing column model, not on first set.
        const colDefs = this.colDefs;
        const stateChanges = this.ready ? captureColumnStateChanges(beans) : undefined;
        valueCache?.expire(); // new ids may collide with old ids, so cached values would be wrong for new cols

        syncSvc.beginUpdate(source);
        try {
            if (stateChanges) {
                beans.colAnimation?.startWidthAnimation();
            }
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
            const previousGroupsById = this.colDefGroupsById;
            const groupsById = builder.groupsById;
            this.colDefGroupsById = groupsById;
            this.colDefBuild = builder;
            const groupHeaderNameOverrides = this.groupHeaderNameOverrides;
            let groupNamesRemoved = false;
            if (groupHeaderNameOverrides.size) {
                // an edited name leaves with its group, as a column's does, a layout group under its groupId too
                for (const groupId of groupHeaderNameOverrides.keys()) {
                    if (!previousGroupsById.has(groupId) || groupsById.has(groupId)) {
                        continue;
                    }
                    groupHeaderNameOverrides.delete(groupId);
                    groupNamesRemoved = true;
                }
            }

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
            // the group columns built share their sorts with their row grouped columns as the options now say
            beans.sortSvc.updateCoupled(source);
            // the build reassembles the service columns and refreshes the visible ones, as a staged refresh would
            this.pendingRefresh = false;
            this.refreshCols(resetOrder, source);
            const autoCols = defaultsChanged ? beans.autoColSvc?.columns : undefined;
            if (autoCols) {
                // the refresh re-derived their colDefs; raised with the other columns' events below
                applyColDefStateToCols(beans, autoCols, source);
            }
            // at once: a first build's `newColumnsLoaded` applies the initial state over the flexed widths
            visibleCols.refresh(source, false);
            // the model is whole again: a listener notified below may rebuild at once
            this.buildingCols = false;

            visibleCols.stageEverythingChanged(source);
            // a group the build renamed or replaced sets no header change: the open editor takes its name here
            beans.colHeaderEditSvc?.refreshEditedName();
            if (groupNamesRemoved) {
                // the tool panels' layout groups sharing a removed group's groupId show their own names again
                _dispatchGroupHeaderNameChangedEvent(eventSvc, null, source);
            }

            if (stateChanges) {
                dispatchColStateChanges(beans, source, stateChanges);
            }

            syncSvc.changes.newColumnsLoaded();
            if (this.gridColumnsChangedOwed) {
                this.raiseGridColumnsChanged();
            } else if (this.showingPivotResult) {
                // the pivot result columns shown are kept: the filters of the definitions' removed columns leave here
                beans.colFilter?.onColumnsChanged();
            }
            eventSvc.dispatchEvent({ type: 'newColumnsLoaded', source });
            if (this.pendingBuild === null) {
                // a build staged behind this one replaces the columns it loaded, and is checked itself
                calculatedColsSvc?.onColumnsLoaded(source);
            }

            if (source === 'gridInitializing') {
                colAutosize?.applyAutosizeStrategy();
            }
            if (failure !== null) {
                throw failure.error;
            }
        } finally {
            this.buildingCols = false; // after a throw too
            syncSvc.endUpdate();
        }
    }

    /** Raises the row group, value or pivot event for `columns`; the rows refresh for it as the column update ends. */
    public dispatchColumnChangedEvent(
        type: ColumnChangedEventType,
        columns: AgColumn[],
        source: ColumnEventType
    ): void {
        const change = this.beans.syncSvc.changes;
        if (type === 'columnRowGroupChanged') {
            change.rowGroupsChanged();
        } else if (type === 'columnValueChanged') {
            change.valuesChanged();
        } else {
            change.pivotChanged(source);
        }
        this.eventSvc.dispatchEvent({
            type,
            columns,
            column: columns.length === 1 ? columns[0] : null,
            source,
        } as WithoutGridCommon<ColumnEvent>);
        if (type === 'columnRowGroupChanged') {
            const beans = this.beans;
            beans.setFilterSvc?.onRowGroupsChanged();
            beans.pinnedRowModel?.onRowGroupsChanged();
        }
    }

    /** Call inside a column update: the role services dispatch their staged changes as the update ends. */
    public stageColDispatch(source: ColumnEventType): void {
        this.pendingChangesSource ??= source;
    }

    /** Call inside a column update: a role change moving columns refreshes, animates and dispatches as it ends. */
    public stageColRefresh(source: ColumnEventType): void {
        this.pendingRefresh = true;
        this.pendingChangesSource ??= source;
    }

    /** Call inside a column update: a role change adding or removing columns also raises `columnEverythingChanged`. */
    public stageMembershipChange(source: ColumnEventType): void {
        this.stageColRefresh(source);
        this.beans.visibleCols.stageEverythingChanged(source);
    }

    /** Raises the owed `gridColumnsChanged`. */
    public raiseGridColumnsChanged(): void {
        if (!this.gridColumnsChangedOwed) {
            return;
        }
        this.gridColumnsChangedOwed = false;
        this.eventSvc.dispatchEvent({ type: 'gridColumnsChanged' });
        this.beans.colFilter?.onColumnsChanged(); // after the event, so its filterChanged follows gridColumnsChanged
    }

    /** A settle pass's raise before its rows refresh: client-side pivot rows raise it from that refresh instead. */
    public raiseGridColumnsChangedBeforeRows(): void {
        if (this.gridColumnsChangedOwed && this.pivotMode && _isClientSideRowModel(this.gos)) {
            this.beans.colFilter?.onColumnsChanged(); // the filters of removed columns leave before that refresh
        } else {
            this.raiseGridColumnsChanged();
        }
    }

    /** Whether a settle pass has staged column changes to run or a deferred grid-level column event to raise. */
    public isSettleOwed(): boolean {
        // a staged refresh always has its source staged
        const staged = this.pendingBuild !== null || this.pendingChangesSource !== null;
        return staged || this.gridColumnsChangedOwed;
    }

    /** The columns' part of a settle pass: a staged build, then the staged refresh and the role dispatches. */
    public settleColChanges(): void {
        const beans = this.beans;
        let pending = this.pendingBuild;
        // a request a callback makes in a build is built next, up to a cap: one asking in every build would never end
        for (let builds = 0; pending !== null && builds < MAX_BUILDS_PER_SETTLE; ++builds) {
            this.pendingBuild = null;
            try {
                this.buildFromColDefs(pending.source, pending.newColDefs, pending.defaultsChanged, pending.resetOrder);
            } finally {
                pending = this.pendingBuild;
                this.pendingBuild = null; // its build dropped past the cap and after a throw; its definitions stay set
            }
        }
        const source = this.pendingChangesSource;
        if (source !== null) {
            const { rowGroupColsSvc, pivotColsSvc, valueColsSvc } = beans;
            this.pendingChangesSource = null;
            if (this.pendingRefresh) {
                // a rebuild slides its reflow from the columns' old spots; inert when nothing moves
                beans.colAnimation?.start();
                this.refreshAll(source); // clears pendingRefresh
            }
            rowGroupColsSvc?.dispatchColChange(source);
            pivotColsSvc?.dispatchColChange(source);
            valueColsSvc?.dispatchColChange(source);
        }
    }

    /** Assembles the displayed columns from the services' and the source build's, and owes their layout. */
    public refreshCols(resetOrder: boolean, source: ColumnEventType): void {
        if (!this.ready) {
            return;
        }
        const colDefBuild = this.colDefBuild!; // set before `ready`
        const beans = this.beans;
        const gos = this.gos;
        const formula = beans.formula;
        // a pivot sort, or one cleared back to the default order, slides the columns with the column-move animation
        const animatePivotSort = !!beans.pivotColsSvc?.hasInteractivePivotSort() || this.prevPivotStrict;
        if (animatePivotSort) {
            beans.colAnimation?.start();
        }
        const colDefList = this.colDefList;
        const prevColTree = this.colsTree;
        const prevWasPivot = this.showingPivotResult;
        const resultColsSvc = this.pivotMode ? beans.pivotResultCols : null;
        // `pivotCols` is null while the pivot result columns are cleared, their build kept for reuse.
        const pivotBuild = resultColsSvc?.pivotCols != null ? resultColsSvc.pivotBuild : null;
        const showingPivotResult = pivotBuild !== null;
        // `colDefList` rather than its build's columns: `replaceColDefList` may have reordered it.
        const sourceList = pivotBuild ? pivotBuild.columns : colDefList;
        const sourceBuild = pivotBuild ?? colDefBuild;
        const sourceTree = sourceBuild.columnTree;
        const sourceTreeDepth = sourceBuild.treeDepth;
        // Service refresh runs in dependency order; formulas operate on the primary cols (colDefList).
        formula?.setFormulasActive(colDefList);
        this.assembledRowGroupCols = beans.rowGroupColsSvc?.columns;
        const autoCols = beans.autoColSvc?.refreshCols(source);
        const selectionCol = beans.selectionColSvc?.refreshCols();
        const rowNumberCol = beans.rowNumbersSvc?.refreshCols();
        const oldColsList = this.colsList;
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
        this.showingPivotResult = showingPivotResult;
        this.colsTreeDepth = sourceTreeDepth;
        this.hasMarryChildren = sourceBuild.marryChildren;
        this.colsGroupsById = sourceBuild.groupsById;
        const allGroups = sourceBuild.allGroups;
        if (allGroups !== this.colsAllGroups) {
            this.colsAllGroups = allGroups;
            beans.syncSvc.changes.columnGroupState = true; // the grid state lists the groups
        }
        // Snapshot prior colsList into the mode's lastOrder so the next refresh restores user moves.
        this.snapshotOrder(oldColsList, prevWasPivot);
        this.prevPivotStrict = showingPivotResult && beans.pivotColsSvc!.isStrictColumnOrder();
        // An active interactive pivotSort forces strict pivot column order, overriding sticky-order preservation.
        const restoreOrder = !resetOrder || _shouldMaintainColumnOrder(gos, showingPivotResult);
        const lastOrder = showingPivotResult ? this.lastPivotOrder : this.lastOrder;
        let prevOrder = restoreOrder ? lastOrder : null;
        // pivotSort keeps the user's within-group order and widths: re-rank the preserved order by the sorted groups.
        const pivotColsSvc = beans.pivotColsSvc;
        if (prevOrder != null && showingPivotResult && !!pivotColsSvc?.hasInteractivePivotSort()) {
            prevOrder = pivotColsSvc.reRankByPivotGroupOrder(colsList, prevOrder, colsById);
        }
        const userColsSvc = beans.userColsSvc;
        const ordered =
            prevOrder == null
                ? (userColsSvc?.seatUserCols(colsList, colsById, null) ?? colsList)
                : applyPrevColumnsOrder(colsList, colsById, prevOrder, userColsSvc);
        const finalColsList = placeLockedColumns(ordered, gos);
        const colsListChanged = !_areEqual(finalColsList, oldColsList);
        if (colsListChanged) {
            this.colsListIndexDirty = true;
            beans.syncSvc.changes.columnState = true;
        }
        this.colsList = colsListChanged ? finalColsList : oldColsList;
        this.colsTree = _areEqual(colsTree, prevColTree) ? prevColTree : colsTree;
        this.colsById = colsById;
        beans.rowNodeSorter.pivotActive = this.isPivotActive();
        this.invalidateColsDerivedState();
        // a visibility change alone reaches it as the changes flush
        beans.quickFilter?.refreshCols();
        this.refreshColsDerivedState();
        beans.visibleCols.markLayoutOwed(source);
        if (colsListChanged) {
            beans.rowSpanSvc?.refreshCols();
            // Last: the purge dispatches synchronously, so a listener must not see a half-rebuilt model.
            beans.editSvc?.releaseColumnsLeaving(finalColsList);
        }
        if (this.colsTree !== prevColTree || colsListChanged) {
            this.gridColumnsChangedOwed = true;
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

    /** A column state apply's refresh: the assembly is skipped only where nothing it re-derives reads column state. */
    public refreshColsForState(source: ColumnEventType): void {
        const { rowGroupColsSvc, formula } = this.beans;
        if (
            this.pivotMode ||
            this.pendingRefresh ||
            formula !== undefined ||
            this.assembledRowGroupCols !== rowGroupColsSvc?.columns
        ) {
            this.refreshCols(false, source);
        } else {
            this.invalidateColsDerivedState();
            this.refreshColsDerivedState();
        }
    }

    /** Resets what `visibleCols.refresh` re-derives: the group columns shown, displayed columns, header rows. */
    public refreshColsDerivedState(): void {
        const beans = this.beans;
        beans.showRowGroupCols?.refresh();
        beans.visibleCols.clear();
        beans.colViewport.invalidateHeaderRows();
    }

    /** Full refresh (rebuild cols + recompute visible); call inside a column update. */
    public refreshAll(source: ColumnEventType): void {
        this.pendingRefresh = false; // consumed: this refresh satisfies the pending request
        if (!this.ready) {
            return;
        }
        // the update's events report this source, as one opened for it would
        this.beans.syncSvc.updateSource ??= source;
        this.refreshCols(false, source);
    }

    /** Reorder `colDefList` only — `newList` MUST be a permutation of the existing col instances
     *  (caller owns the invariant). A full refresh should follow to propagate to display cols.
     *  `colsById` unchanged; `getAllCols` is order-agnostic. */
    public replaceColDefList(newList: AgColumn[]): void {
        if (this.ready) {
            this.colDefList = newList;
        }
    }

    /** `refresh`: false when a build of new definitions in the same update assembles the columns. */
    private setPivotMode(pivotMode: boolean, source: ColumnEventType, refresh: boolean, changes: GridChanges): void {
        if (pivotMode === this.pivotMode) {
            return;
        }
        const { syncSvc, pivotResultCols } = this.beans;
        try {
            // before the pivot mode a deferred `columnMoved` was captured in changes
            if (changes.rowChanges.columnsMoved) {
                syncSvc.flushChanges();
            }
        } finally {
            this.pivotMode = pivotMode;
            if (this.ready) {
                // The auto-group col may come or go: with `groupDisplayType: 'custom'` only pivot mode has it.
                if (!pivotMode && pivotResultCols?.pivotCols && !pivotResultCols.suppliedColDefs) {
                    // the grid's own result columns go in this refresh, which the rows' refresh would drop in a second
                    pivotResultCols.setPivotResultCols(null, source);
                } else if (refresh) {
                    this.refreshAll(source);
                }
                changes.pivotModeChanged();
                this.eventSvc.dispatchEvent({ type: 'columnPivotModeChanged' });
            }
        }
    }

    /** `defaultsChanged`: the defaults and column types changed too, so the build re-derives the generated columns. */
    public setColumnDefs(columnDefs: (ColDef | ColGroupDef)[], source: ColumnEventType, defaultsChanged: boolean) {
        const beans = this.beans;
        // Created calculated columns go; a copy stays, without a column while the definitions declare its colId.
        this.colDefs = columnDefs; // first: the user columns kept are those the new definitions do not declare
        (beans.userColsSvc ?? beans.stateSvc)?.resetUserColumnDefs(); // the section's one holder
        this.buildFromColDefs(source, true, defaultsChanged, true);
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

    /** Full structural rebuild from the current `colDefs` and every contributor (hierarchy, calc cols, …). */
    public rebuildCols(source: ColumnEventType): void {
        if (this.ready) {
            this.buildFromColDefs(source, false, false, false);
        }
    }

    /** Mark `AgColumn.colsListIndex` stale — called when `colsList`'s order changes outside a refresh
     *  (`moveColumns`, `applyColumnState` with `applyOrder`); next `ensureColsListIndex` re-stamps. */
    public markColsListIndexDirty(): void {
        this.colsListIndexDirty = true;
        ++this.colsMovedVersion;
        this.beans.syncSvc.changes.columnState = true;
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
