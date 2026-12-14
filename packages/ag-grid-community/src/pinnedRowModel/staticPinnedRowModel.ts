import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import { ROW_ID_PREFIX_BOTTOM_PINNED, ROW_ID_PREFIX_TOP_PINNED, RowNode } from '../entities/rowNode';
import { _addRowHeightChangedListener, _getRowHeightForNode, _getRowIdCallback } from '../gridOptionsUtils';
import type { IPinnedRowModel } from '../interfaces/iPinnedRowModel';
import type { RowPinnedType } from '../interfaces/iRowNode';
import type { FiredReactions, GridOptionReactions } from '../reactions';

/** One section's pinned rows, in display order and by id. */
interface OrderedCache {
    readonly cache: Map<string, RowNode>;
    order: RowNode[];
}

/** The reactions of {@link StaticPinnedRowModel.applyFired}, registered by the pinned row model for either model. */
export const PINNED_ROW_OPTION_REACTIONS = {
    top: ['pinnedTopRowData'],
    bottom: ['pinnedBottomRowData'],
    rowHeight: ['rowHeight'],
} satisfies GridOptionReactions;
export type PinnedRowOptionReactions = typeof PINNED_ROW_OPTION_REACTIONS;

export class StaticPinnedRowModel extends BeanStub implements IPinnedRowModel {
    private nextId = 0;
    private readonly pinnedTopRows: OrderedCache = { cache: new Map(), order: [] };
    private readonly pinnedBottomRows: OrderedCache = { cache: new Map(), order: [] };
    private topHeight = 0;
    private bottomHeight = 0;

    public postConstruct(): void {
        // the grid's first draw or, for a model swapped in later, its owner's draw shows them: only the event is owed
        if (this.applyFired({ top: true, bottom: true, rowHeight: false })) {
            this.eventSvc.dispatchEvent({ type: 'pinnedRowDataChanged' });
        }
        _addRowHeightChangedListener(this, () => {
            this.estimateRowHeights();
            this.beans.pinnedRowModel!.ensureRowHeightsValid(); // reported by its owner
        });
    }

    public estimateRowHeights(): void {
        estimateSectionRowHeights(this.pinnedBottomRows.order);
        estimateSectionRowHeights(this.pinnedTopRows.order);
    }

    /** Whether a section's rows, data, order or height changed, for its owner to report. */
    public applyFired(fired: FiredReactions<PinnedRowOptionReactions>): boolean {
        const gos = this.gos;
        const top = !!fired.top && this.updateNodesFromRowData(gos.get('pinnedTopRowData'), 'top');
        const bottom = !!fired.bottom && this.updateNodesFromRowData(gos.get('pinnedBottomRowData'), 'bottom');
        return top || bottom;
    }

    public isEmpty(floating: RowPinnedType): boolean {
        return this.getCache(floating).order.length === 0;
    }

    public isRowsToRender(floating: RowPinnedType): boolean {
        return !this.isEmpty(floating);
    }

    public isManual(): boolean {
        return false;
    }

    public ensureRowHeightsValid(): boolean {
        const beans = this.beans;
        const bottomChanged = ensureSectionRowHeightsValid(beans, this.pinnedBottomRows.order);
        const topChanged = ensureSectionRowHeightsValid(beans, this.pinnedTopRows.order);
        const topHeight = getTotalHeight(this.pinnedTopRows);
        const bottomHeight = getTotalHeight(this.pinnedBottomRows);

        // A height applied outside this pass, by column autoHeight, moves no row top when it lands on the
        // last row of its section, so only the total reports it.
        if (!bottomChanged && !topChanged && topHeight === this.topHeight && bottomHeight === this.bottomHeight) {
            return false;
        }

        this.topHeight = topHeight;
        this.bottomHeight = bottomHeight;
        this.beans.spannedRowRenderer?.resizePinnedSpans();
        return true;
    }

    /** Reuses the nodes of matching ids, `undefined` clearing them; whether rows, data, order or a height changed. */
    private updateNodesFromRowData(allData: any[] | undefined, floating: NonNullable<RowPinnedType>): boolean {
        const nodes = this.getCache(floating);
        const cache = nodes.cache;
        const oldOrder = nodes.order;

        if (allData === undefined) {
            for (let i = 0, len = oldOrder.length; i < len; ++i) {
                oldOrder[i].clearRowTopAndRowIndex();
            }
            // replaced, not emptied, as a walk of the rows in progress reads up to the length it started with
            nodes.order = [];
            cache.clear();
            return oldOrder.length > 0;
        }

        const getRowId = _getRowIdCallback(this.beans);
        const idPrefix = floating === 'top' ? ROW_ID_PREFIX_TOP_PINNED : ROW_ID_PREFIX_BOTTOM_PINNED;

        // Data that matches based on ID can nonetheless still appear in a different order than before
        const newOrder: RowNode[] = [];

        // Used for catching duplicate IDs/rows within `allData` itself
        const dataIds = new Set<string>();

        let nextRowTop = 0;
        let i = -1;
        let changed = false;
        for (const data of allData) {
            const id = getRowId?.({ data, level: 0, rowPinned: floating }) ?? idPrefix + this.nextId++;

            if (dataIds.has(id)) {
                this.warn(96, { id, data });
                continue;
            }

            i++;
            dataIds.add(id);

            const existingNode = cache.get(id);
            if (existingNode !== undefined) {
                if (existingNode.data !== data) {
                    existingNode.updateData(data);
                    changed = true;
                }
                const rowHeight = existingNode.rowHeight;
                changed ||= existingNode !== oldOrder[i] || existingNode.rowTop !== nextRowTop;
                nextRowTop += this.setRowTopAndRowIndex(existingNode, nextRowTop, i);
                changed ||= existingNode.rowHeight !== rowHeight;
                newOrder.push(existingNode);
            } else {
                const rowNode = new RowNode(this.beans);
                rowNode.id = id;
                rowNode.data = data;
                rowNode.rowPinned = floating;
                nextRowTop += this.setRowTopAndRowIndex(rowNode, nextRowTop, i);
                cache.set(id, rowNode);
                newOrder.push(rowNode);
                changed = true;
            }
        }

        for (let j = 0, len = oldOrder.length; j < len; ++j) {
            const oldNode = oldOrder[j];
            const oldId = oldNode.id!;
            if (!dataIds.has(oldId)) {
                oldNode.clearRowTopAndRowIndex();
                cache.delete(oldId);
            }
        }

        nodes.order = newOrder;
        return changed || newOrder.length !== oldOrder.length;
    }

    private setRowTopAndRowIndex(rowNode: RowNode, rowTop: number, rowIndex: number): number {
        rowNode.setRowTop(rowTop);
        rowNode.setRowHeight(_getRowHeightForNode(this.beans, rowNode).height);
        rowNode.setRowIndex(rowIndex);
        return rowNode.rowHeight!;
    }

    public getPinnedTopTotalHeight(): number {
        return getTotalHeight(this.pinnedTopRows);
    }

    public getPinnedBottomTotalHeight(): number {
        return getTotalHeight(this.pinnedBottomRows);
    }

    public getPinnedTopRowCount(): number {
        return this.pinnedTopRows.order.length;
    }

    public getPinnedBottomRowCount(): number {
        return this.pinnedBottomRows.order.length;
    }

    public getPinnedTopRow(index: number): RowNode | undefined {
        return this.pinnedTopRows.order[index];
    }

    public getPinnedBottomRow(index: number): RowNode | undefined {
        return this.pinnedBottomRows.order[index];
    }

    public getPinnedRowById(id: string, floating: NonNullable<RowPinnedType>): RowNode | undefined {
        return this.getCache(floating).cache.get(id);
    }

    public forEachPinnedRow(
        floating: NonNullable<RowPinnedType>,
        callback: (node: RowNode, index: number) => void
    ): void {
        const { cache, order } = this.getCache(floating);
        for (let i = 0, len = order.length; i < len; ++i) {
            const node = order[i];
            // a row the callback removed is skipped
            if (cache.get(node.id!) === node) {
                callback(node, i);
            }
        }
    }

    private getCache(floating: RowPinnedType): OrderedCache {
        return floating === 'top' ? this.pinnedTopRows : this.pinnedBottomRows;
    }
}

function getTotalHeight(rowNodes: OrderedCache): number {
    const order = rowNodes.order;
    const size = order.length;
    if (size === 0) {
        return 0;
    }

    const node = order[size - 1];
    return node.rowTop! + node.rowHeight!;
}

function estimateSectionRowHeights(order: RowNode[]): void {
    for (let i = 0, len = order.length; i < len; ++i) {
        const rowNode = order[i];
        rowNode.setRowHeight(rowNode.rowHeight, true);
    }
}

/** Works out estimated heights and re-stacks row tops; true if any height or top changed. */
function ensureSectionRowHeightsValid(beans: BeanCollection, order: RowNode[]): boolean {
    let anyChange = false;
    let rowTop = 0;
    for (let i = 0, len = order.length; i < len; ++i) {
        const rowNode = order[i];
        if (rowNode.rowHeightEstimated) {
            const rowHeight = _getRowHeightForNode(beans, rowNode).height;
            anyChange ||= rowHeight !== rowNode.rowHeight;
            rowNode.setRowHeight(rowHeight);
        }
        // column autoHeight can grow a height without flipping rowHeightEstimated, so every row top is re-stacked
        if (rowNode.rowTop !== rowTop) {
            rowNode.setRowTop(rowTop);
            anyChange = true;
        }
        rowTop += rowNode.rowHeight!;
    }
    return anyChange;
}
