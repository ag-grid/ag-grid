import type { NamedBean } from '../../context/bean';
import { BeanStub } from '../../context/beanStub';
import type { AgColumn } from '../../entities/agColumn';
import type { RowNode } from '../../entities/rowNode';
import type { CellPosition } from '../../interfaces/iCellPosition';
import type { RowCtrl } from '../row/rowCtrl';
import type { CellSpan } from './rowSpanCache';
import { RowSpanCache } from './rowSpanCache';

// the regions whose spans are out of date
const SPANS_FLAG_BODY = 0x00000001;
const SPANS_FLAG_PINNED = 0x00000002;

export class RowSpanService extends BeanStub<'spannedCellsUpdated'> implements NamedBean {
    beanName = 'rowSpanSvc' as const;

    /** Active only if `enableCellSpan=true` */
    public active: boolean = false;
    private spanningColumns: Map<AgColumn, RowSpanCache> | null = null;
    /** The regions whose rows changed since their spans were built: built as next read, by the next draw at latest. */
    private staleSpans = 0;
    /** Whether a build took rows out of spans in a column that flashes its changes, not yet given to the rows. */
    private hasSplits = false;

    public postConstruct(): void {
        if (!this.gos.get('enableCellSpan')) {
            // Don't setup listeners when the feature is not configured.
            return;
        }
        this.active = true;

        this.addManagedEventListeners({
            cellValueChanged: (event) => {
                const pinned = !!event.node.rowPinned;
                this.onRowsDataChanged(!pinned, pinned);
            },
        });
    }

    /** Create and build a span cache for `column`. Idempotent. */
    private register(column: AgColumn): void {
        let spanningColumns = this.spanningColumns;
        if (!spanningColumns) {
            spanningColumns = new Map();
            this.spanningColumns = spanningColumns;
        } else if (spanningColumns.has(column)) {
            return;
        }

        const cache = new RowSpanCache(this.beans, column);
        spanningColumns.set(column, cache);

        // make sure if row model already run we prep this cache
        this.buildCache(cache);
    }

    /** `spanRows` config changed: start spanning, stop spanning, or rebuild if it still spans. */
    public columnRowSpanChanged(column: AgColumn): void {
        if (!this.active) {
            return;
        }
        const cache = this.spanningColumns?.get(column);
        if (column.colDef.spanRows) {
            if (!cache) {
                this.register(column);
                return;
            }
            this.buildCache(cache);
        } else if (cache) {
            this.deregister(column);
        }
    }

    /** Register newly-added spanning columns. Called post-commit, when values (e.g. calc cols) resolve. */
    public refreshCols(): void {
        if (this.active) {
            const cols = this.beans.colModel.colsList;
            for (let i = 0, len = cols.length; i < len; ++i) {
                const col = cols[i];
                if (col.colDef.spanRows) {
                    this.register(col);
                }
            }
        }
    }

    /** Rebuild all regions for one column's cache; the row renderer then draws the spans. */
    private buildCache(cache: RowSpanCache): void {
        this.buildRegions(cache, true, true);
        this.beans.rowRenderer.oweSpans(true, true);
    }

    /** Builds a cache's pinned or body regions, noting the splits the build records for the rows drawn next. */
    private buildRegions(cache: RowSpanCache, pinned: boolean, body: boolean): void {
        if (pinned) {
            cache.buildCache('top');
            cache.buildCache('bottom');
        }
        if (body) {
            cache.buildCache('center');
        }
        if (cache.splitValues !== null) {
            this.hasSplits = true;
        }
    }

    /** Drop `column`'s span cache (column destroyed or no longer spanning). */
    public deregister(column: AgColumn): void {
        this.spanningColumns?.delete(column);
    }

    /** Called before the rows of the regions changed are told and drawn: their spans are built when next read. */
    public onRowsChanged(body: boolean, pinned: boolean): void {
        if (!this.active) {
            return;
        }
        this.staleSpans |= (body ? SPANS_FLAG_BODY : 0) | (pinned ? SPANS_FLAG_PINNED : 0);
    }

    /** Called as rows' data changes: no draw of them follows, so the row renderer is owed their spans. */
    public onRowsDataChanged(body: boolean, pinned: boolean): void {
        if (!this.active) {
            return;
        }
        this.staleSpans |= (body ? SPANS_FLAG_BODY : 0) | (pinned ? SPANS_FLAG_PINNED : 0);
        this.beans.rowRenderer.oweSpans(body, pinned);
    }

    /** Builds the spans of the regions whose rows changed: called by their first reader, the draw at the latest. */
    public buildSpans(): void {
        const stale = this.staleSpans;
        if (stale === 0) {
            return;
        }
        this.staleSpans = 0;
        const body = (stale & SPANS_FLAG_BODY) !== 0;
        const pinned = (stale & SPANS_FLAG_PINNED) !== 0;
        const spanningColumns = this.spanningColumns;
        if (spanningColumns) {
            for (const cache of spanningColumns.values()) {
                this.buildRegions(cache, pinned, body);
            }
        }
    }

    /** Gives a row drawn before the spans were built the values it showed in those they split. */
    public giveSplits(rowCtrl: RowCtrl): void {
        const spanningColumns = this.spanningColumns;
        if (!this.hasSplits || spanningColumns === null) {
            return;
        }
        const rowNode = rowCtrl.rowNode;
        for (const cache of spanningColumns.values()) {
            const splitValues = cache.splitValues;
            if (!splitValues?.has(rowNode)) {
                continue;
            }
            let rowSplits = rowCtrl.splitValues;
            if (rowSplits === null) {
                rowSplits = new Map();
                rowCtrl.splitValues = rowSplits;
            }
            rowSplits.set(cache.column, splitValues.get(rowNode));
        }
    }

    /** Called once the rows drawn were given their splits: the rows not drawn showed none. */
    public dropSplits(): void {
        const spanningColumns = this.spanningColumns;
        if (!this.hasSplits || spanningColumns === null) {
            return;
        }
        this.hasSplits = false;
        for (const cache of spanningColumns.values()) {
            cache.splitValues = null;
        }
    }

    public isCellSpanning(col: AgColumn, rowNode: RowNode): boolean {
        return !!this.getCellSpan(col, rowNode);
    }

    public getCellSpanByPosition(position: CellPosition): CellSpan | undefined {
        const { column, rowIndex } = position;
        const cache = this.getSpanningColumns()?.get(column as AgColumn);
        if (!cache) {
            return undefined;
        }

        const { pinnedRowModel, rowModel } = this.beans;

        let node;
        switch (position.rowPinned) {
            case 'top':
                node = pinnedRowModel?.getPinnedTopRow(rowIndex);
                break;
            case 'bottom':
                node = pinnedRowModel?.getPinnedBottomRow(rowIndex);
                break;
            default:
                node = rowModel.getRow(rowIndex);
        }

        return node && cache.getCellSpan(node);
    }

    public getCellStart(position: CellPosition): CellPosition | undefined {
        const span = this.getCellSpanByPosition(position);
        return span ? { ...position, rowIndex: span.firstNode.rowIndex! } : position;
    }

    public getCellEnd(position: CellPosition): CellPosition | undefined {
        const span = this.getCellSpanByPosition(position);
        return span ? { ...position, rowIndex: span.getLastNode().rowIndex! } : position;
    }

    /** Look up the spanned cell at `column`/`rowNode`, if any. */
    public getCellSpan(column: AgColumn, rowNode: RowNode): CellSpan | undefined {
        return this.getSpanningColumns()?.get(column)?.getCellSpan(rowNode);
    }

    public forEachSpannedColumn(rowNode: RowNode, callback: (column: AgColumn, span: CellSpan) => void): void {
        const spanningColumns = this.getSpanningColumns();
        if (spanningColumns) {
            for (const cache of spanningColumns.values()) {
                const span = cache.getCellSpan(rowNode);
                if (span) {
                    callback(cache.column, span);
                }
            }
        }
    }

    /** The span caches, built first where their rows changed, so every reader reads the rows as they are. */
    private getSpanningColumns(): Map<AgColumn, RowSpanCache> | null {
        if (this.staleSpans !== 0) {
            this.buildSpans();
        }
        return this.spanningColumns;
    }

    public override destroy(): void {
        super.destroy();
        this.active = false;
        this.spanningColumns = null;
    }
}
