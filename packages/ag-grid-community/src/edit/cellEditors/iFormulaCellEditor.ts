import type { ICellEditorParams, IErrorValidationParams } from '../../interfaces/iCellEditor';

/** To type the options you set in `colDef.cellEditorParams`, use `FormulaCellEditorUserParams`. */
export interface IFormulaCellEditorParams<TData = any, TValue = any, TContext = any> extends ICellEditorParams<
    TData,
    TValue,
    TContext
> {
    /**
     * Set to `true` to validate formulas while editing.
     * If a custom `getValidationErrors` is provided, internal validation will still run.
     * @default false
     */
    validateFormulas?: boolean;
}

/**
 * Options for the provided formula cell editor that you set in `colDef.cellEditorParams`.
 * The editor receives these, merged with the grid-supplied fields, as `IFormulaCellEditorParams`.
 */
export interface FormulaCellEditorUserParams<TData = any, TValue = any, TContext = any> {
    /**
     * Set to `true` to validate formulas while editing.
     * If a custom `getValidationErrors` is provided, internal validation will still run.
     * @default false
     */
    validateFormulas?: boolean;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, TValue, TContext>) => string[] | null;
}
