import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { ModelUpdatedEvent, PaginationChangedEvent } from '../events';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { RowBounds } from '../interfaces/iRowModel';

/** What a page draw tells `paginationChanged`: a rows refresh passes its `modelUpdated` event. */
export type PageChange = Omit<WithoutGridCommon<PaginationChangedEvent>, 'type'> &
    Pick<ModelUpdatedEvent, 'keepUndoRedoStack'>;

// note that everything in this service is used even when pagination is off
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class PageBoundsService extends BeanStub implements NamedBean {
    beanName = 'pageBounds' as const;

    private topRowBounds?: Required<RowBounds> | null;
    private bottomRowBounds?: Required<RowBounds> | null;
    private pixelOffset = 0;

    public postConstruct(): void {
        this.calculatePages();
        this.dispatchPaginationChanged(); // as the grid starts, before any rows are drawn
    }

    /** Raises `paginationChanged`, then owes the page's draw: the rows refreshed, or the page or its size changed. */
    public onPageChanged(change: PageChange, rowsRefreshed: boolean): void {
        // a rows refresh reports the page size and first page its update changed, which it paginated with
        const pagination = rowsRefreshed ? this.beans.pagination : undefined;
        const newPageSize = pagination ? pagination.takeNewPageSize() : change.newPageSize;
        const newPage = pagination ? pagination.takeNewPage() : change.newPage;
        if (!rowsRefreshed) {
            // a rows refresh told the spans before `modelUpdated`
            this.beans.rowSpanSvc?.onRowsChanged(true, false);
        }
        this.dispatchPaginationChanged(change, newPageSize, newPage);
        this.beans.rowRenderer.owePageDraw(change, rowsRefreshed);
    }

    private dispatchPaginationChanged(change?: PageChange, newPageSize = false, newPage = false): void {
        const { stateSvc, selectionSvc } = this.beans;
        stateSvc?.onPaginationChanged();
        if (selectionSvc !== undefined && selectionSvc.selectAllFeatures.size !== 0) {
            selectionSvc.oweSelectAllRefresh();
        }
        this.eventSvc.dispatchEvent({
            type: 'paginationChanged',
            animate: !!change?.animate,
            newData: !!change?.newData,
            newPage,
            newPageSize,
            keepRenderedRows: !!change?.keepRenderedRows,
        });
    }

    /** Called as the rows refresh, before `modelUpdated`, whose listeners read the page bounds. */
    public calculatePages(): void {
        const { pagination, rowModel } = this.beans;
        if (pagination) {
            pagination.calculatePages();
        } else {
            this.calculateBounds(0, rowModel.getRowCount() - 1);
        }
    }

    public getFirstRow(): number {
        return this.topRowBounds?.rowIndex ?? -1;
    }

    public getLastRow(): number {
        return this.bottomRowBounds?.rowIndex ?? -1;
    }

    public getCurrentPageHeight(): number {
        const { topRowBounds, bottomRowBounds } = this;
        if (!topRowBounds || !bottomRowBounds) {
            return 0;
        }
        return Math.max(bottomRowBounds.rowTop + bottomRowBounds.rowHeight - topRowBounds.rowTop, 0);
    }

    public getCurrentPagePixelRange(): { pageFirstPixel: number; pageLastPixel: number } {
        const { topRowBounds, bottomRowBounds } = this;
        const pageFirstPixel = topRowBounds?.rowTop ?? 0;
        const pageLastPixel = bottomRowBounds ? bottomRowBounds.rowTop + bottomRowBounds.rowHeight : 0;
        return { pageFirstPixel, pageLastPixel };
    }

    public calculateBounds(topDisplayedRowIndex: number, bottomDisplayedRowIndex: number): void {
        const { rowModel } = this.beans;
        const topRowBounds = rowModel.getRowBounds(topDisplayedRowIndex)!;
        if (topRowBounds) {
            topRowBounds.rowIndex = topDisplayedRowIndex;
        }
        this.topRowBounds = topRowBounds as Required<RowBounds> | null;

        const bottomRowBounds = rowModel.getRowBounds(bottomDisplayedRowIndex)!;
        if (bottomRowBounds) {
            bottomRowBounds.rowIndex = bottomDisplayedRowIndex;
        }
        this.bottomRowBounds = bottomRowBounds as Required<RowBounds> | null;

        const pixelOffset = topRowBounds?.rowTop ?? 0;
        if (this.pixelOffset !== pixelOffset) {
            this.pixelOffset = pixelOffset;
            // rows read it as they are positioned; the rows kept through the draw that moved it re-read it then
            this.beans.rowRenderer.onPixelOffsetMoved();
        }
    }

    public getPixelOffset(): number {
        return this.pixelOffset;
    }
}
