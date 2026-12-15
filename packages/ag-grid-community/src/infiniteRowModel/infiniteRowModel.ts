import { _jsonEquals } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import { RowNode } from '../entities/rowNode';
import type { RowChanges } from '../gridChanges';
import { _addRowHeightChangedListener, _getRowHeightAsNumber, _getRowIdCallback } from '../gridOptionsUtils';
import type { IDatasource } from '../interfaces/iDatasource';
import type { IRowModel, RowBounds, RowModelType } from '../interfaces/iRowModel';
import { ROOT_NODE_ID } from '../interfaces/iRowNode';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import type { OverlayType } from '../rendering/overlays/overlayComponent';
import { _getSortModel } from '../sort/sortService';
import type { InfiniteCacheParams } from './infiniteCache';
import { InfiniteCache } from './infiniteCache';

/** The options it applies inside their call's update, so its reset reads them; a row height alone applies at once. */
const INFINITE_OPTION_REACTIONS = {
    datasource: ['datasource'],
    cache: ['cacheBlockSize'],
    rowHeight: ['rowHeight'],
} satisfies GridOptionReactions;

export class InfiniteRowModel extends BeanStub implements NamedBean, IRowModel {
    beanName = 'rowModel' as const;

    public optionReactions: ReactionSlot<typeof INFINITE_OPTION_REACTIONS>;

    /** Dummy root node */
    public rootNode: RowNode | null = null;

    public readonly hierarchical: boolean = false;

    private infiniteCache: InfiniteCache | null | undefined;
    private datasource: IDatasource | null | undefined;
    private rowHeight: number;
    private cacheParams: InfiniteCacheParams;
    private rowCountReady = false;
    /** Set by an update that changed the datasource: its rows refresh resets the selection of rows without ids too. */
    private datasourceChanged = false;

    public getRowBounds(index: number): RowBounds {
        return {
            rowHeight: this.rowHeight,
            rowTop: this.rowHeight * index,
        };
    }

    // we don't implement as lazy row heights is not supported in this row model
    public ensureRowHeightsValid(): boolean {
        return false;
    }

    public postConstruct(): void {
        if (this.gos.get('rowModelType') !== 'infinite') {
            return;
        }

        const beans = this.beans;

        const rootNode = new RowNode(beans);
        this.rootNode = rootNode;
        rootNode.id = ROOT_NODE_ID;
        rootNode.level = -1;

        this.rowHeight = _getRowHeightAsNumber(beans);

        this.addEventListeners();
    }

    public start(): void {
        this.destroyDatasource();
        this.datasource = this.gos.get('datasource');
        this.reset();
    }

    public override destroy(): void {
        this.destroyDatasource();
        this.destroyCache();
        super.destroy();
        this.rootNode = null;
    }

    private destroyDatasource(): void {
        if (this.datasource) {
            this.destroyBean(this.datasource);
            this.beans.rowRenderer.datasourceChanged();
            this.datasource = null;
        }
    }

    private addEventListeners(): void {
        _addRowHeightChangedListener(this, () => this.refreshRowHeight());
    }

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(INFINITE_OPTION_REACTIONS, ['rowModel']);
    }

    public applyOptions(): void {
        const reactions = this.optionReactions;
        // called for its group, which other owners' reactions fire too
        if (reactions.fired === 0 || !this.rootNode) {
            return;
        }
        const fired = reactions.take();
        const datasourceFired = fired.datasource;
        if (fired.rowHeight) {
            this.refreshRowHeight();
            if (!datasourceFired && !fired.cache) {
                return;
            }
        }
        if (datasourceFired) {
            this.destroyDatasource();
            this.datasource = this.gos.get('datasource');
        }
        const syncSvc = this.beans.syncSvc;
        if (syncSvc.updateDepth > 0) {
            // the update's rows refresh resets once, reading the call's sort and filters too
            syncSvc.changes.rowChanges.rowsOwed = true;
            this.datasourceChanged ||= datasourceFired;
        } else if (datasourceFired) {
            this.reset();
        } else {
            this.resetCache();
        }
    }

    private refreshRowHeight(): void {
        const rowHeight = _getRowHeightAsNumber(this.beans);
        if (rowHeight === this.rowHeight) {
            return;
        }
        this.rowHeight = rowHeight;
        if (this.cacheParams) {
            this.cacheParams.rowHeight = rowHeight;
        }
        this.updateRowHeights();
    }

    public refreshAfterChange(change: RowChanges): void {
        // before the datasource is asked for them
        const { filterManager, sortSvc } = this.beans;
        filterManager?.reportFilterChanged();
        sortSvc.reportChangedSorts();
        const cacheParams = this.cacheParams;
        const datasourceChanged = this.datasourceChanged;
        this.datasourceChanged = false;
        if (
            datasourceChanged ||
            change.filter ||
            change.sort ||
            // loaded columns create the first cache, then reset it only for another sort model
            (change.columnsLoaded && (!cacheParams || !_jsonEquals(cacheParams.sortModel, _getSortModel(sortSvc))))
        ) {
            this.reset();
        } else if (change.rowsOwed) {
            this.resetCache(); // a cache option alone keeps the selection
        }
    }

    public getType(): RowModelType {
        return 'infinite';
    }

    public isEmpty(): boolean {
        return !this.infiniteCache;
    }

    public isRowsToRender(): boolean {
        return !!this.infiniteCache;
    }

    public getOverlayType(): OverlayType | null {
        // loading is handled on a row basis and not via overlay for infinite row model
        const cache = this.infiniteCache;
        if (cache?.getRowCount() === 0) {
            return this.beans.filterManager?.isAnyFilterPresent() ? 'noMatchingRows' : 'noRows';
        }

        return null;
    }

    public getNodesInRangeForSelection(firstInRange: RowNode, lastInRange: RowNode): RowNode[] {
        return this.infiniteCache?.getRowNodesInRange(firstInRange, lastInRange) ?? [];
    }

    private reset() {
        // important to return here, as the user could be setting filter or sort before
        // data-source is set
        if (!this.datasource) {
            return;
        }

        // if user is providing id's, then this means we can keep the selection between datasource hits,
        // as the rows will keep their unique id's even if, for example, server side sorting or filtering
        // is done.
        const getRowIdFunc = _getRowIdCallback(this.beans);
        const userGeneratingIds = getRowIdFunc != null;

        if (!userGeneratingIds) {
            this.beans.selectionSvc?.reset('rowDataChanged');
        }

        this.resetCache();
    }

    /** Called by its cache too, when its row count, blocks or rows changed. */
    public dispatchModelUpdatedEvent() {
        this.beans.syncSvc.onRowsRefreshed({
            type: 'modelUpdated',
            // not sure if these should all be false - noticed if after implementing,
            // maybe they should be true?
            newPage: false,
            newPageSize: false,
            newData: false,
            keepRenderedRows: true,
            animate: false,
        });
    }

    private resetCache(): void {
        if (!this.datasource) {
            return; // no rows to ask for yet
        }
        // if not first time creating a cache, need to destroy the old one
        this.destroyCache();

        const beans = this.beans;
        const { filterManager, sortSvc, rowNodeBlockLoader, eventSvc, gos } = beans;

        this.cacheParams = {
            // the user provided datasource
            datasource: this.datasource,

            // sort and filter model
            filterModel: filterManager?.getFilterModel() ?? {},
            sortModel: _getSortModel(sortSvc),

            rowNodeBlockLoader: rowNodeBlockLoader,

            // properties - this way we take a snapshot of them, so if user changes any, they will be
            // used next time we create a new cache, which is generally after a filter or sort change,
            // or a new datasource is set
            initialRowCount: gos.get('infiniteInitialRowCount'),
            maxBlocksInCache: gos.get('maxBlocksInCache'),
            rowHeight: _getRowHeightAsNumber(beans),

            // if user doesn't provide overflow, we use default overflow of 1, so user can scroll past
            // the current page and request first row of next page
            overflowSize: gos.get('cacheOverflowSize'),

            // page size needs to be 1 or greater. having it at 1 would be silly, as you would be hitting the
            // server for one page at a time. so the default if not specified is 100.
            blockSize: gos.get('cacheBlockSize'),

            // the cache could create this, however it is also used by the pages, so handy to create it
            // here as the settings are also passed to the pages
            lastAccessedSequence: { value: 0 },
        } as InfiniteCacheParams;

        this.infiniteCache = this.createBean(new InfiniteCache(this.cacheParams));

        if (!this.rowCountReady) {
            this.rowCountReady = true;
            eventSvc.dispatchEvent({ type: 'rowCountReady' });
            this.beans.stateSvc?.onRowCountReady();
        }

        this.dispatchModelUpdatedEvent();
    }

    private updateRowHeights() {
        this.forEachNode((node) => {
            node.setRowHeight(this.rowHeight);
            node.setRowTop(this.rowHeight * node.rowIndex!);
        });

        this.dispatchModelUpdatedEvent();
    }

    private destroyCache(): void {
        this.infiniteCache = this.destroyBean(this.infiniteCache);
    }

    public getRow(rowIndex: number): RowNode | undefined {
        const infiniteCache = this.infiniteCache;
        if (!infiniteCache) {
            return undefined;
        }
        if (rowIndex >= infiniteCache.getRowCount()) {
            return undefined;
        }
        return infiniteCache.getRow(rowIndex);
    }

    public getRowNode(id: string): RowNode | undefined {
        let result: RowNode | undefined;
        this.forEachNode((rowNode) => {
            if (rowNode.id === id) {
                result = rowNode;
            }
        });
        if (!result && id === ROOT_NODE_ID) {
            return this.rootNode ?? undefined;
        }
        return result;
    }

    public forEachNode(callback: (rowNode: RowNode, index: number) => void): void {
        this.infiniteCache?.forEachNodeDeep(callback);
    }

    public getTopLevelRowCount(): number {
        return this.getRowCount();
    }

    public getTopLevelRowDisplayedIndex(topLevelIndex: number): number {
        return topLevelIndex;
    }

    public getRowIndexAtPixel(pixel: number): number {
        if (this.rowHeight !== 0) {
            // avoid divide by zero error
            const rowIndexForPixel = Math.floor(pixel / this.rowHeight);
            const lastRowIndex = this.getRowCount() - 1;
            if (rowIndexForPixel > lastRowIndex) {
                return lastRowIndex;
            }
            return rowIndexForPixel;
        }
        return 0;
    }

    public getRowCount(): number {
        return this.infiniteCache ? this.infiniteCache.getRowCount() : 0;
    }

    public isRowPresent(rowNode: RowNode): boolean {
        const rowIndex = rowNode.rowIndex;
        return rowIndex != null && this.infiniteCache?.getRow(rowIndex, true) === rowNode;
    }

    public refreshCache(): void {
        this.infiniteCache?.refreshCache();
    }

    public purgeCache(): void {
        this.infiniteCache?.purgeCache();
    }

    // for iRowModel
    public isLastRowIndexKnown(): boolean {
        return this.infiniteCache?.isLastRowIndexKnown() ?? false;
    }

    public setRowCount(rowCount: number, lastRowIndexKnown?: boolean): void {
        this.infiniteCache?.setRowCount(rowCount, lastRowIndexKnown);
    }

    public resetRowHeights(): void {}
    // Body rows have a fixed height here, so only pinned rows can have moved.
    public onRowHeightChanged(): void {
        this.beans.pinnedRowModel?.ensureRowHeightsValid();
    }
}
