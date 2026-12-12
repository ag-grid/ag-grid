import type { ISimpleFilterParams, SimpleFilterUserParams } from './iSimpleFilter';

/**
 * Common parameters in `colDef.filterParams` used by all scalar filters. Extended by the specific filter types.
 *
 * To type the options you set in `colDef.filterParams`, use `ScalarFilterUserParams`.
 */
export interface IScalarFilterParams extends ISimpleFilterParams {
    /** If `true`, the `'inRange'` filter option will include values equal to the start and end of the range. */
    inRangeInclusive?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'equals'` filter option. */
    includeBlanksInEquals?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'notEqual'` filter option. */
    includeBlanksInNotEqual?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'lessThan'` and `'lessThanOrEqual'` filter options. */
    includeBlanksInLessThan?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'greaterThan'` and `'greaterThanOrEqual'` filter options. */
    includeBlanksInGreaterThan?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'inRange'` filter option. */
    includeBlanksInRange?: boolean;
}

/**
 * Options shared by the provided number, bigint and date filters that you set in `colDef.filterParams`.
 * The number, bigint and date filters receive these, merged with the grid-supplied fields, as `NumberFilterDisplayParams`, `BigIntFilterDisplayParams` and `DateFilterDisplayParams`.
 */
export interface ScalarFilterUserParams extends SimpleFilterUserParams {
    /** If `true`, the `'inRange'` filter option will include values equal to the start and end of the range. */
    inRangeInclusive?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'equals'` filter option. */
    includeBlanksInEquals?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'notEqual'` filter option. */
    includeBlanksInNotEqual?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'lessThan'` and `'lessThanOrEqual'` filter options. */
    includeBlanksInLessThan?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'greaterThan'` and `'greaterThanOrEqual'` filter options. */
    includeBlanksInGreaterThan?: boolean;
    /** If `true`, blank (`null`, `undefined`, or an empty or whitespace-only string) values will pass the `'inRange'` filter option. */
    includeBlanksInRange?: boolean;
}

export type Comparator<T> = (left: T, right: T) => number;
