import type { IAutoCompleteComponentParams } from '../../interfaces/iAutoComplete';
import type { ICellEditorParams, IErrorValidationParams } from '../../interfaces/iCellEditor';

/** To type the options you set in `colDef.cellEditorParams`, use `NumberCellEditorUserParams`. */
export interface INumberCellEditorParams<TData = any, TContext = any>
    extends ICellEditorParams<TData, number, TContext>, IAutoCompleteComponentParams {
    /** Min allowed value. */
    min?: number;
    /** Max allowed value. */
    max?: number;
    /** Number of digits allowed after the decimal point. */
    precision?: number;
    /**
     * Size of the value change when stepping up/down, starting from `min` or the initial value if provided.
     * Step is also the difference between valid values.
     * If the user-provided value isn't a multiple of the step value from the starting value, it will be considered invalid.
     * Defaults to any value allowed.
     */
    step?: number;
    /**
     * Display stepper buttons in editor. Note: Does not work when `preventStepping` is `true`.
     * @default false
     */
    showStepperButtons?: boolean;
    /**
     * Set to `true` to prevent key up/down from stepping the field's value.
     * @default false
     */
    preventStepping?: boolean;
}

/**
 * Options for the provided number cell editor that you set in `colDef.cellEditorParams`.
 * The editor receives these, merged with the grid-supplied fields, as `INumberCellEditorParams`.
 */
export interface NumberCellEditorUserParams<TData = any, TContext = any> extends IAutoCompleteComponentParams {
    /** Min allowed value. */
    min?: number;
    /** Max allowed value. */
    max?: number;
    /** Number of digits allowed after the decimal point. */
    precision?: number;
    /**
     * Size of the value change when stepping up/down, starting from `min` or the initial value if provided.
     * Step is also the difference between valid values.
     * If the user-provided value isn't a multiple of the step value from the starting value, it will be considered invalid.
     * Defaults to any value allowed.
     */
    step?: number;
    /**
     * Display stepper buttons in editor. Note: Does not work when `preventStepping` is `true`.
     * @default false
     */
    showStepperButtons?: boolean;
    /**
     * Set to `true` to prevent key up/down from stepping the field's value.
     * @default false
     */
    preventStepping?: boolean;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, number, TContext>) => string[] | null;
}
