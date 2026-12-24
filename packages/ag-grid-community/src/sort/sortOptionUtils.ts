import type { ColumnModel } from '../columns/columnModel';
import type { AgColumn } from '../entities/agColumn';
import { _normalizeSortType } from '../entities/agColumn';
import type { SortComparatorFn } from '../entities/colDef';
import type { GridOptionsService } from '../gridOptionsService';
import type { SortMissingValues, SortType } from '../interfaces/iSort';
import type { SortOption } from '../interfaces/iSortOption';
import { _getColumnStringComparator } from './accentedSort';

/** The grid's own data type comparators (`bigint`, `object`, date strings), which, unlike a user `comparator`, keep `sortMissingValues`. */
const builtInComparators = new WeakSet<SortComparatorFn>();

/** Marks a comparator the grid sets from a cell data type, so `sortMissingValues` still applies with it. */
export const _markBuiltInSortComparator = (comparator: SortComparatorFn): SortComparatorFn => {
    builtInComparators.add(comparator);
    return comparator;
};

/** Whether the comparator is the user's own, so `sortMissingValues` has no effect with it. */
const isUserSortComparator = (comparator: SortComparatorFn | undefined): boolean =>
    !!comparator && !builtInComparators.has(comparator);

/** `sortMissingValues` as the result for a missing value against a present one. */
const MISSING_VALUES_RESULTS: Record<SortMissingValues, number> = { first: -1, last: 1, inOrder: 0 };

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
 * Resolves each option in place, once before sorting, so the sorter reads it per comparison. A row group display
 * column falls back to its primary column's comparator for leaf rows, and to its `sortMissingValues`.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _resolveSortOptions = (options: SortOption[], colModel: ColumnModel, gos: GridOptionsService): void => {
    for (let i = 0, len = options.length; i < len; ++i) {
        const sortOption = options[i];
        const column = sortOption.column as AgColumn;
        const type = sortOption.type;
        const colDef = column.colDef;

        // comparator on col gets preference over everything else
        const colComparator = _resolveSortComparator(colDef.comparator, type);
        let leafComparator: SortComparatorFn | undefined;
        let sortMissingValues = colDef.sortMissingValues;
        const field = column.showRowGroup ? column.field : null;
        const primaryColumn = field ? colModel.getNonPivotCol(field) : null;
        if (primaryColumn) {
            const primaryComparator = _resolveSortComparator(primaryColumn.colDef.comparator, type);
            if (!colComparator) {
                leafComparator = primaryComparator;
            }
            if (!sortMissingValues && !isUserSortComparator(primaryComparator)) {
                sortMissingValues = primaryColumn.colDef.sortMissingValues;
            }
        }
        const missingValues =
            sortMissingValues && !isUserSortComparator(colComparator) ? MISSING_VALUES_RESULTS[sortMissingValues] : 0;
        const leafMissingValues = isUserSortComparator(leafComparator) ? 0 : missingValues;
        const formulaErrors = column.allowFormula || column.calculated;
        sortOption.colComparator = colComparator;
        sortOption.leafComparator = leafComparator;
        sortOption.descending = sortOption.sort === 'desc';
        sortOption.absolute = type === 'absolute';
        sortOption.missingValues = missingValues;
        sortOption.leafMissingValues = leafMissingValues;
        sortOption.formulaErrors = formulaErrors;
        sortOption.checksValues = missingValues !== 0 || leafMissingValues !== 0 || formulaErrors;
        sortOption.stringComparator = _getColumnStringComparator(column, colModel, gos);
    }
};

/**
 * Whether sorting by `next` orders the rows differently from `sortedWith`, the options they were sorted by.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _isSortOrderChanged = (sortedWith: readonly SortOption[], next: readonly SortOption[]): boolean => {
    const len = next.length;
    if (len !== sortedWith.length) {
        return true;
    }
    for (let i = 0; i < len; ++i) {
        const option = next[i];
        const old = sortedWith[i];
        if (
            option.column !== old.column ||
            (!option.colComparator && option.stringComparator !== old.stringComparator) ||
            option.missingValues !== old.missingValues ||
            option.leafMissingValues !== old.leafMissingValues
        ) {
            return true;
        }
    }
    return false;
};
