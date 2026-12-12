import type { IAutoCompleteComponentParams } from '../../interfaces/iAutoComplete';
import type { ICellEditorParams, IErrorValidationParams } from '../../interfaces/iCellEditor';

/** To type the options you set in `colDef.cellEditorParams`, use `TextCellEditorUserParams`. */
export interface ITextCellEditorParams<TData = any, TValue = any, TContext = any>
    extends ICellEditorParams<TData, TValue, TContext>, IAutoCompleteComponentParams {
    /** If `true`, the editor will use the provided `colDef.valueFormatter` to format the value displayed in the editor.
     * Used when the cell value needs formatting prior to editing, such as when using reference data and you
     * want to display text rather than code. Nothing reverses the mapping on commit, so this needs a
     * `colDef.valueParser` that turns the formatted text back into the stored value. */
    useFormatter: boolean;

    /**
     * Max number of characters to allow.
     * @default 524288
     */
    maxLength?: number;
}

/**
 * Options for the provided text cell editor that you set in `colDef.cellEditorParams`.
 * The editor receives these, merged with the grid-supplied fields, as `ITextCellEditorParams`.
 */
export interface TextCellEditorUserParams<
    TData = any,
    TValue = any,
    TContext = any,
> extends IAutoCompleteComponentParams {
    /** If `true`, the editor will use the provided `colDef.valueFormatter` to format the value displayed in the editor.
     * Used when the cell value needs formatting prior to editing, such as when using reference data and you
     * want to display text rather than code. Nothing reverses the mapping on commit, so this needs a
     * `colDef.valueParser` that turns the formatted text back into the stored value. */
    useFormatter?: boolean;
    /**
     * Max number of characters to allow.
     * @default 524288
     */
    maxLength?: number;
    /**
     * Optional validation callback that will override the `getValidationErrors()` of Provided Editors.
     * Use this to return your own custom errors.
     * @returns An array of non-empty, user-facing error messages, or `null` if the editor is valid.
     */
    getValidationErrors?: (params: IErrorValidationParams<TData, TValue, TContext>) => string[] | null;
}
