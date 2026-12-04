import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { CtrlsService } from '../ctrlsService';
import type { AgColumn } from '../entities/agColumn';
import type { AgColumnGroup } from '../entities/agColumnGroup';
import { edgeLeafColumn, isColumnGroup } from '../entities/agColumnGroup';
import type { ColumnEventType } from '../events';
import type { ScrollVisibleService } from '../gridBodyComp/scrollVisibleService';
import { _isGroupHideColumnsUntilExpanded, _isRowNumbers } from '../gridOptionsUtils';
import type { RowAutoHeightService } from '../rendering/row/rowAutoHeightService';
import type { RowRenderer } from '../rendering/rowRenderer';
import type { ColumnFlexService } from './columnFlexService';
import type { ColumnGroupService } from './columnGroups/columnGroupService';
import type { ColumnModel } from './columnModel';
import type { ColumnViewportService } from './columnViewportService';
import { GroupInstanceIdCreator } from './groupInstanceIdCreator';

/** Per-section total pixel widths (left-pinned, centre body, right-pinned). */
type SectionWidths = { left: number; center: number; right: number };

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class VisibleColsService extends BeanStub implements NamedBean {
    beanName = 'visibleCols' as const;

    private colModel: ColumnModel;
    private colGroupSvc: ColumnGroupService;
    private colViewport: ColumnViewportService;
    private ctrlsSvc: CtrlsService;
    private colFlex?: ColumnFlexService;
    private rowRenderer: RowRenderer;
    private rowAutoHeight?: RowAutoHeightService;
    private scrollVisibleSvc: ScrollVisibleService;
    /** The `allColsIndex` of the last displayed centre col with `flex > 0`, -1 when none, counted per layout. */
    public lastFlexIndex = -1;

    // tree of columns to be displayed for each section
    public treeLeft: (AgColumn | AgColumnGroup)[] = [];
    public treeRight: (AgColumn | AgColumnGroup)[] = [];
    public treeCenter: (AgColumn | AgColumnGroup)[] = [];

    public leftCols: AgColumn[] = [];
    public rightCols: AgColumn[] = [];
    public centerCols: AgColumn[] = [];
    /** `leftCols + centerCols + rightCols` (RTL: right + center + left). */
    public allCols: AgColumn[] = [];

    /** `allCols` with `colDef.autoHeight`. Reused across refreshes to stay warm. */
    public readonly autoHeightCols: AgColumn[] = [];

    /** How many displayed columns have `colDef.colSpan`, sizing a row's colSpans cache; while not 0, rows can differ
     *  in the cells they draw. */
    public colSpanColCount = 0;

    /** `allCols` with a legacy `colDef.rowSpan`, whose cells re-read it as their row's data changes. */
    public readonly rowSpanCols: AgColumn[] = [];

    /** Number of header rows to render, accounting for group depth + padding rules. */
    public headerGroupRowCount: number = 0;

    /** Section widths, set when the layout sums them; a resize sees its own only once its layout runs. */
    public bodyWidth = 0;
    public leftWidth = 0;
    public rightWidth = 0;

    /** Bumped once per pass that restamps the column lefts, so anything derived from where the columns
     *  are can tell whether it is looking at the same layout without re-deriving it. */
    public layoutVersion = 0;
    /** `rowCtrlsMade` at the latest layout owing the body cells a walk: a row made later drew its cells laid out. */
    private layoutRowsMade = 0;
    /** Bumped by a pass that moves, resizes, shows or hides a displayed column: what an animation slides. */
    public layoutChangeVersion = 0;
    /** `layoutChangeVersion` at the last scrollbar check a layout asked for. */
    private scrollCheckedLayoutVersion = -1;
    /** The pass moved a column (a rebuild from its reported left, a resize from its last left) or the displayed set. */
    private layoutChanged = false;

    /** The source of the first layout made inside a column update, whose layout events wait for its end. */
    private pendingLayoutSource: ColumnEventType | null = null;
    /** The `LAYOUT_EVENT_FLAG_*` grid events a column update's end raises, once each however many layouts it made. */
    private pendingLayoutEvents = 0;
    /** The pending grid events already dispatched before the rows refresh of their update; their work follows it. */
    private dispatchedLayoutEvents = 0;
    /** The source of the first {@link markLayoutOwed} of the open update, until a layout makes it. */
    private layoutOwedSource: ColumnEventType | null = null;
    /** The source of the `columnEverythingChanged` the open update owes. */
    private everythingSource: ColumnEventType | null = null;

    /** Bumped when the displayed columns, their lanes, an `aria-colindex` or the colDefs change: its caches' key. */
    public displayedColsVersion = 0;
    /** As `displayedColsVersion`, not bumped by new colDefs: what a body cell's `aria-colindex` and edges read. */
    public displayedOrderVersion = 0;
    /** What `displayedColsVersion` was last bumped for, kept as `allCols` while the columns match. */
    private versionedCols: AgColumn[] = [];
    /** A column `joinCols` placed differs from `versionedCols` at its index. */
    private displayedColsMoved = false;
    /** A hidden column moved past a displayed one changes the span `aria-colspan` reports, and nothing displayed. */
    private ariaColIndexesMoved = false;
    private versionedLeftCount = 0;
    private versionedRightCount = 0;
    private versionedColDefsVersion = -1;

    /** The pinned-edge cols, so `setPinnedEdges` swaps the roles in O(1). */
    private lastLeftPinnedCol: AgColumn | null = null;
    private firstRightPinnedCol: AgColumn | null = null;
    /** The columns that gained or lost a pinned edge since the body cells were last laid out; `null`: none. */
    private movedPinnedEdgeCols: (AgColumn | null)[] | null = null;

    public wireBeans(beans: BeanCollection): void {
        this.colModel = beans.colModel;
        this.colGroupSvc = beans.colGroupSvc;
        this.colViewport = beans.colViewport;
        this.ctrlsSvc = beans.ctrlsSvc;
        this.colFlex = beans.colFlex;
        this.rowRenderer = beans.rowRenderer;
        this.rowAutoHeight = beans.rowAutoHeight;
        this.scrollVisibleSvc = beans.scrollVisibleSvc;
    }

    /** `keepTrees=true` reuses the trees; valid only when liveCols are unchanged (group toggle, width autosize).
     *  Returns the columns the flex pass sized, when one ran. */
    public refresh(refreshSource: ColumnEventType, keepTrees: boolean): AgColumn[] | undefined {
        // an owed layout keeps its first source and rebuilds the trees
        const owedSource = this.layoutOwedSource;
        this.layoutOwedSource = null;
        const source = owedSource ?? refreshSource;
        const skipTreeBuild = owedSource === null && keepTrees;
        const { colFlex, colModel, ctrlsSvc } = this;
        if (!skipTreeBuild) {
            this.buildTrees();
        }

        // One top-down DFS per section: computes `displayedChildren` and collects displayed leaves.
        const treeLeft = this.treeLeft;
        const treeCenter = this.treeCenter;
        const treeRight = this.treeRight;
        let leftCols: AgColumn[];
        let centerCols: AgColumn[];
        let rightCols: AgColumn[];
        if (colModel.colsTreeDepth === 0) {
            // Depth 0: trees are flat leaf lists; reuse directly (the DFS would only copy).
            leftCols = treeLeft as AgColumn[];
            centerCols = treeCenter as AgColumn[];
            rightCols = treeRight as AgColumn[];
        } else {
            leftCols = [];
            centerCols = [];
            rightCols = [];
            for (let i = 0, len = treeLeft.length; i < len; ++i) {
                collectLeaves(treeLeft[i], null, leftCols);
            }
            for (let i = 0, len = treeCenter.length; i < len; ++i) {
                collectLeaves(treeCenter[i], null, centerCols);
            }
            for (let i = 0, len = treeRight.length; i < len; ++i) {
                collectLeaves(treeRight[i], null, rightCols);
            }
        }
        // Replaced, never mutated in place: `colViewport` detects a changed render set by comparing
        // against the array it last kept, so an in-place edit would read as unchanged forever.
        this.leftCols = leftCols;
        this.centerCols = centerCols;
        this.rightCols = rightCols;

        const colsVersionBefore = this.displayedColsVersion;
        const widths = this.joinCols();
        // set before anything is drawn or told, so a cell drawn now and a listener's own refresh both see them
        this.setPinnedEdges(leftCols, rightCols);

        // Run flex sizing when a flex col exists OR cols await a flex-then-reveal pass
        // (a "had flex" → "no flex" transition still needs the reveal).
        const runFlex = this.lastFlexIndex >= 0 || colFlex?.columnsHidden;
        let flexedCols: AgColumn[] | undefined;
        if (runFlex) {
            // colFlex's cached viewport width only updates on DOM resize, but pinning changes centre
            // width without one — so derive centre width from the just-set section totals.
            const viewportWidth = ctrlsSvc?.getGridBodyCtrl()?.getViewportWidthWithoutScrollbar();
            let centerWidth: number | undefined;
            if (viewportWidth != null) {
                const width = viewportWidth - widths.left - widths.right;
                centerWidth = Math.max(width, 0);
            }
            flexedCols = colFlex?.refreshFlexedColumns({ viewportWidth: centerWidth });
            if (flexedCols?.length) {
                // the flex pass resizes centre columns only: the pinned sections keep their lefts and totals
                widths.center = this.setLeftsLeftToRight(centerCols);
            }
        }
        this.setLeftValuesOfGroups();
        // new definitions or displayed columns move header cells, group ones too, though no leaf left moved
        const headersMoved = this.displayedColsVersion !== colsVersionBefore;
        const widthEvents = this.layoutBodyWidths(widths, headersMoved);

        this.rowAutoHeight?.requestCheckAutoHeight();
        this.dispatchLayoutEvents(source, LAYOUT_EVENT_FLAG_DISPLAYED_COLUMNS | widthEvents);
        return flexedCols;
    }

    /** {@link refresh} with the trees rebuilt, owed to the caller's update's settle pass or a {@link flushLayout}. */
    public markLayoutOwed(source: ColumnEventType): void {
        this.layoutOwedSource ??= source;
    }

    /** Makes the layout {@link markLayoutOwed} owes, for a reader of the columns' layout. */
    public flushLayout(): void {
        const owedSource = this.layoutOwedSource;
        if (owedSource === null) {
            return;
        }
        this.refresh(owedSource, false);
    }

    /** Lays out the widths a resize, a fit or a flex pass set, in the caller's column update. */
    public updateBodyWidths(source: ColumnEventType): void {
        const left = this.setLeftsLeftToRight(this.leftCols);
        const right = this.setLeftsLeftToRight(this.rightCols);
        const center = this.setLeftsLeftToRight(this.centerCols);
        this.setLeftValuesOfGroups();
        this.dispatchLayoutEvents(source, this.layoutBodyWidths({ left, center, right }, false));
    }

    /** Lays out the section totals and header cells; returns the width bit, else the bits the cells owe, or 0 */
    private layoutBodyWidths(widths: SectionWidths, cellsMoved: boolean): number {
        // Above the comparison below: a move restamps the lefts and leaves all three totals unchanged.
        ++this.layoutVersion;

        const newBodyWidth = widths.center;
        const newLeftWidth = widths.left;
        const newRightWidth = widths.right;

        const widthsKept =
            this.bodyWidth === newBodyWidth && this.leftWidth === newLeftWidth && this.rightWidth === newRightWidth;
        const layoutChanged = this.layoutChanged;
        this.layoutChanged = false;
        if (layoutChanged || !widthsKept) {
            ++this.layoutChangeVersion;
        }
        if (widthsKept) {
            // the section totals are kept: a layout change or a cell move still shifts the lefts
            if (layoutChanged || cellsMoved) {
                this.ctrlsSvc.getHeaderRowContainerCtrl()?.refreshCellPositions(false);
                return this.colViewport.checkViewportColumns()
                    ? LAYOUT_EVENT_FLAG_CELL_POSITIONS | LAYOUT_EVENT_FLAG_VIRTUAL_COLUMNS
                    : LAYOUT_EVENT_FLAG_CELL_POSITIONS;
            }
            return 0;
        }
        const pinnedWidthsChanged = this.leftWidth !== newLeftWidth || this.rightWidth !== newRightWidth;
        this.bodyWidth = newBodyWidth;
        this.leftWidth = newLeftWidth;
        this.rightWidth = newRightWidth;
        const ctrlsSvc = this.ctrlsSvc;
        ctrlsSvc.getHeaderRowContainerCtrl()?.refreshCellPositions(true);

        const gridBodyCtrl = ctrlsSvc.getGridBodyCtrl();
        if (gridBodyCtrl) {
            if (pinnedWidthsChanged) {
                gridBodyCtrl.onPinnedWidthChanged();
            }
            gridBodyCtrl.updateWidths();
            // the rows keep their old widths until the layout events lay them out, so a browser has not clamped yet
            const scrollLeft =
                this.colViewport.getScrollPosition() === 0 ? undefined : gridBodyCtrl.getClampedHorizontalScrollLeft();
            gridBodyCtrl.scrollFeature.onDisplayedColumnsWidthChanged(scrollLeft);
            gridBodyCtrl.updateColumnViewport(false, scrollLeft ?? 0);
        }
        return LAYOUT_EVENT_FLAG_DISPLAYED_WIDTHS;
    }

    /** The rendered columns changed with the layout: their cells are laid out and told with its other events. */
    public onVirtualColumnsChanged(): void {
        this.dispatchLayoutEvents(null, LAYOUT_EVENT_FLAG_VIRTUAL_COLUMNS);
    }

    /** `gridEvents`, then column and group layout events (none for a `null` source), now or at the update's end. */
    private dispatchLayoutEvents(source: ColumnEventType | null, gridEvents: number): void {
        if (gridEvents !== 0) {
            this.layoutRowsMade = this.rowRenderer.rowCtrlsMade;
        }
        if (this.beans.syncSvc.updateDepth === 0) {
            this.raiseGridLayoutEvents(source, gridEvents);
            this.raiseColLayoutEvents(source);
        } else {
            // the first layout's: a nested or listener-made layout joins the update, it does not relabel it
            this.pendingLayoutSource ??= source;
            this.pendingLayoutEvents |= gridEvents;
            // a layout after the early dispatch is told again
            this.dispatchedLayoutEvents &= ~gridEvents;
        }
    }

    /** Call inside a column update: owes `columnEverythingChanged`, raised after its `displayedColumnsChanged`. */
    public stageEverythingChanged(source: ColumnEventType): void {
        this.everythingSource ??= source;
    }

    /** Whether grid layout events are owed: deferred by the open column update, or left by a throw out of one. */
    public isGridLayoutOwed(): boolean {
        return this.pendingLayoutEvents !== 0 || this.layoutOwedSource !== null || this.everythingSource !== null;
    }

    /** Makes the owed layout, raises the grid layout events the update deferred; its columns' own wait for its end. */
    public raiseDeferredGridLayoutEvents(): void {
        if (this.isLayoutSettled()) {
            return;
        }
        this.flushLayout();
        const gridEvents = this.pendingLayoutEvents;
        this.pendingLayoutEvents = 0;
        this.raiseGridLayoutEvents(this.pendingLayoutSource, gridEvents);
        this.raiseEverythingChanged();
    }

    /** Makes the owed layout, raises every layout event a column update deferred: call once it has ended. */
    public raiseDeferredLayoutEvents(): void {
        if (this.pendingLayoutSource === null && this.isLayoutSettled()) {
            return;
        }
        this.flushLayout();
        const source = this.pendingLayoutSource;
        const gridEvents = this.pendingLayoutEvents;
        this.pendingLayoutSource = null;
        this.pendingLayoutEvents = 0;
        this.raiseGridLayoutEvents(source, gridEvents);
        this.raiseColLayoutEvents(source);
        this.raiseEverythingChanged();
    }

    /** The update's pending layout events, before its `modelUpdated`; the work they report follows the rows' draw. */
    public dispatchPendingLayoutEvents(): void {
        const gridEvents = this.pendingLayoutEvents & ~this.dispatchedLayoutEvents;
        const eventSvc = this.eventSvc;
        if ((gridEvents & LAYOUT_EVENT_FLAG_VIRTUAL_COLUMNS) !== 0) {
            eventSvc.dispatchEvent({ type: 'virtualColumnsChanged', afterScroll: false });
        }
        const source = this.pendingLayoutSource;
        if (source !== null && (gridEvents & LAYOUT_EVENT_FLAG_DISPLAYED_COLUMNS) !== 0) {
            eventSvc.dispatchEvent({ type: 'displayedColumnsChanged', source });
        }
        this.dispatchedLayoutEvents |= gridEvents;
        this.raiseEverythingChanged();
    }

    /** Whether no layout is owed and no layout event is left to raise or to forget. */
    private isLayoutSettled(): boolean {
        return (
            this.layoutOwedSource === null &&
            this.pendingLayoutEvents === 0 &&
            this.dispatchedLayoutEvents === 0 &&
            this.movedPinnedEdgeCols === null &&
            this.everythingSource === null
        );
    }

    private raiseEverythingChanged(): void {
        const source = this.everythingSource;
        if (source !== null) {
            this.everythingSource = null;
            this.eventSvc.dispatchEvent({ type: 'columnEverythingChanged', source });
        }
    }

    private raiseGridLayoutEvents(source: ColumnEventType | null, gridEvents: number): void {
        const dispatched = this.dispatchedLayoutEvents;
        this.dispatchedLayoutEvents = 0;
        if (gridEvents === 0 && this.movedPinnedEdgeCols === null) {
            return; // an update that laid nothing out: every step below reads one of the two
        }
        const widthsChanged = (gridEvents & LAYOUT_EVENT_FLAG_DISPLAYED_WIDTHS) !== 0;
        const eventSvc = this.eventSvc;
        // a displayed change always has its source: `refresh` and `updateBodyWidths` pass one, the first kept
        const displayedChanged = source !== null && (gridEvents & LAYOUT_EVENT_FLAG_DISPLAYED_COLUMNS) !== 0;
        const renderedChanged = (gridEvents & LAYOUT_EVENT_MASK_RENDERED_COLUMNS) !== 0;
        const positionsChanged = (gridEvents & LAYOUT_EVENT_FLAG_CELL_POSITIONS) !== 0;
        const pinnedEdgeCols = this.movedPinnedEdgeCols;
        if (renderedChanged || positionsChanged || widthsChanged || pinnedEdgeCols !== null) {
            if (renderedChanged) {
                const headerRows = this.ctrlsSvc.getHeaderRowContainerCtrl();
                if (displayedChanged) {
                    // the walk of a displayed change takes what the header cells have not followed
                    const syncSvc = this.beans.syncSvc;
                    const taken = syncSvc.changes.takeHeaderChanges();
                    try {
                        syncSvc.refreshFilterColumnNames(taken);
                        headerRows?.layOutHeaderCells(taken, source);
                    } catch (e) {
                        syncSvc.changes.restoreHeaderChanges(taken);
                        // the layout stays owed: a settle pass, update end or options call lays the cells out
                        this.pendingLayoutSource ??= source;
                        this.pendingLayoutEvents |= gridEvents;
                        this.dispatchedLayoutEvents |= dispatched;
                        throw e;
                    }
                } else {
                    headerRows?.onVirtualColumnsChanged(false);
                }
            }
            this.movedPinnedEdgeCols = null;
            // the body cells the whole update moved, re-rendered or re-edged, in one walk of the rows
            this.rowRenderer.layOutCells(
                displayedChanged,
                renderedChanged,
                positionsChanged,
                widthsChanged,
                pinnedEdgeCols,
                this.layoutRowsMade
            );
            if ((gridEvents & ~dispatched & LAYOUT_EVENT_FLAG_VIRTUAL_COLUMNS) !== 0) {
                eventSvc.dispatchEvent({ type: 'virtualColumnsChanged', afterScroll: false });
            }
        }
        // the scrollbars follow only a column moved, resized, shown or hidden, or a new header height
        const layoutChangeVersion = this.layoutChangeVersion;
        if (widthsChanged || (displayedChanged && layoutChangeVersion !== this.scrollCheckedLayoutVersion)) {
            this.scrollCheckedLayoutVersion = layoutChangeVersion;
            this.scrollVisibleSvc.refresh();
        }
        if (displayedChanged) {
            this.ctrlsSvc.get('gridHeaderCtrl')?.onDisplayedColumnsChanged();
            if ((dispatched & LAYOUT_EVENT_FLAG_DISPLAYED_COLUMNS) === 0) {
                eventSvc.dispatchEvent({ type: 'displayedColumnsChanged', source });
            }
        }
    }

    private raiseColLayoutEvents(source: ColumnEventType | null): void {
        if (source === null) {
            return;
        }
        const colModel = this.colModel;
        dispatchColLayoutEvents(colModel.colsList, source);
        // the primary columns are parked out of `colsList` while pivoting, and can still be resized
        if (colModel.showingPivotResult) {
            dispatchColLayoutEvents(colModel.colDefList, source);
        }
        // with no groups the trees hold only columns
        if (colModel.colsTreeDepth !== 0) {
            dispatchGroupLayoutEvents(this.treeLeft);
            dispatchGroupLayoutEvents(this.treeCenter);
            dispatchGroupLayoutEvents(this.treeRight);
        }
    }

    /** The header height changed: the next layout's raise checks the scrollbars, whatever moved. */
    public invalidateScrollCheck(): void {
        this.scrollCheckedLayoutVersion = -1;
    }

    private setLeftValuesOfGroups(): void {
        if (this.colModel.colsTreeDepth !== 0) {
            setGroupLefts(this.treeLeft);
            setGroupLefts(this.treeRight);
            setGroupLefts(this.treeCenter);
        }
    }

    private setPinnedEdges(leftCols: AgColumn[], rightCols: AgColumn[]): void {
        const isRtl = this.gos.get('enableRtl');
        const leftLen = leftCols.length;
        let newLastLeft: AgColumn | null = null;
        if (leftLen) {
            newLastLeft = isRtl ? leftCols[0] : leftCols[leftLen - 1];
        }
        let newFirstRight: AgColumn | null = null;
        const rightLen = rightCols.length;
        if (rightLen) {
            newFirstRight = isRtl ? rightCols[rightLen - 1] : rightCols[0];
        }

        const prevLastLeft = this.lastLeftPinnedCol;
        const lastLeftMoved = prevLastLeft !== newLastLeft;
        if (lastLeftMoved) {
            prevLastLeft?.setLastLeftPinned(false);
            newLastLeft?.setLastLeftPinned(true);
            this.lastLeftPinnedCol = newLastLeft;
        }
        const prevFirstRight = this.firstRightPinnedCol;
        const firstRightMoved = prevFirstRight !== newFirstRight;
        if (firstRightMoved) {
            prevFirstRight?.setFirstRightPinned(false);
            newFirstRight?.setFirstRightPinned(true);
            this.firstRightPinnedCol = newFirstRight;
        }
        if (lastLeftMoved || firstRightMoved) {
            const fromLastLeft = lastLeftMoved ? prevLastLeft : null;
            const toLastLeft = lastLeftMoved ? newLastLeft : null;
            const fromFirstRight = firstRightMoved ? prevFirstRight : null;
            const toFirstRight = firstRightMoved ? newFirstRight : null;
            const edgeCols = this.movedPinnedEdgeCols ?? [];
            edgeCols.push(fromLastLeft, toLastLeft, fromFirstRight, toFirstRight);
            this.movedPinnedEdgeCols = edgeCols;
            this.ctrlsSvc
                .getHeaderRowContainerCtrl()
                ?.refreshPinnedEdgeCells(fromLastLeft, toLastLeft, fromFirstRight, toFirstRight);
        }
    }

    private buildTrees() {
        const { colModel, colGroupSvc } = this;
        const { leftCols, rightCols, centerCols, leftCount, centerCount } = this.partitionVisibleCols();
        this.stampAriaColIndexes(leftCount, centerCount);
        const idCreator = new GroupInstanceIdCreator();
        if (colGroupSvc) {
            const buildToken = colModel.nextBuildToken();
            this.treeLeft = colGroupSvc.createGroups(leftCols, idCreator, 'left', buildToken);
            this.treeRight = colGroupSvc.createGroups(rightCols, idCreator, 'right', buildToken);
            this.treeCenter = colGroupSvc.createGroups(centerCols, idCreator, null, buildToken);
            colGroupSvc.prune(buildToken);
        } else {
            // No group service: trees are flat lists of cols.
            this.treeLeft = leftCols;
            this.treeRight = rightCols;
            this.treeCenter = centerCols;
        }
    }

    /** Single pass over `colsList`: filter to displayable cols and bucket by pin, hiding a lone selection col. */
    private partitionVisibleCols(): {
        leftCols: AgColumn[];
        rightCols: AgColumn[];
        centerCols: AgColumn[];
        leftCount: number;
        centerCount: number;
    } {
        const colModel = this.colModel;
        const leftCols: AgColumn[] = [];
        const rightCols: AgColumn[] = [];
        const centerCols: AgColumn[] = [];
        // Counts ALL colsList cols by pin (hidden included) to seed the aria cursors in one pass:
        // hidden cols still take aria slots, so the displayed buckets can't be used.
        let leftCount = 0;
        let centerCount = 0;
        if (!colModel.ready) {
            return { leftCols, rightCols, centerCols, leftCount, centerCount };
        }

        const beans = this.beans;
        const showAutoGroupAndValuesOnly = colModel.pivotMode && !colModel.showingPivotResult;
        const showSelectionColumn = beans.selectionColSvc?.isEnabled() ?? false;
        const showRowNumbers = _isRowNumbers(beans);
        const hideEmptyAutoColGroups = _isGroupHideColumnsUntilExpanded(this.gos);

        const colsList = colModel.colsList;
        let pending: AgColumn | null = null;
        let hasDataCol = false;
        for (let i = 0, len = colsList.length; i < len; ++i) {
            const col = colsList[i];
            const colKind = col.colKind;
            const lane = col.pinnedLane;
            // right cursor derives from total - left - center, so only left/center need counting
            if (lane !== 2) {
                if (lane === 0) {
                    ++leftCount;
                } else {
                    ++centerCount;
                }
            }
            const isAutoGroupCol = colKind === 'auto-group';
            let visible: boolean;
            if (showAutoGroupAndValuesOnly) {
                // `col.aggregationActive` ⟺ membership of valueColsSvc.
                visible =
                    col.aggregationActive ||
                    (isAutoGroupCol && (!hideEmptyAutoColGroups || col.visible)) ||
                    (showSelectionColumn && colKind === 'selection') ||
                    (showRowNumbers && colKind === 'row-number');
            } else {
                visible = (isAutoGroupCol && !hideEmptyAutoColGroups) || col.visible;
            }
            if (!visible) {
                continue;
            }
            if (colKind === 'selection' && col.visible && !hasDataCol) {
                pending = col;
                continue;
            }
            if (colKind !== 'selection' && colKind !== 'row-number') {
                hasDataCol = true;
            }
            if (pending !== null && colKind !== 'row-number') {
                const selLane = pending.pinnedLane;
                if (selLane === 2) {
                    rightCols.push(pending);
                } else if (selLane === 0) {
                    leftCols.push(pending);
                } else {
                    centerCols.push(pending);
                }
                pending = null;
            }
            if (lane === 2) {
                rightCols.push(col);
            } else if (lane === 0) {
                leftCols.push(col);
            } else {
                centerCols.push(col);
            }
        }
        return { leftCols, rightCols, centerCols, leftCount, centerCount };
    }

    public clear(): void {
        const prevAll = this.allCols;
        for (let i = 0, len = prevAll.length; i < len; ++i) {
            const prev = prevAll[i];
            prev.allColsIndex = -1;
            prev.colSpanIndex = -1;
            prev.displayed = false;
            prev.left = null;
        }
        this.leftCols = [];
        this.rightCols = [];
        this.centerCols = [];
        this.allCols = [];
        this.lastFlexIndex = -1;
        this.autoHeightCols.length = 0;
        this.colSpanColCount = 0;
        this.rowSpanCols.length = 0;
    }

    private stampAriaColIndexes(leftCount: number, centerCount: number): void {
        const cols = this.colModel.colsList;
        // 1-based: the value is consumed directly as `aria-colindex` (no `+1` at read time).
        let leftCursor = 1;
        let centerCursor = leftCount + 1;
        let rightCursor = leftCount + centerCount + 1;
        let moved = false;
        for (let i = 0, total = cols.length; i < total; ++i) {
            const col = cols[i];
            const lane = col.pinnedLane;
            let ariaColIndex: number;
            if (lane === 2) {
                ariaColIndex = rightCursor++;
            } else if (lane === 0) {
                ariaColIndex = leftCursor++;
            } else {
                ariaColIndex = centerCursor++;
            }
            if (col.ariaColIndex !== ariaColIndex) {
                col.ariaColIndex = ariaColIndex;
                moved = true;
            }
        }
        this.ariaColIndexesMoved ||= moved;
    }

    /** One pass over displayed cols: stamps `allColsIndex` (display order; RTL flips sections) and
     *  section-relative `left`, returning per-section widths so {@link layoutBodyWidths} needn't re-sum. */
    private joinCols(): SectionWidths {
        const { leftCols, centerCols, rightCols } = this;
        // A `keepTrees` refresh skips `clear()`: un-stamp the prior set here; `layoutSection` re-stamps the displayed.
        // Destroy aside, a column leaves the displayed set only here or in `clear`, so only they clear its `left`.
        const prevAll = this.allCols;
        for (let i = 0, len = prevAll.length; i < len; ++i) {
            const prev = prevAll[i];
            prev.allColsIndex = -1;
            prev.colSpanIndex = -1;
            prev.displayed = false;
            prev.left = null;
        }
        const all: AgColumn[] = [];
        this.displayedColsMoved = false;
        this.autoHeightCols.length = 0;
        this.colSpanColCount = 0;
        this.rowSpanCols.length = 0;
        // `layoutSection` accumulates `lastFlexIndex` / `headerGroupRowCount` across its three calls — reset them first.
        this.lastFlexIndex = -1;
        const hidePaddedHeaderRows = !!this.gos.get('hidePaddedHeaderRows');
        this.headerGroupRowCount = hidePaddedHeaderRows ? 0 : this.colModel.colsTreeDepth;

        let leftWidth: number;
        let centerWidth: number;
        let rightWidth: number;
        if (this.gos.get('enableRtl')) {
            rightWidth = this.layoutSection(rightCols, all, hidePaddedHeaderRows);
            centerWidth = this.layoutSection(centerCols, all, hidePaddedHeaderRows);
            leftWidth = this.layoutSection(leftCols, all, hidePaddedHeaderRows);
        } else {
            leftWidth = this.layoutSection(leftCols, all, hidePaddedHeaderRows);
            centerWidth = this.layoutSection(centerCols, all, hidePaddedHeaderRows);
            rightWidth = this.layoutSection(rightCols, all, hidePaddedHeaderRows);
        }

        const colsMoved = this.displayedColsMoved || all.length !== this.versionedCols.length;
        this.layoutChanged ||= colsMoved;
        this.allCols = colsMoved ? all : this.versionedCols;
        const colDefsVersion = this.colModel.colDefsVersion;
        const orderMoved =
            colsMoved ||
            this.ariaColIndexesMoved ||
            leftCols.length !== this.versionedLeftCount ||
            rightCols.length !== this.versionedRightCount;
        if (orderMoved || colDefsVersion !== this.versionedColDefsVersion) {
            if (orderMoved) {
                ++this.displayedOrderVersion;
            }
            this.versionedCols = this.allCols;
            this.ariaColIndexesMoved = false;
            this.versionedLeftCount = leftCols.length;
            this.versionedRightCount = rightCols.length;
            this.versionedColDefsVersion = colDefsVersion;
            ++this.displayedColsVersion;
        }
        return { left: leftWidth, center: centerWidth, right: rightWidth };
    }

    /** Lays one section's cols into `all`: stamps `allColsIndex` + section-relative `left`, folding in the
     *  per-column lists and `lastFlexIndex`/`headerGroupRowCount`. A method not a closure, so it allocates nothing. */
    private layoutSection(cols: AgColumn[], all: AgColumn[], hidePaddedHeaderRows: boolean): number {
        const { autoHeightCols, rowSpanCols, versionedCols } = this;
        let left = 0;
        let moved = false;
        let relaid = false;
        // Leaves under one group are contiguous; skip the parent-chain walk for same-parent runs.
        let lastParent: AgColumnGroup | null = null;
        for (let i = 0, len = cols.length; i < len; ++i) {
            const col = cols[i];
            const index = all.length;
            col.allColsIndex = index;
            col.displayed = true;
            const oldLeft = col.reportedLeft;
            col.oldLeft = oldLeft;
            col.left = left;
            moved ||= versionedCols[index] !== col;
            relaid ||= oldLeft !== left;
            all.push(col);
            if (col.colDef.autoHeight) {
                autoHeightCols.push(col);
            }
            if (col.colSpan != null) {
                col.colSpanIndex = this.colSpanColCount;
                ++this.colSpanColCount;
            } else {
                col.colSpanIndex = -1;
            }
            if (col.rowSpan != null) {
                rowSpanCols.push(col);
            }
            if (col.pinned == null) {
                const flex = col.flex;
                if (flex != null && flex > 0) {
                    this.lastFlexIndex = index;
                }
            }
            if (hidePaddedHeaderRows) {
                const parent = col.parent;
                if (parent !== null && parent !== lastParent) {
                    lastParent = parent;
                    const depth = displayedHeaderGroupDepth(parent);
                    if (depth > this.headerGroupRowCount) {
                        this.headerGroupRowCount = depth;
                    }
                }
            }
            left += col.actualWidth;
        }
        this.displayedColsMoved ||= moved;
        this.layoutChanged ||= relaid;
        return left;
    }

    /** Restamps the lefts from 0, noting a moved one in `layoutChanged`; returns the section width. */
    private setLeftsLeftToRight(cols: AgColumn[]): number {
        let left = 0;
        let moved = false;
        for (let i = 0, len = cols.length; i < len; ++i) {
            const col = cols[i];
            moved ||= col.left !== left;
            col.oldLeft = col.reportedLeft;
            col.left = left;
            left += col.actualWidth;
        }
        this.layoutChanged ||= moved;
        return left;
    }

    public getColBefore(col: AgColumn): AgColumn | null {
        const idx = col.allColsIndex;
        return idx > 0 ? this.allCols[idx - 1] : null;
    }

    public getColAfter(col: AgColumn): AgColumn | null {
        const cols = this.allCols;
        const idx = col.allColsIndex;
        // Not-displayed col (idx === -1) falls through to first col — header navigation relies on it.
        return idx < cols.length - 1 ? cols[idx + 1] : null;
    }

    public isColAtEdge(col: AgColumn | AgColumnGroup, edge: 'first' | 'last'): boolean {
        const allCols = this.allCols;
        const allLen = allCols.length;
        if (!allLen) {
            return false;
        }
        const isFirst = edge === 'first';
        const target = isColumnGroup(col) ? edgeLeafColumn(col, true, !isFirst) : col;
        if (!target) {
            return false;
        }
        return (isFirst ? allCols[0] : allCols[allLen - 1]) === target;
    }
}

/** Grid-level layout events in {@link VisibleColsService.dispatchLayoutEvents}' bits. */
const LAYOUT_EVENT_FLAG_VIRTUAL_COLUMNS = 0x00000001;
const LAYOUT_EVENT_FLAG_DISPLAYED_COLUMNS = 0x00000002;
/** No grid event: the section totals changed, which the scrollbars and the rows' sections follow. */
const LAYOUT_EVENT_FLAG_DISPLAYED_WIDTHS = 0x00000004;
/** No grid event: the body cells owe their lefts and widths, the section widths kept. */
const LAYOUT_EVENT_FLAG_CELL_POSITIONS = 0x00000008;
const LAYOUT_EVENT_MASK_RENDERED_COLUMNS = LAYOUT_EVENT_FLAG_VIRTUAL_COLUMNS | LAYOUT_EVENT_FLAG_DISPLAYED_COLUMNS;

/** Top-down DFS: computes each `group.displayedChildren`, replaced only when it changes, and collects displayed
 *  leaves into `out` in one pass. `parentWithExpansion` carries `columnGroupShow` down (no per-group parent walk). */
const collectLeaves = (
    node: AgColumn | AgColumnGroup,
    parentWithExpansion: AgColumnGroup | null,
    out: AgColumn[]
): void => {
    if (node.isColumn) {
        out.push(node);
        return;
    }
    const myParentWithExpansion = node.isPadding() ? parentWithExpansion : node;
    const provided = myParentWithExpansion?.providedColumnGroup ?? null;
    const expandable = provided?.expandable;

    const oldList = node.displayedChildren;
    const oldLen = oldList?.length ?? 0;
    let newList: (AgColumn | AgColumnGroup)[] | null = null;
    let outLen = 0;
    const children = node.children;
    if (children !== null) {
        const expanded = expandable && provided.expanded;
        for (let i = 0, childrenLen = children.length; i < childrenLen; ++i) {
            const child = children[i];
            if (expandable) {
                const show = child.getColumnGroupShow();
                // padding children carry no `columnGroupShow`, so the default branch keeps them
                if ((show === 'open' && !expanded) || (show === 'closed' && expanded)) {
                    continue;
                }
                const startOut = out.length;
                collectLeaves(child, myParentWithExpansion, out);
                if (out.length === startOut) {
                    // Empty group under an expandable parent — exclude.
                    continue;
                }
            } else {
                collectLeaves(child, myParentWithExpansion, out);
            }
            if (newList !== null) {
                newList.push(child);
            } else if (outLen >= oldLen || oldList![outLen] !== child) {
                if (oldList === null) {
                    newList = [child];
                } else {
                    newList = oldList.slice(0, outLen);
                    newList.push(child);
                }
            }
            ++outLen;
        }
    }
    if (newList !== null || outLen !== oldLen) {
        // `newList === null` => same prefix but oldList was longer => truncate to `outLen`.
        node.displayedChildren = newList ?? oldList!.slice(0, outLen);
    }
};

const displayedHeaderGroupDepth = (group: AgColumnGroup): number => {
    let current: AgColumnGroup | null = group;
    while (current) {
        const provided = current.providedColumnGroup;
        if (!provided.padding) {
            return provided.level + 1;
        }
        current = current.parent;
    }
    return 0;
};

const dispatchColLayoutEvents = (cols: AgColumn[], source: ColumnEventType): void => {
    for (let i = 0, len = cols.length; i < len; ++i) {
        const col = cols[i];
        // a listener's own update may have destroyed the rest
        if (col.isAlive()) {
            col.dispatchLayoutEvents(source);
        }
    }
};

const setGroupLefts = (tree: (AgColumn | AgColumnGroup)[]): void => {
    for (let i = 0, len = tree.length; i < len; ++i) {
        const node = tree[i];
        if (isColumnGroup(node)) {
            node.setLeftFromChildren();
        }
    }
};

const dispatchGroupLayoutEvents = (tree: (AgColumn | AgColumnGroup)[]): void => {
    for (let i = 0, len = tree.length; i < len; ++i) {
        const node = tree[i];
        if (isColumnGroup(node)) {
            node.dispatchLayoutEvents();
        }
    }
};
