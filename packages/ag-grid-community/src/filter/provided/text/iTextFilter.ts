import type { BaseColDefParams } from '../../../entities/colDef';
import type { AdvancedFilterOnlyOptionKey } from '../../../interfaces/advancedFilterModel';
import type { IAutoCompleteComponentParams } from '../../../interfaces/iAutoComplete';
import type {
    FilterCallbackSource,
    FilterDisplayParams,
    FilterInputCallbackParams,
    IFilterParams,
} from '../../../interfaces/iFilter';
import type { IFloatingFilterParams } from '../../floating/floatingFilter';
import type {
    CustomFilterOptionKey,
    ICombinedSimpleModel,
    IFilterOptionDef,
    ISimpleFilterModel,
    ISimpleFilterParams,
    SimpleFilterUserParams,
    TextFilterOptionKey,
} from '../iSimpleFilter';
import type { NumberFilter } from '../number/numberFilter';
import type { TextFilter } from './textFilter';

export interface TextFilterModel extends ISimpleFilterModel {
    /** One of the Text Filter's options, or a Custom Filter Option's `displayKey`. */
    type?: TextFilterOptionKey | CustomFilterOptionKey | null;
    /** Filter type is always `'text'` */
    filterType?: 'text';
    /**
     * The text value associated with the filter.
     * It's optional as custom filters may not have a text value.
     */
    filter?: string | null;
    /**
     * The 2nd text value associated with the filter, if supported.
     */
    filterTo?: string | null;
}

export interface TextMatcherParams extends BaseColDefParams {
    /**
     * The applicable filter option being tested.
     * One of: `equals`, `notEqual`, `contains`, `notContains`, `startsWith`, `endsWith`.
     */
    filterOption: string | null | undefined;
    /**
     * The value about to be filtered.
     * If this column has a value getter, this value will be coming from the value getter,
     * otherwise it is the raw value injected into the grid.
     * If a `textFormatter` is provided, this value will have been formatted.
     * If no `textFormatter` is provided and `caseSensitive` is not provided or is `false`,
     * the value will have been converted to lower case.
     */
    value: any;
    /**
     * The value to filter by.
     * If a `textFormatter` is provided, this value will have been formatted.
     * If no `textFormatter` is provided and `caseSensitive` is not provided or is `false`,
     * the value will have been converted to lower case.
     */
    filterText: string | null;
    /** The column's `textFormatter`, with its own params already supplied. */
    textFormatter?: TextFormatter;
    /** Which filter is doing the matching. */
    source: FilterCallbackSource;
}

export type TextMatcher = (params: TextMatcherParams) => boolean;

export type TextFormatter = (from?: string | null, params?: FilterInputCallbackParams) => string | null;

/**
 * Parameters provided by the grid to the `init` and `refresh` methods of a `TextFilter`.
 * For the properties you configure in `colDef.filterParams`, use `TextFilterUserParams`.
 */
export type TextFilterDisplayParams<TData = any> = ITextFilterParams &
    FilterDisplayParams<TData, any, TextFilterModel | ICombinedSimpleModel<TextFilterModel>>;

/**
 * Parameters provided by the grid to the `init` method of a `TextFilter`.
 * For the properties you configure in `colDef.filterParams`, use `TextFilterUserParams`.
 * @deprecated v37 Use `TextFilterDisplayParams` instead.
 */
export type TextFilterParams<TData = any> = ITextFilterParams & IFilterParams<TData>;
/**
 * Parameters used in `colDef.filterParams` to configure a  Text Filter (`agTextColumnFilter`).
 *
 * To type the options you set in `colDef.filterParams`, use `TextFilterUserParams`.
 */

export interface ITextFilterParams extends ISimpleFilterParams {
    /** Array of filter options to present to the user, and the options the Advanced Filter offers for the column. */
    filterOptions?: (IFilterOptionDef | TextFilterOptionKey | AdvancedFilterOnlyOptionKey)[];
    /** The default filter option to be selected. Must be one of the offered options. */
    defaultOption?: TextFilterOptionKey | CustomFilterOptionKey;
    /**
     * Used to override how to filter based on the user input.
     * Returns `true` if the value passes the filter, otherwise `false`.
     */
    textMatcher?: TextMatcher;
    /**
     * By default, text filtering is case-insensitive. Set this to `true` to make text filtering case-sensitive.
     * @default false
     */
    caseSensitive?: boolean;
    /**
     * Formats the text before applying the filter compare logic.
     * Useful if you want to substitute accented characters, for example.
     */
    textFormatter?: (from: string, params: FilterInputCallbackParams) => string | null;
    /**
     * If `true`, the input that the user enters will be trimmed when the filter is applied, so any leading or trailing whitespace will be removed.
     * If only whitespace is entered, it will be left as-is.
     * If you enable `trimInput`, it is best to also increase the `debounceMs` to give users more time to enter text.
     * @default false
     */
    trimInput?: boolean;
}

/**
 * Options for the provided text filter that you set in `colDef.filterParams`.
 * The component receives these, merged with the grid-supplied fields, as `TextFilterDisplayParams`.
 */
export interface TextFilterUserParams extends SimpleFilterUserParams {
    /** Array of filter options to present to the user, and the options the Advanced Filter offers for the column. */
    filterOptions?: (IFilterOptionDef | TextFilterOptionKey | AdvancedFilterOnlyOptionKey)[];
    /** The default filter option to be selected. Must be one of the offered options. */
    defaultOption?: TextFilterOptionKey | CustomFilterOptionKey;
    /**
     * Used to override how to filter based on the user input.
     * Returns `true` if the value passes the filter, otherwise `false`.
     */
    textMatcher?: TextMatcher;
    /**
     * By default, text filtering is case-insensitive. Set this to `true` to make text filtering case-sensitive.
     * @default false
     */
    caseSensitive?: boolean;
    /**
     * Formats the text before applying the filter compare logic.
     * Useful if you want to substitute accented characters, for example.
     */
    textFormatter?: (from: string, params: FilterInputCallbackParams) => string | null;
    /**
     * If `true`, the input that the user enters will be trimmed when the filter is applied, so any leading or trailing whitespace will be removed.
     * If only whitespace is entered, it will be left as-is.
     * If you enable `trimInput`, it is best to also increase the `debounceMs` to give users more time to enter text.
     * @default false
     */
    trimInput?: boolean;
}

/** To type the options you set in `colDef.floatingFilterComponentParams`, use `TextInputFloatingFilterUserParams`. */
export interface ITextInputFloatingFilterParams
    extends IFloatingFilterParams<TextFilter | NumberFilter>, IAutoCompleteComponentParams {}

/** To type the options you set in `colDef.floatingFilterComponentParams`, use `TextFloatingFilterUserParams`. */
export interface ITextFloatingFilterParams extends ITextInputFloatingFilterParams {}

/**
 * Options shared by the provided text, number and bigint floating filters, set in `colDef.floatingFilterComponentParams`.
 */
export interface TextInputFloatingFilterUserParams extends IAutoCompleteComponentParams {
    /**
     * Placeholder text for the filter textbox. When set to `true`, inherits the placeholder text of the parent filter.
     */
    filterPlaceholder?: string | boolean;
}

/**
 * Options for the provided text floating filter that you set in `colDef.floatingFilterComponentParams`.
 * The floating filter receives these, merged with the grid-supplied fields, as `ITextFloatingFilterParams`.
 */
export interface TextFloatingFilterUserParams extends TextInputFloatingFilterUserParams {}
