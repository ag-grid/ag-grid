import type { AgColumn, RowCtrl, RowOverlay, RowOverlays, RowPosition } from 'ag-grid-community';
import { BeanStub, _getPrintLayoutOffset, _isRowBefore, _isSameRow } from 'ag-grid-community';

import type { RangeService } from './rangeService';

const RANGE_CLASS = 'ag-range-overlay';
const FILL_CLASS = 'ag-range-overlay ag-range-overlay-fill';

/** A rectangle of cells, `startRow` not after `endRow`, outlined only on the given edges. */
export interface OverlayRect {
    columns: AgColumn[];
    startRow: RowPosition;
    endRow: RowPosition;
    top: boolean;
    bottom: boolean;
    start: boolean;
    end: boolean;
}

interface RowDraw {
    rowCtrl: RowCtrl;
    rowPosition: RowPosition;
    /** Indexed by lane */
    overlays: (RowOverlay[] | undefined)[];
}

/**
 * Outlines ranges and the fill preview with one overlay per rectangle, row and lane rather than on each cell, so that
 * an outline can extend over the row border that cells stop short of. The row's comp draws the overlays.
 */
export class RangeRowOverlays extends BeanStub {
    /** Rows given overlays, so that they can be cleared */
    private readonly drawn = new Set<RowCtrl>();
    private readonly dirty = new Set<RowCtrl>();
    private flushQueued = false;
    private fillPreview: OverlayRect | null = null;

    constructor(private readonly rangeSvc: RangeService) {
        super();
    }

    public postConstruct(): void {
        const redrawDrawn = () => this.drawn.forEach((rowCtrl) => this.markDirty(rowCtrl));
        this.addManagedEventListeners({
            cellSelectionChanged: redrawDrawn,
            displayedColumnsChanged: redrawDrawn,
            columnResized: redrawDrawn,
            stylesChanged: (event) => {
                if (event.columnBorderWidthChanged || event.pinnedColumnBorderWidthChanged) {
                    redrawDrawn();
                }
            },
        });
    }

    public setFillPreview(fillPreview: OverlayRect | null): void {
        if (fillPreview === this.fillPreview) {
            return;
        }
        this.fillPreview = fillPreview;
        const rowCtrls = this.beans.rowRenderer.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            this.markDirty(rowCtrls[i]);
        }
    }

    /** Draws the fill preview on rows rendered while a fill drag is in progress, e.g. by scrolling. */
    public onRowMounted(rowCtrl: RowCtrl): void {
        if (this.fillPreview) {
            this.markDirty(rowCtrl);
        }
    }

    public markDirty(rowCtrl: RowCtrl): void {
        this.dirty.add(rowCtrl);
        if (!this.flushQueued) {
            this.flushQueued = true;
            queueMicrotask(() => this.flush());
        }
    }

    private flush(): void {
        this.flushQueued = false;
        if (!this.isAlive()) {
            return;
        }
        this.dirty.forEach((rowCtrl) => this.drawRow(rowCtrl));
        this.dirty.clear();
        // stop holding destroyed rows; their overlays went with their comp
        this.drawn.forEach((rowCtrl) => {
            if (!rowCtrl.isAlive()) {
                this.drawn.delete(rowCtrl);
            }
        });
    }

    private drawRow(rowCtrl: RowCtrl): void {
        if (!rowCtrl.isAlive()) {
            this.drawn.delete(rowCtrl);
            return;
        }
        const overlays = this.buildOverlays(rowCtrl);
        if (overlays) {
            this.drawn.add(rowCtrl);
        } else if (!this.drawn.delete(rowCtrl)) {
            // had none and has none
            return;
        }
        rowCtrl.setOverlays(overlays);
    }

    private buildOverlays(rowCtrl: RowCtrl): RowOverlays {
        // a spanned row has no height of its own: its cells cover the rows that are outlined
        if (rowCtrl.isFullWidth() || rowCtrl.spannedRow) {
            return null;
        }
        const row: RowDraw = { rowCtrl, rowPosition: rowCtrl.getRowPosition(), overlays: [] };
        const { rangeSvc, fillPreview } = this;
        // a single selected cell shows the focus border instead
        if (rangeSvc.isMoreThanOneCell()) {
            const ranges = rangeSvc.getCellRanges();
            for (let i = 0, len = ranges.length; i < len; ++i) {
                const range = ranges[i];
                const { colorClass } = range;
                this.drawRect(row, colorClass ? `${RANGE_CLASS} ${colorClass}` : RANGE_CLASS, {
                    columns: range.columns as AgColumn[],
                    startRow: rangeSvc.getRangeStartRow(range),
                    endRow: rangeSvc.getRangeEndRow(range),
                    top: true,
                    bottom: true,
                    start: true,
                    end: true,
                });
            }
        }
        if (fillPreview) {
            this.drawRect(row, FILL_CLASS, fillPreview);
        }
        return row.overlays.length ? row.overlays : null;
    }

    /** Outlines this row's part of `rect`, if any, with one overlay per run of adjacent columns in the same lane. */
    private drawRect(row: RowDraw, baseClass: string, rect: OverlayRect): void {
        const { rowCtrl, rowPosition, overlays } = row;
        const isTopRow = _isSameRow(rect.startRow, rowPosition);
        const isBottomRow = _isSameRow(rect.endRow, rowPosition);
        if (
            !isTopRow &&
            !isBottomRow &&
            (_isRowBefore(rowPosition, rect.startRow) || !_isRowBefore(rowPosition, rect.endRow))
        ) {
            return;
        }
        const { visibleCols, environment, gos } = this.beans;
        const { allCols } = visibleCols;
        const inRect = getDisplayedIndexes(rect.columns);
        // the outline stays inside the cells' column borders; the pinned column border faces the centre
        const columnBorderWidth = environment.getColumnBorderWidth();
        const pinnedBorderWidth = environment.getPinnedColumnBorderWidth();
        const isRtl = gos.get('enableRtl');

        for (let i = 0, len = allCols.length; i < len; ++i) {
            if (!inRect[i]) {
                continue;
            }
            const first = allCols[i];
            const lane = rowCtrl.laneFor(first);
            let last = first;
            while (i + 1 < len && inRect[i + 1] && rowCtrl.laneFor(allCols[i + 1]) === lane) {
                last = allCols[++i];
            }
            const isEnd = rect.end && !inRect[last.allColsIndex + 1];
            const className =
                baseClass +
                (isTopRow && rect.top ? ' ag-range-overlay-top' : '') +
                (isBottomRow && rect.bottom ? ' ag-range-overlay-bottom' : '') +
                (rect.start && !inRect[first.allColsIndex - 1] ? ' ag-range-overlay-start' : '') +
                (isEnd ? ' ag-range-overlay-end' : '');
            const startsAtPinnedBorder = isRtl ? first.isLastLeftPinned() : first.isFirstRightPinned();
            const endsAtPinnedBorder = isRtl ? last.isFirstRightPinned() : last.isLastLeftPinned();
            const endBorderWidth = endsAtPinnedBorder ? pinnedBorderWidth : columnBorderWidth;
            const start =
                this.getColumnStart(first, rowCtrl.printLayout, isRtl) + (startsAtPinnedBorder ? pinnedBorderWidth : 0);
            const width =
                this.getColumnStart(last, rowCtrl.printLayout, isRtl) +
                last.actualWidth -
                start -
                (isEnd ? endBorderWidth : 0);
            const overlay: RowOverlay = { className, start, width };
            const laneOverlays = overlays[lane];
            if (laneOverlays) {
                laneOverlays.push(overlay);
            } else {
                overlays[lane] = [overlay];
            }
        }
    }

    private getColumnStart(column: AgColumn, printLayout: boolean, isRtl: boolean): number {
        if (!printLayout) {
            return column.left ?? 0;
        }
        const { visibleCols } = this.beans;
        const left = _getPrintLayoutOffset(column.left, column.pinnedLane, column.actualWidth, isRtl, visibleCols) ?? 0;
        if (!isRtl) {
            return left;
        }
        const totalWidth =
            visibleCols.getLeftStickyColumnContainerWidth() +
            visibleCols.bodyWidth +
            visibleCols.getRightStickyColumnContainerWidth();
        return totalWidth - left - column.actualWidth;
    }
}

function getDisplayedIndexes(columns: AgColumn[]): boolean[] {
    const inRect: boolean[] = [];
    for (let i = 0, len = columns.length; i < len; ++i) {
        const index = columns[i].allColsIndex;
        if (index >= 0) {
            inRect[index] = true;
        }
    }
    return inRect;
}
