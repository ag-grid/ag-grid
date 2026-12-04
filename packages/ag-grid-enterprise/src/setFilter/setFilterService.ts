import type {
    AgColumn,
    IFilterDef,
    IFilterParams,
    ISetFilterService,
    NamedBean,
    SetFilterModel,
} from 'ag-grid-community';
import { BeanStub, _getDefaultFilter, _getFilterKey } from 'ag-grid-community';

import { SetFilter } from './setFilter';
import { SetFilterHandler } from './setFilterHandler';

/** Read from a filter's params as written, or as merged for the filter about to be created. */
interface PreservingFilterParams extends Partial<IFilterParams> {
    preservePreviousValues?: boolean;
    defaultFilterParams?: { preservePreviousValues?: boolean };
    filters?: (IFilterDef | null | undefined)[];
}

/** Every Set Filter handler by column, as a column's filter, Multi Filter children and the Advanced Filter each keep values. */
export class SetFilterService extends BeanStub implements NamedBean, ISetFilterService {
    readonly beanName = 'setFilterSvc' as const;

    private readonly handlersByColId = new Map<string, Set<SetFilterHandler<any>>>();

    public getFloatingFilterTooltip(filter: unknown, model: SetFilterModel | null): string | undefined {
        const handler = filter instanceof SetFilter ? filter.handler : filter;
        return handler instanceof SetFilterHandler ? handler.getModelAsString(model, 'floatingTooltip') : undefined;
    }

    /** A filter keeping values that leave the data has to see them before they leave, not from first use. */
    public createPreservingFilters(column?: AgColumn): void {
        const { colFilter, filterManager, dataTypeSvc, colModel } = this.beans;
        // Its keys are made by the inferred data type, which a filter built before inference never picks up.
        if (!colFilter || filterManager?.isAdvFilterEnabled() || dataTypeSvc?.isPendingInference) {
            return;
        }
        if (column) {
            this.createPreservingFilter(column);
            return;
        }
        const cols = colModel.getColsInStateOrder();
        for (let i = 0, len = cols.length; i < len; ++i) {
            this.createPreservingFilter(cols[i]);
        }
    }

    public addHandler(colId: string, handler: SetFilterHandler<any>): void {
        const handlersByColId = this.handlersByColId;
        let handlers = handlersByColId.get(colId);
        if (!handlers) {
            handlers = new Set();
            handlersByColId.set(colId, handlers);
        }
        handlers.add(handler);
    }

    public removeHandler(colId: string, handler: SetFilterHandler<any>): void {
        const handlers = this.handlersByColId.get(colId);
        if (!handlers) {
            return;
        }
        handlers.delete(handler);
        if (!handlers.size) {
            this.handlersByColId.delete(colId);
        }
    }

    public clearPreservedValues(colId: string | string[] | undefined, onlyUnselected: boolean): void {
        const handlersByColId = this.handlersByColId;
        if (!colId) {
            for (const handlers of handlersByColId.values()) {
                clearHandlers(handlers, onlyUnselected);
            }
        } else if (typeof colId === 'string') {
            clearHandlers(handlersByColId.get(colId), onlyUnselected);
        } else {
            for (let i = 0, len = colId.length; i < len; ++i) {
                clearHandlers(handlersByColId.get(colId[i]), onlyUnselected);
            }
        }
    }

    public onRowCountReady(): void {
        for (const handlers of this.handlersByColId.values()) {
            for (const handler of handlers) {
                handler.valueModel.onRowCountReady();
            }
        }
    }

    public onRowGroupsChanged(): void {
        for (const handlers of this.handlersByColId.values()) {
            for (const handler of handlers) {
                handler.rekeyIfGroupingChanged();
            }
        }
    }

    /** Not for pivot result columns, which copy their value column's params and are rebuilt by every pivot change. */
    private createPreservingFilter(column: AgColumn): void {
        const colFilter = this.beans.colFilter!;
        // A column that has its filter is skipped before its params are read, as reading may call the app's function.
        if (
            column.primary &&
            !colFilter.hasFilter(column) &&
            colFilter.isFilterAllowed(column) &&
            colFilter.isCurrentColumn(column) &&
            this.wantsPreservedValues(column, column.colDef)
        ) {
            colFilter.getHandler(column, true);
        }
    }

    /** Whether the column's params, a Multi or selectable filter child's, or a selectable filter's defaults opt in. */
    private wantsPreservedValues(column: AgColumn, def: IFilterDef): boolean {
        const beans = this.beans;
        const filterKey = _getFilterKey(beans, def.filter, _getDefaultFilter(beans, column));
        // No other filter holds a Set Filter, so its params, maybe the app's function, are never read.
        if (
            filterKey !== 'agSetColumnFilter' &&
            filterKey !== 'agMultiColumnFilter' &&
            filterKey !== 'agSelectableColumnFilter'
        ) {
            return false;
        }
        const filterParams: PreservingFilterParams | undefined = beans.colFilter!.resolveFilterParams(column, def);
        if (filterParams?.preservePreviousValues || filterParams?.defaultFilterParams?.preservePreviousValues) {
            return true;
        }
        const filters = filterParams?.filters;
        if (!Array.isArray(filters)) {
            return false;
        }
        for (let i = 0, len = filters.length; i < len; ++i) {
            const child = filters[i];
            if (child && this.wantsPreservedValues(column, child)) {
                return true;
            }
        }
        return false;
    }
}

const clearHandlers = (handlers: Set<SetFilterHandler<any>> | undefined, onlyUnselected: boolean): void => {
    if (!handlers) {
        return;
    }
    for (const handler of handlers) {
        handler.clearOwnPreservedValues(onlyUnselected);
    }
};
