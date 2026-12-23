import { _parseDateTimeFromString } from 'ag-stack';

import type {
    FilterModel,
    IClientSideRowModel,
    IMultiFilterModel,
    IProvidedFilter,
    IRowNode,
    NamedBean,
    SetFilterModel,
    SetFilterModelValue,
} from 'ag-grid-community';
import { BeanStub, _isClientSideRowModel } from 'ag-grid-community';

import type { MultiFilter } from '../../../multiFilter/multiFilter';
import type { MultiFilterUi } from '../../../multiFilter/multiFilterUi';
import type { SetFilter } from '../../../setFilter/setFilter';
import type { SetFilterHandler } from '../../../setFilter/setFilterHandler';
import { getColumnDateParser, isDateStringColumn } from '../utils/dateParser';

export class ChartCrossFilterService extends BeanStub implements NamedBean {
    beanName = 'chartCrossFilterSvc' as const;

    public filter(event: any, reset: boolean = false): void {
        const filterManager = this.beans.filterManager;

        const filterModel = filterManager?.getFilterModel() ?? {};

        // filters should be reset when user clicks on canvas background
        if (reset) {
            if (Object.keys(filterModel).length > 0) {
                // only reset filters / charts when necessary to prevent undesirable flickering effect
                filterManager?.setFilterModel(null);
            }
            return;
        }

        let colId = extractFilterColId(event);
        if (colId.indexOf('-filtered-out')) {
            colId = colId.replace('-filtered-out', '');
        }
        // update filters based on current chart selections
        this.updateFilters(filterModel, event, colId);
    }

    private updateFilters(filterModel: FilterModel, event: any, colId: string): void {
        const dataKey = extractFilterColId(event);
        const rawValue = event.datum[dataKey];
        if (rawValue === undefined) {
            return;
        }

        const filterManager = this.beans.filterManager;
        if (!filterManager) {
            return;
        }

        void filterManager.getColumnFilterInstance<IProvidedFilter>(colId).then((filter) => {
            const filterType = filter?.filterType;
            let setFilter: SetFilter | undefined;
            let processModel = (model: any): any => model;
            if (filterType === 'multi') {
                const result = extractFromMultiFilter(filter as unknown as MultiFilterUi | MultiFilter);
                setFilter = result.setFilter;
                processModel = result.processModel ?? processModel;
            } else if (filterType === 'set') {
                setFilter = filter as any;
            }
            if (!setFilter) {
                this.warn(154, { colId });
                return;
            }

            const update = event.event.metaKey || event.event.ctrlKey;

            const setFilterModel = (setFilter.getFilterHandler() as SetFilterHandler).getCrossFilterModel(
                (createKey, availableKeys, existingValues, allValues) =>
                    getSetFilterModel(
                        update,
                        this.createKeys(colId, rawValue, createKey, allValues),
                        availableKeys,
                        existingValues
                    )
            );

            const colFilterModel = processModel(setFilterModel);
            const newFilterModel = update ? { ...filterModel } : {};
            newFilterModel[colId] = colFilterModel;
            filterManager?.setFilterModel(newFilterModel);
        });
    }

    private createKeys(
        colId: string,
        rawValue: any,
        createKey: (value: any, node?: IRowNode) => string | null,
        allValues: Map<string | null, any>
    ): (string | null)[] {
        const { colModel, dataTypeSvc, gos, rowModel, valueSvc } = this.beans;
        const column = colModel.colsById[colId];
        if (!(rawValue instanceof Date) || !column || !dataTypeSvc || !isDateStringColumn(column, dataTypeSvc)) {
            return [createKey(rawValue)];
        }
        // the chart parsed the row strings into this Date, so match it back to the rows by time
        const parseDate = getColumnDateParser(this.beans, column) ?? _parseDateTimeFromString;
        const time = rawValue.getTime();
        const keys = new Set<string | null>();
        const isClicked = (value: any) => typeof value === 'string' && parseDate(value)?.getTime() === time;
        allValues.forEach((value, key) => {
            if (isClicked(value)) {
                keys.add(key);
            }
        });
        // `allValues` holds one string per key, and the clicked row may write the same date another way
        if (_isClientSideRowModel(gos, rowModel)) {
            (rowModel as IClientSideRowModel).forEachLeafNode((node) => {
                const value = valueSvc.getValueFromData(column, node);
                const key = isClicked(value) ? createKey(value, node) : null;
                if (key != null && allValues.has(key)) {
                    keys.add(key);
                }
            });
        }
        return keys.size ? Array.from(keys) : [createKey(dataTypeSvc.getDateFormatterFunction(column)(rawValue))];
    }
}

function processMultiFilterModel(setFilterModel: any, index: number, numFilters: number): IMultiFilterModel {
    const filterModels = new Array(numFilters);
    for (let i = 0; i < numFilters; i++) {
        filterModels[i] = i === index ? setFilterModel : null;
    }
    return { filterType: 'multi', filterModels };
}

function extractFromMultiFilter(multiFilter: MultiFilterUi | MultiFilter): {
    setFilter?: SetFilter;
    processModel?: (model: any) => any;
} {
    const numFilters = multiFilter.getNumChildFilters();
    for (let i = 0; i < numFilters; i++) {
        const childFilter = multiFilter.getChildFilterInstance(i) as IProvidedFilter | undefined;
        if (childFilter?.filterType === 'set') {
            return {
                setFilter: childFilter as any,
                processModel: (model) => processMultiFilterModel(model, i, numFilters),
            };
        }
    }
    return {};
}

function extractFilterColId(event: any): string {
    return event.xKey || event.calloutLabelKey;
}

function getSetFilterModel(
    update: boolean,
    keys: (string | null)[],
    availableKeySet: Set<string | null>,
    existingValues: SetFilterModelValue | undefined
): SetFilterModel {
    if (!update) {
        return { filterType: 'set', values: keys };
    }
    const selectedValues =
        existingValues == null
            ? Array.from(availableKeySet)
            : existingValues.filter((existingValue) => availableKeySet.has(existingValue));
    const availableKeys = keys.filter((key) => availableKeySet.has(key));
    const isSelected = availableKeys.length > 0 && availableKeys.every((key) => selectedValues.includes(key));
    const values = isSelected
        ? selectedValues.filter((value) => !keys.includes(value))
        : selectedValues.concat(keys.filter((key) => !selectedValues.includes(key)));
    return { filterType: 'set', values };
}
