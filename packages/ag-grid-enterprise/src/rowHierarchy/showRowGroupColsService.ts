import { _pushToMapArray } from 'ag-stack';

import type { AgColumn, IShowRowGroupColsService, NamedBean } from 'ag-grid-community';
import { BeanStub } from 'ag-grid-community';

export class ShowRowGroupColsService extends BeanStub implements NamedBean, IShowRowGroupColsService {
    beanName = 'showRowGroupCols' as const;

    public readonly columns: AgColumn[] = [];
    private readonly sourceCols: AgColumn[] = [];
    private readonly colsSet = new Set<AgColumn>();
    /** The group columns showing each column, by `getSourceColumnsForGroupColumn`: whose sort it has. */
    private groupColsBySource = new Map<AgColumn, AgColumn[]>();
    /** The inverse of `groupColsBySource`, built by the same refresh: the sources in their order. */
    private sourcesByGroupCol = new Map<AgColumn, AgColumn[]>();

    public override destroy(): void {
        super.destroy();
        this.columns.length = 0;
        this.colsSet.clear();
        this.clearStamps();
        this.groupColsBySource.clear();
        this.sourcesByGroupCol.clear();
    }

    public getSortSources(groupCol: AgColumn): AgColumn[] | undefined {
        return this.sourcesByGroupCol.get(groupCol);
    }

    public getGroupColsForSource(column: AgColumn): AgColumn[] | undefined {
        return this.groupColsBySource.get(column);
    }

    /** Reset the links the previous build set: `showRowGroupCol` on sources, `showRowGroupSource` on group cols. */
    private clearStamps(): void {
        const stamped = this.sourceCols;
        for (let i = 0, len = stamped.length; i < len; ++i) {
            stamped[i].showRowGroupCol = null;
        }
        stamped.length = 0;
        const groupCols = this.columns;
        for (let i = 0, len = groupCols.length; i < len; ++i) {
            groupCols[i].showRowGroupSource = null;
        }
    }

    public refresh(): void {
        const { colModel, rowGroupColsSvc } = this.beans;

        const showRowGroupCols = this.columns;
        const showRowGroupColsSet = this.colsSet;
        this.clearStamps(); // empties this.sourceCols before we re-fill it below
        const stamped = this.sourceCols;

        const oldShowRowGroupColsLLen = showRowGroupCols.length;
        let showRowGroupColsCount = 0;
        let showRowGroupColsSetChanged = false;

        const cols = colModel.colsList;
        for (let colIdx = 0, colsLen = cols.length; colIdx < colsLen; ++colIdx) {
            const col = cols[colIdx];
            const colDef = col.colDef;
            const showRowGroup = colDef.showRowGroup;

            if (typeof showRowGroup === 'string') {
                // the one resolution every reader of the group column's source reads
                const sourceCol = colModel.getNonPivotCol(showRowGroup);
                if (sourceCol) {
                    col.showRowGroupSource = sourceCol;
                    sourceCol.showRowGroupCol = col;
                    stamped.push(sourceCol);
                }
            } else if (showRowGroup === true) {
                const groupColumns = rowGroupColsSvc?.columns;
                if (groupColumns) {
                    for (let grpColIdx = 0, grpColsLen = groupColumns.length; grpColIdx < grpColsLen; ++grpColIdx) {
                        const sourceCol = groupColumns[grpColIdx];
                        sourceCol.showRowGroupCol = col;
                        stamped.push(sourceCol);
                    }
                }
            } else {
                continue; // skipping this column
            }

            showRowGroupColsSetChanged ||=
                showRowGroupColsCount >= oldShowRowGroupColsLLen || !showRowGroupColsSet.has(col);
            showRowGroupCols[showRowGroupColsCount++] = col;
        }

        const groupColsBySource = new Map<AgColumn, AgColumn[]>();
        const sourcesByGroupCol = new Map<AgColumn, AgColumn[]>();
        for (let i = 0; i < showRowGroupColsCount; ++i) {
            const groupCol = showRowGroupCols[i];
            const sources = this.getSourceColumnsForGroupColumn(groupCol);
            if (!sources?.length) {
                continue;
            }
            sourcesByGroupCol.set(groupCol, sources.slice());
            for (let j = 0, len = sources.length; j < len; ++j) {
                _pushToMapArray(groupColsBySource, sources[j], groupCol);
            }
        }
        const oldSourcesByGroupCol = this.sourcesByGroupCol;
        const taken = this.recordLinkChanges(sourcesByGroupCol, groupColsBySource);
        this.groupColsBySource = groupColsBySource;
        this.sourcesByGroupCol = sourcesByGroupCol;
        if (taken) {
            this.beans.sortSvc.keepSorts(taken);
        }
        for (const [groupCol, sources] of sourcesByGroupCol) {
            const oldSources = oldSourcesByGroupCol.get(groupCol);
            if (!oldSources) {
                continue;
            }
            const { sortSvc } = this.beans;
            const regainedSort = sources.some((col) => !oldSources.includes(col) && !!sortSvc.getColSortDef(col));
            if (regainedSort || oldSources.some((col) => !sources.includes(col))) {
                sortSvc.refreshCoupledGroupSort(groupCol, regainedSort);
            }
        }

        showRowGroupColsSetChanged ||= showRowGroupColsCount !== oldShowRowGroupColsLLen;
        if (showRowGroupColsSetChanged) {
            showRowGroupCols.length = showRowGroupColsCount; // trim array size
            showRowGroupColsSet.clear();
            for (let j = 0; j < showRowGroupColsCount; ++j) {
                showRowGroupColsSet.add(showRowGroupCols[j]);
            }
            this.beans.groupStage?.onShowRowGroupColsSetChanged();
        }
    }

    /** Records the sorts the new links may change; reads the taken sorts when a column loses its group column's. */
    private recordLinkChanges(
        sourcesByGroupCol: Map<AgColumn, AgColumn[]>,
        groupColsBySource: Map<AgColumn, AgColumn[]>
    ) {
        const sortSvc = this.beans.sortSvc;
        const old = this.sourcesByGroupCol;
        for (const [groupCol, sources] of sourcesByGroupCol) {
            if (areSameCols(old.get(groupCol), sources)) {
                continue;
            }
            sortSvc.recordSort(groupCol);
            for (let i = 0, len = sources.length; i < len; ++i) {
                sortSvc.recordSort(sources[i]);
            }
        }
        let lost = false;
        for (const [groupCol, sources] of old) {
            if (areSameCols(sourcesByGroupCol.get(groupCol), sources)) {
                continue;
            }
            sortSvc.recordSort(groupCol);
            for (let i = 0, len = sources.length; i < len; ++i) {
                const col = sources[i];
                sortSvc.recordSort(col);
                const owner = sortSvc.getSortOwner(col);
                lost ||= owner !== col && !groupColsBySource.get(col)?.includes(owner);
            }
        }
        // read with the links it had, so the column keeps the sort and priority it reported
        return lost ? sortSvc.readTakenSorts() : null;
    }

    public getSourceColumnsForGroupColumn(groupCol: AgColumn): AgColumn[] | null {
        const sourceColumnId = groupCol.showRowGroup;
        if (!sourceColumnId) {
            return null;
        }

        if (sourceColumnId === true) {
            const rowGroupColsSvc = this.beans.rowGroupColsSvc;
            return rowGroupColsSvc ? rowGroupColsSvc.columns : null;
        }

        const column = groupCol.showRowGroupSource;
        return column ? [column] : null;
    }

    public isRowGroupDisplayed(column: AgColumn, colId: string | null): boolean {
        return column.showRowGroup === true || column.showRowGroupSource?.colId === colId;
    }

    public interleaveSortedColumns(sorted: AgColumn[]): AgColumn[] {
        const rowGroupCols = this.beans.rowGroupColsSvc?.columns;
        if (!rowGroupCols) {
            return sorted;
        }
        const sortSvc = this.beans.sortSvc;
        const sourcesByGroup = new Map<AgColumn, AgColumn[]>();
        for (let i = 0, len = sorted.length; i < len; ++i) {
            const src = sorted[i];
            const groupCol = this.getSortGroupCol(src);
            if (groupCol !== src) {
                _pushToMapArray(sourcesByGroup, groupCol, src);
            }
        }
        if (sourcesByGroup.size === 0) {
            return sorted;
        }
        const seen = new Set<AgColumn>();
        const result: AgColumn[] = [];
        for (let i = 0, len = sorted.length; i < len; ++i) {
            const col = sorted[i];
            const groupCol = this.getSortGroupCol(col);
            if (seen.has(groupCol)) {
                continue;
            }
            seen.add(groupCol);
            // the row grouped columns rank just before their group column
            const sources = sourcesByGroup.get(groupCol);
            for (let j = 0, sLen = sources?.length ?? 0; j < sLen; ++j) {
                result.push(sources![j]);
            }
            if (sortSvc.getColSortDef(groupCol)) {
                result.push(groupCol);
            }
        }
        return result;
    }

    public fillCoupledSortIndexMap(sortedCols: AgColumn[], map: Map<AgColumn, number>): number {
        let idx = -1;
        const groupIdx = new Map<AgColumn, number>();
        for (let i = 0, len = sortedCols.length; i < len; ++i) {
            const groupCol = this.getSortGroupCol(sortedCols[i]);
            let colIdx = groupIdx.get(groupCol);
            if (colIdx === undefined) {
                colIdx = ++idx;
                groupIdx.set(groupCol, colIdx);
                // the group column shows the ordinal of the sorts it ranks, sorted itself or not
                map.set(groupCol, colIdx);
            }
            map.set(sortedCols[i], colIdx);
        }
        return idx;
    }

    /** The group column a sorted column ranks with: the one whose sort it has, else the first showing it. */
    private getSortGroupCol(col: AgColumn): AgColumn {
        const owner = this.beans.sortSvc.getSortOwner(col);
        return owner !== col ? owner : (this.groupColsBySource.get(col)?.[0] ?? col);
    }
}

const areSameCols = (a: AgColumn[] | undefined, b: AgColumn[] | undefined): boolean =>
    a === b || (a?.length === b?.length && !!a?.every((col, i) => col === b![i]));
