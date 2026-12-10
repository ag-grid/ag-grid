import type { IErrorValidationParams } from '../../interfaces/iCellEditor';

/**
 * Options for the provided checkbox cell editor that you set in `colDef.cellEditorParams`.
 * The editor receives these, merged with the grid-supplied fields, as `ICellEditorParams`.
 */
export interface CheckboxCellEditorUserParams<TData = any, TContext = any> {
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, boolean, TContext>) => string[] | null;
}
