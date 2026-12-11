import type { AdvancedFilterOnlyOptionKey } from '../../../interfaces/advancedFilterModel';
import type { FilterDisplayParams, FilterInputCallbackParams, IFilterParams } from '../../../interfaces/iFilter';
import type { IScalarFilterParams, ScalarFilterUserParams } from '../iScalarFilter';
import type {
    CustomFilterOptionKey,
    ICombinedSimpleModel,
    IFilterOptionDef,
    ISimpleFilterModel,
    ScalarFilterOptionKey,
} from '../iSimpleFilter';
import type { ITextInputFloatingFilterParams, TextInputFloatingFilterUserParams } from '../text/iTextFilter';

export interface BigIntFilterModel extends ISimpleFilterModel {
    /** One of the BigInt Filter's options, or a Custom Filter Option's `displayKey`. */
    type?: ScalarFilterOptionKey | CustomFilterOptionKey | null;
    /** Filter type is always `'bigint'` */
    filterType?: 'bigint';
    /**
     * The bigint value(s) associated with the filter.
     * Custom filters can have no values (hence both are optional).
     * Range filter has two values (from and to), where `filter` acts as a `from` value.
     */
    filter?: string | null;
    /**
     * Range filter `to` value.
     */
    filterTo?: string | null;
}

/**
 * Parameters provided by the grid to the `init` and `refresh` methods of a `BigIntFilter`.
 * For the properties you configure in `colDef.filterParams`, use `BigIntFilterUserParams`.
 */
export type BigIntFilterDisplayParams<TData = any, TContext = any> = IBigIntFilterParams<TData, TContext> &
    FilterDisplayParams<TData, TContext, BigIntFilterModel | ICombinedSimpleModel<BigIntFilterModel>>;

/**
 * Parameters provided by the grid to the `init` method of a `BigIntFilter`.
 * For the properties you configure in `colDef.filterParams`, use `BigIntFilterUserParams`.
 * @deprecated v37 Use `BigIntFilterDisplayParams` instead.
 */
export type BigIntFilterParams<TData = any, TContext = any> = IBigIntFilterParams<TData, TContext> &
    IFilterParams<TData, TContext>;

/**
 * Parameters used in `colDef.filterParams` to configure a BigInt Filter (`agBigIntColumnFilter`).
 *
 * To type the options you set in `colDef.filterParams`, use `BigIntFilterUserParams`.
 */
export interface IBigIntFilterParams<TData = any, TContext = any> extends IScalarFilterParams {
    /** Array of filter options to present to the user, and the options the Advanced Filter offers for the column. */
    filterOptions?: (IFilterOptionDef | ScalarFilterOptionKey | AdvancedFilterOnlyOptionKey)[];
    /** The default filter option to be selected. Must be one of the offered options. */
    defaultOption?: ScalarFilterOptionKey | CustomFilterOptionKey;
    /**
     * When specified, the input field will be of type `text`, and this will be used as a regex of all the characters that are allowed to be typed.
     * It is compared against each character an edit brings in, and a keystroke, paste or drop bringing in a
     * character it does not admit is refused whole. Text committed by an IME or another composing keyboard
     * is not held to it, since a composition cannot be cancelled.
     */
    allowedCharPattern?: string;
    /**
     * Typically used alongside `allowedCharPattern`, this provides a custom parser to convert the value entered in the filter inputs into a bigint that can be used for comparisons.
     * Must also accept a plain decimal: without a `bigintFormatter` every input renders the stored value as
     * one, and reads it back through this parser once edited.
     */
    bigintParser?: (text: string | null, params: FilterInputCallbackParams<TData, TContext>) => bigint | null;
    /**
     * Typically used alongside `allowedCharPattern`, this provides a custom formatter to convert the bigint value in the filter model
     * into a string to be used in the filter input. This is the inverse of the `bigintParser`.
     */
    bigintFormatter?: (value: bigint | null, params: FilterInputCallbackParams<TData, TContext>) => string | null;
}

/**
 * Options for the provided bigint filter that you set in `colDef.filterParams`.
 * The component receives these, merged with the grid-supplied fields, as `BigIntFilterDisplayParams`.
 */
export interface BigIntFilterUserParams<TData = any, TContext = any> extends ScalarFilterUserParams {
    /** Array of filter options to present to the user, and the options the Advanced Filter offers for the column. */
    filterOptions?: (IFilterOptionDef | ScalarFilterOptionKey | AdvancedFilterOnlyOptionKey)[];
    /** The default filter option to be selected. Must be one of the offered options. */
    defaultOption?: ScalarFilterOptionKey | CustomFilterOptionKey;
    /**
     * When specified, the input field will be of type `text`, and this will be used as a regex of all the characters that are allowed to be typed.
     * It is compared against each character an edit brings in, and a keystroke, paste or drop bringing in a
     * character it does not admit is refused whole. Text committed by an IME or another composing keyboard
     * is not held to it, since a composition cannot be cancelled.
     */
    allowedCharPattern?: string;
    /**
     * Typically used alongside `allowedCharPattern`, this provides a custom parser to convert the value entered in the filter inputs into a bigint that can be used for comparisons.
     * Must also accept a plain decimal: without a `bigintFormatter` every input renders the stored value as
     * one, and reads it back through this parser once edited.
     */
    bigintParser?: (text: string | null, params: FilterInputCallbackParams<TData, TContext>) => bigint | null;
    /**
     * Typically used alongside `allowedCharPattern`, this provides a custom formatter to convert the bigint value in the filter model
     * into a string to be used in the filter input. This is the inverse of the `bigintParser`.
     */
    bigintFormatter?: (value: bigint | null, params: FilterInputCallbackParams<TData, TContext>) => string | null;
}

/** To type the options you set in `colDef.floatingFilterComponentParams`, use `BigIntFloatingFilterUserParams`. */
export interface IBigIntFloatingFilterParams extends ITextInputFloatingFilterParams {}

/**
 * Options for the provided bigint floating filter that you set in `colDef.floatingFilterComponentParams`.
 * The floating filter receives these, merged with the grid-supplied fields, as `IBigIntFloatingFilterParams`.
 */
export interface BigIntFloatingFilterUserParams extends TextInputFloatingFilterUserParams {}
