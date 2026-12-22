import { _findNextFocusableElement, _getActiveDomElement, _isBrowserSafari, _isFocusableFormField } from 'ag-stack';

import {
    _getFullWidthCellRendererDetails,
    _getFullWidthDetailCellRendererDetails,
    _getFullWidthGroupCellRendererDetails,
    _getFullWidthLoadingCellRendererDetails,
} from '../../components/framework/userCompUtils';
import { BeanStub } from '../../context/beanStub';
import type { AgColumn } from '../../entities/agColumn';
import type { CellFocusedEvent } from '../../events';
import { _addGridCommonParams } from '../../gridOptionsUtils';
import type { CellPosition } from '../../interfaces/iCellPosition';
import type { RefreshRowsParams } from '../../interfaces/iCellsParams';
import type { ColumnPinnedSide } from '../../interfaces/iColumn';
import type { WithoutGridCommon } from '../../interfaces/iCommon';
import type { UserCompDetails } from '../../interfaces/iUserCompDetails';
import type { INotesFeature } from '../../interfaces/notes';
import type { FullWidthRowTooltips } from '../../tooltip/fullWidthRowTooltips';
import { _isStopPropagationForAgGrid } from '../../utils/gridEvent';
import type { CellCtrl } from '../cell/cellCtrl';
import type { ICellRenderer, ICellRendererParams } from '../cellRenderers/iCellRenderer';
import { _isCellTextTruncated, _suppressFullWidthMouseEvent } from '../renderUtils';
import type { FullWidthTarget, IRowModeFeature } from './iRowModeFeature';
import { NO_CELLS } from './normalRowFeature';
import type { IRowComp, RowCtrl } from './rowCtrl';

export class FullWidthRowFeature extends BeanStub implements IRowModeFeature {
    private tooltips: FullWidthRowTooltips | undefined;
    private notesFeature: INotesFeature | undefined;

    public constructor(private readonly rowCtrl: RowCtrl) {
        super();
    }

    public initialiseComp(): void {
        const rowComp = this.rowCtrl.getCurrentRowComp();
        const eRow = this.rowCtrl.getCurrentRowElement();
        if (!rowComp || !eRow) {
            return;
        }

        this.tooltips?.pruneStaleElements();

        if (this.shouldCreateCellSections() && rowComp.showEmbeddedFullWidth) {
            const { rowCtrl } = this;
            // print layout puts every column in the scrolling lane, so the pinned lanes get no renderer
            const pinnedLanes = !rowCtrl.printLayout;
            rowCtrl.isEmbeddedFullWidth = true;
            rowCtrl.embeddedSectionHasContent = { left: pinnedLanes, center: true, right: pinnedLanes };
            rowComp.showEmbeddedFullWidth({
                left: pinnedLanes
                    ? this.createFullWidthCompDetails(rowComp.getPinnedLeftRowElement() ?? eRow, 'left', true)
                    : undefined,
                center: this.createFullWidthCompDetails(rowComp.getScrollingRowElement() ?? eRow, null, true),
                right: pinnedLanes
                    ? this.createFullWidthCompDetails(rowComp.getPinnedRightRowElement() ?? eRow, 'right', true)
                    : undefined,
            });
            rowCtrl.refreshPinnedCellGroupWidths();
        } else {
            this.rowCtrl.isEmbeddedFullWidth = false;
            const compDetails = this.createFullWidthCompDetails(eRow, null, true);
            rowComp.showFullWidth(compDetails);
            this.rowCtrl.refreshPinnedCellGroupWidths();
        }

        // Create notes feature after component is attached — creation triggers initialise() → refresh().
        // Runs once per container, so the previous one is released rather than left unreachable.
        this.notesFeature?.destroy();
        this.notesFeature = this.beans.notesSvc?.createFullWidthNotesFeature(this.rowCtrl);
    }

    public refreshRow(_params: RefreshRowsParams): void {
        if (!this.refreshFullWidthComp()) {
            this.rowCtrl.redrawThisRow();
            return;
        }

        this.rowCtrl.onRowRefreshed();
        this.notesFeature?.refresh();
    }

    private refreshFullWidthComp(): boolean {
        const rowComp = this.rowCtrl.getCurrentRowComp();
        const eRow = this.rowCtrl.getCurrentRowElement();
        if (!rowComp || !eRow) {
            return true;
        }

        this.tooltips?.pruneStaleElements();

        if (this.shouldCreateCellSections() && rowComp.refreshEmbeddedFullWidth) {
            return rowComp.refreshEmbeddedFullWidth((pinned) => {
                const eSectionRow =
                    pinned === 'left'
                        ? rowComp.getPinnedLeftRowElement()
                        : pinned === 'right'
                          ? rowComp.getPinnedRightRowElement()
                          : rowComp.getScrollingRowElement();
                return this.createFullWidthCompDetails(eSectionRow ?? eRow, pinned).params;
            });
        }

        return rowComp.refreshFullWidth(() => this.createFullWidthCompDetails(eRow, null).params);
    }

    public shouldCreateCellSections(): boolean {
        return this.rowCtrl.printLayout || this.gos.get('embedFullWidthRows');
    }

    public getModeCellRenderers(): (ICellRenderer | null | undefined)[] | undefined {
        const comp = this.rowCtrl.getCurrentRowComp();
        if (!comp) {
            return undefined;
        }
        const center = comp.getFullWidthCellRenderer(null);
        if (!this.rowCtrl.isEmbeddedFullWidth) {
            return center ? [center] : undefined;
        }
        return [comp.getFullWidthCellRenderer('left'), center, comp.getFullWidthCellRenderer('right')];
    }

    public isTextTruncated(element: HTMLElement): boolean | undefined {
        const comp = this.rowCtrl.getCurrentRowComp();
        if (!comp) {
            return undefined;
        }
        let pinned: ColumnPinnedSide = null;
        if (this.rowCtrl.isEmbeddedFullWidth) {
            if (element === comp.getPinnedLeftRowElement()) {
                pinned = 'left';
            } else if (element === comp.getPinnedRightRowElement()) {
                pinned = 'right';
            }
        }
        return _isCellTextTruncated(null, comp.getFullWidthCellRenderer(pinned));
    }

    public getAllCellCtrls(): CellCtrl[] {
        return NO_CELLS;
    }

    public recreateCell(_cellCtrl: CellCtrl): void {
        // no-op: full-width rows have no individual cell ctrls
    }

    public destroyCells(): void {
        // no-op: full-width rows have no individual cell ctrls
    }

    public onDisplayedColumnsChanged(): void {
        this.notesFeature?.refresh();
    }

    public onVirtualColumnsChanged(): void {}

    public onGroupColRedefined(column: AgColumn | null): void {
        const { rowCtrl, tooltips } = this;
        const rowNode = rowCtrl.rowNode;
        if (tooltips && rowNode.rowGroupColumn === column && rowCtrl.getRowType() === 'FullWidthGroup') {
            tooltips.followGroupColRedefined(rowNode);
        }
    }

    public onSpannedCellsUpdated(): void {}

    public createFullWidthCompDetails(eRow: HTMLElement, pinned: ColumnPinnedSide, adopt = false): UserCompDetails {
        const { rowCtrl } = this;
        const { gos } = this;
        const { rowNode } = rowCtrl;
        const tooltips = this.getTooltips();
        const rendererClaim = tooltips?.claimRenderer(eRow, adopt);
        const params = _addGridCommonParams<ICellRendererParams>(gos, {
            fullWidth: true,
            data: rowNode.data,
            node: rowNode,
            value: rowNode.key,
            valueFormatted: rowNode.key,
            // these need to be taken out, as part of 'afterAttached' now
            eGridCell: eRow,
            eParentOfValue: eRow,
            pinned: pinned as any,
            addRenderedRowListener: rowCtrl.addEventListener.bind(rowCtrl) as any,
            registerRowDragger: (rowDraggerElement, dragStartPixels, value, rowDragEntireRow) =>
                this.addFullWidthRowDragging(rowDraggerElement, dragStartPixels, value, rowDragEntireRow),
            setTooltip: (value, shouldDisplayTooltip) => {
                gos.assertModuleRegistered('Tooltip', 3);
                if (rendererClaim) {
                    tooltips!.setRendererTooltip(eRow, rowNode, value, shouldDisplayTooltip, rendererClaim);
                }
            },
        } as WithoutGridCommon<ICellRendererParams>);

        const compFactory = this.beans.userCompFactory;
        switch (rowCtrl.getRowType()) {
            case 'FullWidthDetail':
                return _getFullWidthDetailCellRendererDetails(compFactory, params)!;
            case 'FullWidthGroup': {
                const { value, valueFormatted } = this.beans.valueSvc.getValueForDisplay({
                    node: rowNode,
                    includeValueFormatted: true,
                    from: 'edit',
                });
                params.value = value;
                params.valueFormatted = valueFormatted;
                tooltips?.setupGroupRowsTooltip(rowNode, eRow);
                return _getFullWidthGroupCellRendererDetails(compFactory, params)!;
            }
            case 'FullWidthLoading':
                return _getFullWidthLoadingCellRendererDetails(compFactory, params)!;
            default:
                return _getFullWidthCellRendererDetails(compFactory, params)!;
        }
    }

    public setupDetailRowAutoHeight(eDetailGui: HTMLElement): void {
        if (this.rowCtrl.getRowType() !== 'FullWidthDetail') {
            return;
        }
        this.beans.masterDetailSvc?.setupDetailRowAutoHeight(this.rowCtrl, eDetailGui);
    }

    /** Lazily created so a grid without the Tooltip module never instantiates tooltip state. */
    private getTooltips(): FullWidthRowTooltips | undefined {
        const tooltipSourceSvc = this.beans.tooltipSourceSvc;
        if (!this.tooltips && tooltipSourceSvc) {
            this.tooltips = this.createBean(tooltipSourceSvc.createFullWidthRowTooltips(this.rowCtrl));
        }
        return this.tooltips;
    }

    private addFullWidthRowDragging(
        rowDraggerElement?: HTMLElement,
        dragStartPixels?: number,
        value: string = '',
        alwaysVisible?: boolean
    ): void {
        const { rowDragSvc, context } = this.beans;
        if (!rowDragSvc) {
            return;
        }

        const rowDragComp = rowDragSvc.createRowDragComp(
            () => value,
            this.rowCtrl.rowNode,
            undefined,
            rowDraggerElement,
            dragStartPixels,
            alwaysVisible
        );
        this.createBean(rowDragComp, context);

        this.addDestroyFunc(() => {
            this.destroyBean(rowDragComp, context);
        });
    }

    public setupFocus(): void {
        this.restoreFullWidthFocus(true);
        this.onRowFocused();
    }

    private restoreFullWidthFocus(waitForRender = false): void {
        const { focusSvc, editSvc } = this.beans;
        const { rowCtrl } = this;
        if (editSvc?.isEditing(rowCtrl) || !this.isFocused()) {
            return;
        }
        const owedEvent = focusSvc.takeOwedFocusEvent();
        if (owedEvent) {
            this.onRowFocused(owedEvent);
            return;
        }
        const takeFocus = focusSvc.shouldTakeFocus();

        // owed focus is taken only as it lands, so a row destroyed before then leaves it to the next one drawn
        const focus = () => {
            const element = rowCtrl.getCurrentRowElement();
            if (
                element &&
                rowCtrl.isAlive() &&
                this.isFocused() &&
                (focusSvc.takeOwedFocus() || takeFocus) &&
                focusSvc.isFocusFreeForGrid()
            ) {
                element.focus({ preventScroll: true });
            }
        };

        if (waitForRender) {
            setTimeout(focus, 0);
            return;
        }

        focus();
    }

    private isFocused(): boolean {
        const rowNode = this.rowCtrl.rowNode;
        return this.beans.focusSvc.isRowFocused(rowNode.rowIndex!, rowNode.rowPinned);
    }

    public onRowFocused(event?: CellFocusedEvent): void {
        const { focusSvc } = this.beans;
        const { rowCtrl } = this;
        const isFocused = this.isFocused();

        const element = rowCtrl.getCurrentRowElement();

        if (!isFocused) {
            element?.classList.remove('ag-full-width-focus');
            return;
        }

        if (!element) {
            if (event) {
                focusSvc.oweFocus(event);
            }
            return;
        }

        element.classList.add('ag-full-width-focus');

        if (event?.forceBrowserFocus) {
            element.focus({ preventScroll: true });
        }
    }

    // --- Keyboard navigation ---

    public onKeyboardNavigate(keyboardEvent: KeyboardEvent): void {
        const { rowCtrl } = this;
        const element = rowCtrl.getCurrentRowElement();
        if (!element?.contains(keyboardEvent.target as HTMLElement)) {
            return;
        }
        const isFullWidthContainerFocused = element === keyboardEvent.target;

        if (!isFullWidthContainerFocused) {
            return;
        }

        const node = rowCtrl.rowNode;
        const { focusSvc, navigation } = this.beans;
        const lastFocusedCell = focusSvc.getFocusedCell();
        const cellPosition: CellPosition = {
            rowIndex: node.rowIndex!,
            rowPinned: node.rowPinned,
            column: (lastFocusedCell?.column as AgColumn) ?? this.getNavigationColumn(),
        };

        const ctrlJump = !!navigation?.isCtrlArrowJump(keyboardEvent);
        navigation?.navigateToNextCell(keyboardEvent, keyboardEvent.key, cellPosition, true, ctrlJump);
        keyboardEvent.preventDefault();
    }

    public onTabKeyDown(keyboardEvent: KeyboardEvent): void {
        if (keyboardEvent.defaultPrevented || _isStopPropagationForAgGrid(keyboardEvent)) {
            return;
        }
        const { rowCtrl, beans } = this;
        const element = rowCtrl.getCurrentRowElement();
        const currentFullWidthContainer = element?.contains(keyboardEvent.target as HTMLElement) ? element : null;
        const isFullWidthContainerFocused = currentFullWidthContainer === keyboardEvent.target;
        const activeEl = _getActiveDomElement(this.beans);
        let isDetailGridCellFocused = false;

        if (currentFullWidthContainer && activeEl) {
            isDetailGridCellFocused =
                currentFullWidthContainer.contains(activeEl) && activeEl.classList.contains('ag-cell');
        }

        let nextEl: HTMLElement | null = null;

        if (!isFullWidthContainerFocused && !isDetailGridCellFocused) {
            nextEl = _findNextFocusableElement({
                beans,
                rootNode: currentFullWidthContainer!,
                backwards: keyboardEvent.shiftKey,
            });
        }

        if (isFullWidthContainerFocused || !nextEl) {
            this.beans.navigation?.onTabKeyDown(rowCtrl, keyboardEvent);
        }
    }

    public getRowContentElement(): HTMLElement | null {
        return this.rowCtrl.getCurrentRowElement() ?? null;
    }

    public getNavigationColumn(): AgColumn {
        return this.getDefaultTarget()?.column ?? this.getFirstDisplayedColumnForFullWidth()!;
    }

    public onRowMouseDown(mouseEvent: MouseEvent): void {
        if (this.isSuppressMouseEvent(mouseEvent)) {
            return;
        }

        const { rangeSvc, focusSvc } = this.beans;
        rangeSvc?.removeAllCellRanges();

        const { rowCtrl } = this;
        const element = rowCtrl.getCurrentRowElement();
        if (!element) {
            return;
        }
        const target = mouseEvent.target as HTMLElement;
        if (!element.contains(target)) {
            return;
        }
        const column = this.getTarget(target)?.column;
        if (!column) {
            return;
        }
        const node = rowCtrl.rowNode;

        let forceBrowserFocus = mouseEvent.defaultPrevented || _isBrowserSafari();

        if (element.contains(target) && _isFocusableFormField(target)) {
            forceBrowserFocus = false;
        }

        focusSvc.setFocusedCell({
            rowIndex: node.rowIndex!,
            column,
            rowPinned: node.rowPinned,
            forceBrowserFocus,
        });
    }

    public isSuppressMouseEvent(mouseEvent: MouseEvent): boolean {
        const { rowCtrl } = this;
        const { gos } = this;
        const rowComp = rowCtrl.getCurrentRowComp();
        const element = rowCtrl.getCurrentRowElement();

        const fullWidthRowGui = element?.contains(mouseEvent.target as HTMLElement) && rowComp ? rowComp : undefined;
        const pinnedSection = getPinnedSection(fullWidthRowGui, mouseEvent.target);
        const fullWidthParams =
            fullWidthRowGui?.getFullWidthCellRendererParamsForPinned?.(pinnedSection) ??
            fullWidthRowGui?.getFullWidthCellRendererParams();
        return _suppressFullWidthMouseEvent(gos, fullWidthParams, rowCtrl.rowNode, mouseEvent);
    }

    public getTargets(): FullWidthTarget[] {
        const { rowCtrl } = this;
        const rowGui = rowCtrl.getGui();
        const rowComp = rowGui?.rowComp;
        const rowElement = rowGui?.element;
        const compBean = rowGui?.compBean;

        if (!rowComp || !rowElement || !compBean) {
            return [];
        }

        const ePinnedLeft = rowComp.getPinnedLeftRowElement();
        const eCenter = rowComp.getScrollingRowElement();
        const ePinnedRight = rowComp.getPinnedRightRowElement();

        if (!ePinnedLeft && !eCenter && !ePinnedRight) {
            const column = this.getFirstDisplayedColumnForFullWidth();
            return column ? [{ compBean, element: rowElement, column, pinned: null }] : [];
        }

        const targets = new Map<HTMLElement, FullWidthTarget>();
        this.addFullWidthTarget(targets, ePinnedLeft, compBean, this.getFirstColumnForFullWidthSection('left'), 'left');
        this.addFullWidthTarget(
            targets,
            eCenter ?? rowElement,
            compBean,
            this.getFirstColumnForFullWidthSection(null),
            null
        );
        this.addFullWidthTarget(
            targets,
            ePinnedRight,
            compBean,
            this.getFirstColumnForFullWidthSection('right'),
            'right'
        );

        return [...targets.values()];
    }

    public getTarget(element?: EventTarget | null): FullWidthTarget | undefined {
        const node = element instanceof Node ? element : undefined;
        const targets = this.getTargets();

        if (!targets.length) {
            return undefined;
        }

        if (!node) {
            return targets[0];
        }

        return targets.find((target) => target.element.contains(node)) ?? targets[0];
    }

    private getDefaultTarget(): FullWidthTarget | undefined {
        return this.getTargets()[0];
    }

    public findInfoForEvent(event?: Event): { column: AgColumn; pinned: ColumnPinnedSide } | undefined {
        const target = this.getTarget(event?.target);
        if (!target) {
            return;
        }

        return { column: target.column, pinned: target.pinned };
    }

    private addFullWidthTarget(
        targets: Map<HTMLElement, FullWidthTarget>,
        element: HTMLElement | undefined,
        compBean: BeanStub,
        column: AgColumn | undefined,
        pinned: ColumnPinnedSide
    ): void {
        if (!element || !column || targets.has(element)) {
            return;
        }

        targets.set(element, { compBean, element, column, pinned });
    }

    private getFirstColumnForFullWidthSection(pinned: ColumnPinnedSide): AgColumn | undefined {
        const { visibleCols } = this.beans;
        switch (pinned) {
            case 'left':
                return visibleCols.leftCols[0] ?? visibleCols.centerCols[0] ?? visibleCols.rightCols[0];
            case 'right':
                return visibleCols.rightCols[0] ?? visibleCols.centerCols[0] ?? visibleCols.leftCols[0];
            default:
                return visibleCols.centerCols[0] ?? visibleCols.leftCols[0] ?? visibleCols.rightCols[0];
        }
    }

    private getFirstDisplayedColumnForFullWidth(): AgColumn | undefined {
        return this.beans.visibleCols.allCols[0];
    }

    public getNotesFeature() {
        return this.notesFeature;
    }

    public addInitialRowClasses(classes: string[]): void {
        classes.push('ag-full-width-row');
        if (this.shouldCreateCellSections()) {
            classes.push('ag-embedded-full-width-row');
        }
    }

    public override destroy(): void {
        this.tooltips = this.destroyBean(this.tooltips);
        this.notesFeature?.destroy();
        this.notesFeature = undefined;
        super.destroy();
    }
}

function getPinnedSection(rowComp: IRowComp | undefined, target: EventTarget | null): ColumnPinnedSide {
    if (!rowComp || !(target instanceof HTMLElement)) {
        return null;
    }
    if (rowComp.getPinnedLeftRowElement()?.contains(target)) {
        return 'left';
    }
    return rowComp.getPinnedRightRowElement()?.contains(target) ? 'right' : null;
}
