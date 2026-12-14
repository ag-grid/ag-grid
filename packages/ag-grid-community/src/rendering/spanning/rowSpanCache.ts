import type { BeanCollection } from '../../context/context';
import type { AgColumn } from '../../entities/agColumn';
import type { SpanRowsParams } from '../../entities/colDef';
import type { RowNode } from '../../entities/rowNode';
import { _addGridCommonParams, _isClientSideLoadingRow } from '../../gridOptionsUtils';
import type { CellPosition } from '../../interfaces/iCellPosition';
import type { RowPinnedType } from '../../interfaces/iRowNode';

export class CellSpan {
    // used for distinguishing between types
    public readonly cellSpan = true;

    public readonly spannedNodes: Set<RowNode> = new Set();
    private lastNode: RowNode;
    /** The value the span shows: its first row's, as the build that made or kept it read it. */
    public value: any;
    /** `value` before the build that last kept the span. */
    public previousValue: any;

    constructor(
        public readonly col: AgColumn,
        public readonly firstNode: RowNode,
        value: any
    ) {
        this.value = value;
        this.addSpannedNode(firstNode);
    }

    /**
     * Reset the span leaving only the head.
     * Head is used as a comparison as this is the row used to render this cell
     * Even if the row data changes, the cell will properly reflect the correct value.
     */
    public reset(value: any): void {
        this.previousValue = this.value;
        this.value = value;
        this.spannedNodes.clear();
        this.addSpannedNode(this.firstNode);
    }

    public addSpannedNode(node: RowNode): void {
        this.spannedNodes.add(node);
        this.lastNode = node;
    }

    public getLastNode(): RowNode {
        return this.lastNode;
    }

    /** The combined height of the spanned rows, including the last row's bottom border. */
    public getRowsHeight(): number {
        return this.lastNode.rowTop! + this.lastNode.rowHeight! - this.firstNode.rowTop!;
    }

    public doesSpanContain(cellPosition: CellPosition): boolean {
        if (cellPosition.column !== this.col) {
            return false;
        }

        if (cellPosition.rowPinned != this.firstNode.rowPinned) {
            return false;
        }

        return this.firstNode.rowIndex! <= cellPosition.rowIndex && cellPosition.rowIndex <= this.lastNode.rowIndex!;
    }

    /**
     * The height `row` needs for the cell measured on the first row: only the last row carries it, less the rows
     * above (0 or less once they cover it). Null for the other rows, undefined until measured.
     */
    public getRowAutoHeight(row: RowNode): number | null | undefined {
        if (row !== this.lastNode) {
            return null;
        }
        const autoHeight = this.firstNode.__autoHeights?.[this.col.colId];
        if (autoHeight == null) {
            return undefined;
        }

        let allButLastHeights = 0;
        for (const node of this.spannedNodes) {
            if (node === this.lastNode) {
                continue;
            }
            allButLastHeights += node.rowHeight!;
        }
        return autoHeight - allButLastHeights;
    }
}

/**
 * Belongs to a column, when cells are to be rendered they call back to this service with the values.
 * This service determines if the cell should instead be replaced with a spanning cell, in which case the cell is
 * stretched over multiple rows.
 *
 * Only create if spanning is enabled for this column.
 */
export class RowSpanCache {
    private centerValueNodeMap: Map<RowNode, CellSpan> | null = null;

    // pinned rows
    private topValueNodeMap: Map<RowNode, CellSpan> | null = null;
    private bottomValueNodeMap: Map<RowNode, CellSpan> | null = null;

    /** The rows the builds took out of a span, each with the value the span showed, until given to the rows drawn. */
    public splitValues: Map<RowNode, any> | null = null;

    constructor(
        private readonly beans: BeanCollection,
        public readonly column: AgColumn
    ) {}

    public buildCache(pinned: 'top' | 'center' | 'bottom'): void {
        const { gos, pinnedRowModel, rowModel, valueSvc, pagination, filterManager } = this.beans;
        const column = this.column;
        const colDef = column.colDef;

        const oldMap = this.getNodeMap(pinned);
        const newMap = new Map<RowNode, CellSpan>();

        const isFullWidthCellFunc = gos.getCallback('isFullWidthRow');
        const equalsFnc = colDef.equals;
        const customCompare = colDef.spanRows;
        const isCustomCompare = typeof customCompare === 'function';

        let lastNode: RowNode | null = null;
        let spanData: CellSpan | null = null;
        let lastValue: any;
        const setNewHead = (node: RowNode | null, value: any | null) => {
            lastNode = node;
            spanData = null;
            lastValue = value;
        };

        // check each node, if the currently open cell span should span, add this node to span, otherwise close the span.
        const checkNodeForCache = (node: RowNode) => {
            if (_isClientSideLoadingRow(gos, node)) {
                setNewHead(null, null);
                return;
            }
            const doesNodeSupportSpanning =
                !node.isExpandable() &&
                !node.group &&
                !node.detail &&
                (isFullWidthCellFunc ? !isFullWidthCellFunc({ rowNode: node }) : true);

            // fw, hidden, and detail rows cannot be spanned as head, body nor tail. Skip.
            if (node.rowIndex == null || !doesNodeSupportSpanning) {
                setNewHead(null, null);
                return;
            }

            // if level or key is different, cells do not span.
            if (
                lastNode == null ||
                node.footer ||
                node.level !== lastNode.level || // no span across groups
                (spanData && node.rowIndex - 1 !== spanData?.getLastNode().rowIndex) // no span if rows not contiguous (SSRM)
            ) {
                setNewHead(node, valueSvc.getValueFromData(column, node));
                return;
            }

            // check value is equal, if not, no span
            const value = valueSvc.getValueFromData(column, node);
            if (isCustomCompare) {
                const params: SpanRowsParams = _addGridCommonParams(gos, {
                    valueA: lastValue,
                    nodeA: lastNode,
                    valueB: value,
                    nodeB: node,
                    column,
                    colDef,
                });
                if (!customCompare(params)) {
                    setNewHead(node, value);
                    return;
                }
            } else if (equalsFnc ? !equalsFnc(lastValue, value) : lastValue !== value) {
                setNewHead(node, value);
                return;
            }

            if (!spanData) {
                const oldSpan = oldMap?.get(lastNode);
                if (oldSpan?.firstNode === lastNode) {
                    oldSpan.reset(lastValue);
                    spanData = oldSpan;
                } else {
                    spanData = new CellSpan(column, lastNode, lastValue);
                }
                newMap.set(lastNode, spanData);
            }
            spanData.addSpannedNode(node);
            newMap.set(node, spanData);
        };

        switch (pinned) {
            case 'center':
                rowModel.forEachDisplayedNode?.((node: RowNode) => {
                    const isNodeInPage = !pagination || pagination.isRowInPage(node.rowIndex!);
                    if (!isNodeInPage) {
                        return;
                    }
                    checkNodeForCache(node);
                });
                this.centerValueNodeMap = newMap;
                break;
            case 'top':
                pinnedRowModel?.forEachPinnedRow('top', checkNodeForCache);
                this.topValueNodeMap = newMap;
                break;
            case 'bottom':
                pinnedRowModel?.forEachPinnedRow('bottom', checkNodeForCache);
                this.bottomValueNodeMap = newMap;
                break;
        }

        // a split span's new cell flashes when its value differs from the span's, as a refreshed cell would
        if (
            oldMap !== null &&
            column.enableCellChangeFlash &&
            !filterManager?.isSuppressFlashingCellsBecauseFiltering()
        ) {
            oldMap.forEach((span, node) => {
                if (newMap.get(node) === span) {
                    return;
                }
                const shown = newMap.get(span.firstNode) === span ? span.previousValue : span.value;
                let splitValues = this.splitValues;
                if (splitValues === null) {
                    splitValues = new Map();
                    this.splitValues = splitValues;
                }
                splitValues.set(node, shown);
            });
        }
    }

    public getCellSpan(node: RowNode): CellSpan | undefined {
        return this.getNodeMap(node.rowPinned)?.get(node);
    }

    private getNodeMap(container: RowPinnedType | 'center'): Map<RowNode, CellSpan> | null {
        switch (container) {
            case 'top':
                return this.topValueNodeMap;
            case 'bottom':
                return this.bottomValueNodeMap;
            default:
                return this.centerValueNodeMap;
        }
    }
}
