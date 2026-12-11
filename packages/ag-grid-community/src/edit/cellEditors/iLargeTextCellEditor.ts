import type { IAutoCompleteComponentParams } from '../../interfaces/iAutoComplete';
import type { ICellEditorParams, IErrorValidationParams } from '../../interfaces/iCellEditor';

/** To type the options you set in `colDef.cellEditorParams`, use `LargeTextCellEditorUserParams`. */
export interface ILargeTextEditorParams extends ICellEditorParams, IAutoCompleteComponentParams {
    /**
     * Max number of characters to allow.
     * @default 200
     */
    maxLength: number;
    /**
     * Number of character rows to display.
     * @default 10
     */
    rows: number;
    /**
     * Number of character columns to display.
     * @default 60
     */
    cols: number;
}

/**
 * Options for the provided large text cell editor that you set in `colDef.cellEditorParams`.
 * The editor receives these, merged with the grid-supplied fields, as `ILargeTextEditorParams`.
 */
export interface LargeTextCellEditorUserParams<
    TData = any,
    TValue = any,
    TContext = any,
> extends IAutoCompleteComponentParams {
    /**
     * Max number of characters to allow.
     * @default 200
     */
    maxLength?: number;
    /**
     * Number of character rows to display.
     * @default 10
     */
    rows?: number;
    /**
     * Number of character columns to display.
     * @default 60
     */
    cols?: number;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, TValue, TContext>) => string[] | null;
}
