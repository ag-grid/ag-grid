import type { AgEvent } from 'ag-stack';

import type { AutoGenerateColumnsService } from './autoGenerateColumns/autoGenerateColumnsService';
import type { ColumnAutosizeService } from './columnAutosize/columnAutosizeService';
import type { ColumnAnimationService } from './columnMove/columnAnimationService';
import type { ColumnModel } from './columns/columnModel';
import { dispatchColumnMoved } from './columns/columnStateUtils';
import type { VisibleColsService } from './columns/visibleColsService';
import type { NamedBean } from './context/bean';
import { BeanStub } from './context/beanStub';
import type { BeanCollection } from './context/context';
import type { CtrlsService } from './ctrlsService';
import type { RowDragService } from './dragAndDrop/rowDragService';
import type { GridOptions } from './entities/gridOptions';
import type { RowNode } from './entities/rowNode';
import type { ColumnEventType, ColumnStateUpdatedEvent, FilterChangedEvent, ModelUpdatedEvent } from './events';
import type { ColumnFilterService } from './filter/columnFilterService';
import type { FilterManager } from './filter/filterManager';
import type { QuickFilterService } from './filter/quickFilterService';
import { GridChanges, HEADER_CHANGE_REACTIONS, HEADER_FOCUS_REACTIONS, RowChanges } from './gridChanges';
import type { HeaderChangeReactions, HeaderChanges } from './gridChanges';
import type { PropertyChangedSource } from './gridOptionsService';
import type { IColumnHeaderEditService } from './interfaces/columnHeaderEdit';
import type { IFormulaService } from './interfaces/formulas';
import type { IAdvancedFilterService } from './interfaces/iAdvancedFilterService';
import type { ICalculatedColumnsService } from './interfaces/iCalculatedColumns';
import type { WithoutGridCommon } from './interfaces/iCommon';
import type { IFindService } from './interfaces/iFind';
import type { IFrameworkOverrides } from './interfaces/iFrameworkOverrides';
import type { IRowModel } from './interfaces/iRowModel';
import type { ISelectionService } from './interfaces/iSelectionService';
import type { IMasterDetailService } from './interfaces/masterDetail';
import type { IRenderStatusService } from './interfaces/renderStatusService';
import type { IRowNumbersService } from './interfaces/rowNumbers';
import type { StateService } from './misc/state/stateService';
import type { PageBoundsService } from './pagination/pageBoundsService';
import type { PaginationService } from './pagination/paginationService';
import type { PinnedRowModel } from './pinnedRowModel/pinnedRowModel';
import type { ReactionFrame, ReactionSlot } from './reactions';
import { Reactions } from './reactions';
import type { RowRenderer } from './rendering/rowRenderer';
import type { RowSpanService } from './rendering/spanning/rowSpanService';
import type { SortService } from './sort/sortService';
import { _logIfDebug } from './utils/log';
import type { ValueService } from './valueService/valueService';

/** A column or provided column group, whose own events a column update queues. */
export interface ColEventOwner {
    /** Its last entry in the queue, or a stale index into an emptied one; never negative, to read in bounds. */
    lastQueuedEventAt: number;
    isAlive(): boolean;
    dispatchLocalEvent(event: AgEvent<string>): void;
}
type QueuedColEvents = (ColEventOwner | AgEvent<string> | number)[];

/** The settle passes one column update's end runs at most: a call each pass makes is settled by the next. */
const MAX_SETTLE_PASSES = 10;

/** The groups an options call tells together: the column model's services, the models of rows, the row model's. */
const OPTION_REACTION_GROUPS = ['columns', 'rows', 'rowModel'] as const;
type OptionReactionGroup = (typeof OPTION_REACTION_GROUPS)[number];

/** Starts the columns and rows, then runs each column update: its column events queued, its rows refreshed once. */
export class SyncService extends BeanStub implements NamedBean {
    beanName = 'syncSvc' as const;

    /** Set while a grid created without columns waits for its first `columnDefs` to start its rows. */
    private waitingForColumns: boolean = false;

    /** >0 between {@link beginUpdate} and {@link endUpdate}: column events are queued, staged role changes deferred. */
    public updateDepth = 0;
    /** Counts the outermost column updates: a column's `sortGen` is the one that last gave it its sort. */
    public updateGen = 0;
    /** Whether the columns were built when the open column update began: one creating them changes no sort. */
    public updateColsReady = false;
    /** The first source the outermost update's begins give: what a column `sortChanged` it raises reports. */
    public updateSource: ColumnEventType | null = null;
    /** What changed that its readers have not followed, each taking its part at its own point. */
    public readonly changes = new GridChanges();
    /** The calls, updates and rows refreshes running; the rows owe their draws to the outermost one's end. */
    public drawHolds = 0;
    /** Set as an update's rows refresh starts: it changed the layout first; read while `refreshingChange` is set. */
    private layoutOwedBeforeRows = false;
    /** The changes the running rows refresh of {@link flushChanges} applies and draws; only it writes them. */
    public refreshingChange: RowChanges | null = null;
    /** The column definitions' version the last settle pass followed; none before the first. */
    private settledColDefsVersion = -1;
    /** Set once `postConstruct` has generated the columns: options set before are not applied. */
    private started = false;
    /** The reactions each option fires, by owner slot: each owner adds its own as it is wired. */
    public readonly reactions = new Reactions<keyof GridOptions, OptionReactionGroup>(OPTION_REACTION_GROUPS);
    private headerReactions: ReactionSlot<HeaderChangeReactions>;
    private headerFocusReactions: ReactionSlot<typeof HEADER_FOCUS_REACTIONS>;
    /** The call generating its columns, null for none: the options set meanwhile join its reactions. */
    private generatingCall: ReactionFrame<OptionReactionGroup> | null = null;
    /** Each queued owner, its event and its previous entry's index (`-1` for none): nothing allocated per event. */
    private readonly queuedColEvents: QueuedColEvents = [];
    /** While the queue is raised, the index past the event being raised: a change to an owner already told requeues. */
    private colEventsRaisingAt = 0;
    /** The outermost update's body and each settle pass running: a call ending meanwhile leaves its settle to them. */
    private settleHolds = 0;
    /** Set as a call ends during a settle pass, which cannot settle it: the update's end runs another pass. */
    private settleOwedByCall = false;

    private colModel: ColumnModel;
    private visibleCols: VisibleColsService;
    private rowModel: IRowModel;
    private rowRenderer: RowRenderer;
    private ctrlsSvc: CtrlsService;
    private formula: IFormulaService | undefined;
    private filterManager: FilterManager | undefined;
    private sortSvc: SortService;
    private colAnimation: ColumnAnimationService | undefined;
    private stateSvc: StateService | undefined;
    private rowDragSvc: RowDragService | undefined;
    private pinnedRowModel: PinnedRowModel | undefined;
    private selectionSvc: ISelectionService | undefined;
    private masterDetailSvc: IMasterDetailService | undefined;
    private frameworkOverrides: IFrameworkOverrides;
    private pageBounds: PageBoundsService;
    private valueSvc: ValueService;
    private autoGenColsSvc: AutoGenerateColumnsService | undefined;
    private advancedFilter: IAdvancedFilterService | undefined;
    private pagination: PaginationService | undefined;
    private quickFilter: QuickFilterService | undefined;
    private rowNumbersSvc: IRowNumbersService | undefined;
    private findSvc: IFindService | undefined;
    private rowSpanSvc: RowSpanService | undefined;
    private colAutosize: ColumnAutosizeService | undefined;
    private renderStatus: IRenderStatusService | undefined;
    private calculatedColsSvc: ICalculatedColumnsService | undefined;
    private colFilter: ColumnFilterService | undefined;
    private colHeaderEditSvc: IColumnHeaderEditService | undefined;

    public wireBeans(beans: BeanCollection): void {
        this.colModel = beans.colModel;
        this.visibleCols = beans.visibleCols;
        this.rowModel = beans.rowModel;
        this.rowRenderer = beans.rowRenderer;
        this.ctrlsSvc = beans.ctrlsSvc;
        this.formula = beans.formula;
        this.filterManager = beans.filterManager;
        this.sortSvc = beans.sortSvc;
        this.colAnimation = beans.colAnimation;
        this.stateSvc = beans.stateSvc;
        this.rowDragSvc = beans.rowDragSvc;
        this.pinnedRowModel = beans.pinnedRowModel;
        this.selectionSvc = beans.selectionSvc;
        this.masterDetailSvc = beans.masterDetailSvc;
        this.frameworkOverrides = beans.frameworkOverrides;
        this.pageBounds = beans.pageBounds;
        this.valueSvc = beans.valueSvc;
        this.autoGenColsSvc = beans.autoGenColsSvc;
        this.advancedFilter = beans.advancedFilter;
        this.pagination = beans.pagination;
        this.quickFilter = beans.quickFilter;
        this.rowNumbersSvc = beans.rowNumbersSvc;
        this.findSvc = beans.findSvc;
        this.rowSpanSvc = beans.rowSpanSvc;
        this.colAutosize = beans.colAutosize;
        this.renderStatus = beans.renderStatus;
        this.calculatedColsSvc = beans.calculatedColsSvc;
        this.colFilter = beans.colFilter;
        this.colHeaderEditSvc = beans.colHeaderEditSvc;
        this.headerReactions = this.reactions.add(HEADER_CHANGE_REACTIONS);
        this.headerFocusReactions = this.reactions.add(HEADER_FOCUS_REACTIONS);
    }

    public postConstruct(): void {
        this.autoGenColsSvc?.generateColumns(true);
        this.started = true;
    }

    /** Applies the options one update changed, telling each owner its reactions fired around the column update. */
    public applyOptions(properties: readonly (keyof GridOptions)[], eventSource: PropertyChangedSource): void {
        const reactions = this.reactions;
        if (!this.started) {
            return;
        }
        const generatingCall = this.generatingCall;
        if (generatingCall !== null) {
            reactions.collect(generatingCall, properties);
            return;
        }
        const call = reactions.open();
        try {
            if (!reactions.collect(call, properties)) {
                return;
            }
            ++this.drawHolds;
            try {
                this.frameworkOverrides.wrapIncoming(() => this.applyReactions(call, eventSource));
            } finally {
                --this.drawHolds;
                this.flushDraws();
            }
        } finally {
            reactions.close(call);
        }
    }

    /** Called by each row model as its rows refresh: their columns, pinned rows and pages, `modelUpdated`, draws. */
    public onRowsRefreshed(event: WithoutGridCommon<ModelUpdatedEvent>): void {
        const pinnedRowModel = this.pinnedRowModel;
        const pageBounds = this.pageBounds;
        this.colModel.raiseGridColumnsChanged();
        this.visibleCols.flushLayout();
        ++this.drawHolds;
        try {
            // pins the stages changed (removed rows' copies) are told before `modelUpdated`, the pins it makes after it
            pinnedRowModel?.onRowsRefreshed();
            pageBounds.calculatePages();
            this.formula?.onRowsRefreshed();
            // the spans of the rows refreshed are built as read, so `modelUpdated` listeners read them
            this.rowSpanSvc?.onRowsChanged(!event.keepUndoRedoStack, false);
            const layoutChange = this.refreshingChange;
            if (this.layoutOwedBeforeRows && layoutChange !== null) {
                // a call's layout change is reported before its rows, its columns' moves first; the rows' own after
                this.layoutOwedBeforeRows = false;
                this.raiseOwedColumnsMoved(layoutChange);
                this.visibleCols.dispatchPendingLayoutEvents();
            }
            // its sync listeners read the pinned rows and pages; the rows are drawn after them
            this.eventSvc.dispatchEvent(event);
            pinnedRowModel?.raisePinning();
            pageBounds.onPageChanged(event, true);
        } finally {
            --this.drawHolds;
            this.flushDraws();
        }
    }

    /** Tells each owner its fired reactions in one fixed order: those before the update, those in it, then the rest. */
    private applyReactions(call: ReactionFrame<OptionReactionGroup>, eventSource: PropertyChangedSource): void {
        const autoGenColsSvc = this.autoGenColsSvc;
        let generated = false;
        if (autoGenColsSvc?.optionReactions.fired) {
            // first: the `columnDefs` it sets, and an option its callback sets, are applied as this call's own
            this.generatingCall = call;
            try {
                generated = autoGenColsSvc.generateColumns(false);
            } finally {
                this.generatingCall = null;
            }
        }
        // generated columns are told as an options change, whoever set their rowData
        const source = generated ? 'optionsUpdated' : eventSource;
        const valueSvc = this.valueSvc;
        if (valueSvc.optionReactions.fired) {
            valueSvc.applyOptions();
        }
        const advancedFilter = this.advancedFilter;
        const advancedFilterFired = !!advancedFilter?.optionReactions.fired;
        if (advancedFilterFired) {
            advancedFilter!.applyOptions();
        }
        // before the rows: their refresh reads the pages and the selectable rows, and re-marks the masters
        const pagination = this.pagination;
        const paginationFired = !!pagination?.optionReactions.fired;
        if (paginationFired) {
            pagination!.applyOptions();
        }
        const selectionSvc = this.selectionSvc;
        const selectionFired = !!selectionSvc?.optionReactions.fired;
        if (selectionFired) {
            selectionSvc!.applyOptions(call.groups.rowModel);
        }
        const masterDetailSvc = this.masterDetailSvc;
        if (masterDetailSvc?.optionReactions.fired) {
            masterDetailSvc.applyOptions();
        }
        // bit i of the header reactions is header change i: one declaration names both
        this.changes.headerChanges._bits |= this.headerReactions.takeMask();
        const colModel = this.colModel;
        const pinnedRowModel = this.pinnedRowModel;
        const formula = this.formula;
        const formulaRefresh = !!formula?.optionReactions.fired && formula.hasFormulaColumns();
        const groups = call.groups;
        const columnsFired = groups.columns;
        const quickFilter = this.quickFilter;
        const quickFilterFired = !!quickFilter?.optionReactions.fired;
        const filterManager = this.filterManager;
        const filterManagerFired = !!filterManager?.optionReactions.fired;
        // an update a throw cut short left changes staged: this one settles them
        const update =
            advancedFilterFired ||
            formulaRefresh ||
            columnsFired ||
            (this.updateDepth === 0 && (colModel.isSettleOwed() || this.visibleCols.isGridLayoutOwed())) ||
            // the filters and rows changed together refresh the rows once; a lone quick filter keystroke opens none
            ((quickFilterFired || filterManagerFired) && groups.rows) ||
            (quickFilterFired && filterManagerFired);
        const pinnedModelFired = !!pinnedRowModel?.modelOptionReactions.fired;
        if (update) {
            this.beginUpdate();
        }
        try {
            if (formulaRefresh || columnsFired) {
                colModel.applyOptions(source, formulaRefresh, this.changes);
            }
            // the filters read the built columns, their refresh joining the update's
            if (quickFilterFired) {
                quickFilter!.applyOptions();
            }
            if (filterManagerFired) {
                filterManager!.applyOptions();
            }
            if (pinnedModelFired) {
                // the grand total moves before the rows refresh
                pinnedRowModel!.applyModelOptions();
            }
            if (pinnedRowModel?.optionReactions.fired) {
                // before the rows refresh, so `pinnedRowDataChanged` precedes `modelUpdated` in every call
                pinnedRowModel.applyOptions();
            }
            // after the build, so a row refreshed on its new data reads the new columns
            if (groups.rowModel) {
                this.rowModel.applyOptions?.();
            }
            if (this.waitingForColumns && colModel.ready) {
                // a grid created without columns starts its rows once they hold this call's options and rowData
                this.startRows();
            }
        } finally {
            try {
                if (update) {
                    this.endUpdate();
                }
            } finally {
                if (selectionFired) {
                    // after the rows, so the new callback sees only the call's rows; after a throw too, or none is
                    selectionSvc!.updateOwedSelectable();
                }
            }
        }
        if (!update && this.updateDepth === 0) {
            // an update the call opened applied them as it ended
            this.applyHeaderChanges();
        }
        if (this.headerFocusReactions.fired) {
            this.ctrlsSvc.getHeaderRowContainerCtrl()?.refreshFocus();
        }
        if (paginationFired) {
            // the pages no rows refresh of the call calculated
            pagination!.reportOptions();
        }
        const rowNumbersSvc = this.rowNumbersSvc;
        if (rowNumbersSvc?.optionReactions.fired) {
            // after the update's layout events, which a resize's `columnResized` follows
            rowNumbersSvc.applyOptions();
        }
        const findSvc = this.findSvc;
        if (findSvc?.optionReactions.fired) {
            // the matches count the laid out columns and refreshed rows
            findSvc.applyOptions();
        }
        if (!update && pinnedModelFired) {
            // an update or a rows refresh reports the pins; an `isRowPinned` or model change alone reports here
            pinnedRowModel!.reportPinning();
        }
    }

    /** Queues column events and defers staged role changes until {@link endUpdate}: listeners see final columns. */
    public beginUpdate(source?: ColumnEventType): void {
        if (this.updateDepth++ === 0) {
            ++this.drawHolds;
            ++this.settleHolds;
            ++this.updateGen;
            this.updateColsReady = this.colModel.ready;
        }
        if (source !== undefined) {
            this.updateSource ??= source;
        }
    }

    /** Call from a `finally`: the outermost end settles staged changes, then raises the column and layout events. */
    public endUpdate(): void {
        const depth = this.updateDepth;
        if (depth > 1) {
            this.updateDepth = depth - 1;
            if (depth === 2) {
                if (this.settleHolds === 0) {
                    // a column listener's call settles before it returns
                    this.settleUpdate();
                } else {
                    this.settleOwedByCall = true;
                }
            }
            return;
        }
        // held at 1 while it ends, so what a listener changes joins this update
        this.updateDepth = 1;
        --this.settleHolds;
        try {
            const { visibleCols, changes } = this;
            try {
                for (let passes = 1; ; ++passes) {
                    this.settleOwedByCall = false;
                    this.settleUpdate();
                    if (this.colEventsRaisingAt < this.queuedColEvents.length) {
                        this.raiseQueuedColEvents(false, undefined);
                    }
                    // what a pass past the cap leaves waits for the next update
                    if (!this.settleOwedByCall || passes === MAX_SETTLE_PASSES) {
                        break;
                    }
                }
            } catch (e) {
                // the owners a throw left queued are told all the same, then its error is thrown
                this.raiseQueuedColEvents(true, e);
            } finally {
                this.calculatedColsSvc?.endColUpdate();
                this.sortSvc.endColUpdate();
                this.colEventsRaisingAt = 0;
                this.queuedColEvents.length = 0;
                this.updateDepth = 0;
                --this.drawHolds;
                this.updateSource = null;
                // after a throw too: a call changing no column would leave the cells unlaid and the animations open
                try {
                    // owed by changes no pass settled: a listener's hide's events
                    visibleCols.raiseDeferredLayoutEvents();
                    this.applyHeaderChanges();
                } finally {
                    // the animations last, so every layout the update made animates
                    this.colAnimation?.finish();
                    this.refreshState(changes);
                    // the pin changes no rows refresh of the update reported: a state's pins and an owed `isRowPinned`
                    this.pinnedRowModel?.reportPinning();
                }
            }
        } finally {
            this.flushDraws();
        }
    }

    /** One settle pass, when owed: the staged columns, the recorded changes' readers, then the grid layout events. */
    private settleUpdate(): void {
        const { colModel, visibleCols, changes } = this;
        const settleOwed = colModel.isSettleOwed();
        const columnsChanged =
            settleOwed ||
            colModel.colDefsVersion !== this.settledColDefsVersion ||
            changes.columnsVisible ||
            visibleCols.isGridLayoutOwed();
        if (!columnsChanged && !changes.rowChanges.isRowsRefreshOwed()) {
            return;
        }
        ++this.settleHolds;
        try {
            const rowRenderer = this.rowRenderer;
            if (settleOwed) {
                colModel.settleColChanges();
                colModel.raiseGridColumnsChangedBeforeRows();
            }
            // the rows this pass's refresh makes draw its redefined columns
            const rowsMade = rowRenderer.rowCtrlsMade;
            this.flushChanges(columnsChanged);
            colModel.raiseGridColumnsChanged();
            visibleCols.raiseDeferredGridLayoutEvents();
            // after the layout, which removes the hidden columns' cells: each cell left redraws once
            if (rowRenderer.owedRows !== null) {
                rowRenderer.refreshOwedRows();
            }
            // the columns the pass redefined, before their colDefChanged
            if (changes.cellsRedefined) {
                // taken before the walk, as a cell renderer's refresh may redefine a column again
                changes.cellsRedefined = false;
                rowRenderer.refreshRedefinedCells(rowsMade);
            }
            // every redefinition the pass made, the rows refresh's included, is settled by it
            this.settledColDefsVersion = colModel.colDefsVersion;
        } finally {
            --this.settleHolds;
        }
    }

    /** Raises the queued column events, the ones listeners queue too; then the first error, `error` if `threw`. */
    private raiseQueuedColEvents(threw: boolean, error: unknown): void {
        const queue = this.queuedColEvents;
        while (this.colEventsRaisingAt < queue.length) {
            // a listener finds the header cells showing what the update changed
            this.applyHeaderChanges();
            const at = this.colEventsRaisingAt;
            this.colEventsRaisingAt = at + 3;
            const owner = queue[at] as ColEventOwner;
            if (owner.isAlive()) {
                try {
                    owner.dispatchLocalEvent(queue[at + 1] as AgEvent<string>);
                } catch (e) {
                    error = threw ? error : e;
                    threw = true;
                }
            }
        }
        if (threw) {
            throw error;
        }
    }

    /** Called as each call, update or rows refresh ends: the outermost draws what the rows owe. */
    private flushDraws(): void {
        if (this.drawHolds !== 0) {
            return;
        }
        const changes = this.changes;
        if (changes.bodyRowsData || changes.pinnedRowsData) {
            // told while the draws are held, so the cells they owe a refresh are drawn by this flush
            ++this.drawHolds;
            try {
                this.tellRowsData();
            } finally {
                --this.drawHolds;
            }
        }
        const rowRenderer = this.rowRenderer;
        // most calls owe the rows nothing, and enter the renderer only when they do
        if (rowRenderer.owedDraw !== 0 || rowRenderer.owedRows !== null) {
            rowRenderer.flushOwedDraws();
        }
        const selectionSvc = this.selectionSvc;
        if (selectionSvc?.selectAllOwed) {
            // once per call, over the selection and the page it ends with
            selectionSvc.refreshSelectAll();
        }
    }

    /** The controls naming a column follow a rename: before the header walk, which takes each column's. */
    public refreshColumnNames(headerChanges: HeaderChanges): void {
        const namesMayDiffer = headerChanges.displayNames || headerChanges.columnCellOptions;
        if (namesMayDiffer || headerChanges.colDefs) {
            this.colFilter?.refreshColumnNames(namesMayDiffer);
            this.colHeaderEditSvc?.refreshEditedName();
        }
    }

    /** The header cells follow the changes no layout walked their rows for. */
    private applyHeaderChanges(): void {
        const changes = this.changes;
        if (changes.headerChanges._bits === 0) {
            return;
        }
        const headerRows = this.ctrlsSvc.getHeaderRowContainerCtrl();
        const taken = changes.takeHeaderChanges();
        try {
            this.refreshColumnNames(taken);
            headerRows?.applyGridChanges(taken);
        } catch (e) {
            changes.restoreHeaderChanges(taken);
            throw e;
        }
    }

    /** Called as a row node's data is written, the pinned copy's too: the row's own readers now, the rest recorded. */
    public onRowDataChanged(node: RowNode): void {
        this.pinnedRowModel?.onRowDataChanged(node);
        this.formula?.onRowDataChanged(node, false);
        this.selectionSvc?.onRowDataChanged(node);
        this.masterDetailSvc?.onRowDataChanged(node);
        const changes = this.changes;
        if (node.rowPinned) {
            changes.pinnedRowsData = true;
        } else {
            changes.bodyRowsData = true;
        }
    }

    /** Called once a row node set its own data: rows' data readers are told now, or by the pass or draw holding them */
    public onRowDataSet(): void {
        if (this.drawHolds !== 0) {
            return;
        }
        this.tellRowsData();
    }

    /** Tells rows' data readers once for the rows recorded; a row model writing several calls it before its refresh. */
    public tellRowsData(): void {
        const changes = this.changes;
        const body = changes.bodyRowsData;
        const pinned = changes.pinnedRowsData;
        if (!body && !pinned) {
            return;
        }
        changes.bodyRowsData = false;
        changes.pinnedRowsData = false;
        this.rowSpanSvc?.onRowsDataChanged(body, pinned);
        this.formula?.onRowsDataChanged();
        this.findSvc?.onRowsDataChanged();
        this.colAutosize?.onRowsDataChanged();
        this.renderStatus?.onRowsDataChanged();
    }

    /** Recorded changes reach their readers, then the rows refresh owed; outside an update, the header cells too. */
    public flushChanges(columnsChanged = true): void {
        const changes = this.changes;
        const change = changes.rowChanges;
        this.sortSvc.markChangedSorts(changes);
        if (this.updateDepth > 0) {
            if (columnsChanged) {
                // formulas follow the update's column changes first, so this refresh reads them
                this.formula?.refreshForColChanges();
            }
            this.tellRowsData();
            if (columnsChanged) {
                this.filterManager?.applyRowChanges(change, changes.columnsVisible);
                // read once: they owe the rows nothing
                changes.columnsVisible = false;
            }
        }
        const rowsOwed = change.isRowsRefreshOwed();
        if (rowsOwed) {
            changes.rowChanges = new RowChanges();
        }
        try {
            if (!rowsOwed) {
                return;
            }
            const rowsMade = this.rowRenderer.rowCtrlsMade;
            this.layoutOwedBeforeRows = columnsChanged && this.updateDepth !== 0 && this.visibleCols.isGridLayoutOwed();
            this.refreshingChange = change;
            try {
                this.rowModel.refreshAfterChange(change);
                this.rowRenderer.flushOwedDraw();
            } finally {
                this.refreshingChange = null;
            }
            // what follows the refresh reads the rows it drew: their drag handles, group cells and redefined cells
            this.rowDragSvc?.refreshAfterChange(change);
            if (change.rowGroups) {
                this.rowRenderer.refreshShowRowGroupCells(rowsMade);
            }
            if (change.rowGroups || change.pivot || change.pivotMode || change.columnsLoaded) {
                // a regroup or repivot opens or resets group nodes silently
                this.changes.rowsRegrouped = true;
            }
        } finally {
            try {
                // after the rows, a failed refresh too; inside an update, its layout or its end follows them
                if (this.updateDepth === 0) {
                    this.applyHeaderChanges();
                    this.refreshState(changes);
                }
            } finally {
                // set only with a columns change; raised already when the layout was reported before the rows
                this.raiseOwedColumnsMoved(change);
            }
        }
    }

    /** The grid state follows the column state, and the group expansion a regroup reset. */
    private refreshState(changes: GridChanges): void {
        if (!changes.columnState && !changes.rowsRegrouped) {
            return;
        }
        this.stateSvc?.refreshState(changes);
        changes.rowsRegrouped = false;
    }

    private raiseOwedColumnsMoved(change: RowChanges): void {
        const columnsMoved = change.columnsMoved;
        if (columnsMoved) {
            change.columnsMoved = null;
            dispatchColumnMoved(this.beans, columnsMoved.source, columnsMoved.changes);
        }
    }

    /** Raises an owner's event, or queues it in an update: once per change, in its first event's place, the latest. */
    public raiseColEvent(owner: ColEventOwner, event: AgEvent<string>): void {
        if (this.updateDepth === 0) {
            owner.dispatchLocalEvent(event);
            return;
        }
        const queue = this.queuedColEvents;
        let prev = owner.lastQueuedEventAt;
        // a stale index from an emptied queue never lands on this owner: queuing it here would have moved the index
        if (prev < queue.length && queue[prev] === owner) {
            const type = event.type;
            for (let i = prev, told = this.colEventsRaisingAt; i >= told; i = queue[i + 2] as number) {
                const queued = queue[i + 1] as AgEvent<string>;
                if (queued.type === type && isSameChange(queued, event)) {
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

    public start(): void {
        // we wait until the UI has finished initialising before setting in columns and rows
        this.ctrlsSvc.whenReady(this, () => {
            const gos = this.gos;
            const columnDefs = gos.get('columnDefs');
            if (columnDefs) {
                this.colModel.setColumnDefs(columnDefs, 'gridInitializing', false);
                this.startRows();
            } else {
                this.waitingForColumns = true;
                this.rowModel.loadBeforeColumns?.();
            }
            this.eventSvc.dispatchEvent({ type: 'gridReady' });
            _logIfDebug(gos, `initialised successfully, enterprise = ${gos.isModuleRegistered('EnterpriseCore')}`);
        });
    }

    /** Starts the rows once the first columns are built. */
    private startRows(): void {
        this.waitingForColumns = false;
        // the build's row refresh is owed to rows not started yet: their start refreshes them
        this.flushChanges();
        // what loading them changes, as the grouping the header cells show, settles as one update
        this.beginUpdate();
        try {
            this.rowModel.start();
        } finally {
            this.endUpdate();
        }
    }
}

/** Whether two events of one type tell an owner one change: a state key's, or a filter change of one kind. */
const isSameChange = (queued: AgEvent<string>, event: AgEvent<string>): boolean => {
    const type = event.type;
    if (type === 'columnStateUpdated') {
        return (queued as ColumnStateUpdatedEvent).key === (event as ColumnStateUpdatedEvent).key;
    }
    if (type !== 'filterChanged') {
        return true;
    }
    // a model change and the rows' data change are each their own news to a listener such as the floating filter
    const a = queued as FilterChangedEvent;
    const b = event as FilterChangedEvent;
    return !!a.afterDataChange === !!b.afterDataChange && !!a.afterFloatingFilter === !!b.afterFloatingFilter;
};
