import type { IEventListener } from 'ag-stack';
import { _exists, _removeFromArray, _requestAnimationFrame } from 'ag-stack';

import type { ColumnModel } from '../columns/columnModel';
import { _getColsForRow, _getRowColSpan } from '../columns/columnSpanUtils';
import type { VisibleColsService } from '../columns/visibleColsService';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { CtrlsService } from '../ctrlsService';
import type { EditService } from '../edit/editService';
import type { AgColumn } from '../entities/agColumn';
import { _getRowAbove } from '../entities/positionUtils';
import type { RowNode } from '../entities/rowNode';
import type { BodyScrollEvent, CellFocusedEvent } from '../events';
import type { FocusService } from '../focusService';
import type { GridBodyCtrl } from '../gridBodyComp/gridBodyCtrl';
import { ROW_CONTAINER_NAMES } from '../gridBodyComp/rowContainer/rowContainerCtrl';
import {
    _addGridCommonParams,
    _getRowHeightAsNumber,
    _isAnimateRows,
    _isCellSelectionEnabled,
    _isDomLayout,
} from '../gridOptionsUtils';
import { getFocusHeaderRowCount } from '../headerRendering/headerUtils';
import type { RenderedRowEvent } from '../interfaces/iCallbackParams';
import type { CellPosition } from '../interfaces/iCellPosition';
import type { RefreshCellsParams, RefreshRowsParams } from '../interfaces/iCellsParams';
import type { IPinnedRowModel } from '../interfaces/iPinnedRowModel';
import type { IRowModel } from '../interfaces/iRowModel';
import type { IRowNode, RowPinnedType } from '../interfaces/iRowNode';
import type { RowPosition } from '../interfaces/iRowPosition';
import type { IStickyRowFeature } from '../interfaces/iStickyRows';
import type { PageBoundsService, PageChange } from '../pagination/pageBoundsService';
import type { CellCtrl } from './cell/cellCtrl';
import { _refreshCellPosition, _refreshCellRowSpan } from './cell/cellPositionFeature';
import type { RowCtrlInstanceId } from './row/rowCtrl';
import { RowCtrl, getRowTypeForNode } from './row/rowCtrl';
import type { RowContainerHeightService } from './rowContainerHeightService';

type RowCtrlIdMap = Record<RowCtrlInstanceId, RowCtrl>;
type RowCtrlByRowIndex = Record<number, RowCtrl>;
type RowCtrlByRowNodeIdMap = Record<string, RowCtrl>;
type RowDrawState = typeof ROWS_DRAWN | typeof ROWS_DRAWING | typeof ROWS_DRAW_INTERRUPTED;

interface RowKeysByPinned {
    top: Set<string | IRowNode>;
    bottom: Set<string | IRowNode>;
    normal: Set<string | IRowNode>;
}

const ROW_ANIMATION_TIMEOUT = 400;

const ROWS_DRAWN = 0;
const ROWS_DRAWING = 1;
/** A draw ended by a throw: the rendered range may not be all drawn, so the next draw draws it whole. */
const ROWS_DRAW_INTERRUPTED = 2;

// What the next flush draws, each request adding its flags, so a kept or animated draw yields to one that is not.
const OWED_DRAW_BODY = 1;
const OWED_DRAW_PINNED = 2;
const OWED_DRAW_REMAKE = 4;
const OWED_DRAW_NO_ANIMATE = 8;
/** New rows were loaded: the body scrolls to the top. */
const OWED_DRAW_NEW_DATA = 16;
/** Another page is shown: the body scrolls to the top. */
const OWED_DRAW_NEW_PAGE = 32;
/** The rows refreshed: a tree grid's kept rows re-read their level. */
const OWED_DRAW_ROWS_REFRESHED = 64;
/** A body row's data or a spanning column changed: the body's spanned rows follow the spans, though no draw does. */
const OWED_DRAW_BODY_SPANS = 128;
/** A pinned row's data or a spanning column changed: the pinned rows' spanned rows follow the spans. */
const OWED_DRAW_PINNED_SPANS = 256;
const OWED_DRAW_INTERRUPTED = OWED_DRAW_BODY | OWED_DRAW_PINNED;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class RowRenderer extends BeanStub implements NamedBean {
    beanName = 'rowRenderer' as const;

    private pageBounds: PageBoundsService;
    private colModel: ColumnModel;
    private pinnedRowModel?: IPinnedRowModel;
    private rowModel: IRowModel;
    private focusSvc: FocusService;
    private rowContainerHeight: RowContainerHeightService;
    private ctrlsSvc: CtrlsService;
    private editSvc?: EditService;
    private visibleCols: VisibleColsService;

    public wireBeans(beans: BeanCollection): void {
        this.pageBounds = beans.pageBounds;
        this.colModel = beans.colModel;
        this.pinnedRowModel = beans.pinnedRowModel;
        this.rowModel = beans.rowModel;
        this.focusSvc = beans.focusSvc;
        this.rowContainerHeight = beans.rowContainerHeight;
        this.ctrlsSvc = beans.ctrlsSvc;
        this.editSvc = beans.editSvc;
        this.visibleCols = beans.visibleCols;
    }

    private gridBodyCtrl: GridBodyCtrl;

    public firstRenderedRow: number;
    public lastRenderedRow: number;

    // map of row ids to row objects. keeps track of which elements
    // are rendered for which rows in the dom.
    private rowCtrlsByRowIndex: RowCtrlByRowIndex = {};
    private zombieRowCtrls: RowCtrlIdMap = {};
    private cachedRowCtrls: RowCtrlCache;
    public allRowCtrls: RowCtrl[] = [];

    public topRowCtrls: RowCtrl[] = [];
    public bottomRowCtrls: RowCtrl[] = [];

    private pinningLeft: boolean;
    private pinningRight: boolean;
    /** The row ctrls made so far: each row's `madeAt`. */
    public rowCtrlsMade = 0;
    /** Rows positioned by `top`: a transform's stacking context keeps spanned and pinned cells from layering apart. */
    public useTopPositioning: boolean;
    /** The page's pixel offset moved since the kept rows were last told. */
    private pixelOffsetMoved = false;
    /** The `displayedOrderVersion` at the cells' last `onDisplayedColumnsChanged`. */
    private cellsOrderVersion = -1;

    public firstVisibleVPixel: number;
    public lastVisibleVPixel: number;

    // we only allow one refresh at a time, otherwise the internal memory structure here
    // will get messed up. this can happen if the user has a cellRenderer, and inside the
    // renderer they call an API method that results in another pass of the refresh,
    // then it will be trying to draw rows in the middle of a refresh.
    private drawState: RowDrawState = ROWS_DRAWN;
    /** The `OWED_DRAW_*` flags of what the next {@link flushOwedDraw} draws. */
    public owedDraw = 0;
    /** The task flushing the spans owed outside a call, so the changes of one task share one pass. */
    private spansTimeout: number | null = null;
    /** The rows owed an index, data or cells refresh while the draws were held, by {@link refreshOwedRows}. */
    public owedRows: RowCtrl[] | null = null;

    private printLayout: boolean;
    private embedFullWidthRows: boolean;
    private stickyRowFeature?: IStickyRowFeature;

    private dataFirstRenderedFired = false;

    public postConstruct(): void {
        const gos = this.gos;
        // both options are initial, so every row shares this
        this.useTopPositioning = !!(gos.get('suppressRowTransform') || gos.get('enableCellSpan'));
        this.ctrlsSvc.whenReady(this, (p) => {
            this.gridBodyCtrl = p.gridBodyCtrl;
            this.initialise();
        });
    }

    private initialise(): void {
        this.addManagedEventListeners({
            bodyScroll: this.onBodyScroll.bind(this),
            bodyHeightChanged: this.redraw.bind(this, {}),
        });

        this.addManagedPropertyListeners(['domLayout', 'embedFullWidthRows'], () => this.onDomLayoutChanged());
        this.addManagedPropertyListeners(
            ['suppressMaxRenderedRowRestriction', 'rowBuffer', 'stickyRowsMaxViewportRatio'],
            () => this.redraw()
        );
        this.addManagedPropertyListener('suppressCellFocus', (e) => this.onSuppressCellFocusChanged(e.currentValue));
        this.addManagedPropertyListeners(
            [
                'groupSuppressBlankHeader',
                'getBusinessKeyForNode',

                'fullWidthCellRenderer',
                'fullWidthCellRendererParams',

                'suppressStickyTotalRow',

                'groupRowRenderer',
                'groupRowRendererParams', // maybe only needs to refresh FW rows...

                'loadingCellRenderer',
                'loadingCellRendererParams',

                'detailCellRenderer',
                'detailCellRendererParams',

                'enableRangeSelection',
                'enableCellTextSelection',
            ],
            () => this.redrawRows()
        );

        this.addManagedPropertyListener('cellSelection', ({ currentValue, previousValue }) => {
            // Only redraw rows if cell selection is enabled or disabled
            if ((!previousValue && currentValue) || (previousValue && !currentValue)) {
                this.redrawRows();
            }
        });

        const { stickyRowSvc, gos, showRowGroupCols } = this.beans;
        if (showRowGroupCols) {
            this.addManagedPropertyListener('showOpenedGroup', () => this.refreshShowRowGroupCells(this.rowCtrlsMade));
        }

        if (stickyRowSvc) {
            this.stickyRowFeature = stickyRowSvc.createStickyRowFeature(
                this,
                this.createRowCon.bind(this),
                (rowCtrls) => this.destroyRowCtrls(rowCtrls, false)
            );
        } else {
            const gridBodyCtrl = this.gridBodyCtrl;
            gridBodyCtrl.setStickyTopHeight(0);
            gridBodyCtrl.setStickyBottomHeight(0);
        }

        this.registerCellEventListeners();

        this.initialiseCache();
        this.printLayout = _isDomLayout(gos, 'print');
        this.embedFullWidthRows = this.printLayout || gos.get('embedFullWidthRows');

        this.redrawAfterModelUpdate();
    }

    /** Re-renders the group cells, whose colDef a regroup keeps, of the rows made before it, up to `rowsMade`. */
    public refreshShowRowGroupCells(rowsMade: number): void {
        const columns = this.beans.showRowGroupCols?.columns;
        if (!columns?.length) {
            return;
        }
        const params = { force: true, newData: false };
        const rowCtrls = this.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const rowCtrl = rowCtrls[i];
            if (rowCtrl.madeAt > rowsMade) {
                continue;
            }
            for (let j = 0, colsLen = columns.length; j < colsLen; ++j) {
                rowCtrl.getOwnCellCtrl(columns[j])?.refreshOrDestroyCell(params);
            }
        }
    }

    /** Refreshes every drawn cell, or while the draws are held owes it to each drawn row: a row made later is fresh. */
    public refreshAllCells(force: boolean, suppressFlash: boolean): void {
        if (this.beans.syncSvc.drawHolds === 0) {
            this.refreshCells({ force, suppressFlash });
            return;
        }
        const rowCtrls = this.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            rowCtrls[i].oweCellsRefresh(!suppressFlash, force);
        }
    }

    private initialiseCache(): void {
        if (this.gos.get('keepDetailRows')) {
            const countProp = this.getKeepDetailRowsCount();
            const count = countProp ?? 3;
            this.cachedRowCtrls = new RowCtrlCache(count);
        }
    }

    private getKeepDetailRowsCount(): number {
        return this.gos.get('keepDetailRowsCount');
    }

    public getStickyTopRowCtrls(): RowCtrl[] {
        return this.stickyRowFeature?.stickyTopRowCtrls ?? [];
    }

    public getStickyBottomRowCtrls(): RowCtrl[] {
        return this.stickyRowFeature?.stickyBottomRowCtrls ?? [];
    }

    private updateAllRowCtrls(): void {
        const liveList = Object.values(this.rowCtrlsByRowIndex);
        const zombieList = Object.values(this.zombieRowCtrls);
        const cachedList = this.cachedRowCtrls?.getEntries() ?? [];

        if (zombieList.length > 0 || cachedList.length > 0) {
            // Only spread if we need to.
            this.allRowCtrls = [...liveList, ...zombieList, ...cachedList];
        } else {
            this.allRowCtrls = liveList;
        }
    }

    /**
     * Notifies all row and cell controls of any change in focused cell.
     * @param event cell focused event
     */
    private updateCellFocus(event?: CellFocusedEvent) {
        const rowCtrls = this.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const cellCtrls = rowCtrls[i].getAllCellCtrls();
            for (let j = 0, cellsLen = cellCtrls.length; j < cellsLen; ++j) {
                cellCtrls[j].onCellFocused(event);
            }
        }
        for (const rowCtrl of this.getFullWidthRowCtrls()) {
            rowCtrl.onRowFocused(event);
        }
    }

    /**
     * Called when a new cell is focused in the grid
     * - if the focused cell isn't rendered; renders it on its row, or re-draws rows if the row isn't rendered either
     * - subsequently updates all cell and row controls with the new focused cell
     * @param event cell focused event
     */
    private onCellFocusChanged(event: CellFocusedEvent) {
        // if the focused cell has not been rendered, need to render cell so focus can be captured.
        const rowIndex = event?.rowIndex;
        if (rowIndex != null) {
            const rowPinned = event.rowPinned ?? null;
            const rowCtrl = this.getRowByPosition({ rowIndex, rowPinned });
            const column = this.beans.colModel.getCol(event.column);
            if (!rowCtrl && !rowPinned) {
                // a pinned row is always rendered, so only a normal row can be missing
                this.redraw();
            } else if (
                rowCtrl &&
                column &&
                !rowCtrl.isFullWidth() &&
                !this.beans.spannedRowRenderer?.getCellByPosition({ rowIndex, column, rowPinned }) &&
                !rowCtrl.getCellCtrl(column)
            ) {
                // must not redraw: this can run inside redrawAfterModelUpdate while it holds the refresh lock
                rowCtrl.renderFocusedCell();
            }
        }
        this.updateCellFocus(event);
    }

    private onSuppressCellFocusChanged(suppressCellFocus: boolean): void {
        const rowCtrls = this.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const cellCtrls = rowCtrls[i].getAllCellCtrls();
            for (let j = 0, cellsLen = cellCtrls.length; j < cellsLen; ++j) {
                cellCtrls[j].onSuppressCellFocusChanged(suppressCellFocus);
            }
        }
        for (const rowCtrl of this.getFullWidthRowCtrls()) {
            rowCtrl.onSuppressCellFocusChanged(suppressCellFocus);
        }
    }

    // in a clean design, each cell would register for each of these events. however when scrolling, all the cells
    // registering and de-registering for events is a performance bottleneck. so we register here once and inform
    // all active cells.
    private registerCellEventListeners(): void {
        this.addManagedEventListeners({
            cellFocused: (event) => this.onCellFocusChanged(event),
            cellFocusCleared: () => this.updateCellFocus(),
            flashCells: (event) => {
                const { cellFlashSvc } = this.beans;
                if (cellFlashSvc) {
                    const rowCtrls = this.getAllRowCtrls();
                    for (let i = 0, len = rowCtrls.length; i < len; ++i) {
                        const cellCtrls = rowCtrls[i].getAllCellCtrls();
                        for (let j = 0, cellsLen = cellCtrls.length; j < cellsLen; ++j) {
                            cellFlashSvc.onFlashCells(cellCtrls[j], event);
                        }
                    }
                }
            },
            columnHoverChanged: () => {
                const rowCtrls = this.getAllRowCtrls();
                for (let i = 0, len = rowCtrls.length; i < len; ++i) {
                    const cellCtrls = rowCtrls[i].getAllCellCtrls();
                    for (let j = 0, cellsLen = cellCtrls.length; j < cellsLen; ++j) {
                        cellCtrls[j].onColumnHover();
                    }
                }
            },
        });

        this.setupRangeSelectionListeners();
    }

    private readonly onCellSelectionChanged = (): void => {
        const rowCtrls = this.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const cellCtrls = rowCtrls[i].getAllCellCtrls();
            for (let j = 0, cellsLen = cellCtrls.length; j < cellsLen; ++j) {
                cellCtrls[j].onCellSelectionChanged();
            }
        }
    };

    private setupRangeSelectionListeners(): void {
        const eventSvc = this.eventSvc;
        const listener = this.onCellSelectionChanged;
        this.addManagedPropertyListeners(['enableRangeSelection', 'cellSelection'], () => {
            if (_isCellSelectionEnabled(this.gos)) {
                eventSvc.addListener('cellSelectionChanged', listener);
            } else {
                eventSvc.removeListener('cellSelectionChanged', listener);
            }
        });
        if (_isCellSelectionEnabled(this.gos)) {
            eventSvc.addListener('cellSelectionChanged', listener);
        }
    }

    /** Redraws the redefined columns' cells in the rows made up to `rowsMade`, before the `colDefChanged` listeners. */
    public refreshRedefinedCells(rowsMade: number): void {
        const beans = this.beans;
        const cols = this.colModel.getAllCols();
        let rowCtrls: RowCtrl[] | null = null;
        for (let i = 0, len = cols.length; i < len; ++i) {
            const col = cols[i];
            if (!col.takeCellsRedefined()) {
                continue;
            }
            rowCtrls ??= this.getAllRowCtrls();
            for (let j = 0, rowLen = rowCtrls.length; j < rowLen; ++j) {
                const rowCtrl = rowCtrls[j];
                if (rowCtrl.madeAt > rowsMade) {
                    continue;
                }
                const cellCtrl = rowCtrl.getOwnCellCtrl(col);
                if (cellCtrl) {
                    // a new definition can add, change or drop a legacy `rowSpan`
                    _refreshCellRowSpan(beans, cellCtrl);
                    cellCtrl.onColDefChanged();
                } else {
                    rowCtrl.rowModeFeature.onGroupColRedefined?.(col);
                }
            }
        }
    }

    /** Lays the cells out once per column layout, with what changed in it; a cell writes only what moved. */
    public layOutCells(
        displayedChanged: boolean,
        renderedChanged: boolean,
        positionsChanged: boolean,
        widthsChanged: boolean,
        pinnedEdgeCols: readonly (AgColumn | null)[] | null,
        rowsMade: number
    ): void {
        if (displayedChanged) {
            this.onDisplayedColumnsChanged();
        }
        const orderVersion = this.visibleCols.displayedOrderVersion;
        const refreshCells = orderVersion !== this.cellsOrderVersion;
        this.cellsOrderVersion = orderVersion;
        const placeCells = positionsChanged || widthsChanged;
        const walkCells = refreshCells || placeCells;
        // only rebuilding or refreshing cells can destroy one before the walk reaches it
        const cellsMayDie = displayedChanged || renderedChanged || refreshCells;
        const beans = this.beans;
        const rowCtrls = this.getLaidOutRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const rowCtrl = rowCtrls[i];
            // a cell renderer can redraw the rows while an earlier row is laid out
            if (!rowCtrl.isAlive()) {
                continue;
            }
            // made since this layout was asked, as the update redrew the rows: its cells read the columns as laid out
            if (rowCtrl.madeAt > rowsMade) {
                continue;
            }
            // the cells this layout makes read the columns as laid out: only those the row had are told
            const rowModeFeature = rowCtrl.rowModeFeature;
            const cellCtrls = walkCells ? rowModeFeature.getAllCellCtrls() : null;
            if (displayedChanged) {
                rowModeFeature.onDisplayedColumnsChanged();
            } else if (renderedChanged) {
                rowModeFeature.onVirtualColumnsChanged();
            }
            if (widthsChanged) {
                rowCtrl.refreshPinnedCellGroupWidths();
            }
            if (cellCtrls !== null) {
                for (let j = 0, cellsLen = cellCtrls.length; j < cellsLen; ++j) {
                    const cellCtrl = cellCtrls[j];
                    if (cellsMayDie && !cellCtrl.isAlive()) {
                        continue;
                    }
                    if (refreshCells) {
                        cellCtrl.onDisplayedColumnsChanged();
                    }
                    if (placeCells) {
                        _refreshCellPosition(beans, cellCtrl);
                    }
                }
            }
            if (pinnedEdgeCols !== null) {
                // only the cells of the columns that gained or lost an edge
                for (let j = 0, edgesLen = pinnedEdgeCols.length; j < edgesLen; ++j) {
                    const col = pinnedEdgeCols[j];
                    if (col !== null) {
                        rowCtrl.getOwnCellCtrl(col)?.refreshPinnedEdges();
                    }
                }
            }
        }
    }

    /** Rewrites the index attributes of the rows and kept detail rows, as the header rows above them changed. */
    public updateRowIndexes(): void {
        const rowCtrls = this.getLaidOutRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            rowCtrls[i].updateRowIndexes();
        }
    }

    /** The rendered rows, and the detail rows kept while collapsed, as those are shown again as they are. */
    private getLaidOutRowCtrls(): RowCtrl[] {
        const rowCtrls = this.getAllRowCtrls();
        const cachedRowCtrls = this.cachedRowCtrls?.getEntries();
        if (cachedRowCtrls?.length) {
            pushAll(rowCtrls, cachedRowCtrls);
        }
        return rowCtrls;
    }

    private onDomLayoutChanged(): void {
        const printLayout = _isDomLayout(this.gos, 'print');
        const embedFullWidthRows = printLayout || this.gos.get('embedFullWidthRows');

        // if moving towards or away from print layout, means we need to destroy all rows, as rows are not laid
        // out using absolute positioning when doing print layout
        const destroyRows = embedFullWidthRows !== this.embedFullWidthRows || this.printLayout !== printLayout;

        this.printLayout = printLayout;
        this.embedFullWidthRows = embedFullWidthRows;

        if (destroyRows) {
            this.redrawAfterModelUpdate({ domLayoutChanged: true });
        }
    }

    // for row models that have datasources, when we update the datasource, we need to force the rowRenderer
    // to redraw all rows. otherwise the old rows from the old datasource will stay displayed.
    public datasourceChanged(): void {
        this.firstRenderedRow = 0;
        this.lastRenderedRow = -1;
        const rowIndexesToRemove = Object.keys(this.rowCtrlsByRowIndex);
        this.removeRowCtrls(rowIndexesToRemove);
    }

    /** Owes a draw of the page's rows: a rows refresh, or the page or its size changed. */
    public owePageDraw(change: PageChange, rowsRefreshed: boolean): void {
        this.owedDraw |=
            OWED_DRAW_BODY |
            (change.keepRenderedRows ? 0 : OWED_DRAW_REMAKE) |
            (change.animate ? 0 : OWED_DRAW_NO_ANIMATE) |
            (change.newData ? OWED_DRAW_NEW_DATA : 0) |
            (change.newPage ? OWED_DRAW_NEW_PAGE : 0) |
            (rowsRefreshed ? OWED_DRAW_ROWS_REFRESHED : 0);
        if (this.beans.syncSvc.drawHolds !== 0) {
            return;
        }
        this.flushOwedDraw();
    }

    /** Called by a row whose index or data changed while the draws are held, once until it is refreshed. */
    public oweRowRefresh(rowCtrl: RowCtrl): void {
        const owedRows = this.owedRows;
        if (owedRows === null) {
            this.owedRows = [rowCtrl];
        } else {
            owedRows.push(rowCtrl);
        }
    }

    /** Refreshes the rows owed their new data, after the draw and the column layout: a row or cell gone is not. */
    public refreshOwedRows(): void {
        const dataRows = this.owedRows;
        if (dataRows === null) {
            return;
        }
        this.owedRows = null;
        for (let i = 0, len = dataRows.length; i < len; ++i) {
            dataRows[i].refreshOwed();
        }
    }

    /** Owes a draw of the pinned rows: their pins or their data changed. */
    public owePinnedDraw(): void {
        this.owedDraw |= OWED_DRAW_PINNED;
        if (this.beans.syncSvc.drawHolds !== 0) {
            return;
        }
        this.flushOwedDraw();
    }

    /** Owes the spanned rows of the regions whose spans changed undrawn: drawn as the call ends, else a task later. */
    public oweSpans(body: boolean, pinned: boolean): void {
        this.owedDraw |= (body ? OWED_DRAW_BODY_SPANS : 0) | (pinned ? OWED_DRAW_PINNED_SPANS : 0);
        if (this.spansTimeout === null && this.beans.syncSvc.drawHolds === 0) {
            this.spansTimeout = window.setTimeout(() => {
                this.spansTimeout = null;
                this.flushOwedDraw();
            }, 0);
        }
    }

    /** Draws what a held call, update or rows refresh owes as it ends, then refreshes the rows owed their new data. */
    public flushOwedDraws(): void {
        try {
            this.flushOwedDraw();
        } finally {
            // after a throw too: the rows the draw kept show their new data
            if (this.owedRows !== null) {
                this.refreshOwedRows();
            }
        }
    }

    /** Draws what is owed once: the page's rows and the pinned rows; then the rows kept are told, then the pins. */
    public flushOwedDraw(): void {
        let owed = this.owedDraw;
        if (owed === 0) {
            return;
        }
        if (this.drawState === ROWS_DRAW_INTERRUPTED) {
            owed |= OWED_DRAW_INTERRUPTED;
        }
        const body = (owed & OWED_DRAW_BODY) !== 0;
        const pinned = (owed & OWED_DRAW_PINNED) !== 0;
        const rowsRefreshed = (owed & OWED_DRAW_ROWS_REFRESHED) !== 0;
        // the pinned rows are drawn only when owed, so an edit in one is not ended by a body draw
        const params: RefreshViewParams | null = body
            ? {
                  rowsRefreshed,
                  recycleRows: (owed & OWED_DRAW_REMAKE) === 0,
                  animate: (owed & OWED_DRAW_NO_ANIMATE) === 0,
                  newData: (owed & OWED_DRAW_NEW_DATA) !== 0,
                  newPage: (owed & OWED_DRAW_NEW_PAGE) !== 0,
                  onlyBody: true,
                  withPinned: pinned,
              }
            : null;
        // taken whole first: what a listener owes during this draw is drawn by the next flush
        this.owedDraw = 0;
        // the rows this draw makes read what it changed and the rebuilt spans: only those made before it are told
        const rowsMade = this.rowCtrlsMade;
        const { rowSpanSvc, spannedRowRenderer } = this.beans;
        const spans = !!rowSpanSvc?.active;
        if (spans) {
            rowSpanSvc!.buildSpans();
        }
        if (body || pinned) {
            const gridBodyCtrl = this.gridBodyCtrl;
            const wasTreeGrid = gridBodyCtrl?.isTreeGrid;
            // the rows refreshed before the body is ready are drawn as it starts
            if (gridBodyCtrl) {
                if (params) {
                    this.redrawAfterModelUpdate(params);
                } else {
                    this.redrawPinnedRows();
                }
            }
            // only the rows of a grid that is or was a tree grid show a level
            const levelsRefreshed = rowsRefreshed && !!(wasTreeGrid || gridBodyCtrl?.isTreeGrid);
            this.refreshKeptRows(rowsMade, levelsRefreshed, pinned);
            if (spannedRowRenderer) {
                // kept spans follow the rebuilt spans and rows; a body span on the last row, the pinned-bottom rows too
                spannedRowRenderer.resizeBodySpans(rowsMade);
                spannedRowRenderer.resizePinnedSpans(rowsMade);
            }
        } else if (spannedRowRenderer) {
            // no draw builds the spanned rows of the regions whose spans changed
            if ((owed & OWED_DRAW_PINNED_SPANS) !== 0) {
                spannedRowRenderer.createCtrls('top', true);
                spannedRowRenderer.createCtrls('bottom', true);
            }
            if ((owed & OWED_DRAW_BODY_SPANS) !== 0) {
                spannedRowRenderer.createCtrls('center', true);
            }
        }
        if (spans) {
            const pinnedOnly = (owed & (OWED_DRAW_BODY | OWED_DRAW_BODY_SPANS)) === 0;
            this.refreshSpannedCells(pinnedOnly, rowsMade);
            rowSpanSvc!.dropSplits();
            rowSpanSvc!.dispatchLocalEvent({ type: 'spannedCellsUpdated', pinned: pinnedOnly });
        }
        this.beans.pinnedRowModel?.raiseOwedRowPinned();
    }

    /**
     * @param column AgColumn
     * @returns An array with HTMLElement for every cell of the column passed as param.
     * If the cell is spanning across multiple columns, it only returns the html element
     * if the column passed is the first column of the span (used for auto width calculation).
     */
    public getAllCellsNotSpanningForColumn(column: AgColumn): HTMLElement[] {
        const res: HTMLElement[] = [];

        for (const rowCtrl of this.getAllRowCtrls()) {
            const eCell = rowCtrl.getOwnCellCtrl(column)?.eGui;
            if (eCell) {
                res.push(eCell);
            }
        }

        return res;
    }

    private refreshPinnedRowComps(recycleRows = true): void {
        this.topRowCtrls = this.refreshPinnedRows(this.topRowCtrls, 'top', recycleRows);

        this.bottomRowCtrls = this.refreshPinnedRows(this.bottomRowCtrls, 'bottom', recycleRows);
    }

    /** Gives each pinned node its `RowCtrl`, the same one when recycling, and destroys the others in `rowCtrls`. */
    private refreshPinnedRows(
        rowCtrls: RowCtrl[],
        pinned: NonNullable<RowPinnedType>,
        recycleRows: boolean
    ): RowCtrl[] {
        const { pinnedRowModel, beans, printLayout } = this;
        const rowCtrlMap = new Map<RowNode, RowCtrl>();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const rowCtrl = rowCtrls[i];
            rowCtrlMap.set(rowCtrl.rowNode, rowCtrl);
        }

        // Build a fresh array rather than mutating in place: the React view layer detects changes by
        // array reference, so recycling the same instance would suppress re-renders (e.g. added pinned rows).
        const newRowCtrls: RowCtrl[] = [];
        const builtRowCtrls: RowCtrl[] = [];

        // the old ctrls are destroyed only once every new one is built, so a throw leaves the shown rows as they were
        try {
            pinnedRowModel?.forEachPinnedRow(pinned, (node, i) => {
                const reusedRowCtrl = recycleRows ? rowCtrlMap.get(node) : undefined;
                if (reusedRowCtrl) {
                    newRowCtrls[i] = reusedRowCtrl;
                    rowCtrlMap.delete(node);
                } else {
                    const rowCtrl = new RowCtrl(node, beans, false, false, printLayout);
                    builtRowCtrls.push(rowCtrl);
                    newRowCtrls[i] = rowCtrl;
                }
            });
        } catch (e) {
            for (let i = 0, len = builtRowCtrls.length; i < len; ++i) {
                const rowCtrl = builtRowCtrls[i];
                rowCtrl.destroyFirstPass();
                rowCtrl.destroySecondPass();
            }
            throw e;
        }

        for (const rowCtrl of rowCtrlMap.values()) {
            rowCtrl.destroyFirstPass();
            rowCtrl.destroySecondPass();
        }

        const rowNodeCount =
            (pinned === 'top' ? pinnedRowModel?.getPinnedTopRowCount() : pinnedRowModel?.getPinnedBottomRowCount()) ??
            0;

        // Truncate array if newRowCtrls is longer than rowNodes
        newRowCtrls.length = rowNodeCount;

        return newRowCtrls;
    }

    private redrawPinnedRows(): void {
        this.getLockOnRefresh();
        try {
            this.refreshPinnedRowComps();
            this.dispatchDisplayedRowsChanged();
            this.drawState = ROWS_DRAWN;
        } finally {
            this.releaseLockOnRefresh();
        }
    }

    /** Tells the rows made up to `rowsMade` their spans changed: only the pinned rows when `pinnedOnly`. */
    private refreshSpannedCells(pinnedOnly: boolean, rowsMade: number): void {
        if (!pinnedOnly) {
            const rowCtrls = this.getAllRowCtrls();
            for (let i = 0, len = rowCtrls.length; i < len; ++i) {
                const rowCtrl = rowCtrls[i];
                if (rowCtrl.madeAt > rowsMade) {
                    continue;
                }
                rowCtrl.rowModeFeature.onSpannedCellsUpdated();
            }
            return;
        }
        const spannedRowRenderer = this.beans.spannedRowRenderer;
        const pinnedCtrls = [
            this.topRowCtrls,
            this.bottomRowCtrls,
            spannedRowRenderer?.getCtrls('top'),
            spannedRowRenderer?.getCtrls('bottom'),
        ];
        for (let i = 0, len = pinnedCtrls.length; i < len; ++i) {
            const ctrls = pinnedCtrls[i];
            for (let j = 0, ctrlCount = ctrls?.length ?? 0; j < ctrlCount; ++j) {
                const rowCtrl = ctrls![j];
                if (rowCtrl.madeAt > rowsMade) {
                    continue;
                }
                rowCtrl.rowModeFeature.onSpannedCellsUpdated();
            }
        }
    }

    /** Called by the page bounds as the page's pixel offset moves: the next kept rows pass re-positions them. */
    public onPixelOffsetMoved(): void {
        this.pixelOffsetMoved = true;
    }

    /** Tells the rows made up to `rowsMade`, kept through the draw since, what the draw drew and why. */
    private refreshKeptRows(rowsMade: number, levelsRefreshed: boolean, pinsChanged: boolean): void {
        // a row made since the last pass was positioned against the offset of its making, which a move rewrites
        const offsetMoved = this.pixelOffsetMoved;
        this.pixelOffsetMoved = false;
        const rowCtrls = this.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const rowCtrl = rowCtrls[i];
            if (rowCtrl.madeAt > rowsMade) {
                continue;
            }
            rowCtrl.onRowsChanged(levelsRefreshed, pinsChanged, offsetMoved);
        }
    }

    public redrawRow(rowNode: RowNode, suppressEvent = false) {
        // a throw skips displayedRowsChanged, so the rows replaced before it are shown here
        try {
            if (rowNode.sticky) {
                this.stickyRowFeature?.refreshStickyNode(rowNode);
            } else if (this.cachedRowCtrls?.removeRow(rowNode)) {
                // a cached row is hidden, so it is destroyed rather than rebuilt
                this.updateAllRowCtrls();
            } else {
                const destroyAndRecreateCtrl = (dataStruct: RowCtrl[] | RowCtrlByRowIndex) => {
                    const ctrl = dataStruct[rowNode.rowIndex!];
                    if (!ctrl) {
                        return;
                    }
                    if (ctrl.rowNode !== rowNode) {
                        // if the node is in the wrong place, then the row model is responsible for triggering a full refresh.
                        return;
                    }
                    // built before the old one is destroyed, so a throw leaves the shown row as it was
                    const newCtrl = this.createRowCon(rowNode, false, false);
                    ctrl.destroyFirstPass();
                    ctrl.destroySecondPass();
                    dataStruct[rowNode.rowIndex!] = newCtrl;
                };

                switch (rowNode.rowPinned) {
                    // replaced, not written into, as a React row container keeps the array it was given
                    case 'top':
                        this.topRowCtrls = this.topRowCtrls.slice();
                        destroyAndRecreateCtrl(this.topRowCtrls);
                        break;
                    case 'bottom':
                        this.bottomRowCtrls = this.bottomRowCtrls.slice();
                        destroyAndRecreateCtrl(this.bottomRowCtrls);
                        break;
                    default:
                        destroyAndRecreateCtrl(this.rowCtrlsByRowIndex);
                        this.updateAllRowCtrls();
                }
            }
        } catch (e) {
            this.showDrawnRows();
            throw e;
        }

        if (!suppressEvent) {
            this.dispatchDisplayedRowsChanged(false);
        }
    }

    public redrawRows(rowNodes?: IRowNode[]): void {
        const { editSvc } = this.beans;
        if (editSvc?.isEditing()) {
            if (editSvc.isBatchEditing()) {
                editSvc.cleanupEditors();
            } else {
                editSvc.stopEditing(undefined, { source: 'api' });
            }
        }

        // if no row nodes provided, then refresh everything
        const partialRefresh = rowNodes != null;

        if (partialRefresh) {
            for (const node of rowNodes ?? []) {
                this.redrawRow(node as RowNode, true);
            }
            this.dispatchDisplayedRowsChanged(false);
            return;
        }

        this.redrawAfterModelUpdate();
    }

    private redrawAfterModelUpdate(params: RefreshViewParams = {}): void {
        const onlyBody = params.onlyBody;
        this.getLockOnRefresh();
        try {
            const focusedCell = this.beans.focusSvc?.getFocusCellToUseAfterRefresh();

            this.updateContainerHeights();
            this.scrollToTopIfNewData(params);

            // never recycle rows on layout change as rows could change from normal DOM layout
            // back to the grid's row positioning.
            const recycleRows = !params.domLayoutChanged && !!params.recycleRows;
            const animate = params.animate && _isAnimateRows(this.gos);

            // after modelUpdate, row indexes can change, so we clear out the rowsByIndex map,
            // however we can reuse the rows, so we keep them but index by rowNode.id
            const rowsToRecycle = recycleRows ? this.getRowsToRecycle() : null;
            const { stickyRowFeature, gos } = this;
            // kept rows are in no map until reused, so those not reused are destroyed however drawing ends
            try {
                if (!recycleRows) {
                    // a redraw that does not animate skips the fade-out, else rapid replaces flicker via opacity:0
                    this.removeAllRowComps(!animate);
                }

                this.workOutFirstAndLastRowsToRender();

                if (stickyRowFeature) {
                    stickyRowFeature.checkStickyRows();

                    // sticky rows brought in from other pages add to the model height
                    const extraHeight = stickyRowFeature.extraTopHeight + stickyRowFeature.extraBottomHeight;
                    if (extraHeight) {
                        this.updateContainerHeights(extraHeight);
                    }
                }

                this.recycleRows(rowsToRecycle, animate);
            } finally {
                if (rowsToRecycle) {
                    this.destroyRowCtrls(Object.values(rowsToRecycle), !!animate && !this.printLayout);
                }
            }
            this.updateAllRowCtrls();

            this.gridBodyCtrl.updateRowCount(params.rowsRefreshed);

            if (!onlyBody) {
                this.refreshPinnedRowComps(gos.get('enableRowPinning') ? recycleRows : undefined);
            } else if (params.withPinned) {
                this.refreshPinnedRowComps();
            }

            this.dispatchDisplayedRowsChanged();

            // if a cell was focused before, ensure focus now.
            if (focusedCell != null) {
                this.restoreFocusedCell(focusedCell);
            }
            this.drawState = ROWS_DRAWN;
        } finally {
            this.releaseLockOnRefresh();
        }

        // recycled rows keep their DOM and changed ones may have rendered before aggregation settled
        this.beans.aggStage?.refreshAggregateDependentCells();
    }

    private scrollToTopIfNewData(params: RefreshViewParams): void {
        const scrollToTop = params.newData || params.newPage;
        const suppressScrollToTop = this.gos.get('suppressScrollOnNewData');

        if (scrollToTop && !suppressScrollToTop) {
            this.gridBodyCtrl.scrollFeature.scrollToTop();
            this.stickyRowFeature?.resetOffsets();
        }
    }

    private updateContainerHeights(additionalHeight = 0): void {
        const { rowContainerHeight } = this;
        // when doing print layout, we don't explicitly set height on the containers
        if (this.printLayout) {
            rowContainerHeight.setModelHeight(null);
            return;
        }

        const containerHeight = this.pageBounds.getCurrentPageHeight();

        rowContainerHeight.setModelHeight(containerHeight + additionalHeight);
    }

    private getLockOnRefresh(): void {
        if (this.drawState === ROWS_DRAWING) {
            throw this.beans.log.errorToThrow(252);
        }

        this.drawState = ROWS_DRAWING;
        this.beans.frameworkOverrides.getLockOnRefresh?.();
    }

    /** Called in `finally`: a draw that has not set `ROWS_DRAWN` by then was ended by a throw. */
    private releaseLockOnRefresh(): void {
        const interrupted = this.drawState === ROWS_DRAWING;
        if (interrupted) {
            this.drawState = ROWS_DRAW_INTERRUPTED;
        }
        // released before the rows are shown, so a throw while showing them cannot keep framework updates queued
        this.beans.frameworkOverrides.releaseLockOnRefresh?.();
        if (interrupted) {
            this.showDrawnRows();
        }
    }

    private showDrawnRows(): void {
        this.updateAllRowCtrls();
        this.dispatchDisplayedRowsChanged();
    }

    public isRefreshInProgress(): boolean {
        return this.drawState === ROWS_DRAWING;
    }

    // sets the focus to the provided cell, if the cell is provided. this way, the user can call refresh without
    // worry about the focus been lost. this is important when the user is using keyboard navigation to do edits
    // and the cellEditor is calling 'refresh' to get other cells to update (as other cells might depend on the
    // edited cell).
    private restoreFocusedCell(cellPosition: CellPosition | null): void {
        if (!cellPosition) {
            return;
        }

        const focusSvc = this.beans.focusSvc;

        const cellToFocus = this.findPositionToFocus(cellPosition);
        if (!cellToFocus) {
            focusSvc.focusHeaderPosition({
                headerPosition: {
                    headerRowIndex: getFocusHeaderRowCount(this.beans) - 1,
                    column: cellPosition.column,
                },
            });
            return;
        }

        // if focus has changed (e.g, if row has been removed, so focus moved up) focus new cell
        if (cellPosition.rowIndex !== cellToFocus.rowIndex || cellPosition.rowPinned != cellToFocus.rowPinned) {
            focusSvc.setFocusedCellOrSpan({
                ...cellToFocus,
                preventScrollOnBrowserFocus: true,
                forceBrowserFocus: true,
            });
            return;
        }

        // if the grid lost focus, we need to try to bring it back
        if (!focusSvc.doesRowOrCellHaveBrowserFocus()) {
            this.updateCellFocus(
                _addGridCommonParams<CellFocusedEvent>(this.gos, {
                    ...cellToFocus,
                    forceBrowserFocus: true,
                    preventScrollOnBrowserFocus: true,
                    type: 'cellFocused',
                })
            );
        }
    }

    private findPositionToFocus(cellPosition: CellPosition): CellPosition | null {
        const { pagination, pageBounds } = this.beans;
        let rowPosition: RowPosition | null = cellPosition;

        // if the provided row isn't on the current page, focus first row of the current page
        if (
            rowPosition.rowPinned == null &&
            pagination &&
            pageBounds &&
            !pagination.isRowInPage(rowPosition.rowIndex)
        ) {
            rowPosition = { rowPinned: null, rowIndex: pageBounds.getFirstRow() };
        }

        while (rowPosition) {
            // shortcut for pagination
            if (rowPosition.rowPinned == null && pageBounds) {
                // if row is before this page, get row above
                if (rowPosition.rowIndex < pageBounds.getFirstRow()) {
                    rowPosition = _getRowAbove(this.beans, { rowPinned: null, rowIndex: 0 });
                    if (!rowPosition) {
                        return null;
                    }
                } else if (rowPosition.rowIndex > pageBounds.getLastRow()) {
                    // if row above this page, start from last row of this page
                    rowPosition = { rowPinned: null, rowIndex: pageBounds.getLastRow() };
                }
            }

            const row = this.getRowByPosition(rowPosition);
            if (row?.isAlive()) {
                return { ...row.getRowPosition(), column: cellPosition.column };
            }
            rowPosition = _getRowAbove(this.beans, rowPosition);
        }

        return null;
    }

    public getAllRowCtrls(): RowCtrl[] {
        const res: RowCtrl[] = [];
        pushAll(res, this.topRowCtrls);
        pushAll(res, this.bottomRowCtrls);
        const stickyRowFeature = this.stickyRowFeature;
        if (stickyRowFeature) {
            pushAll(res, stickyRowFeature.stickyTopRowCtrls);
            pushAll(res, stickyRowFeature.stickyBottomRowCtrls);
        }
        this.beans.spannedRowRenderer?.pushAllCtrls(res);
        const bodyRowCtrls = Object.values(this.rowCtrlsByRowIndex);
        // most grids have only body rows, whose list is then the result
        if (res.length === 0) {
            return bodyRowCtrls;
        }
        pushAll(res, bodyRowCtrls);
        return res;
    }

    public addRenderedRowListener(
        eventName: RenderedRowEvent,
        rowIndex: number,
        callback: IEventListener<RenderedRowEvent>
    ): void {
        const rowComp = this.getRowByPosition({ rowIndex, rowPinned: null });
        if (rowComp) {
            rowComp.addEventListener(eventName, callback);
        }
    }

    public refreshCells({ rowNodes, columns, force, suppressFlash }: RefreshCellsParams = {}): void {
        const refreshCellParams = {
            force,
            newData: false,
            suppressFlash,
        };
        for (const cellCtrl of this.getCellCtrls(rowNodes, columns as AgColumn[])) {
            cellCtrl.refreshOrDestroyCell(refreshCellParams);
        }

        // full-width rows are mode-rendered and not represented by CellCtrls.
        if (rowNodes?.length) {
            for (const rowCtrl of this.getRowCtrls(rowNodes)) {
                if (rowCtrl.isFullWidth()) {
                    rowCtrl.refreshRow(refreshCellParams);
                }
            }
        }
    }

    public refreshRows(params: RefreshRowsParams = {}): void {
        for (const rowCtrl of this.getRowCtrls(params.rowNodes)) {
            rowCtrl.refreshRow(params);
        }
    }

    /** O(1) lookup of a RowCtrl by its RowNode (O(k) for sticky rows, where k is the sticky row count). */
    public getRowCtrlByNode(node: IRowNode): RowCtrl | undefined {
        const indexed = this.getIndexedRowCtrlByNode(node);
        // A pinned row is never sticky, so the scan below cannot match one.
        if (indexed || node.rowPinned) {
            return indexed;
        }
        return this.getStickyRowCtrlByNode(node);
    }

    /** The ctrl at the node's own index, ignoring any sticky copy of the same node. */
    private getIndexedRowCtrlByNode(node: IRowNode): RowCtrl | undefined {
        const rowIndex = node.rowIndex;
        if (rowIndex == null) {
            return undefined;
        }
        const rowPinned = node.rowPinned;
        if (rowPinned === 'top') {
            const ctrl = this.topRowCtrls[rowIndex];
            return ctrl?.rowNode === node ? ctrl : undefined;
        }
        if (rowPinned === 'bottom') {
            const ctrl = this.bottomRowCtrls[rowIndex];
            return ctrl?.rowNode === node ? ctrl : undefined;
        }
        const ctrl = this.rowCtrlsByRowIndex[rowIndex];
        return ctrl?.rowNode === node ? ctrl : undefined;
    }

    private getStickyRowCtrlByNode(node: IRowNode): RowCtrl | undefined {
        const stickyRowFeature = this.stickyRowFeature;
        if (!stickyRowFeature) {
            return undefined;
        }
        for (const c of stickyRowFeature.stickyTopRowCtrls) {
            if (c.rowNode === node) {
                return c;
            }
        }
        for (const c of stickyRowFeature.stickyBottomRowCtrls) {
            if (c.rowNode === node) {
                return c;
            }
        }
        return undefined;
    }

    /** Refreshes the rendered row for the given node if it is currently in the viewport. Null-safe: no-op when node is null or undefined. */
    public refreshRowByNode(node: IRowNode | null | undefined): void {
        if (!node) {
            return;
        }
        // A node can be rendered more than once: sticky as well as at its own index, and again as the
        // owner of a spanned cell. getRowCtrlByNode returns one, so callers relying on it alone leave
        // the other copies showing the pre-refresh value.
        const indexed = this.getIndexedRowCtrlByNode(node);
        indexed?.refreshRow();
        const sticky = node.rowPinned ? undefined : this.getStickyRowCtrlByNode(node);
        if (sticky && sticky !== indexed) {
            sticky.refreshRow();
        }
        this.beans.spannedRowRenderer?.refreshRowsOf(node as RowNode);
    }

    /**
     * @param rowNodes if provided, returns the RowCtrls for the provided rowNodes. otherwise returns all RowCtrls.
     */
    public getRowCtrls(rowNodes?: IRowNode[] | null): RowCtrl[] {
        const rowIdsMap = mapRowNodes(rowNodes);
        const allRowCtrls = this.getAllRowCtrls();
        if (!rowNodes || !rowIdsMap) {
            return allRowCtrls;
        }

        return allRowCtrls.filter((rowCtrl) => {
            const rowNode = rowCtrl.rowNode;
            return isRowInMap(rowNode, rowIdsMap);
        });
    }

    // returns CellCtrl's that match the provided rowNodes and columns. eg if one row node
    // and two columns provided, that identifies 4 cells, so 4 CellCtrl's returned.
    public getCellCtrls(rowNodes?: IRowNode[] | null, columns?: (string | AgColumn)[]): CellCtrl[] {
        let cols: Set<AgColumn> | undefined;
        if (_exists(columns)) {
            cols = new Set();
            for (let i = 0, len = columns.length; i < len; ++i) {
                const column = this.colModel.getCol(columns[i]);
                if (column) {
                    cols.add(column);
                }
            }
        }

        const res: CellCtrl[] = [];
        for (const rowCtrl of this.getRowCtrls(rowNodes)) {
            for (const cellCtrl of rowCtrl.getAllCellCtrls()) {
                const excludeColFromRefresh = cols && !cols.has(cellCtrl.column);

                if (excludeColFromRefresh) {
                    continue;
                }

                res.push(cellCtrl);
            }
        }
        return res;
    }

    public override destroy(): void {
        const spansTimeout = this.spansTimeout;
        if (spansTimeout !== null) {
            clearTimeout(spansTimeout);
        }
        this.eventSvc.removeListener('cellSelectionChanged', this.onCellSelectionChanged);
        this.removeAllRowComps(true);
        // the pinned rows are no rendered rows, so removing those spares them
        destroyRowCtrlsNow(this.topRowCtrls);
        destroyRowCtrlsNow(this.bottomRowCtrls);
        this.topRowCtrls = [];
        this.bottomRowCtrls = [];
        super.destroy();
    }

    private removeAllRowComps(suppressAnimation: boolean): void {
        const rowIndexesToRemove = Object.keys(this.rowCtrlsByRowIndex);
        this.removeRowCtrls(rowIndexesToRemove, suppressAnimation);

        this.stickyRowFeature?.destroyStickyCtrls();
    }

    private getRowsToRecycle(): RowCtrlByRowNodeIdMap {
        // remove all stub nodes, they can't be reused, as no rowNode id
        const stubNodeIndexes: string[] = [];
        for (const index of Object.keys(this.rowCtrlsByRowIndex)) {
            const rowCtrl = this.rowCtrlsByRowIndex[index as any];
            const stubNode = rowCtrl.rowNode.id == null;
            if (stubNode) {
                stubNodeIndexes.push(index);
            }
        }
        this.removeRowCtrls(stubNodeIndexes);

        // then clear out rowCompsByIndex, but before that take a copy, but index by id, not rowIndex
        const ctrlsByIdMap: RowCtrlByRowNodeIdMap = Object.create(null);
        for (const rowCtrl of Object.values(this.rowCtrlsByRowIndex)) {
            const rowNode = rowCtrl.rowNode;
            ctrlsByIdMap[rowNode.id!] = rowCtrl;
        }
        this.rowCtrlsByRowIndex = {};

        return ctrlsByIdMap;
    }

    // takes array of row indexes
    private removeRowCtrls(rowsToRemove: any[], suppressAnimation: boolean = false) {
        // if no fromIndex then set to -1, which will refresh everything
        // let realFromIndex = -1;

        for (const indexToRemove of rowsToRemove) {
            const rowCtrl = this.rowCtrlsByRowIndex[indexToRemove];
            if (rowCtrl) {
                rowCtrl.destroyFirstPass(suppressAnimation);
                rowCtrl.destroySecondPass();
            }
            delete this.rowCtrlsByRowIndex[indexToRemove];
        }
    }

    private onBodyScroll(e: BodyScrollEvent) {
        if (e.direction !== 'vertical') {
            return;
        }
        this.redraw({ afterScroll: true });
    }

    // gets called when rows don't change, but viewport does, so after:
    // 1) height of grid body changes, ie number of displayed rows has changed
    // 2) grid scrolled to new position
    // 3) ensure index visible (which is a scroll)
    public redraw(params: { afterScroll?: boolean; force?: boolean } = {}) {
        if (this.drawState === ROWS_DRAW_INTERRUPTED) {
            // the draw that threw may have stopped before any of its steps
            this.owedDraw |= OWED_DRAW_BODY | OWED_DRAW_NO_ANIMATE;
        }
        if ((this.owedDraw & OWED_DRAW_BODY) !== 0) {
            this.flushOwedDraw();
            return;
        }

        const { focusSvc, animationFrameSvc } = this.beans;
        const { afterScroll, force } = params;
        let cellFocused: CellPosition | undefined;

        const stickyRowFeature = this.stickyRowFeature;
        // only try to refocus cells shifting in and out of sticky container
        // if the browser supports focus ({ preventScroll })
        if (stickyRowFeature) {
            cellFocused = focusSvc?.getFocusCellToUseAfterRefresh() ?? undefined;
        }

        const oldFirstRow = this.firstRenderedRow;
        const oldLastRow = this.lastRenderedRow;

        // a throw outside a locked draw shows the rows drawn, and the next redraw redoes the draw whole
        try {
            this.workOutFirstAndLastRowsToRender();

            let hasStickyRowChanges = false;
            if (stickyRowFeature) {
                hasStickyRowChanges = stickyRowFeature.checkStickyRows();

                // sticky rows brought in from other pages add to the model height
                const extraHeight = stickyRowFeature.extraTopHeight + stickyRowFeature.extraBottomHeight;
                if (extraHeight) {
                    this.updateContainerHeights(extraHeight);
                }
            }

            const rangeChanged = this.firstRenderedRow !== oldFirstRow || this.lastRenderedRow !== oldLastRow;

            if (afterScroll && !hasStickyRowChanges && !rangeChanged && !force) {
                return;
            }

            this.getLockOnRefresh();
            try {
                this.recycleRows(null, false, afterScroll);
                this.updateAllRowCtrls();
                this.drawState = ROWS_DRAWN;
            } finally {
                this.releaseLockOnRefresh();
            }
            // AfterScroll results in flushSync in React but we need to disable flushSync for sticky row group changes to avoid flashing
            this.dispatchDisplayedRowsChanged(afterScroll && !hasStickyRowChanges);
        } catch (e) {
            // a throw inside a locked draw was handled as the lock was released; one inside another's draw is its
            if (this.drawState === ROWS_DRAWN && (this.owedDraw & OWED_DRAW_BODY) === 0) {
                this.drawState = ROWS_DRAW_INTERRUPTED;
                this.showDrawnRows();
            }
            throw e;
        }

        if (cellFocused != null) {
            const newFocusedCell = focusSvc?.getFocusCellToUseAfterRefresh();

            if (cellFocused != null && newFocusedCell == null) {
                animationFrameSvc?.flushAllFrames();
                this.restoreFocusedCell(cellFocused);
            }
        }
    }

    private removeRowCompsNotToDraw(indexesToDraw: number[], suppressAnimation: boolean): void {
        // for speedy lookup, dump into map
        const indexesToDrawMap: { [index: string]: boolean } = {};
        for (const index of indexesToDraw) {
            indexesToDrawMap[index] = true;
        }

        const existingIndexes = Object.keys(this.rowCtrlsByRowIndex);
        const indexesNotToDraw = existingIndexes.filter((index) => !indexesToDrawMap[index]);

        this.removeRowCtrls(indexesNotToDraw, suppressAnimation);
    }

    private calculateIndexesToDraw(rowsToRecycle?: { [key: string]: RowCtrl } | null): number[] {
        // all in all indexes in the viewport
        const indexesToDraw: number[] = [];
        for (let i = this.firstRenderedRow; i <= this.lastRenderedRow; i++) {
            indexesToDraw.push(i);
        }

        const pagination = this.beans.pagination;
        // if focus should be on a row, ensure the row is rendered.
        const focusedRowIndex = this.beans.focusSvc?.getFocusedCell()?.rowIndex;
        if (
            focusedRowIndex != null &&
            (focusedRowIndex < this.firstRenderedRow || focusedRowIndex > this.lastRenderedRow) &&
            (!pagination || pagination.isRowInPage(focusedRowIndex)) &&
            focusedRowIndex < this.rowModel.getRowCount()
        ) {
            indexesToDraw.push(focusedRowIndex);
        }

        const checkRowToDraw = (rowComp: RowCtrl) => {
            const index = rowComp.rowNode.rowIndex;
            if (index == null || index === focusedRowIndex) {
                return;
            }
            if (index < this.firstRenderedRow || index > this.lastRenderedRow) {
                if (this.doNotUnVirtualiseRow(rowComp)) {
                    indexesToDraw.push(index);
                }
            }
        };

        // if we are redrawing due to scrolling change, then old rows are in this.rowCompsByIndex
        for (const rowCtrl of Object.values(this.rowCtrlsByRowIndex)) {
            checkRowToDraw(rowCtrl);
        }

        // if we are redrawing due to model update, then old rows are in rowsToRecycle
        if (rowsToRecycle) {
            for (const rowCtrl of Object.values(rowsToRecycle)) {
                checkRowToDraw(rowCtrl);
            }
        }

        indexesToDraw.sort((a, b) => a - b);

        const ret: number[] = [];

        for (let i = 0; i < indexesToDraw.length; i++) {
            const currRow = indexesToDraw[i];
            const rowNode = this.rowModel.getRow(currRow);
            if (rowNode && !rowNode.sticky) {
                ret.push(currRow);
            }
        }

        return ret;
    }

    private recycleRows(rowsToRecycle?: { [key: string]: RowCtrl } | null, animate = false, afterScroll = false) {
        // the row can already exist and be in the following:
        // rowsToRecycle -> if model change, then the index may be different, however row may
        //                         exist here from previous time (mapped by id).
        // this.rowCompsByIndex -> if just a scroll, then this will contain what is currently in the viewport

        // this is all the indexes we want, including those that already exist, so this method
        // will end up going through each index and drawing only if the row doesn't already exist
        const indexesToDraw = this.calculateIndexesToDraw(rowsToRecycle);

        // never animate when doing print layout - as we want to get things ready to print as quickly as possible,
        // otherwise we risk the printer printing a row that's half faded (half way through fading in)
        // Don't animate rows that have been added or removed as part of scrolling
        if (this.printLayout || afterScroll) {
            animate = false;
        }

        this.removeRowCompsNotToDraw(indexesToDraw, !animate);

        // add in new rows
        for (const rowIndex of indexesToDraw) {
            this.createOrUpdateRowCtrl(rowIndex, rowsToRecycle, animate, afterScroll);
        }
    }

    /** Builds the spanned rows from the rows drawn, then tells the row containers to show both. */
    private dispatchDisplayedRowsChanged(afterScroll: boolean = false): void {
        this.beans.spannedRowRenderer?.createAllCtrls();
        // a container not set up yet reads the rows when it is, and a destroyed one is still registered
        const ctrlsSvc = this.ctrlsSvc;
        for (let i = 0, len = ROW_CONTAINER_NAMES.length; i < len; ++i) {
            const container = ctrlsSvc.get(ROW_CONTAINER_NAMES[i]);
            if (container?.isAlive()) {
                container.onDisplayedRowsChanged(afterScroll);
            }
        }
        this.eventSvc.dispatchEvent({
            type: 'displayedRowsChanged',
            afterScroll,
        });
    }

    private onDisplayedColumnsChanged(): void {
        const visibleCols = this.visibleCols;
        const pinningLeft = visibleCols.leftCols.length > 0;
        const pinningRight = visibleCols.rightCols.length > 0;
        const atLeastOneChanged = this.pinningLeft !== pinningLeft || pinningRight !== this.pinningRight;

        if (atLeastOneChanged) {
            this.pinningLeft = pinningLeft;
            this.pinningRight = pinningRight;

            if (this.embedFullWidthRows) {
                this.redrawFullWidthEmbeddedRows();
            }
        }
    }

    // when embedding, what gets showed in each section depends on what is pinned. eg if embedding group expand / collapse,
    // then it should go into the pinned left area if pinning left, or the center area if not pinning.
    private redrawFullWidthEmbeddedRows(): void {
        // if either of the pinned panels has shown / hidden, then need to redraw the fullWidth bits when
        // embedded, as what appears in each section depends on whether we are pinned or not
        const rowsToRemove: string[] = [];

        for (const fullWidthCtrl of this.getFullWidthRowCtrls()) {
            const rowIndex = fullWidthCtrl.rowNode.rowIndex;
            rowsToRemove.push(rowIndex!.toString());
        }

        this.refreshPinnedRowComps();
        this.removeRowCtrls(rowsToRemove);
        this.redraw({ afterScroll: true, force: true });
    }

    public getFullWidthRowCtrls(rowNodes?: IRowNode[]): RowCtrl[] {
        const rowNodesMap = mapRowNodes(rowNodes);

        return this.getAllRowCtrls().filter((rowCtrl: RowCtrl) => {
            // include just full width
            if (!rowCtrl.isFullWidth()) {
                return false;
            }

            // if Row Nodes provided, we exclude where Row Node is missing
            const rowNode = rowCtrl.rowNode;
            if (rowNodesMap != null && !isRowInMap(rowNode, rowNodesMap)) {
                return false;
            }

            return true;
        });
    }

    private createOrUpdateRowCtrl(
        rowIndex: number,
        rowsToRecycle: { [key: string]: RowCtrl | null } | null | undefined,
        animate: boolean,
        afterScroll: boolean
    ): void {
        let rowNode: RowNode | undefined;
        let rowCtrl: RowCtrl | null = this.rowCtrlsByRowIndex[rowIndex];

        // if no row comp, see if we can get it from the previous rowComps
        if (!rowCtrl) {
            rowNode = this.rowModel.getRow(rowIndex);
            if (_exists(rowNode) && _exists(rowsToRecycle) && rowsToRecycle[rowNode.id!] && rowNode.alreadyRendered) {
                rowCtrl = rowsToRecycle[rowNode.id!];
                rowsToRecycle[rowNode.id!] = null;
            }
        }

        const creatingNewRowCtrl = !rowCtrl;

        if (creatingNewRowCtrl) {
            // create a new one
            rowNode ??= this.rowModel.getRow(rowIndex);

            if (_exists(rowNode)) {
                rowCtrl = this.createRowCon(rowNode, animate, afterScroll);
            } else {
                // this should never happen - if somehow we are trying to create
                // a row for a rowNode that does not exist.
                return;
            }
        }

        if (rowNode) {
            // set node as 'alreadyRendered' to ensure we only recycle rowComps that have been rendered, this ensures
            // we don't reuse rowComps that have been removed and then re-added in the same batch transaction.
            rowNode.alreadyRendered = true;
        }

        this.rowCtrlsByRowIndex[rowIndex] = rowCtrl!;
    }

    private destroyRowCtrls(rowCtrls: (RowCtrl | null)[], animate: boolean): void {
        const executeInAWhileFuncs: (() => void)[] = [];
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            const rowCtrl = rowCtrls[i];
            // if row was used, then it's null
            if (!rowCtrl) {
                continue;
            }

            if (this.cachedRowCtrls && rowCtrl.isCacheable()) {
                this.cachedRowCtrls.addRow(rowCtrl);
                continue;
            }

            if (animate) {
                rowCtrl.refreshOwed();
            }
            rowCtrl.destroyFirstPass(!animate);
            if (animate) {
                const instanceId = rowCtrl.instanceId;
                this.zombieRowCtrls[instanceId] = rowCtrl;
                executeInAWhileFuncs.push(() => {
                    rowCtrl.destroySecondPass();
                    delete this.zombieRowCtrls[instanceId];
                });
            } else {
                rowCtrl.destroySecondPass();
            }
        }
        if (animate) {
            // this ensures we fire displayedRowsChanged AFTER all the 'executeInAWhileFuncs' get
            // executed, as we added it to the end of the list.
            executeInAWhileFuncs.push(() => {
                if (this.isAlive()) {
                    this.updateAllRowCtrls();
                    this.dispatchDisplayedRowsChanged();
                }
            });
            window.setTimeout(() => {
                for (const func of executeInAWhileFuncs) {
                    func();
                }
            }, ROW_ANIMATION_TIMEOUT);
        }
    }

    private getRowBuffer(): number {
        return this.gos.get('rowBuffer');
    }

    private getRowBufferInPixels() {
        const rowsToBuffer = this.getRowBuffer();
        const defaultRowHeight = _getRowHeightAsNumber(this.beans);

        return rowsToBuffer * defaultRowHeight;
    }

    private workOutFirstAndLastRowsToRender(): void {
        const { rowContainerHeight, pageBounds, rowModel } = this;
        rowContainerHeight.updateOffset();
        let newFirst: number;
        let newLast: number;

        if (!rowModel.isRowsToRender()) {
            newFirst = 0;
            newLast = -1; // setting to -1 means nothing in range
        } else if (this.printLayout) {
            this.beans.environment.refreshRowHeightVariable();
            // Print layout renders the whole page, so every row in it has its height worked out first.
            this.ensureAllRowsInRangeHaveHeightsCalculated(0, Infinity);
            newFirst = pageBounds.getFirstRow();
            newLast = pageBounds.getLastRow();
        } else {
            const bufferPixels = this.getRowBufferInPixels();
            const scrollFeature = this.ctrlsSvc.getScrollFeature();
            const suppressRowVirtualisation = this.gos.get('suppressRowVirtualisation');

            let rowHeightsChanged: boolean;
            let firstPixel: number;
            let lastPixel: number;
            do {
                const paginationOffset = pageBounds.getPixelOffset();
                const { pageFirstPixel, pageLastPixel } = pageBounds.getCurrentPagePixelRange();
                const divStretchOffset = rowContainerHeight.divStretchOffset;

                const bodyVRange = scrollFeature.getVScrollPosition();
                const bodyTopPixel = bodyVRange.top;
                const bodyBottomPixel = bodyVRange.bottom;

                if (suppressRowVirtualisation) {
                    firstPixel = pageFirstPixel + divStretchOffset;
                    lastPixel = pageLastPixel + divStretchOffset;
                } else {
                    firstPixel =
                        Math.max(bodyTopPixel + paginationOffset - bufferPixels, pageFirstPixel) + divStretchOffset;
                    lastPixel =
                        Math.min(bodyBottomPixel + paginationOffset + bufferPixels, pageLastPixel) + divStretchOffset;
                }

                this.firstVisibleVPixel = Math.max(bodyTopPixel + paginationOffset, pageFirstPixel) + divStretchOffset;
                this.lastVisibleVPixel = Math.min(bodyBottomPixel + paginationOffset, pageLastPixel) + divStretchOffset;

                // if the rows we are about to display get their heights changed, then that upsets the calcs from above.
                rowHeightsChanged = this.ensureAllRowsInRangeHaveHeightsCalculated(firstPixel, lastPixel);
            } while (rowHeightsChanged);

            let firstRowIndex = rowModel.getRowIndexAtPixel(firstPixel);
            let lastRowIndex = rowModel.getRowIndexAtPixel(lastPixel);

            const pageFirstRow = pageBounds.getFirstRow();
            const pageLastRow = pageBounds.getLastRow();

            // adjust, in case buffer extended actual size
            if (firstRowIndex < pageFirstRow) {
                firstRowIndex = pageFirstRow;
            }

            if (lastRowIndex > pageLastRow) {
                lastRowIndex = pageLastRow;
            }

            newFirst = firstRowIndex;
            newLast = lastRowIndex;
        }

        // sometimes user doesn't set CSS right and ends up with grid with no height and grid ends up
        // trying to render all the rows, eg 10,000+ rows. this will kill the browser. so instead of
        // killing the browser, we limit the number of rows. just in case some use case we didn't think
        // of, we also have a property to not do this operation.
        const rowLayoutNormal = _isDomLayout(this.gos, 'normal');
        const suppressRowCountRestriction = this.gos.get('suppressMaxRenderedRowRestriction');
        const rowBufferMaxSize = Math.max(this.getRowBuffer(), 500);

        if (rowLayoutNormal && !suppressRowCountRestriction) {
            if (newLast - newFirst > rowBufferMaxSize) {
                newLast = newFirst + rowBufferMaxSize;
            }
        }

        const firstDiffers = newFirst !== this.firstRenderedRow;
        const lastDiffers = newLast !== this.lastRenderedRow;

        if (firstDiffers || lastDiffers) {
            this.firstRenderedRow = newFirst;
            this.lastRenderedRow = newLast;

            this.eventSvc.dispatchEvent({
                type: 'viewportChanged',
                firstRow: newFirst,
                lastRow: newLast,
            });
        }
    }

    /**
     * This event will only be fired once, and is queued until after the browser next renders.
     * This allows us to fire an event during the start of the render cycle, when we first see data being rendered
     * but not execute the event until all of the data has finished being rendered to the dom.
     */
    public dispatchFirstDataRenderedEvent() {
        if (this.dataFirstRenderedFired) {
            return;
        }
        this.dataFirstRenderedFired = true;

        // See AG-7018
        _requestAnimationFrame(this.beans, () => {
            if (!this.isAlive()) {
                return;
            }
            const beans = this.beans;
            beans.eventSvc.dispatchEvent({
                type: 'firstDataRendered',
                firstRow: this.firstRenderedRow,
                lastRow: this.lastRenderedRow,
            });
            // after the event, whose report follows it, then the state read against the pinned rows
            beans.pinnedRowModel?.applyIsRowPinned();
            beans.stateSvc?.onFirstDataRendered();
        });
    }

    private ensureAllRowsInRangeHaveHeightsCalculated(topPixel: number, bottomPixel: number): boolean {
        const pinnedRowHeightsChanged = this.pinnedRowModel?.ensureRowHeightsValid();

        // ensure sticky rows heights are all updated
        const stickyHeightsChanged = this.stickyRowFeature?.ensureRowHeightsValid();
        const { pageBounds, rowModel } = this;
        // ensureRowHeightsVisible only works with CSRM, as it's the only row model that allows lazy row height calcs.
        // all the other row models just hard code so the method just returns back false
        const rowModelHeightsChanged = rowModel.ensureRowHeightsValid(
            topPixel,
            bottomPixel,
            pageBounds.getFirstRow(),
            pageBounds.getLastRow()
        );
        if (rowModelHeightsChanged || stickyHeightsChanged) {
            pageBounds.calculatePages();
            this.beans.spannedRowRenderer?.resizeBodySpans();
        }

        if (stickyHeightsChanged || rowModelHeightsChanged || pinnedRowHeightsChanged) {
            this.updateContainerHeights();
            return true;
        }
        return false;
    }

    // check that none of the rows to remove are editing or focused as:
    // a) if editing, we want to keep them, otherwise the user will loose the context of the edit,
    //    eg user starts editing, enters some text, then scrolls down and then up, next time row rendered
    //    the edit is reset - so we want to keep it rendered.
    // b) if focused, we want ot keep keyboard focus, so if user ctrl+c, it goes to clipboard,
    //    otherwise the user can range select and drag (with focus cell going out of the viewport)
    //    and then ctrl+c, nothing will happen if cell is removed from dom.
    // c) if detail record of master detail, as users complained that the context of detail rows
    //    was getting lost when detail row out of view. eg user expands to show detail row,
    //    then manipulates the detail panel (eg sorts the detail grid), then context is lost
    //    after detail panel is scrolled out of / into view.
    private doNotUnVirtualiseRow(rowCtrl: RowCtrl): boolean {
        const REMOVE_ROW: boolean = false;
        const KEEP_ROW: boolean = true;
        const rowNode = rowCtrl.rowNode;

        const rowHasFocus = this.focusSvc.isRowFocused(rowNode.rowIndex!, rowNode.rowPinned);
        const rowIsEditing = this.editSvc?.isEditing(rowCtrl);
        const rowIsDetail = rowNode.detail;

        const mightWantToKeepRow = rowHasFocus || rowIsEditing || rowIsDetail;

        // if we deffo don't want to keep it,
        if (!mightWantToKeepRow) {
            return REMOVE_ROW;
        }

        // editing row, only remove if it is no longer rendered, eg filtered out or new data set.
        // the reason we want to keep is if user is scrolling up and down, we don't want to loose
        // the context of the editing in process.
        const rowNodePresent = this.isRowPresent(rowNode);
        return rowNodePresent ? KEEP_ROW : REMOVE_ROW;
    }

    private isRowPresent(rowNode: RowNode): boolean {
        if (!this.rowModel.isRowPresent(rowNode)) {
            return false;
        }
        return this.beans.pagination?.isRowInPage(rowNode.rowIndex!) ?? true;
    }

    private createRowCon(rowNode: RowNode, animate: boolean, afterScroll: boolean): RowCtrl {
        const rowCtrlFromCache = this.cachedRowCtrls?.getRow(rowNode) ?? null;
        if (rowCtrlFromCache) {
            return rowCtrlFromCache;
        }

        // we don't use animations frames for printing, so the user can put the grid into print mode
        // and immediately print - otherwise the user would have to wait for the rows to draw in the background
        // (via the animation frames) which is awkward to do from code.

        // we only do the animation frames after scrolling, as this is where we want the smooth user experience.
        // having animation frames for other times makes the grid look 'jumpy'.

        const useAnimationFrameForCreate = afterScroll && !this.printLayout && !!this.beans.animationFrameSvc?.active;

        const res = new RowCtrl(rowNode, this.beans, animate, useAnimationFrameForCreate, this.printLayout);

        return res;
    }

    public getRenderedNodes() {
        const viewportRows = Object.values(this.rowCtrlsByRowIndex).map((rowCtrl) => rowCtrl.rowNode);
        const stickyTopRows = this.getStickyTopRowCtrls().map((rowCtrl) => rowCtrl.rowNode);
        const stickyBottomRows = this.getStickyBottomRowCtrls().map((rowCtrl) => rowCtrl.rowNode);
        return [...stickyTopRows, ...viewportRows, ...stickyBottomRows];
    }

    /** all cell starts in display order, including those outside the column viewport */
    public getCellColumnsForRow(rowNode: IRowNode): AgColumn[] {
        const { allCols, colSpanColCount } = this.visibleCols;
        if (!colSpanColCount) {
            return allCols;
        }
        const rowCtrl = this.getRowCtrlByNode(rowNode);
        return this.isFullWidthRow(rowNode as RowNode, rowCtrl ?? null)
            ? allCols
            : _getColsForRow(rowNode, allCols, rowCtrl?.getColSpans(), null, null);
    }

    public isFullWidthRow(rowNode: RowNode, rowCtrl: RowCtrl | null = this.getRowCtrlByNode(rowNode) ?? null): boolean {
        return rowCtrl ? rowCtrl.isFullWidth() : getRowTypeForNode(this.beans, rowNode) !== 'Normal';
    }

    /** The column starting the cell that covers `column` in `rowNode`'s row, rendered or not. */
    public getSpanningCol(column: AgColumn, rowNode: RowNode): AgColumn {
        if (column.allColsIndex < 0) {
            return column;
        }
        const rowCtrl = this.getRowCtrlByNode(rowNode);
        if (this.isFullWidthRow(rowNode, rowCtrl ?? null)) {
            return column;
        }
        const visibleCols = this.visibleCols;
        const lane = column.pinnedLane;
        let cols: AgColumn[];
        if (lane === 1) {
            cols = visibleCols.centerCols;
        } else if (lane === 0) {
            cols = visibleCols.leftCols;
        } else {
            cols = visibleCols.rightCols;
        }
        const index = column.allColsIndex - cols[0].allColsIndex;
        // the rendered row's spans, so the walk asks no `colSpan` its layout already asked
        const colSpans = rowCtrl?.getColSpans();
        for (let i = 0; i < index;) {
            const next = i + _getRowColSpan(rowNode, cols, i, colSpans);
            if (next > index) {
                return cols[i];
            }
            i = next;
        }
        return column;
    }

    public getRowByPosition(rowPosition: RowPosition): RowCtrl | null {
        let rowCtrl: RowCtrl | null;
        const { rowIndex } = rowPosition;
        switch (rowPosition.rowPinned) {
            case 'top':
                rowCtrl = this.topRowCtrls[rowIndex];
                break;
            case 'bottom':
                rowCtrl = this.bottomRowCtrls[rowIndex];
                break;
            default:
                rowCtrl =
                    this.rowCtrlsByRowIndex[rowIndex] ??
                    this.getStickyTopRowCtrls().find((ctrl) => ctrl.rowNode.rowIndex === rowIndex) ??
                    this.getStickyBottomRowCtrls().find((ctrl) => ctrl.rowNode.rowIndex === rowIndex) ??
                    null;
                break;
        }

        return rowCtrl;
    }

    // returns true if any row between startIndex and endIndex is rendered. used by
    // SSRM or IRM, as they don't want to purge visible blocks from cache.
    public isRangeInRenderedViewport(startIndex: number, endIndex: number): boolean {
        // parent closed means the parent node is not expanded, thus these blocks are not visible
        const parentClosed = startIndex == null || endIndex == null;
        if (parentClosed) {
            return false;
        }

        const blockAfterViewport = startIndex > this.lastRenderedRow;
        const blockBeforeViewport = endIndex < this.firstRenderedRow;
        const blockInsideViewport = !blockBeforeViewport && !blockAfterViewport;

        return blockInsideViewport;
    }
}

function destroyRowCtrlsNow(rowCtrls: RowCtrl[]): void {
    for (let i = 0, len = rowCtrls.length; i < len; ++i) {
        const rowCtrl = rowCtrls[i];
        rowCtrl.destroyFirstPass(true);
        rowCtrl.destroySecondPass();
    }
}

class RowCtrlCache {
    // keyed by node, as a reloaded row can reuse the id of the node a cached ctrl belongs to
    private readonly entriesMap = new Map<RowNode, RowCtrl>();

    // list for keeping order
    private readonly entriesList: RowCtrl[] = [];

    private readonly maxCount: number;

    constructor(maxCount: number) {
        this.maxCount = maxCount;
    }

    public addRow(rowCtrl: RowCtrl): void {
        this.entriesMap.set(rowCtrl.rowNode, rowCtrl);
        this.entriesList.push(rowCtrl);
        rowCtrl.setCached(true);

        if (this.entriesList.length > this.maxCount) {
            const rowCtrlToDestroy = this.entriesList[0];
            rowCtrlToDestroy.destroyFirstPass();
            rowCtrlToDestroy.destroySecondPass();
            this.removeFromCache(rowCtrlToDestroy);
        }
    }

    public getRow(rowNode: RowNode): RowCtrl | null {
        const res = this.entriesMap.get(rowNode);

        if (!res) {
            return null;
        }

        this.removeFromCache(res);
        res.setCached(false);

        return res;
    }

    /** Destroys the row's cached ctrl, telling whether there was one. */
    public removeRow(rowNode: RowNode): boolean {
        const ctrl = this.entriesMap.get(rowNode);
        if (!ctrl) {
            return false;
        }
        ctrl.destroyFirstPass(true);
        ctrl.destroySecondPass();
        this.removeFromCache(ctrl);
        return true;
    }

    public removeFromCache(rowCtrl: RowCtrl): void {
        this.entriesMap.delete(rowCtrl.rowNode);
        _removeFromArray(this.entriesList, rowCtrl);
    }

    public getEntries(): RowCtrl[] {
        return this.entriesList;
    }
}

interface RefreshViewParams {
    recycleRows?: boolean;
    animate?: boolean;
    onlyBody?: boolean;
    /** With `onlyBody`: the pinned rows are drawn too, keeping their rows. */
    withPinned?: boolean;
    /** The rows refreshed: the grid's role is settled again, which the rows' aria level reads. */
    rowsRefreshed?: boolean;
    // when new data, grid scrolls back to top
    newData?: boolean;
    newPage?: boolean;
    domLayoutChanged?: boolean;
}

export function mapRowNodes(rowNodes?: IRowNode[] | null): RowKeysByPinned | undefined {
    if (!rowNodes) {
        return;
    }

    const res: RowKeysByPinned = {
        top: new Set(),
        bottom: new Set(),
        normal: new Set(),
    };

    for (const rowNode of rowNodes) {
        const key = rowKey(rowNode);
        switch (rowNode.rowPinned) {
            case 'top':
                res.top.add(key);
                break;
            case 'bottom':
                res.bottom.add(key);
                break;
            default:
                res.normal.add(key);
                break;
        }
    }

    return res;
}

export function isRowInMap(rowNode: RowNode, rowKeysMap: RowKeysByPinned): boolean {
    const key = rowKey(rowNode);
    switch (rowNode.rowPinned) {
        case 'top':
            return rowKeysMap.top.has(key);
        case 'bottom':
            return rowKeysMap.bottom.has(key);
        default:
            return rowKeysMap.normal.has(key);
    }
}

/** A row with no id yet, such as one still loading, is known only by its node. */
const rowKey = (rowNode: IRowNode): string | IRowNode => rowNode.id ?? rowNode;

const pushAll = <T>(res: T[], items: T[]): void => {
    for (let i = 0, len = items.length; i < len; ++i) {
        res.push(items[i]);
    }
};
