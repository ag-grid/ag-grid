import type { FilterAction, FilterDisplayParams, IFilterParams, SharedFilterUi } from '../../interfaces/iFilter';

/**
 * Parameters provided by the grid to the `init` and `refresh` methods of a `ProvidedFilter`.
 * For the properties you configure in `colDef.filterParams`, use `ProvidedFilterUserParams`.
 */
export type ProvidedFilterDisplayParams<TData = any, TModel = any> = IProvidedFilterParams &
    FilterDisplayParams<TData, any, TModel>;

/**
 * Parameters provided by the grid to the `init` method of a `ProvidedFilter`.
 * For the properties you configure in `colDef.filterParams`, use `ProvidedFilterUserParams`.
 * @deprecated v37 Use `ProvidedFilterDisplayParams` instead.
 */
export type ProvidedFilterParams<TData = any> = IProvidedFilterParams & IFilterParams<TData>;
/**
 * Common parameters in `colDef.filterParams` used by all provided filters. Extended by the specific filter types.
 *
 * To type the options you set in `colDef.filterParams`, use `ProvidedFilterUserParams`.
 */

export interface IProvidedFilterParams {
    /**
     * Specifies the buttons to be shown in the filter, in the order they should be displayed in.
     * The options are:
     *
     *  - `'apply'`: If the Apply button is present, the filter is only applied after the user hits the Apply button.
     *  - `'clear'`: The Clear button will clear the (form) details of the filter without removing any active filters on the column.
     *  - `'reset'`: The Reset button will clear the details of the filter and any active filters on that column.
     *  - `'cancel'`: The Cancel button will discard any changes that have been made to the filter in the UI, restoring the applied model.
     */
    buttons?: FilterAction[];
    /**
     * If the Apply button is present, the filter popup will be closed immediately when the Apply
     * or Reset button is clicked if this is set to `true`.
     *
     * @default false
     */
    closeOnApply?: boolean;
    /**
     * Overrides the default debounce time in milliseconds for the filter. Defaults are:
     * - `TextFilter` and `NumberFilter`: 500ms. (These filters have text field inputs, so a short delay before the input is formatted and the filtering applied is usually appropriate).
     * - `DateFilter` and `SetFilter`: 0ms
     */
    debounceMs?: number;
    /**
     * If set to `true`, disables controls in the filter to mutate its state. Normally this would
     * be used in conjunction with the Filter API.
     *
     * @default false
     */
    readOnly?: boolean;
}

/**
 * Options shared by the provided filters that you set in `colDef.filterParams`.
 * The filter receives these, merged with the grid-supplied fields, as `ProvidedFilterDisplayParams`.
 */
export interface ProvidedFilterUserParams {
    /**
     * Specifies the buttons to be shown in the filter, in the order they should be displayed in.
     * The options are:
     *
     *  - `'apply'`: If the Apply button is present, the filter is only applied after the user hits the Apply button.
     *  - `'clear'`: The Clear button will clear the (form) details of the filter without removing any active filters on the column.
     *  - `'reset'`: The Reset button will clear the details of the filter and any active filters on that column.
     *  - `'cancel'`: The Cancel button will discard any changes that have been made to the filter in the UI, restoring the applied model.
     */
    buttons?: FilterAction[];
    /**
     * If the Apply button is present, the filter popup will be closed immediately when the Apply
     * or Reset button is clicked if this is set to `true`.
     *
     * @default false
     */
    closeOnApply?: boolean;
    /**
     * Overrides the default debounce time in milliseconds for the filter. Defaults are:
     * - `TextFilter` and `NumberFilter`: 500ms. (These filters have text field inputs, so a short delay before the input is formatted and the filtering applied is usually appropriate).
     * - `DateFilter` and `SetFilter`: 0ms
     */
    debounceMs?: number;
    /**
     * If set to `true`, disables controls in the filter to mutate its state. Normally this would
     * be used in conjunction with the Filter API.
     *
     * @default false
     */
    readOnly?: boolean;
}
/** Interface contract for the public aspects of the ProvidedFilter implementation(s). */

export interface IProvidedFilter extends SharedFilterUi {
    /** The type of filter. Matches the `filterType` property in the filter model */
    readonly filterType: 'text' | 'number' | 'bigint' | 'date' | 'set' | 'multi';
    /**
     * Applies the model shown in the UI (so that `api.getColumnFilterModel()` will now return what was in the UI
     * when `applyModel()` was called).
     * @param source The source of the method call. Default 'api'.
     *
     * @deprecated v37 Use `enableFilterHandlers` and `api.doFilterAction({ colId, action: 'apply' })` instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/).
     */
    applyModel(source?: 'api' | 'ui' | 'rowDataUpdated'): boolean;
    /**
     * Returns the filter model from the UI. If changes have been made to the UI but not yet
     * applied, this model will reflect those changes.
     *
     * @deprecated v37 Use `enableFilterHandlers` and `api.getColumnFilterModel(column, true)`, which returns the unapplied model, instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/).
     */
    getModelFromUi(): any;
}

export interface ProvidedFilterModel {
    filterType?: string;
}
