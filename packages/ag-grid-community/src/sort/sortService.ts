import { getSortDefFromColDef, getSortIndexFromColDef } from '../columns/columnUtils';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import { _normalizeSortType, getSortDefFromInput, getSortingOrder } from '../entities/agColumn';
import type { ColumnEventType, SortChangedEvent } from '../events';
import type { GridChanges } from '../gridChanges';
import { _isClientSideRowModel } from '../gridOptionsUtils';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { DisplaySortDef, SortDef, SortDirection } from '../interfaces/iSort';
import type { SortModelItem } from '../interfaces/iSortModelItem';
import type { SortOption } from '../interfaces/iSortOption';
import type { Component } from '../widgets/component';
import { SortIndicatorComp, SortIndicatorSelector } from './sortIndicatorComp';
import { _resolveSortOptions } from './sortOptionUtils';

/** A column, the column whose sort it has and the priority it reports. */
type TakenSort = [AgColumn, AgColumn, number | null | undefined];

/** The sorted columns by priority, the priority each reports, and their header indexes once read. */
interface SortedOrder {
    cols: AgColumn[];
    /** {@link cols} with the sorts pivot mode leaves out, which keep their priority for when it ends. */
    allCols: AgColumn[];
    reportedIndexes: Map<AgColumn, number>;
    displayIndexes: Map<AgColumn, number> | null;
    displaySortCount: number;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class SortService extends BeanStub implements NamedBean {
    beanName = 'sortSvc' as const;

    public readonly SortIndicatorSelector = SortIndicatorSelector;
    public readonly SortIndicatorComp = SortIndicatorComp;

    private order: SortedOrder | null = null;
    private opts: SortOption[] | null = null;
    /** The `colModel.accentedSortVersion` `opts` was resolved with, as its string comparators depend on it. */
    private optsAccentedSortVersion = 0;
    /** The `colModel.colDefsVersion` `opts` was resolved with, as its comparators are read from the colDefs. */
    private optsColDefsVersion = 0;
    /** Whether group columns' sorts follow the row grouped columns they show; the builds and option changes set it. */
    private coupled = false;
    /** The sorts the columns a write may change reported before the first such write in a column update. */
    private recordedSorts: Map<AgColumn, string> | null = null;
    /** The priorities read with {@link recordedSorts}. */
    private recordedIndexes: Map<AgColumn, number> | null = null;
    /** The columns a `sortChanged` raised in the current column update listed; 'all' for one listing none. */
    private reportedSorts: Set<AgColumn> | 'all' | null = null;
    /** The column update {@link reportedSorts} belongs to: a later one has reported none. */
    private reportedGen = 0;
    /** The update's `sortChanged`, not raised yet: its first source, its columns joined, none named: every sort. */
    private listedEvent: { source: string; columns: Set<AgColumn> | null } | null = null;

    public override destroy(): void {
        super.destroy();
        this.invalidate();
    }

    public invalidate(): void {
        this.order = null;
        this.opts = null;
    }

    /** Uncoupled, a row grouped column keeps the sort it has; coupled, one without a sort has its group column's. */
    public updateCoupled(source: ColumnEventType): boolean {
        const coupled = this.beans.rowNodeSorter.sortingCoupledToGroup;
        if (coupled === this.coupled) {
            return false;
        }
        const beans = this.beans;
        const syncSvc = beans.syncSvc;
        syncSvc.updateSource ??= source; // in the caller's column update, which reports the sorts it changes
        const groupCols = beans.showRowGroupCols?.columns ?? [];
        // group rows compare by the coupling (see RowNodeSorter.getValue): rows already built re-sort when one sorts
        if (
            this.isRecordingSorts() &&
            _isClientSideRowModel(this.gos) &&
            (this.isAnySorted(beans.rowGroupColsSvc?.columns) || this.isAnySorted(groupCols))
        ) {
            syncSvc.changes.rowChanges.sort = true;
        }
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
        if (groupCols.length) {
            // the sorts the group column headers show read the coupling
            syncSvc.changes.headerChanges.sort = true;
        }
        return true;
    }

    private isAnySorted(cols: AgColumn[] | undefined): boolean {
        return !!cols?.some((col) => this.getColSortDef(col) !== null);
    }

    /** In a column update begun once the columns were built: one creating them changes no sort. */
    private isRecordingSorts(): boolean {
        const syncSvc = this.beans.syncSvc;
        return syncSvc.updateDepth !== 0 && syncSvc.updateColsReady;
    }

    /** Before a write in a column update: records the sort of `column` and of those sharing it, told with `source`. */
    public recordSort(column: AgColumn, source?: ColumnEventType): void {
        if (!this.isRecordingSorts()) {
            return;
        }
        source ??= this.beans.syncSvc.updateSource ?? 'api';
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
        let sorts = this.recordedSorts;
        if (sorts === null) {
            sorts = new Map();
            this.recordedSorts = sorts;
            this.recordedIndexes = this.readReportedIndexes();
        }
        if (!sorts.has(column)) {
            sorts.set(column, this.readSort(column, this.recordedIndexes!));
            // queued in the place of the first write that may change its sort, it is raised only if the sort changed
            column.dispatchColEvent('sortChanged', source);
        }
    }

    /** At the outermost column update's end: forgets the sorts it recorded, each reported before the rows' sort. */
    public endColUpdate(): void {
        this.recordedSorts = null;
        this.recordedIndexes = null;
    }

    /** Before the update's rows refresh: owes them a sort when its column update changed one no writer listed. */
    public markChangedSorts(changes: GridChanges): void {
        if (this.listedEvent !== null || this.unreportedSorts(true) === null) {
            return; // a listed event reports the unlisted ones with it
        }
        changes.sortChanged();
    }

    /** Raises the update's one `sortChanged`, right before its rows are sorted: the sorts a stage set too. */
    public reportChangedSorts(): void {
        const listed = this.listedEvent;
        if (listed === null) {
            if (this.recordedSorts === null) {
                return; // nothing recorded, nothing changed
            }
            const changed = this.unreportedSorts(false);
            if (changed !== null) {
                this.raiseSortChanged(this.beans.syncSvc.updateSource ?? 'api', changed);
            }
            return;
        }
        this.listedEvent = null;
        const columns = listed.columns;
        this.raiseSortChanged(listed.source, columns ? Array.from(columns) : undefined);
    }

    private getReportedSorts(): Set<AgColumn> | 'all' | null {
        return this.reportedGen === this.beans.syncSvc.updateGen ? this.reportedSorts : null;
    }

    /** Whether the sort a column reports differs from the one recorded in the current column update. */
    public isSortChanged(column: AgColumn): boolean {
        const before = this.recordedSorts?.get(column);
        return before !== undefined && !before.startsWith(this.readSortKey(column) + '#');
    }

    /** The recorded columns whose sort changed since the column update began, and no `sortChanged` listed. */
    private unreportedSorts(atEnd: boolean): AgColumn[] | null {
        const recorded = this.recordedSorts;
        const reported = this.getReportedSorts();
        if (recorded === null || reported === 'all') {
            return null;
        }
        // at the update's end the columns are in place, so the priorities first resolved are saved, as reads save them
        const indexes = atEnd ? this.getReportedIndexes() : this.readReportedIndexes();
        let changed: AgColumn[] | null = null;
        for (const [col, sort] of recorded) {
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
        return this.order?.reportedIndexes ?? this.resolveSortedCols(false)[1];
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
        const gen = this.beans.syncSvc.updateGen;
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
        const target = this.getSortTarget(column);
        const { sortDef, index } = this.getNextCycleSort(column, target);
        if (target === column) {
            this.setTargetSort(column, sortDef, multiSort, source, index);
            return;
        }
        const syncSvc = this.beans.syncSvc;
        syncSvc.beginUpdate(source);
        try {
            this.setTargetSort(target, sortDef, multiSort, source);
            // a cycle index is a position in the clicked column's `sortingOrder`, so the clicked column keeps it
            column.sortCycleIndex = index;
            // the clicked header shows the sort it changed, so `sortChanged` lists it
            this.reportSortChanges(source, [column]);
        } finally {
            syncSvc.endUpdate();
        }
    }

    public progressSortFromEvent(column: AgColumn, event: MouseEvent | KeyboardEvent): void {
        const sortUsingCtrl = this.gos.get('multiSortKey') === 'ctrl';
        const multiSort = sortUsingCtrl ? event.ctrlKey || event.metaKey : event.shiftKey;
        this.progressSort(column, multiSort, 'uiColumnSorted');
    }

    public setSortForColumn(column: AgColumn, sortDef: SortDef, multiSort: boolean, source: ColumnEventType): void {
        this.setTargetSort(this.getSortTarget(column), sortDef, multiSort, source);
    }

    /** The column whose sort a sort given to `column` changes: another when `column` shows the sort that one holds. */
    private getSortTarget(column: AgColumn): AgColumn {
        const showRowGroupCols = this.beans.showRowGroupCols;
        const sources = this.coupled && column.showRowGroup ? showRowGroupCols?.getSortSources(column) : null;
        if (!sources?.length || !sources[0].isSortable() || hasOwnData(column)) {
            return column;
        }
        const groupCol = this.getSortGroupCol(sources[0])!;
        if (groupCol === column || !groupCol.sortDef.direction || hasOwnData(groupCol)) {
            return column;
        }
        const shown = showRowGroupCols!.getSortSources(groupCol)!.length;
        if (shown === sources.length) {
            return groupCol;
        }
        // the group column sorts other row grouped columns too, which keep their sorts
        return shown > sources.length ? sources[0] : column;
    }

    /** The group column holding the sort of the row grouped `column`: the first sorted one showing it, else the first. */
    public getSortGroupCol(column: AgColumn): AgColumn | undefined {
        const groupCols = this.beans.showRowGroupCols?.getGroupColsForSource(column);
        return groupCols?.find((col) => col.sortDef.direction) ?? groupCols?.[0];
    }

    private setTargetSort(
        column: AgColumn,
        sortDef: SortDef,
        multiSort: boolean,
        source: ColumnEventType,
        cycleIndex?: number
    ): void {
        const { gos, syncSvc, showRowGroupCols } = this.beans;

        const columnsToUpdate: AgColumn[] = [column];
        this.addCoupledSortSources(column, columnsToUpdate);
        // a row grouped column's click sets the sort of the group column showing it
        const groupCol = this.coupled && !column.showRowGroup ? this.getSortGroupCol(column) : null;

        syncSvc.beginUpdate(source);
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
            if (column.showRowGroup && !hasOwnData(column)) {
                // the sorts of the row grouped columns it sorts are superseded, so clearing it leaves them unsorted
                for (let i = 1, len = columnsToUpdate.length; i < len; ++i) {
                    this.setColSort(columnsToUpdate[i], getSortDefFromInput(), source);
                }
            }

            const doingMultiSort = (multiSort || gos.get('alwaysMultiSort')) && !gos.get('suppressMultiSort');
            const updatedColumns = doingMultiSort
                ? this.clearSharedGroupSorts(column, source)
                : this.clearSortBarTheseColumns(columnsToUpdate, source);

            if (groupCol) {
                // not a sort given to the group column: its sources keep theirs
                this.setColSort(groupCol, this.getCoupledGroupSortDef(groupCol), source, undefined, true);
            }

            this.rankSorts(groupCol ? [column, groupCol] : [column], source);
            for (let i = 0, len = columnsToUpdate.length; i < len; ++i) {
                updatedColumns.push(columnsToUpdate[i]);
            }
            this.reportSortChanges(source, updatedColumns);
        } finally {
            syncSvc.endUpdate();
        }
    }

    /** Clears the sorts of the other group columns showing only columns the group column `column` sorts.
     *  Unsorted ones are cleared too, so a sort their row grouped columns had before this one stays superseded. */
    private clearSharedGroupSorts(column: AgColumn, source: ColumnEventType): AgColumn[] {
        const cleared: AgColumn[] = [];
        const showRowGroupCols = this.beans.showRowGroupCols;
        const sources = this.coupled && column.showRowGroup ? showRowGroupCols?.getSortSources(column) : null;
        for (let i = 0, len = sources?.length ?? 0; i < len; ++i) {
            const groupCols = sources![i].isSortable() ? showRowGroupCols!.getGroupColsForSource(sources![i])! : [];
            for (let j = 0, groupLen = groupCols.length; j < groupLen; ++j) {
                const col = groupCols[j];
                if (
                    col !== column &&
                    !hasOwnData(col) &&
                    showRowGroupCols!.getSortSources(col)!.length <= sources!.length
                ) {
                    if (col.sortDef.direction) {
                        cleared.push(col);
                    }
                    this.setColSort(col, getSortDefFromInput(), source);
                }
            }
        }
        return cleared;
    }

    /** Gives `column` the sort it has as its own, from this column update. */
    private keepSort(column: AgColumn, source: ColumnEventType): void {
        this.recordSort(column, source);
        const sortIndex = this.getReportedSortIndex(column);
        const sortDef = this.getColSortDef(column) ?? getSortDefFromInput();
        column.setSortDef(sortDef);
        column.sortGen = this.beans.syncSvc.updateGen;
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
        const groupCol = this.getSortGroupCol(column);
        if (!groupCol) {
            return column;
        }
        const newer = column.sortGen - groupCol.sortGen;
        return newer > 0 || (newer === 0 && column.sortDef.direction) ? column : groupCol;
    }

    /** The sort a column reports: its sort owner's, so a group column reports its own; its header, its sources'. */
    public getColSortDef(column: AgColumn): SortDef | null {
        const owner = this.getSortOwner(column);
        const sortDef = owner.sortDef;
        return sortDef.direction && !this.isClearedGroupSort(owner) ? sortDef : null;
    }

    /** Whether `column` is a coupled group column whose row grouped columns are all unsorted, one by clearing its sort. */
    private isClearedGroupSort(column: AgColumn): boolean {
        if (!this.coupled || !column.showRowGroup || hasOwnData(column)) {
            return false;
        }
        const sources = this.beans.showRowGroupCols?.getSourceColumnsForGroupColumn(column);
        let cleared = false;
        for (let i = 0, len = sources?.length ?? 0; i < len; ++i) {
            const col = sources![i];
            if (!col.isSortable()) {
                continue;
            }
            const owner = this.getSortOwner(col);
            if (owner === column || col.sortDef.direction) {
                return false;
            }
            cleared ||= owner === col;
        }
        return cleared;
    }

    /** The priority a column reports: a sorted one's from the sorted order, else its own. */
    public getReportedSortIndex(column: AgColumn): number | null | undefined {
        return this.reportedIndexOf(column, this.getReportedIndexes());
    }

    private getReportedIndexes(): Map<AgColumn, number> {
        return (this.order ?? this.loadOrder()).reportedIndexes;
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
        // read before the renumbering below, which drops the cached order; pivot mode's left-out sorts keep their rank
        const sorted = (this.order ?? this.loadOrder()).allCols;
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
        const syncSvc = this.beans.syncSvc;
        syncSvc.beginUpdate();
        try {
            this.reportSortChanges(source, columns);
        } finally {
            syncSvc.endUpdate();
        }
    }

    /** Adds `columns` to the update's one `sortChanged`; none given: every sort. */
    public reportSortChanges(source: string, columns?: AgColumn[]): void {
        this.beans.syncSvc.changes.sortChanged();
        const listed = this.listedEvent;
        if (listed === null) {
            this.listedEvent = { source, columns: columns ? new Set(columns) : null };
            return;
        }
        const listedColumns = listed.columns;
        if (listedColumns === null) {
            return;
        }
        if (!columns) {
            listed.columns = null;
            return;
        }
        for (let i = 0, len = columns.length; i < len; ++i) {
            listedColumns.add(columns[i]);
        }
    }

    private raiseSortChanged(source: string, columns: AgColumn[] | undefined): void {
        // an update keeps what it reported, so its later reports leave those sorts out; a later update ignores them
        const syncSvc = this.beans.syncSvc;
        if (syncSvc.updateDepth !== 0) {
            let reported = this.getReportedSorts();
            this.reportedGen = syncSvc.updateGen;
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
        if (currentSort === undefined) {
            // Without an explicit current sort this must agree with `progressSort`, so honour the cycle position.
            return this.getNextCycleSort(column, this.getSortTarget(column)).sortDef;
        }
        return this.getNextSortDefAndIndex(column, getSortDefFromInput(currentSort)).sortDef;
    }

    /** The sort a click on `column` gives `target`, the column it changes: the next in `column`'s `sortingOrder`. */
    private getNextCycleSort(column: AgColumn, target: AgColumn): { sortDef: SortDef; index: number } {
        // a redirected click advances the sort the header shows, that of its first row grouped column
        const shown = target === column ? column : this.beans.showRowGroupCols!.getSortSources(column)![0];
        return this.getNextSortDefAndIndex(column, this.getStoredSortDef(shown), column.sortCycleIndex);
    }

    /** The sort owner's stored sort, so a hidden group sort still sets the next click; `null` when unsorted. */
    private getStoredSortDef(column: AgColumn): SortDef | null {
        const sortDef = this.getSortOwner(column).sortDef;
        return sortDef.direction ? sortDef : null;
    }

    /** Next `sortingOrder` entry and its index. The scan starts at `cachedIndex` when that is a valid
     *  position, so a repeated entry resolves to the one the last click landed on rather than always to
     *  its first occurrence; with no match from there, it scans from the start. */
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
        const start = cachedIndex < len ? cachedIndex : 0;
        let current = -1;
        for (let i = 0; i < len; ++i) {
            const at = (start + i) % len;
            if (areSortDefsEqual(sortingOrder[at], currentSortDef)) {
                current = at;
                break;
            }
        }
        // No match, or the last entry -> restart at the first entry.
        const index = current === -1 || current + 1 >= len ? 0 : current + 1;
        return { sortDef: getSortDefFromInput(sortingOrder[index]), index };
    }

    /** Sorted cols by priority; loading them saves the priority of cols without a `sortIndex`. */
    public getSortedCols(): AgColumn[] {
        return (this.order ?? this.loadOrder()).cols;
    }

    private getDisplayOrder(): SortedOrder {
        const order = this.order ?? this.loadOrder();
        if (order.displayIndexes === null) {
            this.loadDisplayIndexes(order);
        }
        return order;
    }

    /** Sorted cols in display order. Pivot drops primary leaves (irrelevant to the result); coupled mode
     *  interleaves each display group col with its source row-group cols (shared display index). */
    private loadOrder(): SortedOrder {
        const [allCols, reportedIndexes] = this.resolveSortedCols(true);
        const cols = this.beans.colModel.pivotMode ? allCols.filter((col) => this.isPivotSorted(col)) : allCols;
        const order: SortedOrder = { cols, allCols, reportedIndexes, displayIndexes: null, displaySortCount: 0 };
        this.order = order;
        return order;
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
        const priority = (col: AgColumn) => this.getSortOwner(col).sortIndex ?? 0x7fffffff;
        sorted.sort((a, b) => priority(a) - priority(b));
        const isPivotSorted = (col: AgColumn) => !pivotMode || this.isPivotSorted(col);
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
        return [result, reported];
    }

    /** Pivot mode sorts by the value and group columns only. */
    private isPivotSorted(col: AgColumn): boolean {
        return !!col.aggFunc || !col.primary || !!(this.coupled ? col.showRowGroupCol : col.showRowGroup);
    }

    /** Col -> display index. Coupled mode: source row-group cols share their display col's index (which
     *  counts display cols only). */
    private loadDisplayIndexes(order: SortedOrder): void {
        const sortedCols = order.cols;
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
        order.displaySortCount = idx + 1;
        order.displayIndexes = map;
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
                        checksValues: false,
                        stringComparator: undefined,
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
        const ownData = hasOwnData(column);
        const firstSort = ownData ? colSortDef : linkedColumns[0].getSortDef();
        let allMatch = true;
        for (let i = 0, len = linkedColumns.length; allMatch && i < len; ++i) {
            allMatch = areSortDefsEqual(linkedColumns[i].getSortDef(), firstSort);
        }
        return allMatch ? firstSort : { type: _normalizeSortType(colSortDef?.type), direction: 'mixed' };
    }

    public getDisplaySortIndex(column: AgColumn): number | undefined {
        return this.getDisplayOrder().displayIndexes!.get(column);
    }

    /** `true` when the indicator should show ordinal numbers (2+ distinct display indices). */
    public isMultiSort(): boolean {
        return this.getDisplaySortCount() > 1;
    }

    public getDisplaySortCount(): number {
        return this.getDisplayOrder().displaySortCount;
    }

    /** Sets the sort classes of `comp`, the header of `column`, from the sort its sort indicator displays. */
    public refreshHeaderStyles(comp: Component, column: AgColumn): void {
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
    }

    public initCol(column: AgColumn): void {
        const colDef = column.colDef;
        const sortDef = getSortDefFromColDef(colDef);
        if (sortDef) {
            column.setSortDef(sortDef);
            column.sortGen = this.beans.syncSvc.updateGen;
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
            column.sortGen = this.beans.syncSvc.updateGen;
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

/** Whether a group column has values of its own, so it sorts apart from the row grouped columns it shows. */
const hasOwnData = (groupCol: AgColumn): boolean => groupCol.field != null || !!groupCol.valueGetter;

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
export function _getSortModel(sortSvc: SortService): SortModelItem[] {
    const opts = sortSvc.getSortOptions();
    const len = opts.length;
    const model: SortModelItem[] = new Array(len);
    for (let i = 0; i < len; ++i) {
        const o = opts[i];
        model[i] = { sort: o.sort, type: o.type, colId: (o.column as AgColumn).colId };
    }
    return model;
}
