import type { ColumnState } from '../../columns/columnStateUtils';
import type {
    AggregationColumnState,
    ColumnGroupState,
    ColumnSizeState,
    GridState,
    PivotSortModelItem,
    ShowValuesAsColumnState,
} from '../../interfaces/gridState';
import type { SortModelItem } from '../../interfaces/iSortModelItem';
import { _cloneDeep } from '../../utils/mergeDeep';

/**
 * Converts state retrieved from `api.getColumnState()` to grid state.
 *
 * @param columnState
 * @param enablePivotMode Whether pivot mode should be enabled or not. Default `false`.
 * @returns A partial `GridState` object containing only the properties relevant to columns
 */
export function convertColumnState(
    columnState: ColumnState[],
    enablePivotMode: boolean = false
): Pick<
    GridState,
    | 'sort'
    | 'rowGroup'
    | 'aggregation'
    | 'pivot'
    | 'columnPinning'
    | 'columnVisibility'
    | 'columnSizing'
    | 'columnOrder'
    | 'columnHeaderName'
    | 'showValuesAs'
> {
    const sortColumns: [number | null | undefined, SortModelItem][] = [];
    const groupColIds: [number | null | undefined, string][] = [];
    const aggregationColumns: [number | null | undefined, AggregationColumnState][] = [];
    const showValuesAsColumns: ShowValuesAsColumnState[] = [];
    const pivotColIds: [number | null | undefined, string][] = [];
    const pivotSortModel: PivotSortModelItem[] = [];
    const leftColIds: string[] = [];
    const rightColIds: string[] = [];
    const hiddenColIds: string[] = [];
    const columnSizes: ColumnSizeState[] = [];
    const columnHeaderNames: { colId: string; headerName: string }[] = [];
    const columns: string[] = [];

    for (let i = 0; i < columnState.length; i++) {
        const {
            colId,
            sort,
            sortType,
            sortIndex,
            rowGroup,
            rowGroupIndex,
            aggFunc,
            valueIndex,
            showValuesAs,
            pivot,
            pivotIndex,
            pivotSort,
            pinned,
            hide,
            width,
            flex,
            headerName,
        } = columnState[i];
        columns.push(colId);
        if (headerName != null) {
            columnHeaderNames.push({ colId, headerName });
        }
        if (sort) {
            sortColumns.push([sortIndex, { colId, sort, type: sortType ?? undefined }]);
        }
        if (rowGroup) {
            groupColIds.push([rowGroupIndex, colId]);
        }
        if (typeof aggFunc === 'string') {
            aggregationColumns.push([valueIndex, { colId, aggFunc }]);
        }
        if (showValuesAs != null) {
            showValuesAsColumns.push({ colId, showValuesAs: _cloneDeep(showValuesAs) });
        }
        if (pivot) {
            pivotColIds.push([pivotIndex, colId]);
            if (pivotSort !== undefined) {
                pivotSortModel.push({ colId, sort: pivotSort });
            }
        }
        if (pinned) {
            (pinned === 'right' ? rightColIds : leftColIds).push(colId);
        }
        if (hide) {
            hiddenColIds.push(colId);
        }
        // a zero width is a width, which restoring the state must keep
        if (flex != null || width != null) {
            columnSizes.push({ colId, flex: flex ?? undefined, width: width === null ? undefined : width });
        }
    }

    return {
        sort: sortColumns.length ? { sortModel: orderByIndex(sortColumns) } : undefined,
        rowGroup: groupColIds.length ? { groupColIds: orderByIndex(groupColIds) } : undefined,
        aggregation: aggregationColumns.length ? { aggregationModel: orderByIndex(aggregationColumns) } : undefined,
        showValuesAs: showValuesAsColumns.length ? { showValuesAsModel: showValuesAsColumns } : undefined,
        pivot:
            pivotColIds.length || enablePivotMode
                ? {
                      pivotMode: enablePivotMode,
                      pivotColIds: orderByIndex(pivotColIds),
                      pivotSortModel: pivotSortModel.length ? pivotSortModel : undefined,
                  }
                : undefined,
        columnPinning: leftColIds.length || rightColIds.length ? { leftColIds, rightColIds } : undefined,
        columnVisibility: hiddenColIds.length ? { hiddenColIds } : undefined,
        columnSizing: columnSizes.length ? { columnSizingModel: columnSizes } : undefined,
        columnOrder: columns.length ? { orderedColIds: columns } : undefined,
        columnHeaderName: columnHeaderNames.length ? { columnHeaderNames } : undefined,
    };
}

/** By index, those without one last in column order, as the sort service orders; none overwrites another. */
function orderByIndex<T>(entries: [index: number | null | undefined, value: T][]): T[] {
    entries.sort((a, b) => (a[0] ?? 0x7fffffff) - (b[0] ?? 0x7fffffff));
    return entries.map((entry) => entry[1]);
}

export function _convertColumnGroupState(
    columnGroupState: { groupId: string; open: boolean; headerName?: string | null }[]
): ColumnGroupState | undefined {
    const openColumnGroups: string[] = [];
    const headerNames: { groupId: string; headerName: string }[] = [];
    for (const { groupId, open, headerName } of columnGroupState) {
        if (open) {
            openColumnGroups.push(groupId);
        }
        if (headerName != null) {
            headerNames.push({ groupId, headerName });
        }
    }
    if (!openColumnGroups.length && !headerNames.length) {
        return undefined;
    }
    return {
        openColumnGroupIds: openColumnGroups,
        headerNames: headerNames.length ? headerNames : undefined,
    };
}

/**
 * Converts state retrieved from `api.getColumnGroupState()` to grid state.
 *
 * @returns A partial `GridState` object containing only the properties relevant to column groups
 */
export function convertColumnGroupState(
    columnGroupState: { groupId: string; open: boolean }[]
): Pick<GridState, 'columnGroup'> {
    return { columnGroup: _convertColumnGroupState(columnGroupState) };
}
