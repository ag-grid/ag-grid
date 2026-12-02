import { _debounce, _getInnerWidth, _removeFromArray, _requestAnimationFrame } from 'ag-stack';

import { dispatchColumnResizedEvent } from '../columns/columnEventUtils';
import { getWidthOfColsInList, isSpecialCol } from '../columns/columnUtils';
import { _setColumnWidthAnimation } from '../columns/columnWidthAnimation';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { AgColumnGroup } from '../entities/agColumnGroup';
import type { ColKey } from '../entities/colDef';
import type {
    BodyScrollEvent,
    ColumnEventType,
    DisplayedColumnsChangedEvent,
    ModelUpdatedEvent,
    PaginationChangedEvent,
} from '../events';
import type { GridOptionsService } from '../gridOptionsService';
import { _addGridCommonParams, _isClientSideRowModel } from '../gridOptionsUtils';
import type { HeaderGroupCellCtrl } from '../headerRendering/cells/columnGroup/headerGroupCellCtrl';
import type {
    AutoSizeColumnsTriggerParams,
    AutoSizeStrategy,
    IColumnLimit,
    ISizeColumnsToFitParams,
    SizeColumnsToContentColumnLimits,
    SizeColumnsToContentStrategy,
} from '../interfaces/autoSize';
import type { PinnedColumnService } from '../pinnedColumns/pinnedColumnService';
import { MIN_CENTER_VIEWPORT_WIDTH } from '../pinnedColumns/pinnedColumnService';
import { _clamp } from '../utils/number';
import { TouchListener } from '../widgets/touchListener';

interface AutoSizeColumnParams {
    colKeys: ColKey[];
    skipHeader?: boolean;
    skipHeaderGroups?: boolean;
    stopAtGroup?: AgColumnGroup;
    defaultMinWidth?: number;
    defaultMaxWidth?: number;
    columnLimits?: SizeColumnsToContentColumnLimits[];
    scaleUpToFitGridWidth?: boolean;
    source?: ColumnEventType;
}

/** The sources a re-size writes its widths under: a displayed-column change carrying one is width-only. */
const WIDTH_WRITE_SOURCES: ReadonlySet<ColumnEventType> = new Set(['autosizeColumns', 'sizeColumnsToFit']);

/** Sources used by the built-in Column Menu and Context Menu auto-size actions. */
const UI_MENU_SOURCES: ReadonlySet<ColumnEventType> = new Set(['columnMenu', 'contextMenu']);

type AutoSizeReason = AutoSizeColumnsTriggerParams['reason'];

/**
 * Matches `SCROLL_END_TIMEOUT`, so a re-size driven by a gesture that streams events — a scroll, a
 * resize drag — settles when the grid considers that gesture finished, rather than jittering once per
 * frame throughout it.
 */
const CONTINUOUS_STREAMING_DEBOUNCE = 150;

/** Escalating waits for a continuous re-size that arrived before the grid had a width. */
const CONTINUOUS_RETRY_DELAYS: readonly number[] = [0, 100, 500];

/** Most to least significant; the reason reported when several triggers coalesce into one frame. */
const CONTINUOUS_REASON_PRIORITY: readonly AutoSizeReason[] = [
    'dataChanged',
    'columnsChanged',
    'gridSizeChanged',
    'viewportChanged',
];

export class ColumnAutosizeService extends BeanStub implements NamedBean {
    beanName = 'colAutosize' as const;

    private timesDelayed = 0;

    /** when we're waiting for cell data types to be inferred, we need to defer column resizing */
    public shouldQueueResizeOperations: boolean = false;
    private resizeOperationQueue: (() => void)[] = [];

    private continuousStrategy: AutoSizeStrategy | null = null;
    private continuousRunning = false;
    private continuousFrameScheduled = false;
    private pendingReasons: Set<AutoSizeReason> | null = null;
    private continuousRetries = 0;
    private continuousRetryScheduled = false;
    private continuousEchoing = false;
    /** The strategy's first pass is still to run: it sizes for the data loaded until then. */
    private continuousFirstPassPending = false;
    private gridSizeSettling = false;

    private readonly runDebouncedContinuousAutoSize = _debounce(
        this,
        () => {
            this.gridSizeSettling = false;
            this.scheduleContinuousAutoSize();
        },
        CONTINUOUS_STREAMING_DEBOUNCE
    );

    public postConstruct(): void {
        const { gos } = this;
        const autoSizeStrategy = gos.get('autoSizeStrategy');

        if (autoSizeStrategy) {
            let shouldHideColumns = false;
            const type = autoSizeStrategy.type;
            if (type === 'fitGridWidth' || type === 'fitProvidedWidth') {
                shouldHideColumns = true;
            } else if (type === 'fitCellContents') {
                this.addManagedEventListeners({ firstDataRendered: () => this.onFirstDataRendered(autoSizeStrategy) });
                // Hide columns when we already have row data to display. This avoids jittering when we initially
                // render columns at default width, only to immediately resize them when rows are rendered.
                const rowData = gos.get('rowData');
                shouldHideColumns = rowData != null && rowData.length > 0 && _isClientSideRowModel(gos);
                if (shouldHideColumns) {
                    this.revealOnEmptyModel();
                }
            }
            if (autoSizeStrategy.continuous) {
                this.initContinuousAutoSize(autoSizeStrategy);
                this.continuousFirstPassPending = this.continuousStrategy !== null && shouldHideColumns;
            }
            if (shouldHideColumns) {
                this.beans.colDelayRenderSvc?.hideColumns(type);
            }
        }
    }

    /**
     * Built-in menu auto-size actions reuse the configured `autoSizeStrategy` when it opts in with
     * `applyToUiActions`. Each strategy option only applies where it is set, so anything the
     * strategy leaves out — `skipHeader` in particular — keeps falling back to the caller's value
     * and then to `skipHeaderOnAutoSize`.
     */
    private withUiActionStrategyParams(params: AutoSizeColumnParams): AutoSizeColumnParams {
        const { source } = params;
        if (!source || !UI_MENU_SOURCES.has(source)) {
            return params;
        }

        const strategy = this.gos.get('autoSizeStrategy');
        // the type check narrows the union: every option read below, `applyToUiActions` included,
        // lives on the content strategy only
        if (strategy?.type !== 'fitCellContents' || !strategy.applyToUiActions) {
            return params;
        }

        return {
            ...params,
            skipHeader: strategy.skipHeader ?? params.skipHeader,
            defaultMinWidth: strategy.defaultMinWidth ?? params.defaultMinWidth,
            defaultMaxWidth: strategy.defaultMaxWidth ?? params.defaultMaxWidth,
            columnLimits: strategy.columnLimits ?? params.columnLimits,
            scaleUpToFitGridWidth: strategy.scaleUpToFitGridWidth ?? params.scaleUpToFitGridWidth,
        };
    }

    public autoSizeCols(paramsInput: AutoSizeColumnParams): void {
        void this.autoSizeColsAsync(this.withUiActionStrategyParams(paramsInput)).then((cols) =>
            this.dispatchAutoSized(cols)
        );
    }

    private dispatchAutoSized(columnsAutoSized: Set<AgColumn>): void {
        dispatchColumnResizedEvent(this.beans.eventSvc, Array.from(columnsAutoSized), true, 'autosizeColumns');
    }

    /**
     * Measures and applies widths, resolving with the columns that were sized. Continuous auto-sizing awaits
     * this to track its running state, so the resolved promise must outlive every width write.
     */
    private autoSizeColsAsync(params: AutoSizeColumnParams): Promise<Set<AgColumn>> {
        const { colModel } = this.beans;

        _setColumnWidthAnimation(this.beans, true);

        const sized = this.innerAutoSizeCols(params).then((columnsAutoSized) => {
            if (!params.scaleUpToFitGridWidth) {
                return columnsAutoSized;
            }

            const availableGridWidth = getAvailableWidth(this.beans);

            // We exclude pinned columns here, we only want columns in the main viewport to be scaled up.
            const colKeys = params.colKeys.filter((col) => {
                const resolved = colModel.getCol(col);
                if (!resolved || resolved.colDef.suppressAutoSize || resolved.colKind === 'row-number') {
                    return false;
                }
                return !(resolved.displayed && resolved.pinnedLane !== 1);
            });

            this.sizeColumnsToFit(availableGridWidth, params.source, true, {
                defaultMaxWidth: params.defaultMaxWidth,
                defaultMinWidth: params.defaultMinWidth,
                columnLimits: params.columnLimits?.map((limit) => ({ ...limit, key: limit.colId })),
                colKeys,
                onlyScaleUp: true,
                animate: false,
            });

            return columnsAutoSized;
        });

        return sized.finally(() => _setColumnWidthAnimation(this.beans, false));
    }

    private innerAutoSizeCols(params: AutoSizeColumnParams): Promise<Set<AgColumn>> {
        return new Promise((resolve, reject) => {
            if (this.shouldQueueResizeOperations) {
                return this.pushResizeOperation(() => this.innerAutoSizeCols(params).then(resolve, reject));
            }

            const {
                colKeys,
                skipHeader,
                skipHeaderGroups,
                stopAtGroup,
                defaultMaxWidth,
                defaultMinWidth,
                columnLimits = [],
                source = 'api',
            } = params;

            // because of column virtualisation, we can only do this function on columns that are
            // actually rendered, as non-rendered columns (outside the viewport and not rendered
            // due to column virtualisation) are not present. this can result in all rendered columns
            // getting narrowed, which in turn introduces more rendered columns on the RHS which
            // did not get autoSized in the original run, leaving the visible grid with columns on
            // the LHS sized, but RHS no. so we keep looping through the visible columns until
            // no more cols are available (rendered) to be resized

            const { animationFrameSvc, renderStatus, colModel, autoWidthCalc, visibleCols, pinnedCols } = this.beans;

            // we autosize after animation frames finish in case any cell renderers need to complete first. this can
            // happen eg if client code is calling api.autoSizeAllColumns() straight after grid is initialised, but grid
            // hasn't fully drawn out all the cells yet (due to cell renderers in animation frames).
            animationFrameSvc?.flushAllFrames();

            if (
                this.timesDelayed < 5 &&
                renderStatus &&
                (!renderStatus.areHeaderCellsRendered() || !renderStatus.areCellsRendered())
            ) {
                // This is needed for React, as it doesn't render the headers or cells synchronously all the time.
                // Added a defensive check to avoid infinite loop in case headers or cells are never rendered.
                this.timesDelayed++;
                setTimeout(() => {
                    if (this.isAlive()) {
                        this.innerAutoSizeCols(params).then(resolve, reject);
                    }
                });
                return;
            }
            this.timesDelayed = 0;

            // keep track of which cols we have resized in here
            const columnsAutoSized = new Set<AgColumn>();
            // joined after the loop, so a flex col re-flexed before it is rendered is still measured
            let reflexedCols: AgColumn[] | undefined;
            // initialise with anything except 0 so that while loop executes at least once
            let changesThisTimeAround = -1;

            const columnLimitsIndex = Object.fromEntries(
                columnLimits.map(({ colId, ...dimensions }) => [colId, dimensions])
            );
            const shouldSkipHeader = skipHeader ?? this.gos.get('skipHeaderOnAutoSize');
            const shouldSkipHeaderGroups = skipHeaderGroups ?? shouldSkipHeader;
            const pinnedLimit = pinnedCols?.limitsAutoSize(source) ? pinnedCols : undefined;

            while (changesThisTimeAround !== 0) {
                changesThisTimeAround = 0;
                const sizedCols: AgColumn[] = [];
                const sizedWidths: number[] = [];

                for (const key of colKeys) {
                    if (!key) {
                        continue;
                    }
                    const column = colModel.getCol(key);

                    // if already autoSized or suppressed, skip it
                    if (!column || columnsAutoSized.has(column) || column.colDef.suppressAutoSize) {
                        continue;
                    }
                    if (isSpecialCol(column)) {
                        continue;
                    }

                    // get how wide this col should be
                    const preferredWidth = autoWidthCalc!.getPreferredWidthForColumn(column, shouldSkipHeader);

                    // preferredWidth = -1 if this col is not on the screen
                    if (preferredWidth > 0) {
                        const columnLimit = columnLimitsIndex[column.colId] ?? {};
                        columnLimit.minWidth ??= defaultMinWidth;
                        columnLimit.maxWidth ??= defaultMaxWidth;
                        sizedCols.push(column);
                        sizedWidths.push(normaliseColumnWidth(column, preferredWidth, columnLimit));
                        columnsAutoSized.add(column);
                        changesThisTimeAround++;
                    }
                }

                // only a real width change may refresh, else the events it dispatches re-trigger
                // continuous auto-sizing indefinitely
                if (setAutoSizedWidths(sizedCols, sizedWidths, source, pinnedLimit)) {
                    // skipTreeBuild=true: autosize only changes widths, leaving liveCols/pins/visibility — and
                    // thus the section/group trees — unchanged.
                    reflexedCols = visibleCols.refresh(source, true);
                }
            }
            // the last refresh lists every col still flexing; one an earlier refresh listed has since been sized
            if (reflexedCols) {
                for (let i = 0, len = reflexedCols.length; i < len; ++i) {
                    columnsAutoSized.add(reflexedCols[i]);
                }
            }

            if (!shouldSkipHeaderGroups) {
                this.autoSizeColumnGroupsByColumns(colKeys, source, stopAtGroup);
            }

            resolve(columnsAutoSized);
        });
    }

    public autoSizeColumn(key: ColKey, source: ColumnEventType, skipHeader?: boolean): void {
        this.autoSizeCols({ colKeys: [key], skipHeader, skipHeaderGroups: true, source });
    }

    private autoSizeColumnGroupsByColumns(keys: ColKey[], source: ColumnEventType, stopAtGroup?: AgColumnGroup): void {
        const { colModel, ctrlsSvc } = this.beans;
        const columnGroups = new Set<AgColumnGroup>();

        for (let i = 0, len = keys.length; i < len; ++i) {
            const col = colModel.getCol(keys[i]);
            let parent = col?.parent;
            while (parent && parent != stopAtGroup) {
                if (!parent.providedColumnGroup.padding) {
                    columnGroups.add(parent);
                }
                parent = parent.parent;
            }
        }

        const headerRowContainerCtrl = ctrlsSvc.getHeaderRowContainerCtrl();
        if (!headerRowContainerCtrl) {
            return;
        }

        for (const columnGroup of columnGroups) {
            const headerGroupCtrl = headerRowContainerCtrl.getHeaderCtrlForColumn(columnGroup) as
                HeaderGroupCellCtrl | undefined;
            headerGroupCtrl?.resizeLeafColumnsToFit(source);
        }
    }

    public autoSizeAllColumns(params: {
        skipHeader?: boolean;
        defaultMinWidth?: number;
        defaultMaxWidth?: number;
        columnLimits?: SizeColumnsToContentColumnLimits[];
        source?: ColumnEventType;
    }): void {
        if (this.shouldQueueResizeOperations) {
            this.pushResizeOperation(() => this.autoSizeAllColumns(params));
            return;
        }

        this.autoSizeCols({ colKeys: this.beans.visibleCols.allCols, ...params });
    }

    public addColumnAutosizeListeners(element: HTMLElement, column: AgColumn): () => void {
        const skipHeaderOnAutoSize = this.gos.get('skipHeaderOnAutoSize');

        const autoSizeColListener = () => {
            this.autoSizeColumn(column, 'uiColumnResized', skipHeaderOnAutoSize);
        };

        element.addEventListener('dblclick', autoSizeColListener);
        const touchListener = new TouchListener(element);
        touchListener.addEventListener('doubleTap', autoSizeColListener);

        return () => {
            element.removeEventListener('dblclick', autoSizeColListener);
            touchListener.destroy();
        };
    }

    public addColumnGroupResize(element: HTMLElement, columnGroup: AgColumnGroup, callback: () => void): () => void {
        const skipHeaderOnAutoSize = this.gos.get('skipHeaderOnAutoSize');

        const listener = () => {
            // get list of all the column keys we are responsible for
            const keys: string[] = [];
            const leafCols = columnGroup.getDisplayedLeafColumns();

            for (const column of leafCols) {
                // not all cols in the group may be participating with auto-resize
                if (!column.colDef.suppressAutoSize) {
                    keys.push(column.colId);
                }
            }

            if (keys.length > 0) {
                this.autoSizeCols({
                    colKeys: keys,
                    skipHeader: skipHeaderOnAutoSize,
                    stopAtGroup: columnGroup,
                    source: 'uiColumnResized',
                });
            }

            callback();
        };

        element.addEventListener('dblclick', listener);

        return () => element.removeEventListener('dblclick', listener);
    }

    // method will call itself if no available width. this covers if the grid
    // isn't visible, but is just about to be visible.
    public sizeColumnsToFitGridBody(
        params?: ISizeColumnsToFitParams & { colKeys?: ColKey[] },
        nextTimeout?: number
    ): void {
        if (!this.isAlive()) {
            return;
        }

        let availableWidth = getAvailableWidth(this.beans);

        // When all visible columns are pinned, cap the available width so the pinned sections
        // don't fill the entire viewport. Without this, the processUnpinnedColumns callback is triggered
        // and would asynchronously unpin columns — visually reversing their order.
        if (availableWidth > 0 && this.beans.visibleCols.centerCols.length === 0) {
            availableWidth = Math.max(availableWidth - MIN_CENTER_VIEWPORT_WIDTH, 0);
        }

        if (availableWidth > 0) {
            this.sizeColumnsToFit(availableWidth, 'sizeColumnsToFit', false, params);
            return;
        }

        if (nextTimeout === undefined) {
            window.setTimeout(() => {
                this.sizeColumnsToFitGridBody(params, 100);
            }, 0);
        } else if (nextTimeout === 100) {
            window.setTimeout(() => {
                this.sizeColumnsToFitGridBody(params, 500);
            }, 100);
        } else if (nextTimeout === 500) {
            // IMPORTANT! in gridCtrl we add content-visibility:auto `contentVisibilityAutoDelay` ms (default 1000) after
            // first rendering data to avoid breaking size-to-fit. We're relying on the maximum timeout here being less
            // than the default 1000ms. If you increase this timeout, update the default `contentVisibilityAutoDelay` too.
            window.setTimeout(() => {
                this.sizeColumnsToFitGridBody(params, -1);
            }, 500);
        } else {
            // Grid coming back with zero width, maybe the grid is not visible yet on the screen?
            this.warn(29);
        }
    }

    // called from api
    public sizeColumnsToFit(
        gridWidth: number,
        source: ColumnEventType = 'sizeColumnsToFit',
        silent?: boolean,
        params?: ISizeColumnsToFitParams & { colKeys?: ColKey[]; onlyScaleUp?: boolean; animate?: boolean }
    ): void {
        if (this.shouldQueueResizeOperations) {
            this.pushResizeOperation(() => this.sizeColumnsToFit(gridWidth, source, silent, params));
            return;
        }

        const animate = params?.animate ?? true;
        if (animate) {
            _setColumnWidthAnimation(this.beans, true);
        }
        try {
            this.fitColumnsToWidth(gridWidth, source, silent, params);
        } finally {
            if (animate) {
                _setColumnWidthAnimation(this.beans, false);
            }
        }
    }

    private fitColumnsToWidth(
        gridWidth: number,
        source: ColumnEventType,
        silent: boolean | undefined,
        params: FitColumnsParams | undefined
    ): void {
        const limitsMap: ColumnLimitsMap = Object.create(null);
        for (const { key, ...dimensions } of params?.columnLimits ?? []) {
            limitsMap[typeof key === 'string' ? key : key.getColId()] = dimensions;
        }

        // avoid divide by zero
        const allDisplayedColumns = this.beans.visibleCols.allCols;

        if (gridWidth <= 0 || !allDisplayedColumns.length) {
            return;
        }

        const currentTotalColumnWidth = getWidthOfColsInList(allDisplayedColumns);

        if (params?.onlyScaleUp && currentTotalColumnWidth > gridWidth) {
            return;
        }

        const doColumnsAlreadyFit = gridWidth === currentTotalColumnWidth;
        // if all columns fit, check they are within the min and max widths - if so, can quit early.
        if (doColumnsAlreadyFit && allColumnsWithinLimits(allDisplayedColumns, limitsMap, params)) {
            return;
        }

        const colsToSpread: AgColumn[] = [];
        const colsToNotSpread: AgColumn[] = [];

        for (const column of allDisplayedColumns) {
            const isIncluded = params?.colKeys?.some((key) => columnsMatch(column, key)) ?? true;
            if (column.colDef.suppressSizeToFit || !isIncluded) {
                colsToNotSpread.push(column);
            } else {
                colsToSpread.push(column);
            }
        }

        // make a copy of the cols that are going to be resized
        const colsToDispatchEventFor = colsToSpread.slice(0);

        const currentWidths = resetColumnWidths(colsToSpread, limitsMap, params, source);
        spreadColumnWidths(gridWidth, colsToSpread, colsToNotSpread, currentWidths, limitsMap, params, source);

        const visibleCols = this.beans.visibleCols;
        visibleCols.updateBodyWidths(source, visibleCols.setLeftValues());

        if (silent) {
            return;
        }

        dispatchColumnResizedEvent(this.eventSvc, colsToDispatchEventFor, true, source);
    }

    public applyAutosizeStrategy(): void {
        const { gos, colDelayRenderSvc } = this.beans;
        const autoSizeStrategy = gos.get('autoSizeStrategy');
        if (autoSizeStrategy?.type !== 'fitGridWidth' && autoSizeStrategy?.type !== 'fitProvidedWidth') {
            return;
        }

        // ensure things like aligned grids have linked first
        setTimeout(() => {
            if (!this.isAlive()) {
                return;
            }
            const type = autoSizeStrategy.type;
            if (this.continuousStrategy) {
                this.runContinuousFirstPass();
            } else if (type === 'fitGridWidth') {
                const { columnLimits: propColumnLimits, defaultMinWidth, defaultMaxWidth } = autoSizeStrategy;
                const columnLimits = propColumnLimits?.map(({ colId: key, minWidth, maxWidth }) => ({
                    key,
                    minWidth,
                    maxWidth,
                }));
                this.sizeColumnsToFitGridBody({
                    defaultMinWidth,
                    defaultMaxWidth,
                    columnLimits,
                });
            } else {
                this.sizeColumnsToFit(autoSizeStrategy.width, 'sizeColumnsToFit');
            }
            colDelayRenderSvc?.revealColumns(type);
        });
    }

    /**
     * `firstDataRendered` only fires once a row renders, so a model that settles with nothing to
     * display would otherwise leave the columns hidden forever. Reveal without auto-sizing: there is
     * nothing to measure; rows appearing later are sized by `onFirstDataRendered`, or a continuous strategy's triggers.
     */
    private revealOnEmptyModel(): void {
        const [removeListener] = this.addManagedEventListeners({
            modelUpdated: () => {
                if (this.beans.rowModel.getRowCount() > 0) {
                    return;
                }
                removeListener?.();
                this.continuousFirstPassPending = false;
                this.beans.colDelayRenderSvc?.revealColumns('fitCellContents');
            },
        });
    }

    private onFirstDataRendered(strategy: SizeColumnsToContentStrategy): void {
        const { colIds: colKeys, ...params } = strategy;
        // ensure render has finished
        setTimeout(() => {
            if (!this.isAlive()) {
                return;
            }
            const source = 'autosizeColumns';

            if (this.continuousStrategy) {
                this.runContinuousFirstPass();
            } else if (colKeys) {
                this.autoSizeCols({ ...params, source, colKeys });
            } else {
                this.autoSizeAllColumns({ ...params, source });
            }
            this.beans.colDelayRenderSvc?.revealColumns(params.type);
        });
    }

    /**
     * Registers the triggers for continuous sizing. Every strategy responds to data, column and grid-size
     * changes; only `fitCellContents` also responds to the viewport, since scrolling changes what can be
     * measured but not the arithmetic of the width-distribution strategies.
     */
    private initContinuousAutoSize(strategy: AutoSizeStrategy): void {
        const measuresContent = strategy.type === 'fitCellContents';
        if (measuresContent && !isContinuousSupported(this.gos)) {
            this.warn(328, { rowModel: this.gos.get('rowModelType') });
            return;
        }

        this.continuousStrategy = strategy;

        this.addManagedEventListeners({
            modelUpdated: (event: ModelUpdatedEvent) => {
                if (measuresContent || event.newData) {
                    this.scheduleContinuousAutoSize('dataChanged');
                }
            },
            paginationChanged: (event: PaginationChangedEvent) => {
                if (event.newPage || event.newPageSize) {
                    this.scheduleContinuousAutoSize('dataChanged');
                }
            },
            // neither an edit nor `rowNode.setData` need refresh the model, so they are not covered above
            cellValueChanged: () => this.scheduleContinuousAutoSize('dataChanged'),
            displayedColumnsChanged: (event: DisplayedColumnsChangedEvent) => {
                if (!WIDTH_WRITE_SOURCES.has(event.source)) {
                    this.scheduleContinuousAutoSize('columnsChanged');
                }
            },
            newColumnsLoaded: () => this.scheduleContinuousAutoSize('columnsChanged'),
            // a resize drag streams one event per frame, so it settles like a scroll does
            gridSizeChanged: () => this.scheduleDebouncedContinuousAutoSize('gridSizeChanged'),
            // a scrollbar appearing or disappearing changes the width there is to work with. A row count
            // change is the usual cause, and a transaction reports neither `newData` nor `newPage`, so for
            // the width-distribution strategies this is the only signal that one happened
            scrollVisibilityChanged: () => {
                if (this.isContinuousEcho()) {
                    return;
                }
                // mid-gesture the scrollbar transition is part of the resize, so it settles with it
                if (this.gridSizeSettling) {
                    this.scheduleDebouncedContinuousAutoSize('gridSizeChanged');
                } else {
                    this.scheduleContinuousAutoSize('gridSizeChanged');
                }
            },
        });

        // `rowNode.setData`/`updateData` and pinned-row replacements report per row, not through the model
        this.addManagedEventListeners({
            rowNodeDataChanged: () => this.scheduleContinuousAutoSize('dataChanged'),
        });

        if (!measuresContent || !strategy.shouldAutoSizeColumns) {
            // the width-distribution strategies are arithmetic over the current column set, so what is
            // scrolled into view cannot change their result
            return;
        }

        this.addManagedEventListeners({
            // horizontal virtualisation renders new columns, which are then measurable for the first time
            virtualColumnsChanged: () => this.scheduleDebouncedContinuousAutoSize('viewportChanged'),
            viewportChanged: () => this.scheduleDebouncedContinuousAutoSize('viewportChanged'),
            bodyScroll: (event: BodyScrollEvent) => {
                if (event.direction === 'horizontal') {
                    this.scheduleDebouncedContinuousAutoSize('viewportChanged');
                }
            },
        });
    }

    /**
     * Holds a re-size off until the triggers stop arriving, for the gestures that stream them — a scroll,
     * a resize drag. The reason is recorded as it arrives, so a gesture overlapping another still reports
     * the most significant of them once the run lands.
     */
    private scheduleDebouncedContinuousAutoSize(reason: AutoSizeReason): void {
        if (this.isContinuousEcho()) {
            return;
        }
        if (reason === 'gridSizeChanged') {
            this.gridSizeSettling = true;
        }
        this.addPendingReason(reason);
        this.runDebouncedContinuousAutoSize();
    }

    private addPendingReason(reason: AutoSizeReason): void {
        const pendingReasons = this.pendingReasons;
        if (pendingReasons) {
            pendingReasons.add(reason);
        } else {
            this.pendingReasons = new Set([reason]);
        }
    }

    private isContinuousEcho(): boolean {
        return this.continuousRunning || this.continuousEchoing;
    }

    /** The strategy's first pass sizes for every change since the grid started, so the triggers queued before it go. */
    private runContinuousFirstPass(): void {
        if (!this.continuousFirstPassPending) {
            return; // triggers never held back have sized the first rows already
        }
        this.continuousFirstPassPending = false;
        this.pendingReasons = null;
        this.runContinuousNow('dataChanged');
    }

    /** Coalesces every trigger in the current frame into at most one evaluation. */
    private scheduleContinuousAutoSize(reason?: AutoSizeReason): void {
        if (this.continuousFirstPassPending) {
            return;
        }
        if (reason) {
            this.addPendingReason(reason);
        }

        // a run in flight picks these up on completion, so no nested run may start
        if (this.continuousRunning || this.continuousFrameScheduled) {
            return;
        }

        this.continuousFrameScheduled = true;
        _requestAnimationFrame(this.beans, () => {
            this.continuousFrameScheduled = false;
            if (this.isAlive()) {
                this.runContinuousAutoSize();
            }
        });
    }

    private runContinuousAutoSize(): void {
        if (!this.pendingReasons?.size) {
            return;
        }
        const pendingReasons = this.pendingReasons;
        this.pendingReasons = null;
        this.runContinuousNow(CONTINUOUS_REASON_PRIORITY.find((candidate) => pendingReasons.has(candidate))!);
    }

    /**
     * The one guarded path to a continuous re-size: the initial strategy pass uses it too, so the callback
     * gets to veto that pass and it cannot overlap a trigger that has already started one.
     */
    private runContinuousNow(reason: AutoSizeReason): void {
        const strategy = this.continuousStrategy;
        if (!strategy || this.continuousRunning) {
            return;
        }

        // an unlaid-out grid measures nothing and has no width to distribute. `fitProvidedWidth` depends on
        // neither, so it still runs; the others retry on the same escalating schedule as the one-shot
        // `fitGridWidth` pass, so a grid that is hidden when the trigger arrives is still sized once shown.
        if (strategy.type !== 'fitProvidedWidth' && getAvailableWidth(this.beans) <= 0) {
            this.retryContinuousWhenSized(reason);
            return;
        }
        this.continuousRetries = 0;

        const candidates = this.getAutoSizeCandidates(strategy);
        if (!candidates.length) {
            return;
        }
        const callback = strategy.shouldAutoSizeColumns;
        if (callback) {
            let shouldAutoSize: boolean;
            try {
                shouldAutoSize = callback(_addGridCommonParams(this.gos, { reason, columns: candidates }));
            } catch (error) {
                // dropped rather than retried, so a throwing callback cannot wedge the frame
                this.warn(329, { error });
                return;
            }
            if (!shouldAutoSize) {
                return;
            }
        }

        this.continuousRunning = true;
        this.reapplyStrategy(strategy, candidates).then(
            () => this.onContinuousAutoSizeComplete(),
            () => this.onContinuousAutoSizeComplete()
        );
    }

    /** Re-runs the configured strategy over `candidates`, leaving every other column at its current width. */
    private reapplyStrategy(strategy: AutoSizeStrategy, candidates: AgColumn[]): Promise<unknown> {
        const type = strategy.type;
        if (type === 'fitCellContents') {
            const { skipHeader, defaultMinWidth, defaultMaxWidth, columnLimits, scaleUpToFitGridWidth } = strategy;
            return this.autoSizeColsAsync({
                colKeys: candidates,
                skipHeader,
                defaultMinWidth,
                defaultMaxWidth,
                columnLimits,
                scaleUpToFitGridWidth,
                source: 'autosizeColumns',
            }).then((cols) => this.dispatchAutoSized(cols));
        }

        if (type === 'fitProvidedWidth') {
            this.sizeColumnsToFit(strategy.width, 'sizeColumnsToFit', false, { colKeys: candidates });
        } else {
            const { defaultMinWidth, defaultMaxWidth, columnLimits } = strategy;
            this.sizeColumnsToFitGridBody({
                defaultMinWidth,
                defaultMaxWidth,
                colKeys: candidates,
                columnLimits: columnLimits?.map(({ colId, minWidth, maxWidth }) => ({
                    key: colId,
                    minWidth,
                    maxWidth,
                })),
            });
        }
        return Promise.resolve();
    }

    /** Re-tries a re-size that found no width, on an escalating schedule, then gives up. */
    private retryContinuousWhenSized(reason: AutoSizeReason): void {
        const delay = CONTINUOUS_RETRY_DELAYS[this.continuousRetries];
        // one chain at a time: a trigger arriving mid-wait is covered by the retry already pending
        if (delay === undefined || this.continuousRetryScheduled) {
            return;
        }
        this.continuousRetries++;
        this.continuousRetryScheduled = true;
        window.setTimeout(() => {
            this.continuousRetryScheduled = false;
            if (this.isAlive()) {
                this.runContinuousNow(reason);
            }
        }, delay);
    }

    private onContinuousAutoSizeComplete(): void {
        this.continuousRunning = false;
        this.continuousEchoing = true;
        _requestAnimationFrame(this.beans, () => {
            this.continuousEchoing = false;
        });

        if (this.pendingReasons?.size && this.isAlive()) {
            // re-enter through the scheduler rather than recursing, so the follow-up still gets its own frame
            const reasons = this.pendingReasons;
            this.pendingReasons = null;
            for (const reason of reasons) {
                this.scheduleContinuousAutoSize(reason);
            }
        }
    }

    /**
     * The columns continuous sizing is allowed to change. Excludes columns whose width is owned by the
     * developer or user, plus everything the measurement pipeline cannot or must not size.
     */
    private getAutoSizeCandidates(strategy: AutoSizeStrategy): AgColumn[] {
        const { colModel, visibleCols } = this.beans;
        const measuresContent = strategy.type === 'fitCellContents';
        const colIds = measuresContent ? strategy.colIds : undefined;
        const cols = colIds ? colIds.map((colId) => colModel.getCol(colId)) : visibleCols.allCols;

        const candidates: AgColumn[] = [];
        for (let i = 0, len = cols.length; i < len; ++i) {
            const col = cols[i];
            if (!col || col.isUserSized() || isSpecialCol(col)) {
                continue;
            }
            // the two suppress flags govern different operations: measurement vs grid-width distribution
            const colDef = col.colDef;
            if (measuresContent ? colDef.suppressAutoSize : colDef.suppressSizeToFit) {
                continue;
            }
            const flex = col.flex;
            if (flex != null && flex > 0) {
                continue;
            }
            candidates.push(col);
        }
        return candidates;
    }

    public processResizeOperations(): void {
        this.shouldQueueResizeOperations = false;
        const operations = this.resizeOperationQueue;
        this.resizeOperationQueue = [];
        for (let i = 0, len = operations.length; i < len; ++i) {
            operations[i]();
        }
    }

    public pushResizeOperation(func: () => void): void {
        this.resizeOperationQueue.push(func);
    }

    public override destroy(): void {
        this.continuousStrategy = null;
        this.pendingReasons = null;
        this.resizeOperationQueue.length = 0;
        super.destroy();
    }
}

/** Sets the auto-sized widths, true when one changed; with `pinnedLimit`, pinned columns grow only into the room left
 *  once the shrinking ones have freed theirs, as the pinned widths update only when the columns refresh. */
function setAutoSizedWidths(
    columns: AgColumn[],
    widths: number[],
    source: ColumnEventType,
    pinnedLimit: PinnedColumnService | undefined
): boolean {
    let changed = false;
    let freed = 0;
    for (let i = 0, len = columns.length; i < len; ++i) {
        const column = columns[i];
        const actualWidth = column.actualWidth;
        const width = widths[i];
        const limited = pinnedLimit !== undefined && column.pinnedLane !== 1;
        if (limited && width > actualWidth) {
            continue;
        }
        column.setActualWidth(width, source);
        // the width taken, not asked: the column's own bounds win over the auto-size limits
        const taken = column.actualWidth - actualWidth;
        changed ||= taken !== 0;
        freed -= limited ? taken : 0;
    }
    if (!pinnedLimit) {
        return changed;
    }
    // clamped after crediting what was freed, so the freed width first pays off any overflow
    let room = pinnedLimit.getPinnedRoom(freed);
    for (let i = 0, len = columns.length; i < len; ++i) {
        const column = columns[i];
        const actualWidth = column.actualWidth;
        const width = widths[i];
        if (column.pinnedLane === 1 || width <= actualWidth) {
            continue;
        }
        column.setActualWidth(actualWidth + Math.min(width - actualWidth, room), source);
        const taken = column.actualWidth - actualWidth;
        changed ||= taken !== 0;
        room -= taken;
    }
    return changed;
}

/** returns the width we can set to this col, taking into consideration min and max widths */
function normaliseColumnWidth(
    column: AgColumn,
    newWidth: number,
    limits: { minWidth?: number; maxWidth?: number } = {}
): number {
    const minWidth = limits.minWidth ?? column.minWidth;

    if (newWidth < minWidth) {
        newWidth = minWidth;
    }

    const maxWidth = limits.maxWidth ?? column.maxWidth;
    if (newWidth > maxWidth) {
        newWidth = maxWidth;
    }

    return newWidth;
}

/** The Viewport Row Model never renders a measurable cell set, so content measurement cannot be repeated. */
function isContinuousSupported(gos: GridOptionsService): boolean {
    return gos.get('rowModelType') !== 'viewport';
}

function getAvailableWidth({ ctrlsSvc, scrollVisibleSvc }: BeanCollection): number {
    const gridBodyCtrl = ctrlsSvc.getGridBodyCtrl();
    const removeScrollWidth = scrollVisibleSvc.isVerticalScrollShowing();
    const scrollWidthToRemove = removeScrollWidth ? (scrollVisibleSvc.getScrollbarWidth() ?? 0) : 0;
    // bodyViewportWidth should be calculated from eGridBody, not eBodyViewport
    // because we change the width of the bodyViewport to hide the real browser scrollbar
    const bodyViewportWidth = _getInnerWidth(gridBodyCtrl.eGridBody);
    return bodyViewportWidth - scrollWidthToRemove;
}

type ColumnLimitsMap = { [colId: string]: Omit<IColumnLimit, 'key'> };
type FitColumnsParams = ISizeColumnsToFitParams & { colKeys?: ColKey[]; onlyScaleUp?: boolean };

function allColumnsWithinLimits(
    columns: AgColumn[],
    limitsMap: ColumnLimitsMap,
    params: FitColumnsParams | undefined
): boolean {
    return columns.every((column) => {
        if (column.colDef.suppressSizeToFit) {
            return true;
        }
        const widthOverride = limitsMap?.[column.colId];
        const minWidth = widthOverride?.minWidth ?? params?.defaultMinWidth;
        const maxWidth = widthOverride?.maxWidth ?? params?.defaultMaxWidth;
        const colWidth = column.actualWidth;
        return (minWidth == null || colWidth >= minWidth) && (maxWidth == null || colWidth <= maxWidth);
    });
}

function resetColumnWidths(
    colsToSpread: AgColumn[],
    limitsMap: ColumnLimitsMap,
    params: FitColumnsParams | undefined,
    source: ColumnEventType
): Partial<Record<string, number>> {
    const currentWidths: Partial<Record<string, number>> = Object.create(null);

    // resetting cols to their original width makes the sizeColumnsToFit more deterministic,
    // rather than depending on the current size of the columns. most users call sizeColumnsToFit
    // immediately after grid is created, so will make no difference. however if application is calling
    // sizeColumnsToFit repeatedly (eg after column group is opened / closed repeatedly) we don't want
    // the columns to start shrinking / growing over time.
    for (const column of colsToSpread) {
        if (params?.onlyScaleUp) {
            // When `onlyScaleUp`, we store the current widths to act as a true minimum because we don't
            // want any columns to get smaller
            currentWidths[column.colId] = column.actualWidth;
        }
        // a scale-up spreads from the auto-sized width of a column with no width of its own, so the
        // auto-sized ratios are kept rather than every such column growing from the same default width
        const { width, initialWidth } = column.colDef;
        if (!params?.onlyScaleUp || width != null || initialWidth != null) {
            column.resetActualWidth(source);
        }

        const widthOverride = limitsMap?.[column.colId];
        const minOverride = widthOverride?.minWidth ?? params?.defaultMinWidth ?? -Infinity;
        const maxOverride = widthOverride?.maxWidth ?? params?.defaultMaxWidth ?? Infinity;

        const colWidth = column.actualWidth;
        const targetWidth = _clamp(colWidth, minOverride, maxOverride);

        if (targetWidth != colWidth) {
            column.setActualWidth(targetWidth, source);
        }
    }

    return currentWidths;
}

function spreadColumnWidths(
    gridWidth: number,
    colsToSpread: AgColumn[],
    colsToNotSpread: AgColumn[],
    currentWidths: Partial<Record<string, number>>,
    limitsMap: ColumnLimitsMap,
    params: FitColumnsParams | undefined,
    source: ColumnEventType
): void {
    let finishedResizing = false;
    while (!finishedResizing) {
        finishedResizing = spreadColumnWidthsPass(
            gridWidth,
            colsToSpread,
            colsToNotSpread,
            currentWidths,
            limitsMap,
            params,
            source
        );
    }
}

/** Returns `false` when a column hit its min or max width and left the spread, so another pass is needed. */
function spreadColumnWidthsPass(
    gridWidth: number,
    colsToSpread: AgColumn[],
    colsToNotSpread: AgColumn[],
    currentWidths: Partial<Record<string, number>>,
    limitsMap: ColumnLimitsMap,
    params: FitColumnsParams | undefined,
    source: ColumnEventType
): boolean {
    const availablePixels = gridWidth - getWidthOfColsInList(colsToNotSpread);
    if (availablePixels <= 0) {
        // no width, set everything to minimum
        for (const column of colsToSpread) {
            const newWidth = limitsMap?.[column.colId]?.minWidth ?? params?.defaultMinWidth ?? column.minWidth;
            column.setActualWidth(newWidth, source);
        }
        return true;
    }

    const moveToNotSpread = (column: AgColumn) => {
        _removeFromArray(colsToSpread, column);
        colsToNotSpread.push(column);
    };

    let finishedResizing = true;
    const scale = availablePixels / getWidthOfColsInList(colsToSpread);
    // we set the pixels for the last col based on what's left, as otherwise
    // we could be a pixel or two short or extra because of rounding errors.
    let pixelsForLastCol = availablePixels;
    // backwards through loop, as we are removing items as we go
    for (let i = colsToSpread.length - 1; i >= 0; i--) {
        const column = colsToSpread[i];

        const id = column.colId;
        const prevWidth = currentWidths[id];
        const widthOverride = limitsMap?.[id];
        const minOverride = widthOverride?.minWidth ?? params?.defaultMinWidth ?? prevWidth;
        const maxOverride = widthOverride?.maxWidth ?? params?.defaultMaxWidth;
        const minWidth = Math.max(minOverride ?? -Infinity, column.minWidth);
        const maxWidth = Math.min(maxOverride ?? Infinity, column.maxWidth);
        let newWidth = Math.round(column.actualWidth * scale);

        if (newWidth < minWidth) {
            newWidth = minWidth;
            moveToNotSpread(column);
            finishedResizing = false;
        } else if (newWidth > maxWidth) {
            newWidth = maxWidth;
            moveToNotSpread(column);
            finishedResizing = false;
        } else if (i === 0) {
            // if this is the last column
            newWidth = pixelsForLastCol;
        }

        column.setActualWidth(newWidth, source);
        pixelsForLastCol -= newWidth;
    }
    return finishedResizing;
}

function columnsMatch(column: AgColumn, key: ColKey): boolean {
    return column === key || column.colId == key || column.colDef === key;
}
