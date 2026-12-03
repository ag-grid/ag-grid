import { _convertColumnEventSourceType, getSortDefFromColDef, getSortIndexFromColDef } from '../columns/columnUtils';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import { _normalizeSortType, getSortDefFromInput, getSortingOrder } from '../entities/agColumn';
import type { ColumnEventType, SortChangedEvent } from '../events';
import { _isColumnsSortingCoupledToGroup } from '../gridOptionsUtils';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { DisplaySortDef, SortDef, SortDirection } from '../interfaces/iSort';
import type { SortModelItem } from '../interfaces/iSortModelItem';
import type { SortOption } from '../interfaces/iSortOption';
import type { Component } from '../widgets/component';
import { SortIndicatorComp, SortIndicatorSelector } from './sortIndicatorComp';
import { _resolveSortOptions } from './sortOptionUtils';

/** A column, the column whose sort it has and the priority it reports. */
type TakenSort = [AgColumn, AgColumn, number | null | undefined];

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class SortService extends BeanStub implements NamedBean {
    beanName = 'sortSvc' as const;

    public readonly SortIndicatorSelector = SortIndicatorSelector;
    public readonly SortIndicatorComp = SortIndicatorComp;

    private cols: AgColumn[] | null = null;
    private map: Map<AgColumn, number> | null = null;
    private opts: SortOption[] | null = null;
    /** The `colModel.accentedSortVersion` `opts` was resolved with, as its string comparators depend on it. */
    private optsAccentedSortVersion = 0;
    /** The `colModel.colDefsVersion` `opts` was resolved with, as its comparators are read from the colDefs. */
    private optsColDefsVersion = 0;
    private displaySortCount = 0;
    /** The reported priority of each sorted column: one with its group column's sort ranks just before it. */
    private reportedIndexes: Map<AgColumn, number> | null = null;
    /** Whether group columns' sorts are coupled to the row grouped columns they show; changed inside a column update. */
    private coupled = false;
    /** The sort each column a write may change had before the first such write in the current column update. */
    private sortsBefore: Map<AgColumn, string> | null = null;
    /** The priorities the sorted columns reported when the column update recorded its first sort. */
    private indexesBefore: Map<AgColumn, number> | null = null;
    /** In a column update begun once the columns were built: one creating them changes no sort. */
    private recordingSorts = false;
    /** The columns a `sortChanged` raised in the current column update listed; 'all' for one listing none. */
    private reportedSorts: Set<AgColumn> | 'all' | null = null;

    public postConstruct(): void {
        this.coupled = _isColumnsSortingCoupledToGroup(this.gos);
        // `autoGroupColumnDef` reaches it through the auto column update and the column defs rebuild
        this.addManagedPropertyListener('treeData', (event) => {
            // the rows regroup for tree data, sorting them too, so they take the refresh a sortChanged asks for
            const colModel = this.beans.colModel;
            const dispatching = colModel.changeEventsDispatching;
            colModel.changeEventsDispatching = true;
            try {
                this.updateCoupled(_convertColumnEventSourceType(event.source));
            } finally {
                colModel.changeEventsDispatching = dispatching;
            }
        });
    }

    public override destroy(): void {
        super.destroy();
        this.invalidate();
    }

    public invalidate(): void {
        this.cols = null;
        this.map = null;
        this.opts = null;
        this.reportedIndexes = null;
    }

    /** Uncoupled, a row grouped column keeps the sort it has; coupled, one without a sort has its group column's. */
    public updateCoupled(source: ColumnEventType): boolean {
        const coupled = _isColumnsSortingCoupledToGroup(this.gos);
        if (coupled === this.coupled) {
            return false;
        }
        const colModel = this.beans.colModel;
        colModel.beginColUpdate(source);
        try {
            const groupCols = this.beans.showRowGroupCols?.columns ?? [];
            for (let i = 0, len = groupCols.length; i < len; ++i) {
                this.recordSort(groupCols[i], source);
            }
            const taken = coupled ? null : this.readTakenSorts();
            this.coupled = coupled;
            for (let i = 0, len = coupled ? groupCols.length : 0; i < len; ++i) {
                const sources = this.beans.showRowGroupCols!.getSortSources(groupCols[i]);
                for (let j = 0, sourcesLen = sources?.length ?? 0; j < sourcesLen; ++j) {
                    const col = sources![j];
                    col.sortGen = col.sortDef.direction ? col.sortGen : 0;
                }
            }
            this.invalidate();
            if (taken) {
                this.keepSorts(taken);
            }
        } finally {
            colModel.endColUpdate();
        }
        return true;
    }

    public beginColUpdate(): void {
        this.reportedSorts = null;
        this.recordingSorts = this.beans.colModel.ready;
    }

    /** Before a write in a column update: records the sort `column` has and those of the columns sharing it. `source`:
     *  what a column `sortChanged` the write causes reports, the update's when absent. */
    public recordSort(column: AgColumn, source?: ColumnEventType): void {
        if (!this.recordingSorts) {
            return;
        }
        source ??= this.beans.colModel.updateSource ?? 'api';
        this.recordOneSort(column, source);
        const showRowGroupCols = this.beans.showRowGroupCols;
        const related = column.showRowGroup
            ? showRowGroupCols?.getSortSources(column)
            : showRowGroupCols?.getGroupColsForSource(column);
        for (let i = 0, len = related?.length ?? 0; i < len; ++i) {
            this.recordOneSort(related![i], source);
        }
    }

    private recordOneSort(column: AgColumn, source: ColumnEventType): void {
        let sortsBefore = this.sortsBefore;
        if (sortsBefore === null) {
            sortsBefore = new Map();
            this.sortsBefore = sortsBefore;
            this.indexesBefore = this.readReportedIndexes();
        }
        if (!sortsBefore.has(column)) {
            sortsBefore.set(column, this.readSort(column, this.indexesBefore!));
            // queued in the place of the first write that may change its sort, it is raised only if the sort changed
            column.dispatchColEvent('sortChanged', source);
        }
    }

    /** At the outermost column update's end: one `sortChanged` for the sorts it changed and no `sortChanged` listed. */
    public endColUpdate(source: ColumnEventType): void {
        const changed = this.unreportedSorts(true);
        this.sortsBefore = null;
        this.indexesBefore = null;
        this.recordingSorts = false;
        this.reportedSorts = null;
        if (changed !== null) {
            this.dispatchSortChangedEvents(source, changed);
        }
    }

    /** Whether the sort a column reports differs from the one recorded in the current column update. */
    public isSortChanged(column: AgColumn): boolean {
        const before = this.sortsBefore?.get(column);
        return before !== undefined && !before.startsWith(this.readSortKey(column) + '#');
    }

    /** The recorded columns whose sort changed since the column update began, and no `sortChanged` listed. */
    private unreportedSorts(atEnd: boolean): AgColumn[] | null {
        const before = this.sortsBefore;
        const reported = this.reportedSorts;
        if (before === null || reported === 'all') {
            return null;
        }
        // at the update's end the columns are in place, so the priorities first resolved are saved, as reads save them
        const indexes = atEnd ? this.getReportedIndexes() : this.readReportedIndexes();
        let changed: AgColumn[] | null = null;
        for (const [col, sort] of before) {
            if (!col.isAlive() || reported?.has(col) || sort === this.readSort(col, indexes)) {
                continue;
            }
            changed ??= [];
            changed.push(col);
        }
        return changed;
    }

    /** The sort and the priority a column reports, given the priorities {@link readReportedIndexes} read. */
    private readSort(column: AgColumn, indexes: Map<AgColumn, number>): string {
        return this.readSortKey(column) + '#' + (this.reportedIndexOf(column, indexes) ?? '');
    }

    private readSortKey(column: AgColumn): string {
        const sortDef = this.getColSortDef(column);
        return sortDef ? sortDef.direction + ':' + sortDef.type : '';
    }

    /** The priorities the sorted columns report; read in a column update, it saves none. */
    private readReportedIndexes(): Map<AgColumn, number> {
        return this.cols ? this.reportedIndexes! : this.resolveSortedCols(false)[1];
    }

    /** Each sorted column, and each having another column's sort, sorted or not, with that column and its priority. */
    public readTakenSorts(): TakenSort[] {
        const taken: TakenSort[] = [];
        // read in a column update, while the column order changes, so it saves no priority
        const reported = this.readReportedIndexes();
        const allCols = this.beans.colModel.getAllCols();
        for (let i = 0, len = allCols.length; i < len; ++i) {
            const col = allCols[i];
            const owner = this.getSortOwner(col);
            if (owner !== col || this.getColSortDef(col)) {
                taken.push([col, owner, reported.get(col)]);
            }
        }
        return taken;
    }

    /** Gives each column {@link readTakenSorts} read that lost its group column's sort that sort as its own. */
    public keepSorts(taken: TakenSort[]): void {
        this.invalidate();
        let lost = false;
        for (let i = 0, len = taken.length; i < len && !lost; ++i) {
            const [col, owner] = taken[i];
            lost = owner !== col && this.getSortOwner(col) === col;
        }
        if (!lost) {
            return;
        }
        const gen = this.beans.colModel.colUpdateGen;
        for (let i = 0, len = taken.length; i < len; ++i) {
            const [col, owner, sortIndex] = taken[i];
            if (this.getSortOwner(col) !== col) {
                continue;
            }
            if (owner !== col) {
                this.recordSort(col);
                col.setSortDef(owner.sortDef);
                col.sortGen = gen;
            }
            col.sortIndex = sortIndex ?? undefined;
            col.setSortIndexSaved(false);
        }
        this.invalidate();
    }

    public progressSort(column: AgColumn, multiSort: boolean, source: ColumnEventType): void {
        const { sortDef, index } = this.getNextSortDefAndIndex(column, column.getSortDef(), column.sortCycleIndex);
        this.setSortForColumn(column, sortDef, multiSort, source, index);
    }

    public progressSortFromEvent(column: AgColumn, event: MouseEvent | KeyboardEvent): void {
        const sortUsingCtrl = this.gos.get('multiSortKey') === 'ctrl';
        const multiSort = sortUsingCtrl ? event.ctrlKey || event.metaKey : event.shiftKey;
        this.progressSort(column, multiSort, 'uiColumnSorted');
    }

    public setSortForColumn(
        column: AgColumn,
        sortDef: SortDef,
        multiSort: boolean,
        source: ColumnEventType,
        cycleIndex?: number
    ): void {
        const { gos, colModel, showRowGroupCols } = this.beans;

        const columnsToUpdate: AgColumn[] = [column];
        this.addCoupledSortSources(column, columnsToUpdate);
        // a row grouped column's click sets the sort of the group column showing it
        const groupCol =
            this.coupled && !column.showRowGroup ? showRowGroupCols?.getGroupColsForSource(column)?.[0] : null;

        colModel.beginColUpdate(source);
        try {
            if (groupCol) {
                // the other row grouped columns it shows keep their sorts, as the group column's changes below
                const siblings = showRowGroupCols!.getSourceColumnsForGroupColumn(groupCol)!;
                for (let i = 0, len = siblings.length; i < len; ++i) {
                    if (siblings[i] === column) {
                        continue;
                    }
                    this.keepSort(siblings[i], source);
                }
                columnsToUpdate.push(groupCol);
            }
            // a group column's sort is newer than its sources', which then have it
            this.setColSort(column, sortDef, source, cycleIndex);

            const doingMultiSort = (multiSort || gos.get('alwaysMultiSort')) && !gos.get('suppressMultiSort');
            const updatedColumns = doingMultiSort ? [] : this.clearSortBarTheseColumns(columnsToUpdate, source);

            if (groupCol) {
                // not a sort given to the group column: its sources keep theirs
                this.setColSort(groupCol, this.getCoupledGroupSortDef(groupCol), source, undefined, true);
            }

            this.rankSorts(groupCol ? [column, groupCol] : [column], source);
            for (let i = 0, len = columnsToUpdate.length; i < len; ++i) {
                updatedColumns.push(columnsToUpdate[i]);
            }
            this.dispatchSortChangedEvents(source, updatedColumns);
        } finally {
            colModel.endColUpdate();
        }
    }

    /** Gives `column` the sort it has as its own, from this column update. */
    private keepSort(column: AgColumn, source: ColumnEventType): void {
        this.recordSort(column, source);
        const sortIndex = this.getReportedSortIndex(column);
        const sortDef = this.getColSortDef(column) ?? getSortDefFromInput();
        column.setSortDef(sortDef);
        column.sortGen = this.beans.colModel.colUpdateGen;
        column.sortIndex = sortDef.direction ? (sortIndex ?? undefined) : undefined;
        this.invalidate();
    }

    /** Adds to `out` the sortable row group columns that coupled sorting sorts with the group column `column`. */
    private addCoupledSortSources(column: AgColumn, out: AgColumn[]): void {
        if (!column.showRowGroup || !this.coupled) {
            return;
        }
        const rowGroupColumns = this.beans.showRowGroupCols?.getSourceColumnsForGroupColumn(column);
        for (let i = 0, len = rowGroupColumns?.length ?? 0; i < len; ++i) {
            const col = rowGroupColumns![i];
            if (col.isSortable()) {
                out.push(col);
            }
        }
    }

    /** Under coupled sorting a sortable row grouped column has its group column's sort unless its own is newer. */
    public getSortOwner(column: AgColumn): AgColumn {
        if (!this.coupled || !column.isSortable()) {
            return column;
        }
        const groupCols = this.beans.showRowGroupCols?.getGroupColsForSource(column);
        if (!groupCols) {
            return column;
        }
        const groupCol = groupCols.find((col) => col.sortDef.direction) ?? groupCols[0];
        const newer = column.sortGen - groupCol.sortGen;
        return newer > 0 || (newer === 0 && column.sortDef.direction) ? column : groupCol;
    }

    /** The sort a column reports: its sort owner's, so a group column reports its own; its header, its sources'. */
    public getColSortDef(column: AgColumn): SortDef | null {
        const sortDef = this.getSortOwner(column).sortDef;
        return sortDef.direction ? sortDef : null;
    }

    /** The priority a column reports: a sorted one's from the sorted order, else its own. */
    public getReportedSortIndex(column: AgColumn): number | null | undefined {
        return this.reportedIndexOf(column, this.getReportedIndexes());
    }

    private getReportedIndexes(): Map<AgColumn, number> {
        this.getSortedCols();
        return this.reportedIndexes!;
    }

    private reportedIndexOf(column: AgColumn, indexes: Map<AgColumn, number>): number | null | undefined {
        if (!this.coupled || !this.beans.showRowGroupCols?.columns.length) {
            return column.sortIndex; // no group column ranks the columns it sorts with it
        }
        return indexes.get(column) ?? (column.sortDef.direction ? null : column.sortIndex);
    }

    /** A coupled display group col's own sortDef derived from its source cols: the first sorted source's
     *  def (only its truthiness matters — the arrow is source-derived), or unsorted when none is sorted. */
    private getCoupledGroupSortDef(displayCol: AgColumn): SortDef {
        const sourceCols = this.beans.showRowGroupCols?.getSourceColumnsForGroupColumn(displayCol);
        for (let i = 0, len = sourceCols?.length ?? 0; i < len; ++i) {
            const sortDef = this.getColSortDef(sourceCols![i]);
            if (sortDef) {
                return sortDef;
            }
        }
        return getSortDefFromInput();
    }

    /** Renumbers the own-sorted columns' priorities from 0 in their order, `last` last, clearing the rest. */
    public rankSorts(last: AgColumn[], source: ColumnEventType): void {
        // read before the renumbering below, which drops the cached order
        const sorted = this.getSortedCols();
        const targetIndex = new Map<AgColumn, number>();
        for (let i = 0, len = sorted.length; i < len; ++i) {
            const col = sorted[i];
            if (!last.includes(col) && col.sortDef.direction && this.getSortOwner(col) === col) {
                targetIndex.set(col, targetIndex.size);
            }
        }
        for (let i = 0, len = last.length; i < len; ++i) {
            const col = last[i];
            if (!col.sortDef.direction) {
                continue;
            }
            targetIndex.set(col, targetIndex.size);
        }
        const allCols = this.beans.colModel.getAllCols();
        for (let i = 0, len = allCols.length; i < len; ++i) {
            const col = allCols[i];
            this.changeColSortIndex(col, targetIndex.get(col), source);
        }
    }

    // Called by API when data changes out-of-band; we can't know what changed, so drop everything.
    public onSortChanged(source: string, columns?: AgColumn[]): void {
        this.invalidate();
        this.dispatchSortChangedEvents(source, columns);
    }

    /** In a column update, `columns` gets the sorts it changed that no `sortChanged` listed yet. */
    public dispatchSortChangedEvents(source: string, columns?: AgColumn[]): void {
        let reported = this.reportedSorts;
        if (!columns) {
            this.reportedSorts = 'all';
        } else if (reported !== 'all') {
            reported ??= new Set();
            for (let i = 0, len = columns.length; i < len; ++i) {
                reported.add(columns[i]);
            }
            this.reportedSorts = reported;
            const unreported = this.unreportedSorts(false);
            if (unreported !== null) {
                columns = columns.concat(unreported);
                for (let i = 0, len = unreported.length; i < len; ++i) {
                    reported.add(unreported[i]);
                }
            }
        }
        const event: WithoutGridCommon<SortChangedEvent> = { type: 'sortChanged', source, columns };
        this.eventSvc.dispatchEvent(event);
    }

    private clearSortBarTheseColumns(columnsToSkip: AgColumn[], source: ColumnEventType): AgColumn[] {
        const clearedColumns: AgColumn[] = [];
        const skip = new Set(columnsToSkip);
        const allCols = this.beans.colModel.getAllCols();
        for (let i = 0, len = allCols.length; i < len; ++i) {
            const col = allCols[i];
            if (skip.has(col)) {
                continue;
            }
            if (this.getColSortDef(col)) {
                clearedColumns.push(col);
            }
            // Fresh SortDef per col: `getColumnDefs()` exposes a reference to user code.
            this.setColSort(col, getSortDefFromInput(), source);
        }
        return clearedColumns;
    }

    public getNextSortDirection(column: AgColumn, currentSort?: SortDef | SortDirection | null): SortDef {
        const useCycle = currentSort === undefined;
        const currentSortDef = useCycle ? column.getSortDef() : getSortDefFromInput(currentSort);
        // Without an explicit current sort this must agree with `progressSort`, so honour the cycle position.
        return this.getNextSortDefAndIndex(column, currentSortDef, useCycle ? column.sortCycleIndex : 0).sortDef;
    }

    /** Next `sortingOrder` entry and its index. The scan starts at `cachedIndex` when that is a valid
     *  position, so a repeated entry resolves to the one the last click landed on rather than always to
     *  its first occurrence. */
    private getNextSortDefAndIndex(
        column: AgColumn,
        currentSortDef: SortDef | null,
        cachedIndex = 0
    ): { sortDef: SortDef; index: number } {
        const sortingOrder = getSortingOrder(this.gos, column);
        const len = sortingOrder.length;
        if (len === 0) {
            return { sortDef: getSortDefFromInput(), index: 0 };
        }
        let current = -1;
        for (let i = cachedIndex < len ? cachedIndex : 0; i < len; ++i) {
            if (areSortDefsEqual(sortingOrder[i], currentSortDef)) {
                current = i;
                break;
            }
        }
        // No match, or the last entry -> restart at the first entry.
        const index = current === -1 || current + 1 >= len ? 0 : current + 1;
        return { sortDef: getSortDefFromInput(sortingOrder[index]), index };
    }

    /** Sorted cols by priority; loading them saves the priority of cols without a `sortIndex`. */
    public getSortedCols(): AgColumn[] {
        return this.cols ?? this.loadSortedCols();
    }

    private getIndexMap(): Map<AgColumn, number> {
        return this.map ?? this.loadIndexMap(this.getSortedCols());
    }

    /** Sorted cols in display order. Pivot drops primary leaves (irrelevant to the result); coupled mode
     *  interleaves each display group col with its source row-group cols (shared display index). */
    private loadSortedCols(): AgColumn[] {
        const [cols, reported] = this.resolveSortedCols(true);
        this.reportedIndexes = reported;
        this.cols = cols;
        return cols;
    }

    /** The sorted columns and the priority each reports; `save` keeps the priorities first resolved. */
    private resolveSortedCols(save: boolean): [AgColumn[], Map<AgColumn, number>] {
        const { colModel, showRowGroupCols } = this.beans;
        const coupled = this.coupled;
        const pivotMode = colModel.pivotMode;
        const allCols = colModel.getAllCols();
        const sorted: AgColumn[] = [];
        for (let i = 0, len = allCols.length; i < len; ++i) {
            const col = allCols[i];
            if (this.getColSortDef(col)) {
                sorted.push(col);
            }
        }
        const isPivotSorted = (col: AgColumn) =>
            !pivotMode || !!col.aggFunc || !col.primary || !!(coupled ? col.showRowGroupCol : col.showRowGroup);
        const priority = (col: AgColumn) => this.getSortOwner(col).sortIndex ?? 0x7fffffff;
        sorted.sort((a, b) => priority(a) - priority(b));
        if (save && sorted.filter(isPivotSorted).length > 1) {
            // the priority first resolved kept as sortIndex, so a reorder cannot change it
            let next = 0;
            for (let i = 0, len = sorted.length; i < len; ++i) {
                const col = sorted[i];
                const owner = this.getSortOwner(col);
                if (owner === col && col.sortIndex == null && isPivotSorted(col)) {
                    col.sortIndex = next;
                    col.setSortIndexSaved(true);
                }
                next = Math.max(next, (owner.sortIndex ?? -1) + 1);
            }
        }

        // Coupled mode puts each group column's sorted row grouped columns just before it (enterprise).
        const result = coupled && showRowGroupCols ? showRowGroupCols.interleaveSortedColumns(sorted) : sorted;
        // the priority each reports is its place among those with one, or a single one's own
        const ranked = result.filter((col) => this.getSortOwner(col).sortIndex != null);
        const reported = new Map<AgColumn, number>();
        for (let i = 0, rLen = ranked.length; i < rLen; ++i) {
            const col = ranked[i];
            reported.set(col, rLen > 1 ? i : this.getSortOwner(col).sortIndex!);
        }
        // pivot mode sorts by the value and group columns only; the others keep their priority for when it ends
        return [pivotMode ? result.filter(isPivotSorted) : result, reported];
    }

    /** Col -> display index. Coupled mode: source row-group cols share their display col's index (which
     *  counts display cols only). */
    private loadIndexMap(sortedCols: AgColumn[]): Map<AgColumn, number> {
        const map = new Map<AgColumn, number>();
        const len = sortedCols.length;
        const showRowGroupCols = this.beans.showRowGroupCols;
        let idx: number;
        if (this.coupled && showRowGroupCols) {
            // Coupled mode: source cols share their display group col's index (enterprise).
            idx = showRowGroupCols.fillCoupledSortIndexMap(sortedCols, map);
        } else {
            for (let i = 0; i < len; ++i) {
                map.set(sortedCols[i], i);
            }
            idx = len - 1;
        }
        this.displaySortCount = idx + 1;
        this.map = map;
        return map;
    }

    public getSortOptions(): SortOption[] {
        let opts = this.opts;
        const { colModel } = this.beans;
        const { accentedSortVersion, colDefsVersion } = colModel;
        if (
            opts === null ||
            accentedSortVersion !== this.optsAccentedSortVersion ||
            colDefsVersion !== this.optsColDefsVersion
        ) {
            opts = [];
            const cols = this.getSortedCols();
            for (let i = 0, len = cols.length; i < len; ++i) {
                const column = cols[i];
                const sortDef = this.getColSortDef(column);
                const sort = sortDef?.direction;
                if (sort) {
                    opts.push({
                        sort,
                        type: _normalizeSortType(sortDef.type),
                        column,
                        colComparator: undefined,
                        leafComparator: undefined,
                        descending: false,
                        absolute: false,
                        missingValues: 0,
                        leafMissingValues: 0,
                        formulaErrors: false,
                        stringComparator: undefined,
                        coupledToGroup: false,
                    });
                }
            }
            _resolveSortOptions(opts, colModel, this.gos);
            this.opts = opts;
            this.optsAccentedSortVersion = accentedSortVersion;
            this.optsColDefsVersion = colDefsVersion;
        }
        return opts;
    }

    public getDisplaySort(column: AgColumn): DisplaySortDef | null {
        const colSortDef = column.getSortDef();
        // Mixed sort only on a coupled group display col — check the cheap flags before the linked-col lookup.
        if (!column.showRowGroup || !this.coupled) {
            return colSortDef;
        }
        const linkedColumns = this.beans.showRowGroupCols?.getSourceColumnsForGroupColumn(column);
        if (!linkedColumns?.length) {
            return colSortDef;
        }
        // A group col with its own field/valueGetter sorts independently, so it joins the comparison.
        const ownData = column.field != null || !!column.valueGetter;
        const firstSort = ownData ? colSortDef : linkedColumns[0].getSortDef();
        let allMatch = true;
        for (let i = 0, len = linkedColumns.length; allMatch && i < len; ++i) {
            allMatch = areSortDefsEqual(linkedColumns[i].getSortDef(), firstSort);
        }
        return allMatch ? firstSort : { type: _normalizeSortType(colSortDef?.type), direction: 'mixed' };
    }

    public getDisplaySortIndex(column: AgColumn): number | undefined {
        return this.getIndexMap().get(column);
    }

    /** `true` when the indicator should show ordinal numbers (2+ distinct display indices). */
    public isMultiSort(): boolean {
        return this.getDisplaySortCount() > 1;
    }

    public getDisplaySortCount(): number {
        this.getIndexMap();
        return this.displaySortCount;
    }

    public setupHeader(comp: Component, column: AgColumn): void {
        // from the sort its sort indicator displays
        const refreshStyles = () => {
            const sortDef = this.getDisplaySort(column);
            const direction = sortDef?.direction;
            const absolute = sortDef?.type === 'absolute';
            comp.toggleCss('ag-header-cell-sorted-asc', direction === 'asc');
            comp.toggleCss('ag-header-cell-sorted-desc', direction === 'desc');
            comp.toggleCss('ag-header-cell-sorted-abs-asc', absolute && direction === 'asc');
            comp.toggleCss('ag-header-cell-sorted-abs-desc', absolute && direction === 'desc');
            comp.toggleCss('ag-header-cell-sorted-none', !direction);
            if (column.showRowGroup) {
                comp.toggleCss('ag-header-cell-sorted-mixed', direction === 'mixed');
            }
        };

        comp.addManagedEventListeners({
            sortChanged: refreshStyles,
            columnPinned: refreshStyles,
            columnRowGroupChanged: refreshStyles,
            displayedColumnsChanged: refreshStyles,
        });

        // A column already sorted when its header is created (e.g. from initialState) must have correct styles
        refreshStyles();
    }

    public initCol(column: AgColumn): void {
        const colDef = column.colDef;
        const sortDef = getSortDefFromColDef(colDef);
        if (sortDef) {
            column.setSortDef(sortDef);
            column.sortGen = this.beans.colModel.colUpdateGen;
        }
        column.sortIndex = getSortIndexFromColDef(colDef);
    }

    /** Update a column's sort from a sort def; `undefined` is a no-op. */
    public updateColSort(
        column: AgColumn,
        sortDefOrDirection: SortDirection | SortDef | undefined,
        source: ColumnEventType
    ): void {
        if (sortDefOrDirection !== undefined) {
            this.setColSort(column, getSortDefFromInput(sortDefOrDirection), source);
        }
    }

    /** `keepsUpdate`: a sort derived for a group column, not given to it, so its sources keep theirs. */
    private setColSort(
        column: AgColumn,
        sortDef: SortDef,
        source: ColumnEventType,
        cycleIndex?: number,
        keepsUpdate = false
    ): void {
        this.recordSort(column, source);
        const prevOwnSortDef = column.sortDef;
        // Stamped before the events below are raised, so a sort a listener writes clears it and wins.
        column.sortCycleIndex = cycleIndex;
        if (!keepsUpdate) {
            column.sortGen = this.beans.colModel.colUpdateGen;
        }
        if (!areSortDefsEqual(prevOwnSortDef, sortDef)) {
            column.setSortDef(sortDef);
        }
        // the sorted columns and their order may change with it, those having a group column's sort too
        this.invalidate();
        column.dispatchStateUpdatedEvent('sort', source);
        if (prevOwnSortDef.direction && !sortDef.direction) {
            // a removed sort takes its priority with it, so the column sorted again ranks last
            this.changeColSortIndex(column, undefined, source);
        }
    }

    /** `null` and `undefined` clear the column's index, so its sort saves the next free priority. */
    public setColSortIndex(column: AgColumn, sortOrder: number | null | undefined, source: ColumnEventType): void {
        column.sortIndex = sortOrder ?? undefined;
        column.setSortIndexSaved(false);
        this.invalidate();
        column.dispatchStateUpdatedEvent('sortIndex', source);
    }

    /** Reports a change from the index the events reported, a saved one counting as none, so its clear is silent. */
    private changeColSortIndex(column: AgColumn, sortIndex: number | undefined, source: ColumnEventType): void {
        const current = column.sortIndex;
        const reported = current !== undefined && column.isSortIndexSaved() ? undefined : current;
        if (reported !== sortIndex) {
            this.setColSortIndex(column, sortIndex, source);
        } else if (current !== sortIndex) {
            column.sortIndex = undefined;
            this.invalidate();
        }
    }
}

/** True when two sort defs match. A falsy/absent def is treated as unsorted (direction `null`). */
const areSortDefsEqual = (sortDef1: SortDef | null | undefined, sortDef2: SortDef | null | undefined): boolean => {
    if (!sortDef1) {
        return sortDef2 ? sortDef2.direction === null : true;
    }
    if (!sortDef2) {
        return sortDef1.direction === null;
    }
    return sortDef1.type === sortDef2.type && sortDef1.direction === sortDef2.direction;
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getSortModel(sortSvc: SortService | undefined): SortModelItem[] {
    const opts = sortSvc?.getSortOptions();
    if (!opts) {
        return [];
    }
    const len = opts.length;
    const model: SortModelItem[] = new Array(len);
    for (let i = 0; i < len; ++i) {
        const o = opts[i];
        model[i] = { sort: o.sort, type: o.type, colId: (o.column as AgColumn).colId };
    }
    return model;
}
