import {
    _addOrRemoveAttribute,
    _batchCall,
    _escapeString,
    _exists,
    _getActiveDomElement,
    _isElementChildOfClass,
    _isVisible,
    _makeNull,
    _setAriaExpanded,
    _setAriaLevel,
    _setAriaRowIndex,
} from 'ag-stack';

import type { CompBeanOwner } from '../../components/emptyBean';
import { destroyCompBean, setupCompBean } from '../../components/emptyBean';
import { BeanStub } from '../../context/beanStub';
import type { BeanCollection } from '../../context/context';
import type { AgColumn, ColumnLane } from '../../entities/agColumn';
import type { RowStyle } from '../../entities/gridOptions';
import { _getAbsoluteRowIndex } from '../../entities/positionUtils';
import type { RowNode } from '../../entities/rowNode';
import type { AgEventType } from '../../eventTypes';
import type {
    CellFocusedEvent,
    RowClickedEvent,
    RowDoubleClickedEvent,
    RowEvent,
    VirtualRowRemovedEvent,
} from '../../events';
import {
    _addGridCommonParams,
    _canSkipShowingRowGroup,
    _getConfiguredRowHeight,
    _getGrandTotalRow,
    _isAnimateRows,
    _isClientSideLoadingRow,
    _isDomLayout,
    _isFullWidthGroupRow,
    _isGetRowHeightFunction,
    _isRowSelection,
    _isServerSideRowModel,
    _setDomData,
} from '../../gridOptionsUtils';
import type { PinnedSectionWidths } from '../../headerRendering/headerUtils';
import { getAriaHeaderRowCount, getPinnedSectionWidths } from '../../headerRendering/headerUtils';
import type { BrandedType } from '../../interfaces/brandedType';
import type { ProcessRowParams, RenderedRowEvent } from '../../interfaces/iCallbackParams';
import type { RefreshRowsParams } from '../../interfaces/iCellsParams';
import type { ColumnPinnedSide } from '../../interfaces/iColumn';
import type { WithoutGridCommon } from '../../interfaces/iCommon';
import type { HorizontalSection, HorizontalSectionMap } from '../../interfaces/iGridSection';
import type { CellChangedEvent, DataChangedEvent, IRowNode } from '../../interfaces/iRowNode';
import type { RowPosition } from '../../interfaces/iRowPosition';
import type { UserCompDetails } from '../../interfaces/iUserCompDetails';
import type { GetNoteParams } from '../../interfaces/notes';
import { calculateRowLevel } from '../../styling/rowStyleService';
import { _isStopPropagationForAgGrid } from '../../utils/gridEvent';
import { _clamp } from '../../utils/number';
import type { Component } from '../../widgets/component';
import { CellCtrl } from '../cell/cellCtrl';
import type { ICellRenderer, ICellRendererParams } from '../cellRenderers/iCellRenderer';
import { DOM_DATA_KEY_ROW_CTRL } from '../renderUtils';
import { FullWidthRowFeature } from './fullWidthRowFeature';
import type { FullWidthTarget, IRowModeFeature } from './iRowModeFeature';
import { NormalRowFeature } from './normalRowFeature';
import type { RowComp } from './rowComp';

type RowType = 'Normal' | 'FullWidth' | 'FullWidthLoading' | 'FullWidthGroup' | 'FullWidthDetail';

let instanceIdSequence = 0;
/** Never mutated, so every row with no style shares it, and React sees the same reference. */
const NO_ROW_STYLE: RowStyle = {};

// What a held draw owes a row: a data set outranks an update, redrawing without a flash; one pass applies all.
const OWED_DATA_UPDATE = 1;
const OWED_DATA_SET = 2;
const OWED_INDEX = 4;
const OWED_CELLS = 8;
const OWED_CELLS_FLASH = 16;
const OWED_CELLS_RERENDER = 32;
/** The owed cells' refresh params, indexed by its flash and rerender flags. */
const OWED_CELLS_PARAMS = [
    { suppressFlash: true },
    { suppressFlash: false },
    { suppressFlash: true, rerender: true },
    { suppressFlash: false, rerender: true },
] as const;
export type RowCtrlInstanceId = BrandedType<string, 'RowCtrlInstanceId'>;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface RowOverlay {
    readonly className: string;
    /** From the lane's start edge, in px */
    readonly start: number;
    readonly width: number;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type RowOverlays = (readonly RowOverlay[] | undefined)[] | null;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IRowComp {
    setDomOrder(domOrder: boolean): void;
    toggleCss(cssClassName: string, on: boolean): void;
    /** Called after a layout; a list is never mutated once given, so an unchanged lane is the same list. */
    setCellCtrls(
        left: CellCtrl[],
        center: CellCtrl[],
        right: CellCtrl[],
        useFlushSync: boolean,
        colsVersion: number
    ): void;
    getPinnedLeftRowElement(): HTMLElement | undefined;
    getScrollingRowElement(): HTMLElement | undefined;
    getPinnedRightRowElement(): HTMLElement | undefined;
    /** Elements drawn over the cells, indexed by lane; `null` when the row has none. */
    setOverlays(overlays: RowOverlays): void;
    refreshPinnedSections(): void;
    showFullWidth(compDetails: UserCompDetails): void;
    /** Print layout leaves the pinned sections out. */
    showEmbeddedFullWidth?(compDetails: Partial<HorizontalSectionMap<UserCompDetails>>): void;
    /** `undefined` or one entry per renderer slot, empty where a slot has none; the caller skips both. */
    getFullWidthCellRenderers(): (ICellRenderer | null | undefined)[] | undefined;
    getFullWidthCellRendererParams(): ICellRendererParams | undefined;
    getFullWidthCellRendererParamsForPinned?(pinned: ColumnPinnedSide): ICellRendererParams | undefined;
    setTop(top: string): void;
    setTransform(transform: string): void;
    setRowIndex(rowIndex: string): void;
    setRowId(rowId: string): void;
    setRowBusinessKey(businessKey: string): void;
    setUserStyles(styles: RowStyle | undefined): void;
    refreshFullWidth(getUpdatedParams: () => ICellRendererParams): boolean;
    refreshEmbeddedFullWidth?(getUpdatedParams: (pinned: ColumnPinnedSide) => ICellRendererParams): boolean;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface RowGui {
    rowComp: IRowComp;
    element: HTMLElement;
    /** React's bean for the mounted comp, else the row ctrl itself. */
    compBean: BeanStub<any>;
    /** The bits of the edit classes this comp shows, kept by `_applyRowEditStyles`. */
    editStyles: number;
    /** The row index this comp was last given. */
    rowIndex: string | null;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type PinnedCellGroupWidths = PinnedSectionWidths;

export interface MappedPinnedCellGroupWidths extends PinnedCellGroupWidths {
    renderLeft: boolean;
    renderRight: boolean;
}

type RowCtrlEvent = RenderedRowEvent;
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class RowCtrl extends BeanStub<RowCtrlEvent> implements CompBeanOwner {
    public readonly instanceId: RowCtrlInstanceId;
    /** Scratch for the React list diff, trusted only where the list diffed holds this at that index. */
    public diffIndex = 0;
    /** The vanilla row comp drawing this; a ctrl is drawn by one container's list for its whole life, so the field
     *  is that container's. */
    public drawnRowComp: RowComp | undefined = undefined;

    private readonly rowType: RowType;

    private rowGui: RowGui | undefined;
    public compBean: BeanStub<any> | undefined = undefined;
    public readonly rowModeFeature: IRowModeFeature;
    private mappedPinnedWidths: MappedPinnedCellGroupWidths | undefined = undefined;

    /** A spanned row's cell height belongs to the rows it covers, so auto height reaches it via the span. */
    public readonly spannedRow: boolean = false;

    private firstRowOnPage: boolean;
    private lastRowOnPage: boolean;

    private active = true;

    private rowFocused: boolean;

    private slideInAnimation = false;
    private fadeInAnimation = false;

    /** Bound to the element of the comp it was made for, so it goes with that comp. */
    private rowDragComp: Component | undefined = undefined;
    /** Whether this row is the source of a manually pinned row, as its `ag-row-pinned-source` class shows. */
    private pinnedSource: boolean;

    private lastMouseDownOnDragger = false;

    private rowLevel: number;
    public rowStyles: RowStyle;
    private readonly useTopPositioning: boolean;

    public rowId: string | null = null;
    public ariaRowIndex: number | null = null;
    /** sanitised */
    public businessKey: string | null = null;
    private businessKeyForNodeFunc: ((node: IRowNode<any>) => string) | undefined;

    /** The row renderer's `rowCtrlsMade` once this row was made: a refresh asked before it skips it. */
    public readonly madeAt: number;
    /** The values the row showed in spans since split, by column: a cell it makes for one flashes if it differs. */
    public splitValues: Map<AgColumn, any> | null = null;
    /** The `OWED_*` flags of what the held rows' draw owes it, flushed by {@link refreshOwed}; 0 when none. */
    private owed = 0;
    /** Kept so that a comp attached later draws them too. */
    private overlays: RowOverlays = null;

    public isEmbeddedFullWidth = false;
    public embeddedSectionHasContent: HorizontalSectionMap<boolean> = {
        left: true,
        center: true,
        right: true,
    };

    constructor(
        public readonly rowNode: RowNode,
        beans: BeanCollection,
        animateIn: boolean,
        public readonly useAnimationFrameForCreate: boolean,
        public readonly printLayout: boolean
    ) {
        super();
        this.beans = beans;
        this.gos = beans.gos;
        this.pinnedSource = isPinnedSource(rowNode);
        const rowRenderer = beans.rowRenderer;
        this.madeAt = ++rowRenderer.rowCtrlsMade;
        this.useTopPositioning = rowRenderer.useTopPositioning;

        this.instanceId = (rowNode.id + '-' + instanceIdSequence++) as RowCtrlInstanceId;
        this.rowId = _escapeString(rowNode.id);

        this.initRowBusinessKey();

        this.rowFocused = beans.focusSvc.isRowFocused(this.rowNode.rowIndex!, this.rowNode.rowPinned);
        this.rowLevel = calculateRowLevel(this.rowNode);

        this.rowType = getRowTypeForNode(this.beans, this.rowNode);
        this.setAnimateFlags(animateIn);
        this.rowStyles = this.processStylesFromGridOptions();
        this.rowModeFeature = this.createRowModeFeature();

        try {
            this.addListeners();
            this.rowModeFeature.prepareInitialCellCtrls?.();
        } catch (e) {
            // the row's callbacks have run, so it reports virtualRowRemoved like any row a draw discards
            this.destroyFirstPass(true);
            this.destroySecondPass();
            throw e;
        }
    }

    private isClientSideLoadingRow(): boolean {
        return _isClientSideLoadingRow(this.gos, this.rowNode);
    }

    private createRowModeFeature(): IRowModeFeature {
        const { context } = this.beans;
        const feature = this.isFullWidth() ? new FullWidthRowFeature(this) : new NormalRowFeature(this);

        this.createBean(feature, context);
        return feature;
    }

    private initRowBusinessKey(): void {
        this.businessKeyForNodeFunc = this.gos.get('getBusinessKeyForNode');
        this.updateRowBusinessKey();
    }

    private updateRowBusinessKey(): void {
        if (this.isClientSideLoadingRow() || typeof this.businessKeyForNodeFunc !== 'function') {
            return;
        }
        const businessKey = this.businessKeyForNodeFunc(this.rowNode);
        this.businessKey = _escapeString(businessKey);
    }

    public setComp(rowComp: IRowComp, element: HTMLElement, compBean: BeanStub<any> | undefined): void {
        const rowRenderer = this.beans.rowRenderer;
        const rowGui: RowGui = {
            rowComp,
            element,
            compBean: setupCompBean(this, compBean),
            editStyles: 0,
            rowIndex: null,
        };
        this.rowGui = rowGui;

        this.initialiseRowComp();

        const rowNode = this.rowNode;
        const isLoadingRow = this.rowType === 'FullWidthLoading' || rowNode.stub;
        const isIrmLoadingRow = !rowNode.data && this.beans.rowModel.getType() === 'infinite';
        // pinned rows render before the main grid body in the SSRM, only fire the event after the main body has rendered.
        if (!isLoadingRow && !isIrmLoadingRow && !rowNode.rowPinned) {
            // this is fired within setComp as we know that the component renderer is now trying to render.
            // linked with the fact the function implementation queues behind requestAnimationFrame should allow
            // us to be certain that all rendering is done by the time the event fires.
            rowRenderer.dispatchFirstDataRenderedEvent();
        }

        this.rowModeFeature.setupFocus?.();
    }

    public unsetComp(): void {
        this.destroyRowDragComp();
        this.releaseDomData();
        this.rowGui = undefined;
    }

    /** Clears the row element's link to this ctrl, read by events on it. */
    private releaseDomData(): void {
        const rowGui = this.rowGui;
        if (rowGui !== undefined) {
            _setDomData(this.gos, rowGui.element, DOM_DATA_KEY_ROW_CTRL, null);
        }
    }

    public isCacheable(): boolean {
        return this.rowType === 'FullWidthDetail' && this.gos.get('keepDetailRows');
    }

    public setCached(cached: boolean): void {
        const displayValue = cached ? 'none' : '';
        this.rowGui?.element.style.setProperty('display', displayValue);
    }

    private initialiseRowComp(): void {
        const rowGui = this.rowGui;
        if (!rowGui) {
            return;
        }

        const gos = this.gos;

        this.onSuppressCellFocusChanged(this.beans.gos.get('suppressCellFocus'));

        this.listenOnDomOrder(rowGui);
        this.onRowHeightChanged();
        this.updateRowIndexes();
        this.setFocusedClasses();
        this.setStylesFromGridOptions(false); // no need to calculate styles already set in constructor

        if (_isRowSelection(gos) && this.rowNode.selectable) {
            this.onRowSelected();
        }

        this.rowModeFeature.initialiseComp();

        const { rowComp, element } = rowGui;

        const initialRowClasses = this.getInitialRowClasses();
        for (const name of initialRowClasses) {
            rowComp.toggleCss(name, true);
        }
        // Cells apply their own edit styles on creation; rows otherwise only pick theirs up from
        // postProcessCss, which never runs for a row that renders once and never changes index.
        this.beans.editSvc?.applyRowEditStyles(this);
        if (this.beans.rowDropHighlightSvc?.row === this.rowNode) {
            this.onRowNodeHighlightChanged();
        }
        this.executeSlideAndFadeAnimations();

        if (this.rowNode.isExpandable()) {
            _setAriaExpanded(element, !!this.rowNode.expanded);
        }
        this.refreshAriaLevel();

        this.setRowCompRowId();
        this.setRowCompRowBusinessKey();
        if (this.overlays) {
            rowComp.setOverlays(this.overlays);
        }

        // DOM DATA
        _setDomData(gos, element, DOM_DATA_KEY_ROW_CTRL, this);

        // adding hover functionality adds listener to this row, so we
        // do it lazily in an animation frame
        if (this.useAnimationFrameForCreate) {
            this.beans.animationFrameSvc!.createTask(
                this.addHoverFunctionality.bind(this, rowGui),
                this.rowNode.rowIndex!,
                'p2',
                false
            );
        } else {
            this.addHoverFunctionality(rowGui);
        }

        if (gos.get('rowDragEntireRow')) {
            this.addRowDraggerToRow();
        }

        if (this.useAnimationFrameForCreate) {
            // the height animation we only want active after the row is alive for 1 second.
            // this stops the row animation working when rows are initially created. otherwise
            // auto-height rows get inserted into the dom and resized immediately, which gives
            // very bad UX (eg 10 rows get inserted, then all 10 expand, look particularly bad
            // when scrolling). so this makes sure when rows are shown for the first time, they
            // are resized immediately without animation.
            this.beans.animationFrameSvc!.addDestroyTask(() => {
                if (!this.isAlive()) {
                    return;
                }
                rowComp.toggleCss('ag-after-created', true);
            });
        }

        this.executeProcessRowPostCreateFunc();
    }

    private setRowCompRowBusinessKey(): void {
        if (this.businessKey == null) {
            return;
        }
        this.rowGui?.rowComp.setRowBusinessKey(this.businessKey);
    }

    private setRowCompRowId() {
        const rowId = _escapeString(this.rowNode.id);
        this.rowId = rowId;
        if (rowId == null) {
            return;
        }

        this.rowGui?.rowComp.setRowId(rowId);
    }

    private executeSlideAndFadeAnimations(): void {
        const rowGui = this.rowGui;
        if (!rowGui) {
            return;
        }

        // the row can be destroyed before the batch runs; finishing its entry animation then would
        // undo the exit animation destroyFirstPass started
        if (this.slideInAnimation) {
            _batchCall(() => {
                if (this.active) {
                    this.onTopChanged();
                }
            });
            this.slideInAnimation = false;
        }

        if (this.fadeInAnimation) {
            _batchCall(() => {
                if (this.active) {
                    rowGui.rowComp.toggleCss('ag-opacity-zero', false);
                }
            });
            this.fadeInAnimation = false;
        }
    }

    private addRowDraggerToRow() {
        const rowGui = this.rowGui;
        if (!rowGui) {
            return;
        }
        const rowDragComp = this.beans.rowDragSvc?.createRowDragCompForRow(this.rowNode, rowGui.element);
        if (!rowDragComp) {
            return;
        }
        this.rowDragComp = this.createBean(rowDragComp, this.beans.context);
    }

    private destroyRowDragComp(): void {
        this.rowDragComp = this.destroyBean(this.rowDragComp, this.beans.context);
    }

    public getModeCellRenderers(): (ICellRenderer<any> | null | undefined)[] | undefined {
        return this.rowModeFeature.getModeCellRenderers?.();
    }

    private executeProcessRowPostCreateFunc(): void {
        const func = this.gos.getCallback('processRowPostCreate');
        const rowGui = this.rowGui;
        if (this.isClientSideLoadingRow() || !func || rowGui === undefined) {
            return;
        }

        // In the flattened layout there is a single row element per row. Preserve `latest`'s
        // contract by mapping the legacy pinned-row params to that same element when the
        // corresponding pinned section has columns, and `undefined` otherwise.
        const { visibleCols } = this.beans;
        const eRow = rowGui.element;
        const params: WithoutGridCommon<ProcessRowParams> = {
            eRow,
            ePinnedLeftRow: visibleCols.leftCols.length ? eRow : undefined,
            ePinnedRightRow: visibleCols.rightCols.length ? eRow : undefined,
            node: this.rowNode,
            rowIndex: this.rowNode.rowIndex!,
            addRenderedRowListener: this.addEventListener.bind(this),
        };
        func(params);
    }

    /**
     * Overridden by SpannedRowCtrl
     */
    public getNewCellCtrl(col: AgColumn): CellCtrl | undefined {
        const { beans, rowNode } = this;
        const rowSpanSvc = beans.rowSpanSvc;
        if (rowSpanSvc?.isCellSpanning(col, rowNode)) {
            return undefined;
        }
        const cellCtrl = new CellCtrl(col, rowNode, beans, this, null);
        const splitValues = this.splitValues;
        if (splitValues?.has(col)) {
            const shown = splitValues.get(col);
            const equals = col.colDef.equals;
            const value = cellCtrl.value;
            cellCtrl.flashWhenDrawn = equals ? !equals(shown, value) : shown !== value;
        }
        return cellCtrl;
    }

    /**
     * Overridden by SpannedRowCtrl, if span context changes cell needs rebuilt
     */
    public isCorrectCtrlForSpan(cell: CellCtrl): boolean {
        return !this.beans.rowSpanSvc?.isCellSpanning(cell.column, this.rowNode);
    }

    /** Print layout has no pinned lanes, so everything scrolls. */
    public laneFor(column: AgColumn): ColumnLane {
        if (this.printLayout) {
            return 1;
        }
        return column.pinnedLane;
    }

    public setEmbeddedSectionHasContent(section: HorizontalSection, hasContent: boolean): void {
        this.embeddedSectionHasContent[section] = hasContent;
    }

    public refreshPinnedCellGroupWidths(): void {
        const rowGui = this.rowGui;
        if (!rowGui) {
            return;
        }
        rowGui.rowComp.refreshPinnedSections();
    }

    /** The same object while the widths are unchanged, so a comp skips an unchanged refresh by identity. */
    public getMappedPinnedCellGroupWidths(): MappedPinnedCellGroupWidths {
        let { leftWidth, centerWidth, rightWidth } = this.getPinnedCellGroupWidths();

        if (this.isEmbeddedFullWidth) {
            const hasLeft = this.embeddedSectionHasContent.left;
            const hasRight = this.embeddedSectionHasContent.right;

            centerWidth = centerWidth + (hasLeft ? 0 : leftWidth) + (hasRight ? 0 : rightWidth);
            leftWidth = hasLeft ? leftWidth : 0;
            rightWidth = hasRight ? rightWidth : 0;
        }

        const isFullWidth = this.isFullWidth();
        // an empty pinned lane is left out of the DOM, but a full-width row's renderer needs every lane
        const renderLeft = leftWidth > 0 || isFullWidth;
        const renderRight = rightWidth > 0 || isFullWidth;
        let widths = this.mappedPinnedWidths;
        if (
            widths?.leftWidth !== leftWidth ||
            widths.centerWidth !== centerWidth ||
            widths.rightWidth !== rightWidth ||
            widths.renderLeft !== renderLeft ||
            widths.renderRight !== renderRight
        ) {
            widths = { leftWidth, centerWidth, rightWidth, renderLeft, renderRight };
            this.mappedPinnedWidths = widths;
        }
        return widths;
    }

    public getPinnedCellGroupWidths(): PinnedCellGroupWidths {
        return getPinnedSectionWidths(this.beans.visibleCols, this.printLayout);
    }

    /** A lane's cells for React's first render, so a row added in bulk shows no empty frame; `undefined` when the
     *  row lays its cells out on an animation frame, is not a normal row, or was destroyed. */
    public getInitialCellCtrls(lane: ColumnLane): CellCtrl[] | undefined {
        return this.rowModeFeature.getInitialCellCtrls?.(lane);
    }

    public getDomOrder(): boolean {
        const isEnsureDomOrder = this.gos.get('ensureDomOrder');
        return isEnsureDomOrder || _isDomLayout(this.gos, 'print');
    }

    // ensureDomOrder is documented as initial, yet a framework prop change reaches rows unwarned and they
    // follow it; investigate whether to make it truly initial, which would let this listener go (AG-18759).
    private listenOnDomOrder(gui: RowGui): void {
        const listener = () => {
            gui.rowComp.setDomOrder(this.getDomOrder());
        };

        gui.compBean.addManagedPropertyListeners(['domLayout', 'ensureDomOrder'], listener);
    }

    private setAnimateFlags(animateIn: boolean): void {
        if (this.rowNode.sticky || !animateIn) {
            return;
        }

        if (_exists(this.rowNode.oldRowTop)) {
            this.slideInAnimation = true;
        } else {
            this.fadeInAnimation = true;
        }
    }

    public isFullWidth(): boolean {
        return this.rowType !== 'Normal';
    }

    /** Called after refreshing cells or retaining a full width renderer. */
    public onRowRefreshed(): void {
        // push only what changed: an unchanged value still re-renders a React row
        if (_escapeString(this.rowNode.id) !== this.rowId) {
            this.setRowCompRowId();
        }
        const businessKey = this.businessKey;
        this.updateRowBusinessKey();
        if (this.businessKey !== businessKey) {
            this.setRowCompRowBusinessKey();
        }

        this.onRowSelected();
        this.postProcessCss();
    }

    public setOverlays(overlays: RowOverlays): void {
        this.overlays = overlays;
        this.rowGui?.rowComp.setOverlays(overlays);
    }

    public getCurrentRowComp(): IRowComp | undefined {
        return this.rowGui?.rowComp;
    }

    public getCurrentRowElement(): HTMLElement | undefined {
        return this.rowGui?.element;
    }

    public redrawThisRow(): void {
        this.beans.rowRenderer.redrawRow(this.rowNode);
    }

    public getRowType(): RowType {
        return this.rowType;
    }

    /**
     * A loading row holds a placeholder rather than real cell content, so the anchor stands in as the
     * cell child that `role="row"` requires — the renderer is replaceable and cannot be relied on for it.
     */
    public getFullWidthAnchorRole(): 'gridcell' | 'presentation' {
        return this.rowType === 'FullWidthLoading' ? 'gridcell' : 'presentation';
    }

    public shouldCreateCellSections(): boolean {
        return this.rowModeFeature.shouldCreateCellSections();
    }

    public getNotesFeature() {
        return this.rowModeFeature.getNotesFeature?.();
    }

    private addListeners(): void {
        const { beans, gos, rowNode } = this;
        const { expansionSvc, eventSvc } = beans;

        this.addManagedListeners(this.rowNode, {
            heightChanged: () => this.onRowHeightChanged(),
            rowSelected: () => this.onRowSelected(),
            rowIndexChanged: this.onRowIndexChanged.bind(this),
            topChanged: this.onTopChanged.bind(this),
            ...expansionSvc?.getRowExpandedListeners(this),
        });

        if (rowNode.detail) {
            // if the master row node has updated data, we also want to try to refresh the detail row
            this.addManagedListeners(rowNode.parent!, { dataChanged: this.onRowNodeDataChanged.bind(this) });
        }

        this.addManagedListeners(rowNode, {
            dataChanged: this.onRowNodeDataChanged.bind(this),
            cellChanged: this.onCellChanged.bind(this),
            rowHighlightChanged: this.onRowNodeHighlightChanged.bind(this),
            draggingChanged: this.postProcessRowDragging.bind(this),
            uiLevelChanged: this.onUiLevelChanged.bind(this),
        });

        // a cell kept for its edit can go once the edit ends or its pending value is reverted
        const releaseAfterEdit = () => this.rowModeFeature.releaseKeptCells?.(true);
        this.addManagedListeners(eventSvc, {
            heightScaleChanged: this.onTopChanged.bind(this),
            stickyBottomOffsetChanged: this.onStickyBottomOffsetChanged.bind(this),
            cellFocused: this.onCellFocusChanged.bind(this),
            cellFocusCleared: this.onCellFocusChanged.bind(this),
            cellEditingStopped: releaseAfterEdit,
            batchEditingStopped: releaseAfterEdit,
            cellEditValuesChanged: releaseAfterEdit,
        });

        this.addManagedPropertyListeners(
            ['rowStyle', 'getRowStyle', 'rowClass', 'getRowClass', 'rowClassRules'],
            this.postProcessCss.bind(this)
        );

        this.addManagedPropertyListener('rowDragEntireRow', () => {
            const useRowDragEntireRow = gos.get('rowDragEntireRow');
            if (useRowDragEntireRow) {
                this.addRowDraggerToRow();
                return;
            }
            this.destroyRowDragComp();
        });
    }

    private onRowNodeDataChanged(event: DataChangedEvent): void {
        const newData = !event.update;
        const syncSvc = this.beans.syncSvc;
        // a held draw may drop the row: it is refreshed once the draw kept it, or left it animating out
        if (this.owed !== 0 || syncSvc.drawHolds !== 0) {
            this.owe(newData ? OWED_DATA_SET : OWED_DATA_UPDATE);
        } else {
            this.refreshRow({ suppressFlash: newData, newData });
        }
    }

    /** Owes `flags` to the held rows' draw, which refreshes the row with them. */
    private owe(flags: number): void {
        const owed = this.owed;
        if (owed === 0) {
            this.beans.rowRenderer.oweRowRefresh(this);
        }
        this.owed = owed | flags;
    }

    /** Called by the row renderer while the draws are held: each cell refreshes once, as the row's refresh. */
    public oweCellsRefresh(flash: boolean, rerender: boolean): void {
        this.owe(OWED_CELLS | (flash ? OWED_CELLS_FLASH : 0) | (rerender ? OWED_CELLS_RERENDER : 0));
    }

    /** Applies the owed index, data and cells to a row still alive: once the held draw ran, or as it animates out. */
    public refreshOwed(): void {
        const owed = this.owed;
        this.owed = 0;
        // a row animating out is called whether or not it owes anything
        if (owed === 0 || !this.isAlive()) {
            return;
        }
        const indexChanged = (owed & OWED_INDEX) !== 0;
        const rerender = (owed & OWED_CELLS_RERENDER) !== 0;
        if ((owed & (OWED_DATA_UPDATE | OWED_DATA_SET)) !== 0) {
            // one pass: the row and each cell take the index, then each cell its data
            const newData = (owed & OWED_DATA_SET) !== 0;
            this.refreshRow({ suppressFlash: newData, newData, rerender }, indexChanged);
            return;
        }
        if (indexChanged) {
            this.applyRowIndex();
        }
        if ((owed & OWED_CELLS) !== 0) {
            const params = OWED_CELLS_PARAMS[(owed & (OWED_CELLS_FLASH | OWED_CELLS_RERENDER)) >> 4];
            const cellCtrls = this.getAllCellCtrls();
            for (let i = 0, len = cellCtrls.length; i < len; ++i) {
                cellCtrls[i].refreshOrDestroyCell(params);
            }
        }
    }

    public refreshRow(
        params?: RefreshRowsParams & { newData?: boolean; rerender?: boolean },
        indexChanged = false
    ): void {
        const { beans, rowNode } = this;
        // a row whose type changed is drawn anew, as each type renders differently
        if (getRowTypeForNode(beans, rowNode) !== this.rowType) {
            beans.rowRenderer.redrawRow(rowNode);
            return;
        }
        if (indexChanged && rowNode.rowIndex != null) {
            this.updateRowFocused();
            this.updateRowIndexes();
        }
        this.rowModeFeature.refreshRow(params ?? {}, indexChanged);
    }

    public refreshSpans(): void {
        this.rowModeFeature.refreshSpans?.();
    }

    /** The row's drawn colSpans by `colSpanIndex`, 0 where not read yet, filled by whoever walks the row;
     *  absent while no column spans or for a row drawing no cells. */
    public getColSpans(): number[] | undefined {
        return this.rowModeFeature.getColSpans?.();
    }

    private onCellChanged(event: CellChangedEvent): void {
        // Cell ctrls outlive their comps: React mounts a row a task later, and a change in between must reach them.
        this.rowModeFeature.onCellChanged?.(event);
        this.postProcessCss();
    }

    private postProcessCss(): void {
        if (this.isClientSideLoadingRow()) {
            return;
        }
        this.setStylesFromGridOptions(true);
        this.postProcessClassesFromGridOptions();
        this.postProcessRowClassRules();
        this.beans.editSvc?.applyRowEditStyles(this);
        this.postProcessRowDragging();
    }

    private onRowNodeHighlightChanged(): void {
        const {
            rowGui,
            beans: { rowDropHighlightSvc },
        } = this;
        const highlighted = rowDropHighlightSvc?.row === this.rowNode ? rowDropHighlightSvc.position : 'none';

        const aboveOn = highlighted === 'above';
        const insideOn = highlighted === 'inside';
        const belowOn = highlighted === 'below';
        const highlightActive = highlighted !== 'none';
        const dropEdge = aboveOn || belowOn;
        const uiLevel = this.rowNode.uiLevel;
        const shouldIndent = dropEdge && uiLevel > 0;
        const highlightLevel = shouldIndent ? uiLevel.toString() : '0';

        rowGui?.rowComp.toggleCss('ag-row-highlight-above', aboveOn);
        rowGui?.rowComp.toggleCss('ag-row-highlight-inside', insideOn);
        rowGui?.rowComp.toggleCss('ag-row-highlight-below', belowOn);
        rowGui?.rowComp.toggleCss('ag-row-highlight-indent', shouldIndent);
        if (highlightActive) {
            rowGui?.element.style.setProperty('--ag-row-highlight-level', highlightLevel);
        } else {
            rowGui?.element.style.removeProperty('--ag-row-highlight-level');
        }
    }

    private postProcessRowDragging(): void {
        const { rowNode, rowGui } = this;
        const dragging = rowNode.dragging;
        rowGui?.rowComp.toggleCss('ag-row-dragging', dragging);
    }

    public getRowPosition(): RowPosition {
        return {
            rowPinned: _makeNull(this.rowNode.rowPinned),
            rowIndex: this.rowNode.rowIndex as number,
        };
    }

    public onKeyboardNavigate(keyboardEvent: KeyboardEvent) {
        this.rowModeFeature.onKeyboardNavigate?.(keyboardEvent);
    }

    public onTabKeyDown(keyboardEvent: KeyboardEvent) {
        this.rowModeFeature.onTabKeyDown?.(keyboardEvent);
    }

    public getRowContentElement(): HTMLElement | null {
        return this.rowModeFeature.getRowContentElement?.() ?? null;
    }

    public getNavigationColumn(): AgColumn {
        return this.rowModeFeature.getNavigationColumn!();
    }

    public getRowYPosition(): number {
        const displayedEl = this.rowGui?.element;

        if (displayedEl && _isVisible(displayedEl)) {
            return displayedEl.getBoundingClientRect().top;
        }

        return 0;
    }

    public onSuppressCellFocusChanged(suppressCellFocus: boolean): void {
        const tabIndex = this.isFullWidth() && suppressCellFocus ? undefined : this.gos.get('tabIndex');
        if (this.rowGui) {
            _addOrRemoveAttribute(this.rowGui.element, 'tabindex', tabIndex);
        }
    }

    public onRowFocused(event?: CellFocusedEvent) {
        this.rowModeFeature.onRowFocused?.(event);
    }

    public renderFocusedCell(): void {
        this.rowModeFeature.renderFocusedCell?.();
    }

    public recreateCell(cellCtrl: CellCtrl) {
        this.rowModeFeature.recreateCell(cellCtrl);
    }

    public onMouseEvent(eventName: string, mouseEvent: MouseEvent): void {
        switch (eventName) {
            case 'dblclick':
                this.onRowDblClick(mouseEvent);
                break;
            case 'click':
                this.onRowClick(mouseEvent);
                break;
            case 'pointerdown':
            case 'touchstart':
            case 'mousedown':
                this.onRowMouseDown(mouseEvent);
                break;
        }
    }

    public createRowEvent<T extends AgEventType>(type: T, domEvent?: Event): RowEvent<T> {
        const { rowNode } = this;
        return _addGridCommonParams(this.gos, {
            type: type,
            node: rowNode,
            data: rowNode.data,
            rowIndex: rowNode.rowIndex!,
            rowPinned: rowNode.rowPinned,
            event: domEvent,
        });
    }

    private createRowEventWithSource<T extends AgEventType>(type: T, domEvent: Event): RowEvent<T> {
        const event = this.createRowEvent(type, domEvent);
        // when first developing this, we included the rowComp in the event.
        // this seems very weird. so when introducing the event types, i left the 'source'
        // out of the type, and just include the source in the two places where this event
        // was fired (rowClicked and rowDoubleClicked). it doesn't make sense for any
        // users to be using this, as the rowComp isn't an object we expose, so would be
        // very surprising if a user was using it.
        (event as any).source = this;
        return event;
    }

    private onRowDblClick(mouseEvent: MouseEvent): void {
        if (_isStopPropagationForAgGrid(mouseEvent)) {
            return;
        }

        const rowEvent = this.createRowEventWithSource('rowDoubleClicked', mouseEvent) as RowDoubleClickedEvent;
        rowEvent.isEventHandlingSuppressed = this.isSuppressMouseEvent(mouseEvent);
        this.beans.eventSvc.dispatchEvent(rowEvent);
    }

    public findInfoForEvent(event?: Event): { column: AgColumn; pinned: ColumnPinnedSide } | undefined {
        return this.rowModeFeature.findInfoForEvent?.(event);
    }

    public getTargets(): FullWidthTarget[] {
        return this.rowModeFeature.getTargets?.() ?? [];
    }

    public getTarget(element?: EventTarget | null): FullWidthTarget | undefined {
        return this.rowModeFeature.getTarget?.(element);
    }

    private onRowMouseDown(mouseEvent: MouseEvent) {
        this.lastMouseDownOnDragger = _isElementChildOfClass(mouseEvent.target as HTMLElement, 'ag-row-drag', 3);
        this.rowModeFeature.onRowMouseDown?.(mouseEvent);
    }

    public isSuppressMouseEvent(mouseEvent: MouseEvent): boolean {
        return this.rowModeFeature.isSuppressMouseEvent(mouseEvent);
    }

    public onRowClick(mouseEvent: MouseEvent) {
        const stop = _isStopPropagationForAgGrid(mouseEvent) || this.lastMouseDownOnDragger;

        if (stop) {
            return;
        }

        const isSuppressMouseEvent = this.isSuppressMouseEvent(mouseEvent);

        const { eventSvc, selectionSvc } = this.beans;
        const rowEvent = this.createRowEventWithSource('rowClicked', mouseEvent) as RowClickedEvent;
        rowEvent.isEventHandlingSuppressed = isSuppressMouseEvent;
        eventSvc.dispatchEvent(rowEvent);

        if (isSuppressMouseEvent) {
            return;
        }

        selectionSvc?.handleSelectionEvent(mouseEvent, this.rowNode, 'rowClicked');
    }

    public setupDetailRowAutoHeight(eDetailGui: HTMLElement): void {
        this.rowModeFeature.setupDetailRowAutoHeight?.(eDetailGui);
    }

    public refreshAriaLevel(): void {
        const { rowGui, rowNode, beans, gos } = this;
        if (!rowGui) {
            return;
        }

        let level: number | undefined;
        if (beans.ctrlsSvc.get('gridBodyCtrl')?.isTreeGrid) {
            level = 1;
            if (!rowNode.rowPinned) {
                level = Math.max(1, calculateRowLevel(rowNode) + 1);
                const hideUnbalancedGroups = _isServerSideRowModel(gos) && gos.get('groupAllowUnbalanced');
                // Only child promotion changes depth; hiding an open parent does not.
                for (let parent = rowNode.parent; parent && parent.level >= 0; parent = parent.parent) {
                    if (
                        (parent.childrenAfterGroup?.length === 1 && _canSkipShowingRowGroup(gos, parent)) ||
                        (hideUnbalancedGroups && parent.group && parent.key === '')
                    ) {
                        --level;
                    }
                }
            }
        }
        _setAriaLevel(rowGui.element, level);
    }

    private onUiLevelChanged(): void {
        const newLevel = calculateRowLevel(this.rowNode);
        if (this.rowLevel != newLevel) {
            const classToAdd = 'ag-row-level-' + newLevel;
            const classToRemove = 'ag-row-level-' + this.rowLevel;
            this.rowGui?.rowComp.toggleCss(classToAdd, true);
            this.rowGui?.rowComp.toggleCss(classToRemove, false);
        }
        this.rowLevel = newLevel;
    }

    private isFirstRowOnPage(): boolean {
        const {
            rowNode: { rowIndex, rowPinned },
            beans: { pageBounds },
        } = this;

        if (rowPinned) {
            return rowIndex === 0;
        }
        return rowIndex === pageBounds.getFirstRow();
    }

    private isLastRowOnPage(): boolean {
        const {
            rowNode: { rowIndex, rowPinned },
            beans: { pageBounds, pinnedRowModel },
        } = this;

        if (rowPinned) {
            const rowCount =
                rowPinned === 'top'
                    ? pinnedRowModel?.getPinnedTopRowCount()
                    : pinnedRowModel?.getPinnedBottomRowCount();
            if (rowCount == null) {
                return false;
            }
            return rowIndex === rowCount - 1;
        }
        return rowIndex === pageBounds.getLastRow();
    }

    protected refreshFirstAndLastRowStyles(): void {
        const newFirst = this.isFirstRowOnPage();
        const newLast = this.isLastRowOnPage();

        if (this.firstRowOnPage !== newFirst) {
            this.firstRowOnPage = newFirst;
            this.rowGui?.rowComp.toggleCss('ag-row-first', newFirst);
        }
        if (this.lastRowOnPage !== newLast) {
            this.lastRowOnPage = newLast;
            this.rowGui?.rowComp.toggleCss('ag-row-last', newLast);
        }
    }

    public getAllCellCtrls(): CellCtrl[] {
        return this.rowModeFeature.getAllCellCtrls();
    }

    private postProcessClassesFromGridOptions(): void {
        if (this.isClientSideLoadingRow()) {
            return;
        }
        const cssClasses: string[] = [];
        this.beans.rowStyleSvc?.processClassesFromGridOptions(cssClasses, this.rowNode);
        if (!cssClasses.length) {
            return;
        }

        for (const classStr of cssClasses) {
            this.rowGui?.rowComp.toggleCss(classStr, true);
        }
    }

    private postProcessRowClassRules(): void {
        if (this.isClientSideLoadingRow()) {
            return;
        }
        this.beans.rowStyleSvc?.processRowClassRules(
            this.rowNode,
            (className: string) => this.rowGui?.rowComp.toggleCss(className, true),
            (className: string) => this.rowGui?.rowComp.toggleCss(className, false)
        );
    }

    private setStylesFromGridOptions(updateStyles: boolean): void {
        if (updateStyles) {
            const rowStyles = this.processStylesFromGridOptions();
            if (rowStyles === this.rowStyles) {
                return; // the comp already holds it
            }
            this.rowStyles = rowStyles;
        }
        this.rowGui?.rowComp.setUserStyles(this.rowStyles);
    }

    protected getInitialRowClasses(): string[] {
        const { rowNode, beans } = this;

        const classes: string[] = [];

        classes.push('ag-row', this.rowFocused ? 'ag-row-focus' : 'ag-row-no-focus');

        if (this.fadeInAnimation) {
            classes.push('ag-opacity-zero');
        }

        classes.push(rowNode.rowIndex! % 2 === 0 ? 'ag-row-even' : 'ag-row-odd');

        if (rowNode.isRowPinned()) {
            classes.push('ag-row-pinned');
            if (beans.pinnedRowModel?.isManual()) {
                classes.push('ag-row-pinned-manual');
            }
        }

        // Only the source of the pinned row gets this class
        if (isPinnedSource(rowNode)) {
            classes.push('ag-row-pinned-source');
        }

        if (rowNode.isSelected()) {
            classes.push('ag-row-selected');
        }

        if (rowNode.footer) {
            classes.push('ag-row-footer');
            if (rowNode.level === -1) {
                classes.push('ag-row-grand-total');
                // the border goes on the side facing the data rows
                const position = rowNode.rowPinned ?? _getGrandTotalRow(this.gos);
                const atTop = position === 'top' || position === 'pinnedTop';
                classes.push(`ag-row-grand-total-border-${atTop ? 'bottom' : 'top'}`);
            }
        }

        classes.push('ag-row-level-' + this.rowLevel);

        if (rowNode.stub) {
            classes.push('ag-row-loading');
        }

        this.rowModeFeature.addInitialRowClasses?.(classes);

        beans.expansionSvc?.addExpandedCss(classes, rowNode);

        if (rowNode.dragging) {
            classes.push('ag-row-dragging');
        }

        const { rowStyleSvc } = beans;
        if (rowStyleSvc && !this.isClientSideLoadingRow()) {
            rowStyleSvc.processClassesFromGridOptions(classes, rowNode);
            rowStyleSvc.preProcessRowClassRules(classes, rowNode);
        }

        // we use absolute position unless we are doing print layout
        classes.push(this.printLayout ? 'ag-row-position-relative' : 'ag-row-position-absolute');

        if (this.useTopPositioning) {
            classes.push('ag-row-top-positioned');
        }

        // recorded as drawn, so the next refresh toggles only a change
        const firstRowOnPage = this.isFirstRowOnPage();
        const lastRowOnPage = this.isLastRowOnPage();
        this.firstRowOnPage = firstRowOnPage;
        this.lastRowOnPage = lastRowOnPage;
        if (firstRowOnPage) {
            classes.push('ag-row-first');
        }
        if (lastRowOnPage) {
            classes.push('ag-row-last');
        }

        return classes;
    }

    private processStylesFromGridOptions(): RowStyle {
        // Return constant reference for React
        return this.isClientSideLoadingRow()
            ? NO_ROW_STYLE
            : (this.beans.rowStyleSvc?.processStylesFromGridOptions(this.rowNode) ?? NO_ROW_STYLE);
    }

    private onRowSelected(): void {
        this.beans.selectionSvc?.onRowCtrlSelected(this, () => this.announceDescription());
    }

    public announceDescription(cellCtrl?: CellCtrl): void {
        const { selectionSvc, focusSvc } = this.beans;
        // selection changes announce without a cell, so use the focused one
        const column =
            cellCtrl?.column ??
            (this.isFullWidth() ? undefined : (focusSvc.getFocusedCell()?.column as AgColumn | undefined));
        selectionSvc?.announceAriaRowSelection(this.rowNode, column);
        this.announceNoteDescription(cellCtrl);
    }

    private announceNoteDescription(cellCtrl?: CellCtrl): void {
        const { notesSvc, ariaAnnounce } = this.beans;
        if (!notesSvc || !ariaAnnounce || (!cellCtrl && !this.isFullWidth())) {
            return;
        }

        const baseParams = { rowNode: this.rowNode };
        const suffixParams = cellCtrl ? { column: cellCtrl.column } : { location: 'fullWidthRow' };
        const params = { ...baseParams, ...suffixParams } as GetNoteParams;

        const access = notesSvc.getNoteAccess(params);

        if (access?.canView) {
            const translate = this.getLocaleTextFunc();
            ariaAnnounce.announceValue(translate('ariaHasNote', 'This cell has a note.'), 'note');
        }
    }

    protected addHoverFunctionality(eGui: RowGui): void {
        // because we use animation frames to do this, it's possible the row no longer exists
        // by the time we get to add it
        if (!this.active) {
            return;
        }

        // because mouseenter and mouseleave do not propagate, we cannot listen on the gridPanel
        // like we do for all the other mouse events.

        // hover state is tracked on the rowNode so the row stays consistent across re-renders.

        const { element, compBean } = eGui;
        const { rowNode, beans, gos } = this;
        // step 1 - add listener, to set flag on row node
        compBean.addManagedListeners(element, {
            // We use pointer events here instead of mouse events, as pointer events
            // are more reliable for hover detection, especially with touch devices
            // or hybrid touch + mouse devices.
            pointerenter: (e: PointerEvent) => {
                if (e.pointerType === 'mouse') {
                    rowNode.dispatchRowEvent('mouseEnter');
                }
            },
            pointerleave: (e: PointerEvent) => {
                if (e.pointerType === 'mouse') {
                    rowNode.dispatchRowEvent('mouseLeave');
                }
            },
        });

        // step 2 - listen for changes on row node (which any element can trigger)
        compBean.addManagedListeners(rowNode, {
            mouseEnter: () => {
                // if hover turned off, we don't add the class. we do this here so that if the application
                // toggles this property mid way, we remove the hover form the last row, but we stop
                // adding hovers from that point onwards. Also, do not highlight while dragging elements around.
                if (!beans.dragSvc?.dragging && !gos.get('suppressRowHoverHighlight')) {
                    element.classList.add('ag-row-hover');
                    rowNode.setHovered(true);
                }
            },
            mouseLeave: () => {
                this.resetHoveredStatus(element);
            },
        });
    }

    public resetHoveredStatus(el?: HTMLElement): void {
        const target = el ?? this.rowGui?.element;

        target?.classList.remove('ag-row-hover');
        this.rowNode.setHovered(false);
    }

    public getGui(): RowGui | undefined {
        return this.rowGui;
    }

    // for animation, we don't want to animate entry or exit to a very far away pixel,
    // otherwise the row would move so fast, it would appear to disappear. so this method
    // moves the row closer to the viewport if it is far away, so the row slide in / out
    // at a speed the user can see.
    private roundRowTopToBounds(rowTop: number): number {
        const range = this.beans.ctrlsSvc.getScrollFeature().getApproximateVScollPosition();
        const minPixel = this.applyPaginationOffset(range.top, true) - 100;
        const maxPixel = this.applyPaginationOffset(range.bottom, true) + 100;

        return _clamp(rowTop, minPixel, maxPixel);
    }

    public isRowRendered() {
        return !!this.rowGui;
    }

    protected onRowHeightChanged(): void {
        // check for exists first - if the user is resetting the row height, then
        // it will be null (or undefined) momentarily until the next time the flatten
        // stage is called where the row will then update again with a new height
        if (this.rowNode.rowHeight == null) {
            return;
        }

        const rowHeight = this.rowNode.rowHeight;

        const defaultRowHeight = this.beans.environment.getDefaultRowHeight();
        const isHeightFromFunc = _isGetRowHeightFunction(this.gos) && !this.isClientSideLoadingRow();
        const heightFromFunc = isHeightFromFunc ? _getConfiguredRowHeight(this.beans, this.rowNode).height : undefined;
        const lineHeight = heightFromFunc ? `${Math.min(defaultRowHeight, heightFromFunc) - 2}px` : undefined;

        this.rowGui?.element.style.setProperty('height', `${rowHeight}px`);

        // If the row height is coming from a function, this means some rows can
        // be smaller than the theme had intended. so we set --ag-line-height on
        // the row, which is picked up by the theme CSS and is used in a calc
        // for the CSS line-height property, which makes sure the line-height is
        // not bigger than the row height, otherwise the row text would not fit.
        // We do not use rowNode.rowHeight here, as this could be the result of autoHeight,
        // and we found using the autoHeight result causes a loop, where changing the
        // line-height them impacts the cell height, resulting in a new autoHeight,
        // resulting in a new line-height and so on loop.
        // const heightFromFunc = getRowHeightForNode(this.gos, this.rowNode).height;
        if (lineHeight) {
            this.rowGui?.element.style.setProperty('--ag-line-height', lineHeight);
        }
    }

    // note - this is NOT called by context, as we don't wire / unwire the CellComp for performance reasons.
    public destroyFirstPass(suppressAnimation: boolean = false): void {
        this.active = false;

        // why do we have this method? shouldn't everything below be added as a destroy func beside
        // the corresponding create logic?

        const { rowNode } = this;

        if (!suppressAnimation && _isAnimateRows(this.gos) && !rowNode.sticky) {
            const rowStillVisibleJustNotInViewport = rowNode.rowTop != null;
            if (rowStillVisibleJustNotInViewport) {
                // if the row is not rendered, but in viewport, it means it has moved,
                // so we animate the row out. if the new location is very far away,
                // the animation will be so fast the row will look like it's just disappeared,
                // so instead we animate to a position just outside the viewport.
                const rowTop = this.roundRowTopToBounds(rowNode.rowTop!);
                this.setRowTop(rowTop);
            } else {
                this.rowGui?.rowComp.toggleCss('ag-opacity-zero', true);
            }
        }

        // the grid owes back the focus it held in this row, as when a focused cell is removed
        if (this.isFullWidth() && this.rowGui?.element.contains(_getActiveDomElement(this.beans))) {
            this.beans.focusSvc.oweFocus();
        }

        rowNode.setHovered(false);
        // the comp stays in the DOM while it animates out, but no longer shows this row's place in any range
        this.setOverlays(null);

        const event: VirtualRowRemovedEvent = this.createRowEvent('virtualRowRemoved');

        this.dispatchLocalEvent(event);
        this.beans.eventSvc.dispatchEvent(event);
        this.destroyRowDragComp();
        this.releaseDomData();
        destroyCompBean(this);
        this.rowModeFeature.destroy();
        super.destroy();
    }

    public destroySecondPass(): void {
        this.rowGui = undefined;
        this.rowModeFeature.destroyCells();
    }

    private setFocusedClasses(): void {
        const { rowGui } = this;

        rowGui?.rowComp.toggleCss('ag-row-focus', this.rowFocused);
        rowGui?.rowComp.toggleCss('ag-row-no-focus', !this.rowFocused);
    }

    private onCellFocusChanged(): void {
        this.updateRowFocused();
        this.rowModeFeature.releaseKeptCells?.(false);
    }

    private updateRowFocused(): void {
        const rowFocused = this.beans.focusSvc.isRowFocused(this.rowNode.rowIndex!, this.rowNode.rowPinned);

        if (rowFocused !== this.rowFocused) {
            this.rowFocused = rowFocused;
            this.setFocusedClasses();
        }
    }

    /** Called by the row renderer on a row kept through a draw: its rows, manual pins or page changed. */
    public onRowsChanged(levelsRefreshed: boolean, pinsChanged: boolean, offsetMoved: boolean): void {
        const rowNode = this.rowNode;
        if (levelsRefreshed) {
            this.refreshAriaLevel();
        }
        // the aria row index counts the pinned top rows, and for a pinned bottom row the displayed rows
        if (pinsChanged || rowNode.rowPinned === 'bottom') {
            this.updateRowIndexes();
        }
        if (pinsChanged) {
            const pinnedSource = isPinnedSource(rowNode);
            if (this.pinnedSource !== pinnedSource) {
                this.pinnedSource = pinnedSource;
                this.rowGui?.rowComp.toggleCss('ag-row-pinned-source', pinnedSource);
            }
        }
        // a row kept through a page change, or a height change above its page, is positioned against the new offset
        if (offsetMoved) {
            this.onTopChanged();
        }
        this.refreshFirstAndLastRowStyles();
    }

    private onTopChanged(): void {
        const rowTop = this.getCalculatedRowTop();
        if (!_exists(rowTop)) {
            return;
        }
        this.setRowTop(rowTop);
    }

    private onStickyBottomOffsetChanged(): void {
        if (this.rowNode.rowPinned !== 'bottom') {
            return;
        }
        this.onTopChanged();
    }

    /**
     * Applies pagination offset, eg if on second page, and page height is 500px, then removes
     * 500px from the top position, so a row with rowTop 600px is displayed at location 100px.
     * reverse will take the offset away rather than add.
     */
    private applyPaginationOffset(topPx: number, reverse = false): number {
        if (this.rowNode.isRowPinned() || this.rowNode.sticky) {
            return topPx;
        }

        const pixelOffset = this.beans.pageBounds.getPixelOffset();
        const multiplier = reverse ? 1 : -1;

        return topPx + pixelOffset * multiplier;
    }

    public setRowTop(pixels: number): void {
        if (this.printLayout) {
            return;
        }
        if (!_exists(pixels)) {
            return;
        }
        this.setRowTopStyle(`${this.calculateRowTopPx(pixels)}px`);
    }

    /**
     * Applies pagination offset and pixel scaling to produce final top position.
     * Rows are positioned relative to their container, not the section.
     */
    private calculateRowTopPx(pixels: number): number {
        const {
            rowNode,
            beans: { rowContainerHeight },
        } = this;
        const afterPagination = this.applyPaginationOffset(pixels);
        const skipScaling = rowNode.isRowPinned() || rowNode.sticky;
        return skipScaling ? afterPagination : rowContainerHeight.getRealPixelPosition(afterPagination);
    }

    /**
     * The top needs to be set into the DOM element when the element is created, not updated afterwards.
     * otherwise the transition would not work, as it would be transitioning from zero (the unset value).
     * for example, suppose a row that is outside the viewport, then user does a filter to remove other rows
     * and this row now appears in the viewport, and the row moves up (ie it was under the viewport and not rendered,
     * but now is in the viewport) then a new RowComp is created, however it should have it's position initialised
     * to below the viewport, so the row will appear to animate up. if we didn't set the initial position at creation
     * time, the row would animate down (ie from position zero).
     */
    public getInitialRowTop(): string | undefined {
        return this.useTopPositioning ? this.getInitialRowTopShared() : undefined;
    }
    public getInitialTransform(): string | undefined {
        return this.useTopPositioning ? undefined : `translateY(${this.getInitialRowTopShared()})`;
    }
    private getInitialRowTopShared(): string {
        if (this.printLayout) {
            return '';
        }

        const { rowNode } = this;
        let pixels: number;

        if (rowNode.sticky) {
            const calculatedRowTop = this.getCalculatedRowTop();
            pixels = _exists(calculatedRowTop) ? calculatedRowTop : rowNode.stickyRowTop;
        } else {
            pixels = this.slideInAnimation ? this.roundRowTopToBounds(rowNode.oldRowTop!) : rowNode.rowTop!;
        }

        return `${this.calculateRowTopPx(pixels)}px`;
    }

    private getCalculatedRowTop(): number | null | undefined {
        const { sticky, rowTop, stickyRowTop } = this.rowNode;
        if (!sticky) {
            return rowTop;
        }
        return stickyRowTop;
    }

    private setRowTopStyle(topPx: string): void {
        const { rowGui, useTopPositioning } = this;

        if (!rowGui) {
            return;
        }

        if (useTopPositioning) {
            rowGui.rowComp.setTop(topPx);
        } else {
            rowGui.rowComp.setTransform(`translateY(${topPx})`);
        }
    }

    /** The column's own cell, else the drawn cell spanning it; a span search runs a pending layout first. */
    public getCellCtrl(column: AgColumn): CellCtrl | undefined {
        return this.rowModeFeature.getCellCtrl?.(column);
    }

    /** The cell drawn for the column itself, never one spanning it. */
    public getOwnCellCtrl(column: AgColumn): CellCtrl | undefined {
        return this.rowModeFeature.getOwnCellCtrl?.(column);
    }

    private onRowIndexChanged(): void {
        const syncSvc = this.beans.syncSvc;
        // a held draw lays the columns out first, so the row and the cells it keeps take the index once
        if (this.owed !== 0 || syncSvc.drawHolds !== 0) {
            this.owe(OWED_INDEX);
        } else {
            this.applyRowIndex();
        }
    }

    private applyRowIndex(): void {
        this.rowModeFeature.onRowIndexChanged?.();
        // we only bother updating if the rowIndex is present. if it is not present, it means this row
        // is child of a group node, and the group node was closed, it's the only way to have no row index.
        // when this happens, row is about to be de-rendered, so we don't care, rowComp is about to die!
        if (this.rowNode.rowIndex != null) {
            this.updateRowFocused();
            this.updateRowIndexes();
            this.postProcessCss();
            // a span callback can read the row index, and a new index can move focus off a kept cell
            this.refreshSpans();
            if (this.beans.visibleCols.colSpanColCount === 0) {
                // with colSpan active, the layout above releases a kept cell, or the row rebuilds on mount
                this.rowModeFeature.releaseKeptCells?.(false);
            }
        }
    }

    /**
     * The 1-based, header- and pinned-lane-aware aria-rowindex for this row, derived on demand from the
     * row node and beans. Independent of comp mount, so a cell can read it before the row's comp is set up
     * (React mounts a child cell's effect before its parent row's).
     */
    public getAriaRowIndex(): number | null {
        const { rowNode, beans } = this;

        const { rowIndex } = rowNode;
        if (rowIndex == null || rowNode.getRowIndexString() === null) {
            return null;
        }

        return getAriaRowIndexForRow(beans, rowNode, rowIndex);
    }

    public updateRowIndexes(): void {
        const { rowNode, rowGui, beans } = this;

        const { rowIndex } = rowNode;
        if (rowIndex == null) {
            return;
        }

        const rowIndexStr = rowNode.getRowIndexString();

        if (rowIndexStr === null) {
            return;
        }

        const rowIsEven = rowIndex % 2 === 0;
        const ariaRowIndex = (this.ariaRowIndex = getAriaRowIndexForRow(beans, rowNode, rowIndex));

        if (rowGui) {
            if (rowGui.rowIndex !== rowIndexStr) {
                rowGui.rowIndex = rowIndexStr;
                rowGui.rowComp.setRowIndex(rowIndexStr);
            }
            rowGui.rowComp.toggleCss('ag-row-even', rowIsEven);
            rowGui.rowComp.toggleCss('ag-row-odd', !rowIsEven);

            _setAriaRowIndex(rowGui.element, ariaRowIndex);
        }
    }
}

/** The source of a manually pinned row: a row in the body with a copy in a pinned container. */
const isPinnedSource = (rowNode: RowNode): boolean => !rowNode.rowPinned && !!rowNode.pinnedSibling;

/** The 1-based, header- and pinned-lane-aware aria-rowindex for a row at the given index. */
function getAriaRowIndexForRow(beans: BeanCollection, rowNode: RowNode, rowIndex: number): number {
    const rowPosition: RowPosition = {
        rowIndex,
        rowPinned: rowNode.rowPinned ?? null,
    };

    return getAriaHeaderRowCount(beans) + _getAbsoluteRowIndex(beans, rowPosition) + 1;
}

const isNodeFullWidthCell = (beans: BeanCollection, rowNode: RowNode): boolean => {
    const gos = beans.gos;
    if (_isClientSideLoadingRow(gos, rowNode)) {
        return false;
    }
    if (rowNode.detail) {
        return true;
    }

    const isFullWidthCellFunc = gos.getCallback('isFullWidthRow');
    return isFullWidthCellFunc ? isFullWidthCellFunc({ rowNode }) : false;
};

/** Needs no RowCtrl, so a row that is not rendered gets the type it would render with. */
export const getRowTypeForNode = (beans: BeanCollection, rowNode: RowNode): RowType => {
    const gos = beans.gos;
    const stub = rowNode.stub;
    // groupHideOpenParents implicitly disables full width loading
    const groupHideOpenParents = stub && gos.get('groupHideOpenParents');
    const suppressFullWidthLoading = stub && gos.get('suppressServerSideFullWidthLoadingRow');
    if (stub && !suppressFullWidthLoading && !groupHideOpenParents && beans.rowModel.getType() === 'serverSide') {
        return 'FullWidthLoading';
    }
    if (rowNode.detail && gos.get('masterDetail')) {
        return 'FullWidthDetail';
    }
    if (isNodeFullWidthCell(beans, rowNode)) {
        return 'FullWidth';
    }
    // When suppressServerSideFullWidthLoadingRow is set, stub group rows (groupDisplayType='groupRows')
    // fall through to Normal so they render per-cell skeletons, consistent with leaf row stubs.
    const isSuppressedGroupStub = suppressFullWidthLoading && !groupHideOpenParents;
    return !isSuppressedGroupStub && _isFullWidthGroupRow(gos, rowNode, beans.colModel.pivotMode)
        ? 'FullWidthGroup'
        : 'Normal';
};
