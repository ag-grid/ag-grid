import type { AdvancedFilterOnlyOptionKey } from '../../../interfaces/advancedFilterModel';
import type { FilterDisplayParams, IFilterParams } from '../../../interfaces/iFilter';
import type { IScalarFilterParams, ScalarFilterUserParams } from '../iScalarFilter';
import type {
    CustomFilterOptionKey,
    DateFilterOptionKey,
    ICombinedSimpleModel,
    IFilterOptionDef,
    ISimpleFilterModel,
    ISimpleFilterModelPresetType,
} from '../iSimpleFilter';

// The date filter model takes strings, although the filter actually works with dates. This is because a Date object
// won't convert easily to JSON. When the model is used for doing the filtering, it's converted to a Date object.

export interface DateFilterModel extends ISimpleFilterModel {
    /** One of the Date Filter's options, or a Custom Filter Option's `displayKey`. */
    type?: DateFilterOptionKey | CustomFilterOptionKey | null;
    /** Filter type is always `'date'` */
    filterType?: 'date';
    /**
     * The date value(s) associated with the filter.
     * The type is `string` and the format is `YYYY-MM-DD hh:mm:ss`, e.g. 2019-05-24 00:00:00.
     * If `useIsoSeparator = true`, the format is instead `YYYY-MM-DDThh:mm:ss`.
     * If `includeTime = false`, or `cellDataType = 'date'` (and `includeTime` is not set), the time part is omitted and the format is `YYYY-MM-DD`, e.g. 2019-05-24.
     * Custom filters can have no values (hence both are optional). Range filter has two values (from and to).
     */
    dateFrom: string | null | undefined;
    /**
     * Range filter `to` date value.
     */
    dateTo: string | null | undefined;
}

/**
 * Date filter model used when a built-in preset range (for example, Today or Last 7 Days) is selected.
 * `dateFrom` and `dateTo` are always `undefined` and the `type` carries the preset key.
 */
export interface PresetDateRangeFilterModel extends DateFilterModel {
    /**
     * Preset range type (for example, `today` or `last7Days`).
     */
    type: ISimpleFilterModelPresetType;
    /**
     * Preset range does not provide an explicit `from` date.
     */
    dateFrom: undefined;
    /**
     * Preset range does not provide an explicit `to` date.
     */
    dateTo: undefined;
}

/**
 * Parameters provided by the grid to the `init` and `refresh` methods of a `DateFilter`.
 * For the properties you configure in `colDef.filterParams`, use `DateFilterUserParams`.
 */
export type DateFilterDisplayParams<TData = any> = IDateFilterParams &
    FilterDisplayParams<TData, any, DateFilterModel | ICombinedSimpleModel<DateFilterModel>>;

/**
 * Parameters provided by the grid to the `init` method of a `DateFilter`.
 * For the properties you configure in `colDef.filterParams`, use `DateFilterUserParams`.
 * @deprecated v37 Use `DateFilterDisplayParams` instead.
 */
export type DateFilterParams<TData = any> = IDateFilterParams & IFilterParams<TData>;
/**
 * Parameters used in `colDef.filterParams` to configure a Date Filter (`agDateColumnFilter`).
 *
 * To type the options you set in `colDef.filterParams`, use `DateFilterUserParams`.
 */

export interface IDateFilterParams extends IScalarFilterParams {
    /** Array of filter options to present to the user, and the options the Advanced Filter offers for the column. */
    filterOptions?: (IFilterOptionDef | DateFilterOptionKey | AdvancedFilterOnlyOptionKey)[];
    /** The default filter option to be selected. Must be one of the offered options. */
    defaultOption?: DateFilterOptionKey | CustomFilterOptionKey;
    /**
     * Required if the data for the column are not native JS `Date` objects.
     * If cell values can contain invalid dates, should also implement `isValidDate`.
     * Also decides the column's comparisons in the Advanced Filter, under the Client-Side Row Model.
     */
    comparator?: IDateComparatorFunc;
    /**
     * Defines whether the grid uses the browser date picker or a plain text box.
     *  - `true`: Force the browser date picker to be used.
     *  - `false`: Force a plain text box to be used.
     *
     * If a date component is not provided, then the grid will use the browser date picker
     * for all supported browsers and a plain text box for other browsers.
     */
    browserDatePicker?: boolean;
    /**
     * This is the minimum year that may be entered in a date field for the value to be considered valid.
     * @default 1000
     * */
    minValidYear?: number;
    /** This is the maximum year that may be entered in a date field for the value to be considered valid. Default is no restriction. */
    maxValidYear?: number;
    /**
     * The minimum valid date that can be entered in the filter.
     * It can be a Date object or a string in the format `YYYY-MM-DD`.
     * If set, this will override `minValidYear` - the minimum valid year setting.
     */
    minValidDate?: Date | string;
    /**
     * The maximum valid date that can be entered in the filter.
     * It can be a Date object or a string in the format `YYYY-MM-DD`.
     * If set, this will override `maxValidYear` - the maximum valid year setting.
     */
    maxValidDate?: Date | string;
    /**
     * Defines the date format for the floating filter text when an `inRange` filter has been applied.
     *
     * @default YYYY-MM-DD
     */
    inRangeFloatingFilterDateFormat?: string;
    /**
     * If providing a `comparator` and cell values can contain invalid dates,
     * this can be implemented to allow invalid date values to be filtered out
     * (as the comparator only allows for greater than, less than and equals).
     * Also gates the column's comparisons in the Advanced Filter, under the Client-Side Row Model.
     */
    isValidDate?: (value: any) => boolean;
    /**
     * Defines whether time should be included when filtering dates.
     *
     * - `true`: Include the time component in date comparisons.
     * - `false`: Only compare dates without considering the time component.
     *
     * @default false
     */
    includeTime?: boolean;
    /**
     * By default, the `dateFrom` and `dateTo` values in the filter model will be in the format `YYYY-MM-DD hh:mm:ss`.
     * Set this to `true` to instead use the format `YYYY-MM-DDThh:mm:ss`.
     */
    useIsoSeparator?: boolean;
}

/**
 * Options for the provided date filter that you set in `colDef.filterParams`.
 * The component receives these, merged with the grid-supplied fields, as `DateFilterDisplayParams`.
 */
export interface DateFilterUserParams extends ScalarFilterUserParams {
    /** Array of filter options to present to the user, and the options the Advanced Filter offers for the column. */
    filterOptions?: (IFilterOptionDef | DateFilterOptionKey | AdvancedFilterOnlyOptionKey)[];
    /** The default filter option to be selected. Must be one of the offered options. */
    defaultOption?: DateFilterOptionKey | CustomFilterOptionKey;
    /**
     * Required if the data for the column are not native JS `Date` objects.
     * If cell values can contain invalid dates, should also implement `isValidDate`.
     * Also decides the column's comparisons in the Advanced Filter, under the Client-Side Row Model.
     */
    comparator?: IDateComparatorFunc;
    /**
     * Defines whether the grid uses the browser date picker or a plain text box.
     *  - `true`: Force the browser date picker to be used.
     *  - `false`: Force a plain text box to be used.
     *
     * If a date component is not provided, then the grid will use the browser date picker
     * for all supported browsers and a plain text box for other browsers.
     */
    browserDatePicker?: boolean;
    /**
     * This is the minimum year that may be entered in a date field for the value to be considered valid.
     * @default 1000
     * */
    minValidYear?: number;
    /** This is the maximum year that may be entered in a date field for the value to be considered valid. Default is no restriction. */
    maxValidYear?: number;
    /**
     * The minimum valid date that can be entered in the filter.
     * It can be a Date object or a string in the format `YYYY-MM-DD`.
     * If set, this will override `minValidYear` - the minimum valid year setting.
     */
    minValidDate?: Date | string;
    /**
     * The maximum valid date that can be entered in the filter.
     * It can be a Date object or a string in the format `YYYY-MM-DD`.
     * If set, this will override `maxValidYear` - the maximum valid year setting.
     */
    maxValidDate?: Date | string;
    /**
     * Defines the date format for the floating filter text when an `inRange` filter has been applied.
     *
     * @default YYYY-MM-DD
     */
    inRangeFloatingFilterDateFormat?: string;
    /**
     * If providing a `comparator` and cell values can contain invalid dates,
     * this can be implemented to allow invalid date values to be filtered out
     * (as the comparator only allows for greater than, less than and equals).
     * Also gates the column's comparisons in the Advanced Filter, under the Client-Side Row Model.
     */
    isValidDate?: (value: any) => boolean;
    /**
     * Defines whether time should be included when filtering dates.
     *
     * - `true`: Include the time component in date comparisons.
     * - `false`: Only compare dates without considering the time component.
     *
     * @default false
     */
    includeTime?: boolean;
    /**
     * By default, the `dateFrom` and `dateTo` values in the filter model will be in the format `YYYY-MM-DD hh:mm:ss`.
     * Set this to `true` to instead use the format `YYYY-MM-DDThh:mm:ss`.
     */
    useIsoSeparator?: boolean;
}

export type IDateComparatorFunc = (filterLocalDateAtMidnight: Date, cellValue: any) => number;
