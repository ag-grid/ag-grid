import type { HorizontalDirection } from 'ag-stack';
import {
    KeyCode,
    _addManagedElementListeners,
    _addOrRemoveAttribute,
    _batchCall,
    _exists,
    _getActiveDomElement,
    _getVerticalPaddingAndBorder,
    _normaliseQwertyAzerty,
    _observeResize,
    _setAriaColIndex,
} from 'ag-stack';

import type { CompBeanOwner } from '../../../components/emptyBean';
import { destroyCompBean, unsetCompBean } from '../../../components/emptyBean';
import { BeanStub } from '../../../context/beanStub';
import type { GridDragSource } from '../../../dragAndDrop/dragAndDropService';
import type { AgColumn } from '../../../entities/agColumn';
import { getDragSign } from '../../../entities/agColumn';
import type { AgColumnGroup } from '../../../entities/agColumnGroup';
import type { AgProvidedColumnGroup } from '../../../entities/agProvidedColumnGroup';
import type { HeaderClassParams, HeaderStyle, SuppressHeaderKeyboardEventParams } from '../../../entities/colDef';
import type { HeaderChanges } from '../../../gridChanges';
import { _addGridCommonParams, _isDomLayout, _setDomData } from '../../../gridOptionsUtils';
import type { BrandedType } from '../../../interfaces/brandedType';
import type { ColumnPinnedType } from '../../../interfaces/iColumn';
import {
    getAnchoredPosition,
    getPrintLayoutOffset,
    isRightAnchored,
} from '../../../rendering/features/horizontalPositionUtils';
import type { ComponentTooltip } from '../../../tooltip/columnHeaderTooltipSource';
import type { TooltipFeature } from '../../../tooltip/tooltipFeature';
import { _isStopPropagationForAgGrid } from '../../../utils/gridEvent';
import { _isHeaderFocusSuppressed } from '../../../utils/gridFocus';
import { createHeaderMenuSource } from '../../headerUtils';
import type { HeaderRowCtrl } from '../../row/headerRowCtrl';
import { refreshFirstAndLastStyles } from '../cssClassApplier';

let instanceIdSequence = 0;

/** Unique across every header cell, so ids keyed by column cannot collide in a row's comp map or React keys. */
export const _nextHeaderCellInstanceId = (column: AgColumn | AgColumnGroup): HeaderCellCtrlInstanceId =>
    (column.getUniqueId() + '-' + instanceIdSequence++) as HeaderCellCtrlInstanceId;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IAbstractHeaderCellComp {
    setWidth(width: string): void;
    toggleCss(cssClassName: string, on: boolean): void;
    setUserStyles(styles: HeaderStyle): void;
}

export interface IHeaderResizeFeature {
    toggleColumnResizing(resizing: boolean): void;
}

export type HeaderCellCtrlInstanceId = BrandedType<string, 'HeaderCellCtrlInstanceId'>;

export const DOM_DATA_KEY_HEADER_CTRL = 'headerCtrl';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export abstract class AbstractHeaderCellCtrl<
    TComp extends IAbstractHeaderCellComp = IAbstractHeaderCellComp,
    TColumn extends AgColumn | AgColumnGroup = AgColumn | AgColumnGroup,
    TFeature extends IHeaderResizeFeature = IHeaderResizeFeature,
>
    extends BeanStub
    implements CompBeanOwner
{
    public readonly instanceId: HeaderCellCtrlInstanceId;
    /** Scratch for the React list diff, trusted only where the list diffed holds this at that index. */
    public diffIndex = 0;

    private isResizing = false;
    private resizeToggleTimeout = 0;
    protected resizeMultiplier = 1;

    public eGui: HTMLElement;
    protected resizeFeature: TFeature | null = null;
    protected comp: TComp;
    public compBean: BeanStub | undefined = undefined;
    public tooltipFeature: TooltipFeature | undefined = undefined;
    /** Tooltip supplied by a custom header component via `setTooltip`. */
    public componentTooltip: ComponentTooltip | undefined = undefined;

    public lastFocusEvent: KeyboardEvent | null = null;

    protected dragSource: GridDragSource | null = null;

    // what was last written to the comp, so a layout that leaves it costs no write; `-1` or null for a new one
    private drawnWidth = -1;
    private drawnAriaColIndex: number | null = null;
    /** The column layout the cell was last laid out for. */
    private laidOutVersion = -1;
    /** The pinned side the header styles and classes were last drawn for. */
    private drawnPinned: ColumnPinnedType = null;
    /** Measures the header's auto height again; set while it is measured. */
    protected measureAutoHeight: (() => void) | undefined = undefined;
    /** The `left`, or `right` when anchored right. */
    private drawnPosition: number | null = null;
    private drawnRightAnchored = false;
    /** The column `left` the cell was last placed for, so an animated move does not undo a later layout. */
    private targetLeft: number | null = null;
    private userStyleKeys: string[] | undefined;

    /** Redraws the header styles and classes for the pinned side the column, or group fragment, moved to. */
    protected abstract refreshPinnedStyles(): void;
    protected abstract resizeHeader(delta: number, takeFromAdjacent: boolean): void;
    protected abstract getHeaderClassParams(): HeaderClassParams;

    constructor(
        public readonly column: TColumn,
        public readonly rowCtrl: HeaderRowCtrl
    ) {
        super();

        // unique id to this instance, including the column ID to help with debugging in React as it's used in 'key'
        this.instanceId = _nextHeaderCellInstanceId(column);
    }

    public setComp(
        comp: TComp,
        eGui: HTMLElement,
        eResize: HTMLElement,
        eHeaderCompWrapper: HTMLElement,
        compBean: BeanStub<any> | undefined
    ): void {
        this.releaseComp(); // unsetComp ignores an earlier mount's comp, so each mount releases what the last left
        eGui.setAttribute('col-id', this.column.colIdSanitised);

        this.wireComp(comp, eGui, eResize, eHeaderCompWrapper, compBean);

        // Post SetComp
        // Actions that need to be done after the component is setup and all the features and listeners are wired
        if (this.beans.focusSvc.takeOwedHeaderFocus(this)) {
            this.focus(this.lastFocusEvent ?? undefined);
        }
    }

    protected abstract wireComp(
        comp: TComp,
        eGui: HTMLElement,
        eResize: HTMLElement,
        eHeaderCompWrapper: HTMLElement,
        compBean: BeanStub<any> | undefined
    ): void;

    protected shouldStopEventPropagation(event: KeyboardEvent): boolean {
        const { headerRowIndex, column } = this.beans.focusSvc.focusedHeader ?? {
            headerRowIndex: this.rowCtrl.rowIndex,
            column: this.column,
        };

        const colDef = column.getDefinition();
        const colDefFunc = colDef?.suppressHeaderKeyboardEvent;

        if (!_exists(colDefFunc)) {
            return false;
        }

        const params: SuppressHeaderKeyboardEventParams = _addGridCommonParams(this.gos, {
            colDef: colDef,
            column,
            headerRowIndex,
            event,
        });

        return !!colDefFunc(params);
    }

    protected getWrapperHasFocus(): boolean {
        const activeEl = _getActiveDomElement(this.beans);

        return activeEl === this.eGui;
    }

    protected setGui(eGui: HTMLElement, compBean: BeanStub): void {
        this.eGui = eGui;
        this.drawnAriaColIndex = null;
        this.laidOutVersion = -1;
        this.drawnPinned = this.column.pinned; // the cell being wired draws for the side it has
        _setDomData(this.gos, eGui, DOM_DATA_KEY_HEADER_CTRL, this);

        _addManagedElementListeners(compBean, this.eGui, {
            focus: this.onGuiFocus.bind(this),
        });

        this.onDisplayedColumnsChanged();
        this.refreshTabIndex();
    }

    protected refreshHeaderStyles(): void {
        const colDef = this.column.getDefinition();

        if (!colDef) {
            return;
        }

        const { headerStyle } = colDef;

        let styles: HeaderStyle | null | undefined;

        if (typeof headerStyle === 'function') {
            const cellStyleParams = this.getHeaderClassParams();
            styles = headerStyle(cellStyleParams);
        } else {
            styles = headerStyle;
        }

        styles = this.addHeaderStyleCleanup(styles);
        if (styles) {
            this.comp.setUserStyles(styles);
        }
    }

    private addHeaderStyleCleanup(styles: HeaderStyle | null | undefined): HeaderStyle | null | undefined {
        const previousStyleKeys = this.userStyleKeys;
        const styleKeys = styles ? Object.keys(styles) : [];
        this.userStyleKeys = styleKeys;

        if (!previousStyleKeys?.length) {
            return styles;
        }

        const removedStyles: HeaderStyle = {};
        for (const key of previousStyleKeys) {
            if (!styleKeys.includes(key)) {
                removedStyles[key] = '';
            }
        }
        // clear removed properties first, so a longhand cannot erase a newly applied shorthand.
        return { ...removedStyles, ...styles };
    }

    private onGuiFocus(): void {
        this.eventSvc.dispatchEvent({
            type: 'headerFocused',
            column: this.column,
        });
    }

    protected setupAutoHeight(params: {
        wrapperElement: HTMLElement;
        checkMeasuringCallback?: (callback: () => void) => void;
        compBean: BeanStub;
    }) {
        const { wrapperElement, checkMeasuringCallback, compBean } = params;
        const { beans } = this;
        let isMeasuring = false;
        const measureHeight = (timesCalled: number) => {
            // measuring stopped, for auto header height turned off or the comp gone, since this was scheduled
            if (!isMeasuring || !this.isAlive() || !compBean.isAlive()) {
                return;
            }

            const extraHeight = _getVerticalPaddingAndBorder(this.eGui);

            const wrapperHeight = wrapperElement.offsetHeight;
            const autoHeight = wrapperHeight + extraHeight;

            if (timesCalled < 5) {
                // if not in doc yet, means framework not yet inserted, so wait for next VM turn,
                // maybe it will be ready next VM turn
                const notYetInDom = !wrapperElement.isConnected;

                // this happens in React, where React hasn't put any content in. we say 'possibly'
                // as a) may not be React and b) the cell could be empty anyway
                const possiblyNoContentYet = autoHeight == 0;

                if (notYetInDom || possiblyNoContentYet) {
                    _batchCall(() => measureHeight(timesCalled + 1), 'raf', beans);
                    return;
                }
            }

            this.setColHeaderHeight(this.column, autoHeight);
        };

        let stopResizeObserver: (() => void) | undefined;
        const measure = () => measureHeight(0);

        const checkMeasuring = () => {
            const newValue = this.column.isAutoHeaderHeight();

            if (newValue && !isMeasuring) {
                startMeasuring();
            }
            if (!newValue && isMeasuring) {
                stopMeasuring();
            }
        };

        const startMeasuring = () => {
            isMeasuring = true;
            this.comp.toggleCss('ag-header-cell-auto-height', true);
            measureHeight(0); // ensure measuring after the class has added, otherwise will measure incorrect height
            stopResizeObserver = _observeResize(this.beans, wrapperElement, measure);
            this.measureAutoHeight = measure;
        };

        const stopMeasuring = () => {
            isMeasuring = false;
            if (stopResizeObserver) {
                stopResizeObserver();
            }
            this.measureAutoHeight = undefined;
            this.comp.toggleCss('ag-header-cell-auto-height', false);
            stopResizeObserver = undefined;
            // Only clear the stored height when auto-height is genuinely off. A displayed
            // header cell can stop measuring on teardown (e.g. column hidden) while still
            // being auto-height, and must retain its height for when it is shown again.
            if (!this.column.isAutoHeaderHeight()) {
                this.setColHeaderHeight(this.column, null);
            }
        };

        checkMeasuring();

        compBean.addDestroyFunc(() => stopMeasuring());

        if (checkMeasuringCallback) {
            checkMeasuringCallback(checkMeasuring);
        }
    }

    /** Called by the header row once per column layout, and for a new cell; true when it laid the cell out. */
    public onDisplayedColumnsChanged(): boolean {
        const { comp, column, beans, eGui } = this;
        const layoutVersion = beans.visibleCols.layoutVersion;
        // a cell made in this layout was laid out as it was made
        if (!comp || !column || !eGui || layoutVersion === this.laidOutVersion) {
            return false;
        }
        this.laidOutVersion = layoutVersion;
        refreshFirstAndLastStyles(comp, column, beans.visibleCols);
        const ariaColIndex = column.ariaColIndex;
        if (ariaColIndex !== this.drawnAriaColIndex) {
            this.drawnAriaColIndex = ariaColIndex;
            _setAriaColIndex(eGui, ariaColIndex); // for react, we don't use JSX, as it slowed down column moving
        }
        const pinned = column.pinned;
        if (pinned !== this.drawnPinned) {
            this.drawnPinned = pinned;
            this.refreshPinnedStyles();
        }
        return true;
    }

    /** Called by the header row with what a column update changed, when its cells follow it. */
    public abstract onGridChanges(changes: HeaderChanges): void;

    protected addResizeAndMoveKeyboardListeners(compBean: BeanStub): void {
        // a resize held as the focus leaves, or the header goes, never gets its keyup here
        const endKeyboardResize = this.endKeyboardResize.bind(this);
        compBean.addManagedListeners(this.eGui, {
            keydown: this.onGuiKeyDown.bind(this),
            keyup: this.onGuiKeyUp.bind(this),
            focusout: endKeyboardResize,
        });
        compBean.addDestroyFunc(endKeyboardResize);
    }

    public refreshTabIndex(): void {
        const suppressHeaderFocus = _isHeaderFocusSuppressed(this.beans);
        if (this.eGui) {
            _addOrRemoveAttribute(this.eGui, 'tabindex', suppressHeaderFocus ? null : '-1');
        }
    }

    private onGuiKeyDown(e: KeyboardEvent): void {
        // registered after the focus feature, whose keydown has already asked suppressHeaderKeyboardEvent
        if (_isStopPropagationForAgGrid(e)) {
            return;
        }
        // that feature does not ask for a key already prevented, as by a header comp registered before it
        const prevented = e.defaultPrevented;
        const isLeftOrRight = e.key === KeyCode.LEFT || e.key === KeyCode.RIGHT;

        if (this.isResizing) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }

        if (
            // if shiftKey, ctrlKey, metaKey and altKey are not pressed, it's cell navigation so we don't process the event
            (!e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) ||
            // if elements within the header are focused, we don't process the event
            _getActiveDomElement(this.beans) !== this.eGui
        ) {
            return;
        }

        const isCopy = (e.ctrlKey || e.metaKey) && _normaliseQwertyAzerty(e) === KeyCode.C;

        if ((!isCopy && !isLeftOrRight) || (prevented && this.shouldStopEventPropagation(e))) {
            return;
        }

        if (isCopy) {
            return this.beans.clipboardSvc?.copyToClipboard();
        }

        e.preventDefault();
        e.stopImmediatePropagation();

        if (!e.altKey) {
            const isLeft = (e.key === KeyCode.LEFT) !== this.gos.get('enableRtl');
            this.moveHeader(isLeft ? 'left' : 'right');
            return;
        }
        if (!this.column.isResizable()) {
            return;
        }
        // a hold resumed within a release's delay keeps resizing, so that release's end is dropped
        window.clearTimeout(this.resizeToggleTimeout);
        this.isResizing = true;
        this.resizeMultiplier += 1;
        const takeFromAdjacent = !!this.beans.colResize?.takesFromAdjacent(e.shiftKey);
        this.beans.colAnimation?.cancelWidthAnimation(); // a resize by hand applies at once
        this.resizeHeader(this.getViewportAdjustedResizeDiff(e, takeFromAdjacent), takeFromAdjacent);
        this.resizeFeature?.toggleColumnResizing(true);
    }

    protected moveHeader(hDirection: HorizontalDirection): void {
        this.beans.colMoves?.moveHeader(hDirection, this.eGui, this.column, this.column.getPinned(), this);
    }

    private getViewportAdjustedResizeDiff(e: KeyboardEvent, takeFromAdjacent: boolean): number {
        const column = this.column;
        const sign = getDragSign(this.gos.get('enableRtl'), column.pinnedLane);
        const diff = (e.key === KeyCode.RIGHT ? sign : -sign) * this.resizeMultiplier;
        // the last step fills the room left, whatever the multiplier
        return this.beans.pinnedCols?.limitResize(column, takeFromAdjacent, diff) ?? diff;
    }

    private onGuiKeyUp(): void {
        if (!this.isResizing) {
            return;
        }
        this.isResizing = false;
        this.resizeMultiplier = 1;

        this.resizeToggleTimeout = window.setTimeout(() => this.endKeyboardResize(), 150);
    }

    /** Ends a keyboard resize, and any pending end of one, at once. */
    private endKeyboardResize(): void {
        if (!this.isResizing && !this.resizeToggleTimeout) {
            return;
        }
        window.clearTimeout(this.resizeToggleTimeout);
        this.resizeToggleTimeout = 0;
        this.isResizing = false;
        this.resizeMultiplier = 1;
        this.resizeFeature?.toggleColumnResizing(false);
    }

    protected handleKeyDown(e: KeyboardEvent): void {
        const wrapperHasFocus = this.getWrapperHasFocus();

        switch (e.key) {
            case KeyCode.SPACE:
            case KeyCode.PAGE_DOWN:
            case KeyCode.PAGE_UP:
            case KeyCode.PAGE_HOME:
            case KeyCode.PAGE_END:
                if (wrapperHasFocus) {
                    e.preventDefault();
                }
        }
    }

    public focus(event?: KeyboardEvent): boolean {
        if (!this.isAlive()) {
            return false;
        }

        const { eGui } = this;

        if (!eGui) {
            this.beans.focusSvc.deferFocus(this);
        } else {
            this.lastFocusEvent = event ?? null;
            this.beans.focusSvc.focusGridElement(eGui);
        }

        return true;
    }

    protected focusThis(): void {
        this.beans.focusSvc.focusedHeader = { headerRowIndex: this.rowCtrl.rowIndex, column: this.column };
        this.beans.ctrlsSvc.getHeaderRowContainerCtrl()?.onHeaderFocusChanged();
    }

    protected removeDragSource(): void {
        if (this.dragSource) {
            this.beans.dragAndDrop?.removeDragSource(this.dragSource);
            this.dragSource = null;
        }
    }

    protected handleContextMenuMouseEvent(
        mouseEvent: MouseEvent | undefined,
        touchEvent: TouchEvent | undefined,
        column: AgColumn | AgProvidedColumnGroup
    ): void {
        const event = mouseEvent ?? touchEvent!;
        const { menuSvc, gos } = this.beans;
        if (gos.get('preventDefaultOnContextMenu')) {
            event.preventDefault();
        }
        if (menuSvc?.isHeaderContextMenuEnabled(column)) {
            menuSvc.showHeaderContextMenu(
                column,
                mouseEvent,
                touchEvent,
                createHeaderMenuSource(this.beans, this.column, event.target as HTMLElement)
            );
        }

        this.dispatchColumnMouseEvent('columnHeaderContextMenu', column);
    }

    protected dispatchColumnMouseEvent(
        eventType: 'columnHeaderContextMenu' | 'columnHeaderClicked',
        column: AgColumn | AgProvidedColumnGroup
    ): void {
        this.eventSvc.dispatchEvent({
            type: eventType,
            column,
        });
    }

    private setColHeaderHeight(col: AgColumn | AgColumnGroup, height: number | null): void {
        if (!col.setAutoHeaderHeight(height)) {
            return;
        }
        const gridHeaderCtrl = this.beans.ctrlsSvc.get('gridHeaderCtrl');
        if (col.isColumn) {
            gridHeaderCtrl?.onColumnHeaderHeightChanged();
        } else {
            gridHeaderCtrl?.onColumnGroupHeaderHeightChanged();
        }
    }

    /** Sizes and places the cell; its header row calls this once every column's left and width is set. */
    public refreshPosition(): void {
        if (!this.comp) {
            return;
        }
        const width = this.column.getActualWidth();
        if (width !== this.drawnWidth) {
            this.drawnWidth = width;
            this.setWidth(width);
        }
        this.refreshLeft(width);
    }

    protected setWidth(width: number): void {
        this.comp.setWidth(`${width}px`);
    }

    /** Sizes a new comp before anything measures it, and places it from where its column was when a column move
     *  animates it into place. */
    protected setupPosition(): void {
        const { beans, column } = this;
        const width = column.getActualWidth();
        this.drawnWidth = width;
        this.setWidth(width);
        this.drawnPosition = null;
        const colAnimation = beans.colAnimation;
        const oldLeft = column.oldLeft;
        // an active animation implies `suppressColumnMoveAnimation` is off: setting it ends the window
        if (oldLeft == null || !colAnimation?.isActive()) {
            this.refreshLeft(width);
            return;
        }
        const left = column.left;
        this.targetLeft = left;
        this.placeAt(oldLeft, width);
        colAnimation.executeNextVMTurn(() => {
            const eGui = this.eGui;
            // a layout since has placed the cell itself
            if (eGui && this.targetLeft === left) {
                // so the slide starts where the cell was placed, also when mounted late (React)
                colAnimation.computeStyles(eGui);
                this.placeAt(left, this.drawnWidth);
            }
        });
    }

    private refreshLeft(width: number): void {
        const left = this.column.left;
        this.targetLeft = left;
        this.placeAt(left, width);
    }

    /** Writes the cell's `left`, or `right` when anchored right, where either moved. */
    private placeAt(left: number | null, width: number): void {
        const eGui = this.eGui;
        if (!eGui) {
            return;
        }
        const { gos, visibleCols } = this.beans;
        const lane = this.column.pinnedLane;
        const isPrintLayout = _isDomLayout(gos, 'print');
        const isRtl = gos.get('enableRtl');
        const offset = isPrintLayout ? getPrintLayoutOffset(left, lane, width, isRtl, visibleCols) : left;
        // a column not displayed fades out where it was
        if (offset == null) {
            return;
        }
        // header cells outlive a print layout toggle, which changes the edge they are anchored to
        const rightAnchored = isRightAnchored(lane, isRtl, isPrintLayout);
        const position = getAnchoredPosition(offset, width, rightAnchored, isRtl, visibleCols);
        if (position === this.drawnPosition && rightAnchored === this.drawnRightAnchored) {
            return;
        }
        this.drawnPosition = position;
        this.drawnRightAnchored = rightAnchored;
        const style = eGui.style;
        style.left = rightAnchored ? '' : `${position}px`;
        style.right = rightAnchored ? `${position}px` : '';
    }

    /** Called by React as it unmounts a comp, after its bean: a later mount's comp stays. */
    public unsetComp(compBean: BeanStub | undefined): void {
        if (!unsetCompBean(this, compBean)) {
            return;
        }
        this.releaseComp();
    }

    /** Releases what the comp held, after the features on its bean; an override releases its own parts first. */
    protected releaseComp(): void {
        const eGui = this.eGui;
        if (eGui == null) {
            return; // never mounted, or unset already
        }
        this.tooltipFeature = this.destroyBean(this.tooltipFeature);
        this.componentTooltip = undefined;
        _setDomData(this.gos, eGui, DOM_DATA_KEY_HEADER_CTRL, null);
        this.removeDragSource();
        this.userStyleKeys = undefined;
        this.resizeFeature = null;
        (this.comp as any) = null;
        (this.eGui as any) = null;
    }

    public override destroy(): void {
        this.beans.focusSvc.dropOwedHeaderFocus(this);
        destroyCompBean(this);
        super.destroy();
        this.releaseComp(); // last, as the comp's features read it as they are destroyed

        (this.column as any) = null;
        (this.lastFocusEvent as any) = null;
        (this.rowCtrl as any) = null;
    }
}
