import type { ColumnStateChanges } from './columns/columnStateUtils';
import type { ColumnEventType } from './events';
import type { GridOptionReactions, NamedBits } from './reactions';
import { namedBitsClass } from './reactions';

interface OwedColumnMoved {
    readonly source: ColumnEventType;
    readonly changes: ColumnStateChanges;
}

/** What changed that the rows have not followed: each rows refresh takes it whole, leaving a new one.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class RowChanges {
    // The columns the rows read: see isColumnsChange.
    public columnsLoaded = false;
    public rowGroups = false;
    public values = false;
    public pivot = false;
    /** The source of the latest pivot change, or of the value column rename re-deriving the pivot result columns. */
    public pivotSource: ColumnEventType = 'api';
    /** A value column feeding the generated pivot result columns was renamed: their definitions are re-derived. */
    public pivotResultNames = false;
    public pivotMode = false;

    /** Any `filterChanged`, a filter refreshed after a data change too. */
    public filter = false;
    /** A filter change other than a refresh after a data change. */
    public filterModel = false;
    /** A primary column or the quick filter changed, not only pivot result column filters. */
    public primaryFilter = false;
    public sort = false;
    /** A string comparator a sort may use changed, the sort model staying: client-side sorted rows re-sort. */
    public sortComparators = false;
    /** A state change's `columnMoved`, raised after the refresh rebuilding the pivot result columns. */
    public columnsMoved: OwedColumnMoved | null = null;
    /** The row model deferred a refresh asked inside the update to its end. */
    public rowsOwed = false;

    /** Whether the rows read different columns: loaded, regrouped, revalued or repivoted. */
    public isColumnsChange(): boolean {
        return (
            this.columnsLoaded || this.rowGroups || this.values || this.pivot || this.pivotMode || this.pivotResultNames
        );
    }

    /** Whether something the rows read changed, or the row model deferred a refresh to the update's end. */
    public isRowsRefreshOwed(): boolean {
        return this.isColumnsChange() || this.filter || this.sort || this.sortComparators || this.rowsOwed;
    }
}

/** What the header cells follow, by name: the grid options firing each, null for those no option fires. */
export const HEADER_CHANGE_REACTIONS = {
    /** The rows regrouped, revalued or repivoted, or pivot mode or `treeData` changed: the header names may differ. */
    displayNames: ['treeData'],
    /** An option the column header cells draw changed; the floating filter cells follow the name it gives. */
    columnCellOptions: ['suppressMovableColumns', 'suppressMenuHide', 'suppressAggFuncInHeader'],
    /** An option the column header cells' description and select-all checkbox follow changed. */
    selectionOptions: ['cellSelection', 'rowSelection'],
    /** An option the group header cells' height, selection and moving follow changed. */
    groupCellOptions: ['suppressMovableColumns', 'cellSelection', 'groupHeaderHeight'],
    /** The floating filter row comes or goes and the column header cells redraw. */
    enableAdvancedFilter: ['enableAdvancedFilter'],
    /** An option the column header cells' sort icons follow changed. */
    sortIcons: ['unSortIcon'],
    /** A sort changed: the header cells' sort indicator, styles and aria sort follow. */
    sort: null,
    /** The grouping show-values modes apply to changed (a pivot change creates every header cell it reaches anew). */
    showValuesAs: null,
    /** A column was renamed, redefined or given another formula reference. */
    colDefs: null,
    /** A column's header name override changed: the group header cells follow, as their names may read it. */
    headerNameOverride: null,
    /** The row grouping changed: a group column's sort indicator follows the sorts of the columns it groups. */
    rowGroups: null,
} satisfies GridOptionReactions;
export type HeaderChangeReactions = typeof HEADER_CHANGE_REACTIONS;

/** The option that takes the header rows and cells into or out of the tab order. */
export const HEADER_FOCUS_REACTIONS = {
    suppressHeaderFocus: ['suppressHeaderFocus'],
} satisfies GridOptionReactions;

/** What changed that the header cells have not followed, as they read it. A changed column marks itself too. */
export type HeaderChanges = Readonly<NamedBits<HeaderChangeReactions>>;

const HeaderChangesClass = /* @__PURE__ */ namedBitsClass<HeaderChangeReactions>(Object.keys(HEADER_CHANGE_REACTIONS));

/** What a take gives when nothing changed for the header cells; never written. */
export const NO_HEADER_CHANGES: HeaderChanges = /* @__PURE__ */ new HeaderChangesClass();
/** What a column update changed, kept for its whole length: each reader follows its part at its own point. */
export class GridChanges {
    /** The part the next rows refresh takes. */
    public rowChanges = new RowChanges();
    /** The part the header cells take, once per update. */
    public headerChanges: NamedBits<HeaderChangeReactions> = new HeaderChangesClass();
    /** A value the grid state's column sections read changed: the state service reads it as the update ends. */
    public columnState = false;
    /** The column groups changed too, or a primary build may hold other user columns: read with the column state. */
    public columnGroupState = false;
    /** Columns were shown or hidden: the filters re-check those they read before the rows refresh. */
    public columnsVisible = false;
    /** A column was redefined: the cells drawn before it re-read its definition after the column layout. */
    public cellsRedefined = false;
    /** A regroup or repivot opened or reset group nodes silently: the state service re-reads their expansion. */
    public rowsRegrouped = false;
    /** Body rows' data changed: their spans, formula cells, find matches and autosized widths follow once. */
    public bodyRowsData = false;
    /** Pinned rows' data changed: their spans, formula cells, find matches and autosized widths follow once. */
    public pinnedRowsData = false;

    public newColumnsLoaded(): void {
        this.rowChanges.columnsLoaded = true;
        this.columnState = true;
        this.columnGroupState = true; // the groups shown may be the pivot result's, which this build leaves alone
    }

    public rowGroupsChanged(): void {
        this.rowChanges.rowGroups = true;
        const headerChanges = this.headerChanges;
        headerChanges.displayNames = true;
        headerChanges.rowGroups = true;
        this.columnState = true;
    }

    public valuesChanged(): void {
        this.rowChanges.values = true;
        this.headerChanges.displayNames = true;
        this.columnState = true;
    }

    public pivotChanged(source: ColumnEventType): void {
        const rowChanges = this.rowChanges;
        rowChanges.pivot = true;
        rowChanges.pivotSource = source;
        this.headerChanges.displayNames = true;
        this.columnState = true;
    }

    public pivotResultNamesChanged(source: ColumnEventType): void {
        const rowChanges = this.rowChanges;
        rowChanges.pivotResultNames = true;
        rowChanges.pivotSource = source;
    }

    public pivotModeChanged(): void {
        this.rowChanges.pivotMode = true;
        const headerChanges = this.headerChanges;
        headerChanges.displayNames = true;
        headerChanges.sort = true; // the sort numbers count the sorts the mode applies
        this.columnState = true;
    }

    /** The header cells follow a change of the grouping that show-values modes apply to. */
    public showValuesAsChanged(): void {
        this.headerChanges.showValuesAs = true;
    }

    public sortChanged(): void {
        this.rowChanges.sort = true;
        this.headerChanges.sort = true;
        this.columnState = true;
    }

    /** Takes what the header cells have not followed; none set, and nothing allocated, when nothing changed. */
    public takeHeaderChanges(): HeaderChanges {
        const headerChanges = this.headerChanges;
        if (headerChanges._bits === 0) {
            return NO_HEADER_CHANGES;
        }
        // a new one: the cells' walk may run user code taking the next changes while it reads these
        this.headerChanges = new HeaderChangesClass();
        return headerChanges;
    }

    /** Gives back the changes a header cells' walk took and threw in: the next walk follows them. */
    public restoreHeaderChanges(taken: HeaderChanges): void {
        this.headerChanges._bits |= taken._bits;
    }
}
