import type { ColumnModel } from '../columns/columnModel';
import type { AgColumn } from '../entities/agColumn';
import { _normalizeSortType } from '../entities/agColumn';
import type { SortComparatorFn } from '../entities/colDef';
import type { GridOptionsService } from '../gridOptionsService';
import { _isColumnsSortingCoupledToGroup } from '../gridOptionsUtils';
import type { SortType } from '../interfaces/iSort';
import type { SortOption } from '../interfaces/iSortOption';
import { _getColumnStringComparator } from './accentedSort';

/**
 * Pick the comparator for the sort type: a bare function applies to all types; a dict selects by type.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _resolveSortComparator = (
    comparator: SortComparatorFn | Partial<Record<SortType, SortComparatorFn>> | undefined,
    type: SortType
): SortComparatorFn | undefined => {
    if (comparator == null) {
        return undefined;
    }
    if (typeof comparator === 'object') {
        // normalise so an unset/invalid type still selects the dict's `default` entry
        return comparator[_normalizeSortType(type)];
    }
    return comparator;
};

/** A comparator other than the one the column's cell data type provides for the sort type. */
const isUserComparator = (
    column: AgColumn | null | undefined,
    comparator: SortComparatorFn | undefined,
    type: SortType
): boolean => !!comparator && comparator !== _resolveSortComparator(column?.dataTypeComparator, type);

/**
 * Resolves each option's comparators in place so the sorter reads them directly per comparison: a comparator on
 * the col applies to every row; a row-group display col otherwise falls back to its primary column's comparator
 * (the sorter applies that fallback to leaf rows only). The column's effective `accentedSort` is resolved to a
 * string comparator here. `sortMissingValues` only applies to rows no user comparator applies to.
 * Call once after building an option array, before sorting.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _resolveSortOptions = (options: SortOption[], colModel: ColumnModel, gos: GridOptionsService): void => {
    const coupledToGroup = _isColumnsSortingCoupledToGroup(gos);
    for (let i = 0, len = options.length; i < len; ++i) {
        const sortOption = options[i];
        const column = sortOption.column as AgColumn;
        const type = sortOption.type;

        // comparator on col gets preference over everything else
        const colComparator = _resolveSortComparator(column.colDef.comparator, type);
        let leafComparator: SortComparatorFn | undefined;
        let primaryColumn: AgColumn | null | undefined;
        let sortMissingValues = column.colDef.sortMissingValues;
        // if a 'field' is supplied on the autoGroupColumnDef we need to use the associated column comparator
        // and, unless the auto group column sets its own, the associated column's `sortMissingValues`
        if (column.showRowGroup && (!colComparator || !sortMissingValues)) {
            const field = column.field;
            primaryColumn = field ? colModel.getNonPivotCol(field) : null;
            if (primaryColumn) {
                if (!colComparator) {
                    leafComparator = _resolveSortComparator(primaryColumn.colDef.comparator, type);
                }
                sortMissingValues ??= primaryColumn.colDef.sortMissingValues;
            }
        }
        sortOption.colComparator = colComparator;
        sortOption.leafComparator = leafComparator;
        sortOption.descending = sortOption.sort === 'desc';
        sortOption.absolute = type === 'absolute';
        const userComparator = isUserComparator(column, colComparator, type);
        sortOption.userComparator = userComparator;
        sortOption.userLeafComparator = colComparator
            ? userComparator
            : isUserComparator(primaryColumn, leafComparator, type);
        sortOption.missingValues = sortMissingValues === 'first' ? -1 : sortMissingValues === 'last' ? 1 : 0;
        sortOption.formulaErrors = column.allowFormula || column.isCalculatedCol;
        sortOption.stringComparator = _getColumnStringComparator(column, colModel, gos);
        sortOption.coupledToGroup = coupledToGroup;
    }
};
