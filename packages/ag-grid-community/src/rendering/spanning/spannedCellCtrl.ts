import { _setAriaRowIndex, _setAriaRowSpan } from 'ag-stack';

import type { BeanStub } from '../../context/beanStub';
import type { BeanCollection } from '../../context/context';
import type { AgColumn } from '../../entities/agColumn';
import type { CellFocusedEvent } from '../../events';
import type { CellPosition } from '../../interfaces/iCellPosition';
import { _isCellFocusSuppressed } from '../../utils/gridFocus';
import type { ICellComp } from '../cell/cellCtrl';
import { CellCtrl } from '../cell/cellCtrl';
import type { RowCtrl } from '../row/rowCtrl';
import type { CellSpan } from './rowSpanCache';

export class SpannedCellCtrl extends CellCtrl {
    private readonly SPANNED_CELL_CSS_CLASS = 'ag-spanned-cell';
    private eWrapper: HTMLElement;

    declare public readonly cellSpan: CellSpan;

    constructor(cellSpan: CellSpan, rowCtrl: RowCtrl, beans: BeanCollection) {
        super(cellSpan.col, cellSpan.firstNode, beans, rowCtrl, cellSpan);

        // A reused CellSpan keeps its ctrl across rowData changes but its coverage can change, so the
        // rendered height and aria-rowspan must be re-derived on the cache-rebuild events.
        const refreshSpan = this.refreshSpan.bind(this);
        this.addManagedListeners(beans.eventSvc, {
            paginationChanged: refreshSpan,
            recalculateRowBounds: refreshSpan,
            pinnedHeightChanged: refreshSpan,
            scrollGapChanged: refreshSpan,
            stylesChanged: (event) => {
                if (event.rowBorderWidthChanged) {
                    refreshSpan();
                }
            },
        });
    }

    private focusedCellPosition: CellPosition | undefined;

    public override setComp(
        comp: ICellComp,
        eCell: HTMLElement,
        eWrapper: HTMLElement | undefined,
        eCellWrapper: HTMLElement | undefined,
        printLayout: boolean,
        startEditing: boolean,
        compBean: BeanStub<'destroyed'> | undefined
    ): void {
        this.eWrapper = eWrapper!;
        super.setComp(comp, eCell, eWrapper, eCellWrapper, printLayout, startEditing, compBean);
        this.refreshSpan();
    }

    /**
     * When cell is spanning, ensure row index is also available on the cell
     */
    public override refreshAriaRowIndex(): void {
        const { eGui, rowCtrl } = this;
        const ariaRowIndex = rowCtrl.getAriaRowIndex();
        if (!eGui || ariaRowIndex == null) {
            return;
        }
        _setAriaRowIndex(eGui, ariaRowIndex);
    }

    /** Sizes the cell over its spanned rows, and tells assistive tech how many it covers. */
    private refreshSpan(): void {
        const eGui = this.eGui;
        if (!eGui) {
            return;
        }
        const cellSpan = this.cellSpan;
        // stop short of the last row's border, as the cells of that row do
        const height = cellSpan.getRowsHeight() - this.getLastRowBorderWidth();
        eGui.style.height = `${height}px`;
        _setAriaRowSpan(eGui, cellSpan.spannedNodes.size);
    }

    private getLastRowBorderWidth(): number {
        const { environment, pinnedRowModel, pageBounds, scrollVisibleSvc } = this.beans;
        const { rowPinned, rowIndex } = this.cellSpan.getLastNode();
        if (rowPinned) {
            const rowCount =
                rowPinned === 'top'
                    ? pinnedRowModel?.getPinnedTopRowCount()
                    : pinnedRowModel?.getPinnedBottomRowCount();
            if (rowCount != null && rowIndex === rowCount - 1) {
                return 0;
            }
        } else if (
            rowIndex === pageBounds.getLastRow() &&
            pinnedRowModel?.isRowsToRender('bottom') &&
            !scrollVisibleSvc.verticalScrollGap
        ) {
            // The last body row has no border where it meets the pinned-bottom section.
            return 0;
        }
        return environment.getRowBorderWidth();
    }

    // not ideal, for tabbing need to force the focused position
    public override setFocusedCellPosition(cellPos: CellPosition): void {
        this.focusedCellPosition = cellPos;
    }

    public override getFocusedCellPosition() {
        return this.focusedCellPosition ?? this.cellPosition;
    }

    protected override checkCellFocused(): boolean {
        const focusedCell = this.beans.focusSvc.getFocusedCell();
        return !!focusedCell && this.cellSpan.doesSpanContain(focusedCell);
    }

    protected override applyStaticCssClasses(): void {
        super.applyStaticCssClasses();
        this.comp.toggleCss(this.SPANNED_CELL_CSS_CLASS, true);
    }

    public override onCellFocused(event?: CellFocusedEvent): void {
        const { beans } = this;
        if (_isCellFocusSuppressed(beans)) {
            this.focusedCellPosition = undefined;
            return;
        }

        const cellFocused = this.isCellFocused();
        if (!cellFocused) {
            this.focusedCellPosition = undefined;
        }
        if (event && cellFocused) {
            // when a spanned cell is focused, remember the focused cell position
            this.focusedCellPosition = {
                rowIndex: event.rowIndex!,
                rowPinned: event.rowPinned!,
                column: event.column as AgColumn, // fix
            };
        }

        super.onCellFocused(event);
    }

    public override getRootElement() {
        return this.eWrapper;
    }
}
