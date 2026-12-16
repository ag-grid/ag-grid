import type { IErrorValidationParams } from '../../interfaces/iCellEditor';

/**
 * To type the options you set in `colDef.cellEditorParams`, use `SelectCellEditorUserParams`.
 * Its generics are ordered `TData, TValue, TContext`, so `TValue` and `TData` are swapped compared with this type.
 */
export interface ISelectCellEditorParams<TValue = any, TData = any, TContext = any> {
    /** List of values to display */
    values: TValue[];
    /**
     * The space in pixels between the value display and the list of items.
     * @default 4
     */
    valueListGap?: number;
    /** The maximum height of the list of items. If the value is a `number` it will be
     * treated as pixels, otherwise it should be a valid CSS size string. Default: Height of Popup Parent.
     */
    valueListMaxHeight?: number | string;
    /** The maximum width of the list of items. If the value is a `number` it will be
     * treated as pixels, otherwise it should be a valid CSS size string. Default: Width of the cell being edited.
     */
    valueListMaxWidth?: number | string;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, TValue, TContext>) => string[] | null;
}

/**
 * Options for the provided select cell editor that you set in `colDef.cellEditorParams`.
 */
export interface SelectCellEditorUserParams<TData = any, TValue = any, TContext = any> {
    /** List of values to display */
    values: TValue[];
    /**
     * The space in pixels between the value display and the list of items.
     * @default 4
     */
    valueListGap?: number;
    /** The maximum height of the list of items. If the value is a `number` it will be
     * treated as pixels, otherwise it should be a valid CSS size string. Default: Height of Popup Parent.
     */
    valueListMaxHeight?: number | string;
    /** The maximum width of the list of items. If the value is a `number` it will be
     * treated as pixels, otherwise it should be a valid CSS size string. Default: Width of the cell being edited.
     */
    valueListMaxWidth?: number | string;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, TValue, TContext>) => string[] | null;
}
