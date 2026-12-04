import type { ColDef } from '../entities/colDef';
import type { ShowValuesAs, ShowValuesAsType } from '../entities/colDef-showValuesAs';
import type { CellRangeType } from './IRangeService';
import type { AdvancedFilterModel } from './advancedFilterModel';
import type { CalculatedColumnProperty, CalculatedExpressionError } from './iCalculatedColumns';
import type { RowGroupBulkExpansionState, RowGroupExpansionState } from './iExpansionService';
import type { ColumnFilterState, FilterModel } from './iFilter';
import type { RowPosition } from './iRowPosition';
import type { SortDirection } from './iSort';
import type { SortModelItem } from './iSortModelItem';
import type { ServerSideRowGroupSelectionState, ServerSideRowSelectionState } from './selectionState';

/**
 * Currently selected filters when using the new filter tool panel with `agSelectableColumnFilter`, keyed by column id.
 */
export interface SelectableFilterState {
    [colId: string]: number;
}

export interface FilterState {
    /** Filter model for Column Filters */
    filterModel?: FilterModel;
    /** State of each Column Filter component, keyed by column, for filters that keep state beyond their model */
    columnFilterState?: ColumnFilterState;
    /** Filter model for Advanced Filter */
    advancedFilterModel?: AdvancedFilterModel;
    /** Currently selected filter when using the new filter tool panel with `agSelectableColumnFilter` */
    selectableFilters?: SelectableFilterState;
}

export interface FindState {
    /** Current search value */
    searchValue?: string;
    /** The number of the active match within all the matches in the grid (starting from `1`) */
    activeMatch?: number;
}

export interface QuickFilterState {
    /** Search text, mirroring the `quickFilterText` grid option. Absent when the text is empty. */
    text?: string;
}

export interface CellSelectionCellState {
    id?: string;
    type?: CellRangeType;
    /** The start row of the range */
    startRow?: RowPosition;
    /** The end row of the range */
    endRow?: RowPosition;
    /** The columns in the range */
    colIds: string[];
    /** The start column for the range */
    startColId: string;
}

/** @deprecated v32.2 Use `CellSelectionCellState` instead. */
export interface RangeSelectionCellState extends CellSelectionCellState {}

export interface CellSelectionState {
    cellRanges: CellSelectionCellState[];
}

/** @deprecated v32.2 Use `CellSelectionState` instead. */
export interface RangeSelectionState {
    cellRanges: RangeSelectionCellState[];
}

export interface ScrollState {
    top: number;
    left: number;
}

export interface FiltersToolPanelState {
    expandedGroupIds: string[];
    expandedColIds: string[];
}

export interface ColumnToolPanelState {
    expandedGroupIds: string[];
}

export interface NewFiltersToolPanelFilterState {
    colId: string;
    expanded?: boolean;
}

export interface NewFiltersToolPanelState {
    /** Ordered list of filters and their expansion state */
    filters?: NewFiltersToolPanelFilterState[];
}

export interface SideBarState {
    /** Is side bar visible */
    visible: boolean;
    position: 'left' | 'right';
    /** Open tool panel, or null if closed */
    openToolPanel: string | null;
    /** State for each tool panel */
    toolPanels: {
        [id: string]: any;
    };
}

export interface FocusedCellState extends RowPosition {
    colId: string;
}

export interface PaginationState {
    /** Current page */
    page?: number;
    /** Current page size. Only use when the pageSizeSelector dropdown is visible */
    pageSize?: number;
}

export interface SortState {
    /** Sorted columns and directions, ordered by `sortIndex` */
    sortModel: SortModelItem[];
}

export interface RowGroupState {
    /** Grouped columns in order */
    groupColIds: string[];
}

export interface AggregationColumnState {
    colId: string;
    /** Only named aggregation functions can be used in state */
    aggFunc: string;
}

export interface AggregationState {
    aggregationModel: AggregationColumnState[];
}

export interface ShowValuesAsColumnState {
    colId: string;
    /** The "Show Values As" mode: a mode name, or the object form (`{ type, params?, precision? }`) */
    showValuesAs: ShowValuesAsType | ShowValuesAs;
}

export interface ShowValuesAsState {
    showValuesAsModel: ShowValuesAsColumnState[];
}

export interface PivotSortModelItem {
    colId: string;
    /** Direction the pivot column's labels are ordered in. `null` keeps the generated (natural) order */
    sort: SortDirection;
}

export interface PivotState {
    pivotMode: boolean;
    pivotColIds: string[];
    /** Pivot label sort direction of each pivot column */
    pivotSortModel?: PivotSortModelItem[];
}

export interface ColumnPinningState {
    leftColIds: string[];
    rightColIds: string[];
}

export interface ColumnVisibilityState {
    hiddenColIds: string[];
}

export interface ColumnSizeState {
    colId: string;
    width?: number;
    flex?: number;
}

export interface ColumnSizingState {
    columnSizingModel: ColumnSizeState[];
}

export interface ColumnOrderState {
    /** All colIds in order */
    orderedColIds: string[];
}

export interface ColumnGroupHeaderNameState {
    groupId: string;
    headerName: string;
}

export interface ColumnGroupState {
    openColumnGroupIds: string[];
    /** User-edited group header names, keyed by group id. */
    headerNames?: ColumnGroupHeaderNameState[];
}

/**
 * The `ColDef` properties a user can configure through the grid's own UI and save in `userColumns`. Column UI
 * extends this union as it gains settings; everything else stays with `columnDefs` and the other state sections.
 */
export type UserColumnPropertyKey = CalculatedColumnProperty;

/** One `ColDef` property the user configured, as a name/value pair. The value is typed by the property it
 *  names, so an entry cannot pair a property with a value the definition would reject. */
export type UserColumnProperty = {
    [K in UserColumnPropertyKey]: { property: K; value: ColDef[K] };
}[UserColumnPropertyKey];

/** A column the user configured through the Calculated Column dialog, or a change to a declared column made there. */
export interface CalculatedUserColumnState {
    colId: string;
    /** The kind of user column. Always saved; state from before other kinds existed omits it, and absent means
     *  `'calculated'`. Every other kind must set its own `type`. */
    type?: 'calculated';
    /** The user created this column; it exists only because of this entry. Without it the entry describes
     *  changes to a column declared in `columnDefs`, which the developer owns the existence of. */
    created?: boolean;
    /** `groupId` of the containing column group; absent or `null` places the column at the top level. */
    parentGroupId?: string | null;
    /** The column definition properties the user configured. Absent when `removed` is set. */
    properties?: UserColumnProperty[];
    /** Validation rejection saved by the Calculated Column dialog, separate from the column definition. */
    calculatedExpressionError?: CalculatedExpressionError;
    /** The user removed a column declared in `columnDefs`; it stays removed across restores. */
    removed?: boolean;
}

/** A copy of a column the user made with Duplicate Column. */
export interface DuplicateUserColumnState {
    colId: string;
    type: 'duplicate';
    /** The user created this column; it exists only because of this entry. */
    created: true;
    /** `colId` of the column it copies: restoring builds the copy from that column's definition. */
    sourceColId: string;
    /** `groupId` of the group to restore the copy into when its source is missing; absent or `null` for the top
     *  level. */
    parentGroupId?: string | null;
    /** Absent on a copy, declared so code reading it on any entry compiles. */
    properties?: undefined;
    /** Absent on a copy, declared so code reading it on any entry compiles. */
    calculatedExpressionError?: undefined;
    /** Absent on a copy, declared so code reading it on any entry compiles. */
    removed?: undefined;
}

/** One entry of the `userColumns` state section. Kinds other than `'calculated'` join this union with a required `type`. */
export type UserColumnState = CalculatedUserColumnState | DuplicateUserColumnState;

export interface ColumnHeaderNameColumnState {
    colId: string;
    headerName: string;
}

export interface ColumnHeaderNameState {
    /** User-edited column header names, keyed by column id. */
    columnHeaderNames: ColumnHeaderNameColumnState[];
}

export interface RowPinningState {
    /** Row IDs of rows pinned to the top container */
    top: string[];
    /** Row IDs of rows pinned to the bottom container */
    bottom: string[];
}

export interface GridState {
    /** Grid version number */
    version?: string;
    /** Aggregation Functions (column state) */
    aggregation?: AggregationState;
    /** Opened Column Groups, and column group header names edited by end users */
    columnGroup?: ColumnGroupState;
    /** Column Order (column state) */
    columnOrder?: ColumnOrderState;
    /** Left/right Pinned Columns (column state) */
    columnPinning?: ColumnPinningState;
    /** Column Sizes - width/flex (column state) */
    columnSizing?: ColumnSizingState;
    /** Hidden Columns (column state); group columns keep the visibility the grid gives them */
    columnVisibility?: ColumnVisibilityState;
    /** Column Header Names edited by end users (column state) */
    columnHeaderName?: ColumnHeaderNameState;
    /** Column Filters and Advanced Filter */
    filter?: FilterState;
    /**
     * Find search value and active match. Works for Client-Side Row Model only, and only when the
     * Quick Access Toolbar is configured with `agFindToolbarItem`; otherwise the `findSearchValue`
     * grid option is the only source
     */
    find?: FindState;
    /**
     * Quick Filter search text. Only captured and restored when the Quick Access Toolbar is configured with
     * `agQuickFilterToolbarItem`; otherwise the `quickFilterText` grid option is the only source
     */
    quickFilter?: QuickFilterState;
    /** Currently focused cell. Works for Client-Side Row Model only */
    focusedCell?: FocusedCellState;
    /**
     * Current page and page size. With the Server Side Row Model or Infinite Row Model, restoring a page
     * beyond the rows the grid already knows about needs `serverSideInitialRowCount` or
     * `infiniteInitialRowCount` respectively set high enough to cover it, otherwise the grid restores the
     * last page it knows about instead.
     */
    pagination?: PaginationState;
    /** Currently manually pinned rows */
    rowPinning?: RowPinningState;
    /** Current pivot mode and pivot columns, and pivot column label sort (column state) */
    pivot?: PivotState;
    /** Currently selected cell ranges */
    cellSelection?: CellSelectionState;
    /**
     * Includes currently selected cell ranges
     * @deprecated v32.2 Use `cellSelection` instead.
     */
    rangeSelection?: RangeSelectionState;
    /** Current Row Group Columns (column state) */
    rowGroup?: RowGroupState;
    /** Currently expanded group rows */
    rowGroupExpansion?: RowGroupExpansionState;
    /** Currently expanded Server-Side Row Model group rows when using `ssrmExpandAllAffectsAllRows` */
    ssrmRowGroupExpansion?: RowGroupExpansionState | RowGroupBulkExpansionState;
    /**
     * Currently selected rows.
     * For Server-Side Row Model, will be `ServerSideRowSelectionState | ServerSideRowGroupSelectionState`,
     * for other row models, will be an array of row IDs.
     * Can only be set for Client-Side Row Model and Server-Side Row Model.
     */
    rowSelection?: string[] | ServerSideRowSelectionState | ServerSideRowGroupSelectionState;
    /** Current scroll position. Works for Client-Side Row Model only */
    scroll?: ScrollState;
    /** Current Side Bar positioning and opened tool panel, including the state of each tool panel */
    sideBar?: SideBarState;
    /** Current sort columns and direction, ordered by `sortIndex` (column state) */
    sort?: SortState;
    /** The per-column "Show Values As" mode (column state) */
    showValuesAs?: ShowValuesAsState;
    /**
     * Columns the user created or removed at runtime, such as Calculated Columns and copies made with Duplicate Column,
     * along with the column definition properties they changed. Unlike the other sections, which configure
     * existing columns, this section can create and remove them.
     */
    userColumns?: UserColumnState[];
    /**
     * Set to `true` when `initialState` supplies some but not all of the column state sections.
     * Without it, the omitted sections are reset, overriding column definition values such as `hide`, `pinned`
     * or `aggFunc`; an omitted `columnSizing` or `columnOrder` keeps the column definitions' widths, flex and order.
     * - Not required when passing the whole state object retrieved from the grid.
     * - Ignored by `api.setState`; use the second argument `propertiesToIgnore` to leave sections untouched.
     */
    partialColumnState?: boolean;
}

export type GridStateKey = Exclude<keyof GridState, 'version' | 'partialColumnState' | 'rangeSelection'>;
