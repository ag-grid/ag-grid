import { _last, _missing, _requestAnimationFrame, _setAriaSelected } from 'ag-stack';

import type {
    BeanCollection,
    CellCtrl,
    CellRange,
    GridOptionsService,
    ICellComp,
    ICellRangeFeature,
} from 'ag-grid-community';
import { CellRangeType } from 'ag-grid-community';

import { SelectionHandleType } from './abstractSelectionHandle';
import type { AgFillHandle } from './agFillHandle';
import type { AgRangeHandle } from './agRangeHandle';
import type { RangeService } from './rangeService';

const CSS_CELL_RANGE_SELECTED = 'ag-cell-range-selected';
const CSS_CELL_RANGE_CHART = 'ag-cell-range-chart';
const CSS_CELL_RANGE_SINGLE_CELL = 'ag-cell-range-single-cell';
const CSS_CELL_RANGE_CHART_CATEGORY = 'ag-cell-range-chart-category';
const CSS_CELL_RANGE_HANDLE = 'ag-cell-range-handle';

function _isRangeHandleEnabled(gos: GridOptionsService): boolean {
    const selection = gos.get('cellSelection');
    const useNewAPI = selection !== undefined;

    if (!useNewAPI) {
        return gos.get('enableRangeHandle');
    }

    return typeof selection !== 'boolean' ? selection.handle?.mode === 'range' : false;
}
function _isFillHandleEnabled(gos: GridOptionsService): boolean {
    const selection = gos.get('cellSelection');
    const useNewAPI = selection !== undefined;

    if (!useNewAPI) {
        return gos.get('enableFillHandle');
    }

    return typeof selection !== 'boolean' ? selection.handle?.mode === 'fill' : false;
}

export class CellRangeFeature implements ICellRangeFeature {
    private cellComp: ICellComp;
    private eGui: HTMLElement;

    private rangeCount: number;
    private hasChartRange: boolean;
    private rangeColorClass: string | null = null;
    private handleColorClass: string | null = null;

    private selectionHandle: AgFillHandle | AgRangeHandle | null | undefined;
    private refreshScheduled = false;

    constructor(
        private readonly beans: BeanCollection,
        private readonly cellCtrl: CellCtrl,
        private readonly rangeSvc: RangeService
    ) {}

    public setComp(cellComp: ICellComp): void {
        this.cellComp = cellComp;
        this.eGui = this.cellCtrl.eGui;
        this.onCellSelectionChanged();
        this.rangeSvc.rowOverlays.onRowMounted(this.cellCtrl.rowCtrl);
    }

    public unsetComp(): void {
        this.selectionHandle = this.beans.context.destroyBean(this.selectionHandle);
    }

    public onCellSelectionChanged(): void {
        const cellComp = this.cellComp;
        // when using reactUi, given UI is async, it's possible this method is called before the comp is registered
        if (!cellComp) {
            return;
        }

        const { rangeSvc, cellCtrl, eGui } = this;

        const rangeCount = rangeSvc.getCellRangeCount(cellCtrl.cellPosition);
        if (rangeCount || this.rangeCount) {
            rangeSvc.rowOverlays.markDirty(cellCtrl.rowCtrl);
        }
        this.rangeCount = rangeCount;
        const hasChartRange = this.getHasChartRange();
        this.hasChartRange = hasChartRange;

        cellComp.toggleCss(CSS_CELL_RANGE_SELECTED, rangeCount !== 0);
        cellComp.toggleCss(`${CSS_CELL_RANGE_SELECTED}-1`, rangeCount === 1);
        cellComp.toggleCss(`${CSS_CELL_RANGE_SELECTED}-2`, rangeCount === 2);
        cellComp.toggleCss(`${CSS_CELL_RANGE_SELECTED}-3`, rangeCount === 3);
        cellComp.toggleCss(`${CSS_CELL_RANGE_SELECTED}-4`, rangeCount >= 4);
        cellComp.toggleCss(CSS_CELL_RANGE_CHART, hasChartRange);

        _setAriaSelected(eGui, rangeCount > 0 ? true : undefined);
        cellComp.toggleCss(CSS_CELL_RANGE_SINGLE_CELL, this.isSingleCell());

        this.refreshRangeStyleAndHandle();
    }

    private isSingleCell(): boolean {
        const { rangeSvc } = this;
        return this.rangeCount === 1 && !!rangeSvc && !rangeSvc.isMoreThanOneCell();
    }

    private getHasChartRange(): boolean {
        const { rangeSvc } = this;

        if (!this.rangeCount || !rangeSvc) {
            return false;
        }

        const cellRanges = rangeSvc.getCellRanges();

        return (
            cellRanges.length > 0 &&
            cellRanges.every((range) => [CellRangeType.DIMENSION, CellRangeType.VALUE].includes(range.type!))
        );
    }

    /** The row's range edges depend on the displayed column order. */
    public onDisplayedColumnsChanged(): void {
        if (this.rangeCount > 0) {
            this.rangeSvc.rowOverlays.markDirty(this.cellCtrl.rowCtrl);
            this.refreshRangeStyleAndHandle();
        }
    }

    private refreshRangeStyleAndHandle(): void {
        const { context } = this.beans;
        if (context.isDestroyed()) {
            return;
        }

        this.styleCellForRangeType();

        const rangeForHandle = this.getRangeForHandle();

        if (this.selectionHandle && !rangeForHandle) {
            this.selectionHandle = context.destroyBean(this.selectionHandle);
        }

        if (rangeForHandle) {
            this.addSelectionHandle(rangeForHandle);
        }

        this.refreshHandleColor(rangeForHandle);
        this.cellComp.toggleCss(CSS_CELL_RANGE_HANDLE, !!this.selectionHandle);
    }

    public reattachHandle(eParent: HTMLElement): void {
        const handleGui = this.selectionHandle?.getGui();
        if (handleGui) {
            eParent.appendChild(handleGui);
        }
    }

    public scheduleRefreshRangeStyleAndHandle(): void {
        if (this.refreshScheduled) {
            return;
        }
        this.refreshScheduled = true;
        _requestAnimationFrame(this.beans, () => {
            if (this.cellCtrl.rangeFeature !== this) {
                return; // destroyed with its cell's mount
            }
            this.refreshScheduled = false;
            this.refreshRangeStyleAndHandle();
        });
    }

    private styleCellForRangeType(): void {
        if (this.hasChartRange) {
            const { rangeSvc } = this;
            const dimensionRange = rangeSvc.getCellRanges()[0];
            const hasCategoryRange = dimensionRange.type === CellRangeType.DIMENSION;
            const isCategoryCell =
                hasCategoryRange && rangeSvc.isCellInSpecificRange(this.cellCtrl.cellPosition, dimensionRange);

            this.cellComp.toggleCss(CSS_CELL_RANGE_CHART_CATEGORY, isCategoryCell);
        } else {
            this.cellComp.toggleCss(CSS_CELL_RANGE_CHART_CATEGORY, false);
            this.applyRangeColor(this.getRangeColorClass());
        }
    }

    private applyRangeColor(nextClass: string | null): void {
        if (this.rangeColorClass && this.rangeColorClass !== nextClass) {
            this.cellComp.toggleCss(this.rangeColorClass, false);
            this.cellComp.toggleCss('ag-formula-range', false);
        }

        if (nextClass) {
            this.cellComp.toggleCss(nextClass, true);
            this.cellComp.toggleCss('ag-formula-range', nextClass.startsWith('ag-formula-range'));
        }

        this.rangeColorClass = nextClass ?? null;
    }

    private getRangeColorClass(): string | null {
        const { rangeSvc, rangeCount } = this;
        if (!rangeSvc || !rangeCount) {
            return null;
        }

        const ranges = rangeSvc.getCellRanges();

        for (let i = ranges.length - 1; i >= 0; i--) {
            const range = ranges[i];
            const colorClass = range.colorClass;

            if (!colorClass) {
                continue;
            }

            if (rangeSvc.isCellInSpecificRange(this.cellCtrl.cellPosition, range)) {
                return colorClass;
            }
        }

        return null;
    }

    private refreshHandleColor(rangeForHandle: CellRange | null): void {
        const handleGui = this.selectionHandle?.getGui?.();
        const nextClass = rangeForHandle?.colorClass ?? null;

        if (!handleGui) {
            this.handleColorClass = null;
            return;
        }

        if (this.handleColorClass && this.handleColorClass !== nextClass) {
            handleGui.classList.remove(this.handleColorClass);
        }

        if (nextClass) {
            handleGui.classList.add(nextClass);
        } else if (this.handleColorClass) {
            handleGui.classList.remove(this.handleColorClass);
        }

        this.handleColorClass = nextClass ?? null;
    }

    private getRangeForHandle(): CellRange | null {
        const { gos, editSvc } = this.beans;
        const rangeSvc = this.rangeSvc;
        const allRanges = rangeSvc.getCellRanges();
        const rangesLen = allRanges.length;

        if (this.rangeCount < 1 || rangesLen < 1) {
            return null;
        }

        const isRangeSelectionEnabledWhileEditing = editSvc?.isRangeSelectionEnabledWhileEditing();
        const rangesToRefreshHandle = isRangeSelectionEnabledWhileEditing ? allRanges : [_last(allRanges)];

        for (const cellRange of rangesToRefreshHandle) {
            const { cellPosition, column } = this.cellCtrl;
            const isFillHandleAvailable = _isFillHandleEnabled(gos) && !column.isSuppressFillHandle();
            const isRangeHandleAvailable = _isRangeHandleEnabled(gos);
            const isCellEditing = editSvc?.isEditing(this.cellCtrl, { withOpenEditor: true });

            let handleIsAvailable =
                !isCellEditing &&
                (isRangeSelectionEnabledWhileEditing ||
                    (rangesLen === 1 && (isFillHandleAvailable || isRangeHandleAvailable)));

            if (this.hasChartRange) {
                handleIsAvailable = cellRange.type === CellRangeType.VALUE;
            }

            if (
                handleIsAvailable &&
                cellRange.endRow != null &&
                rangeSvc.isContiguousRange(cellRange) &&
                rangeSvc.isBottomRightCell(cellRange, cellPosition)
            ) {
                return cellRange;
            }
        }

        return null;
    }

    private addSelectionHandle(cellRange: CellRange) {
        const { editSvc, gos, context, registry } = this.beans;
        const isRangeSelectionEnabledWhileEditing = editSvc?.isRangeSelectionEnabledWhileEditing();
        const cellRangeType = cellRange.type;
        const selectionHandleFill =
            !isRangeSelectionEnabledWhileEditing && _isFillHandleEnabled(gos) && _missing(cellRangeType);
        const type = selectionHandleFill ? SelectionHandleType.FILL : SelectionHandleType.RANGE;

        if (this.selectionHandle && this.selectionHandle.getType() !== type) {
            this.selectionHandle = context.destroyBean(this.selectionHandle);
        }

        if (!this.selectionHandle) {
            const selectionHandle = registry.createDynamicBean<AgFillHandle | AgRangeHandle>(
                type === SelectionHandleType.FILL ? 'fillHandle' : 'rangeHandle',
                false
            );
            if (selectionHandle) {
                this.selectionHandle = context.createBean(selectionHandle);
            }
        }

        this.selectionHandle?.refresh(this.cellCtrl, cellRange);
    }

    public destroy(): void {
        this.unsetComp();
    }
}
