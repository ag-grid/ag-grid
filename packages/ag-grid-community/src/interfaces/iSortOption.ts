import type { StringComparator } from 'ag-stack';

import type { SortComparatorFn } from '../entities/colDef';
import type { Column } from './iColumn';
import type { SortDirection, SortType } from './iSort';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface SortOption {
    sort: NonNullable<SortDirection>;
    type: SortType;
    column: Column;
    /** Column's own comparator — applies to every row. Filled by `_resolveSortOptions` (`undefined` until then). */
    colComparator: SortComparatorFn | undefined;
    /** Fallback comparator for leaf rows of a row-group display col (the primary column's comparator). */
    leafComparator: SortComparatorFn | undefined;
    /** `sort === 'desc'`, precomputed to avoid a per-comparison string compare. Filled by `_resolveSortOptions`. */
    descending: boolean;
    /** `type === 'absolute'`, precomputed to avoid a per-comparison string compare. Filled by `_resolveSortOptions`. */
    absolute: boolean;
    /**
     * The column's `sortMissingValues` as the result for a missing value against a present one: `-1` for `'first'`,
     * `1` for `'last'`, otherwise `0`, so missing values sort as the smallest values, or as the comparator orders them.
     * `0` when a user `comparator` on the column orders the rows. Filled by `_resolveSortOptions`.
     */
    missingValues: number;
    /** `missingValues` for leaf rows, `0` when a user `leafComparator` orders them. Filled by `_resolveSortOptions`. */
    leafMissingValues: number;
    /** `true` when the column can hold formula error values, which the default comparator sorts like `NaN`.
     *  Filled by `_resolveSortOptions`. */
    formulaErrors: boolean;
    /** Any of `missingValues`, `leafMissingValues` or `formulaErrors` set, so a comparison checks the values first.
     *  Filled by `_resolveSortOptions`. */
    checksValues: boolean;
    /** Compares strings for the column's effective `accentedSort`, `undefined` when it is off. Filled by `_resolveSortOptions`. */
    stringComparator: StringComparator | undefined;
}
