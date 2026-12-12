import type { IAutoCompleteComponentParams } from '../../interfaces/iAutoComplete';
import type { ICellEditorParams, IErrorValidationParams } from '../../interfaces/iCellEditor';

/** To type the options you set in `colDef.cellEditorParams`, use `DateStringCellEditorUserParams`. */
export interface IDateStringCellEditorParams<TData = any, TContext = any>
    extends ICellEditorParams<TData, string, TContext>, IAutoCompleteComponentParams {
    /** Min allowed value. Either `Date` object or string in format `'yyyy-mm-dd'`. */
    min?: string | Date;
    /** Max allowed value. Either `Date` object or string in format `'yyyy-mm-dd'`. */
    max?: string | Date;
    /**
     * Size of the value change when stepping up/down, starting from `min` or the initial value if provided.
     * Step is also the difference between valid values.
     * If the user-provided value isn't a multiple of the step value from the starting value, it will be considered invalid.
     * Defaults to any value allowed.
     */
    step?: number;
    /**
     * Defines whether time should be included when editing dates.
     *
     * - `true`: Date and time will be editable.
     * - `false`: Only date portion will be editable.
     *
     * @default false
     */
    includeTime?: boolean;
}

/**
 * Options for the provided date string cell editor that you set in `colDef.cellEditorParams`.
 * The editor receives these, merged with the grid-supplied fields, as `IDateStringCellEditorParams`.
 */
export interface DateStringCellEditorUserParams<TData = any, TContext = any> extends IAutoCompleteComponentParams {
    /** Min allowed value. Either `Date` object or string in format `'yyyy-mm-dd'`. */
    min?: string | Date;
    /** Max allowed value. Either `Date` object or string in format `'yyyy-mm-dd'`. */
    max?: string | Date;
    /**
     * Size of the value change when stepping up/down, starting from `min` or the initial value if provided.
     * Step is also the difference between valid values.
     * If the user-provided value isn't a multiple of the step value from the starting value, it will be considered invalid.
     * Defaults to any value allowed.
     */
    step?: number;
    /**
     * Defines whether time should be included when editing dates.
     *
     * - `true`: Date and time will be editable.
     * - `false`: Only date portion will be editable.
     *
     * @default true when the column's cellDataType is 'dateTimeString', otherwise false
     */
    includeTime?: boolean;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, string, TContext>) => string[] | null;
}
