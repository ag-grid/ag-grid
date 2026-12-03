import type { ColumnModel } from '../columns/columnModel';
import type { AgColumn } from '../entities/agColumn';
import { _normalizeSortType } from '../entities/agColumn';
import type { SortComparatorFn } from '../entities/colDef';
import type { GridOptionsService } from '../gridOptionsService';
import { _isColumnsSortingCoupledToGroup } from '../gridOptionsUtils';
import type { SortMissingValues, SortType } from '../interfaces/iSort';
import type { SortOption } from '../interfaces/iSortOption';
import { _getColumnStringComparator } from './accentedSort';

/** The grid's own data type comparators (`bigint`, `object`), which, unlike a user `comparator`, keep `sortMissingValues`. */
const builtInComparators = new WeakSet<SortComparatorFn>();

/** Marks a comparator the grid sets from a cell data type, so `sortMissingValues` still applies with it. */
export const _markBuiltInSortComparator = (comparator: SortComparatorFn): SortComparatorFn => {
    builtInComparators.add(comparator);
    return comparator;
};

/**
 * Whether the comparator is the user's own, so `sortMissingValues` has no effect with it.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _isUserSortComparator = (comparator: SortComparatorFn | undefined): boolean =>
    !!comparator && !builtInComparators.has(comparator);

const missingValuesFor = (missingValues: number, comparator: SortComparatorFn | undefined): number =>
    _isUserSortComparator(comparator) ? 0 : missingValues;

/** `sortMissingValues` as the result for a missing value against a present one. */
const MISSING_VALUES_RESULTS: Record<SortMissingValues, number> = { first: -1, last: 1, inOrder: 0 };

const getPrimaryColumn = (column: AgColumn, colModel: ColumnModel): AgColumn | undefined => {
    const field = column.field;
    return field ? colModel.getNonPivotCol(field) : undefined;
};

/**
 * The column whose `sortMissingValues` applies when sorting the column: the column itself, or, for a row group
 * display column that does not set its own, the column it shares a `field` with, unless a user comparator orders
 * that column.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _getSortMissingValuesColumn = (column: AgColumn, type: SortType, colModel: ColumnModel): AgColumn => {
    if (!column.showRowGroup || column.colDef.sortMissingValues) {
        return column;
    }
    const primaryColumn = getPrimaryColumn(column, colModel);
    if (!primaryColumn || _isUserSortComparator(_resolveSortComparator(primaryColumn.colDef.comparator, type))) {
        return column;
    }
    return primaryColumn;
};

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

/**
 * Resolves each option's comparators in place so the sorter reads them directly per comparison: a comparator on
 * the col applies to every row; a row-group display col otherwise falls back to its primary column's comparator
 * (the sorter applies that fallback to leaf rows only). The column's effective `accentedSort` is resolved to a
 * string comparator here. Call once after building an option array, before sorting.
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
        // if a 'field' is supplied on the autoGroupColumnDef we need to use the associated column comparator
        if (!colComparator && column.showRowGroup) {
            const primaryColumn = getPrimaryColumn(column, colModel);
            if (primaryColumn) {
                leafComparator = _resolveSortComparator(primaryColumn.colDef.comparator, type);
            }
        }
        const { sortMissingValues } = _getSortMissingValuesColumn(column, type, colModel).colDef;
        sortOption.colComparator = colComparator;
        sortOption.leafComparator = leafComparator;
        sortOption.descending = sortOption.sort === 'desc';
        sortOption.absolute = type === 'absolute';
        const missingValues = missingValuesFor(
            (sortMissingValues && MISSING_VALUES_RESULTS[sortMissingValues]) || 0,
            colComparator
        );
        sortOption.missingValues = missingValues;
        sortOption.leafMissingValues = missingValuesFor(missingValues, leafComparator);
        sortOption.formulaErrors = column.allowFormula || column.isCalculatedCol;
        sortOption.stringComparator = _getColumnStringComparator(column, colModel, gos);
        sortOption.coupledToGroup = coupledToGroup;
    }
};
