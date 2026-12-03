import type {
    AgColumn,
    BeanCollection,
    ColumnModel,
    NamedBean,
    SortModelItem,
    SortService,
    StoreRefreshAfterParams,
    StringComparatorsChangedEvent,
} from 'ag-grid-community';
import {
    BeanStub,
    _getSortMissingValuesColumn,
    _getSortModel,
    _isServerSideRowModel,
    _isUserSortComparator,
} from 'ag-grid-community';

import type { ServerSideRowModel } from '../serverSideRowModel';
import type { ListenerUtils } from './listenerUtils';

export class SortListener extends BeanStub implements NamedBean {
    beanName = 'ssrmSortSvc' as const;

    private sortSvc: SortService;
    private colModel: ColumnModel;
    private serverSideRowModel: ServerSideRowModel;
    private listenerUtils: ListenerUtils;

    public wireBeans(beans: BeanCollection) {
        this.sortSvc = beans.sortSvc!;
        this.colModel = beans.colModel;
        this.serverSideRowModel = beans.rowModel as ServerSideRowModel;
        this.listenerUtils = beans.ssrmListenerUtils as ListenerUtils;
    }

    public postConstruct(): void {
        // only want to be active if SSRM active, otherwise would be interfering with other row models
        if (!_isServerSideRowModel(this.gos)) {
            return;
        }

        this.addManagedEventListeners({
            sortChanged: this.onSortChanged.bind(this),
            stringComparatorsChanged: this.onStringComparatorsChanged.bind(this),
        });
    }

    /**
     * Client-side sorting re-sorts the loaded rows, as the sort model, and so `sortChanged`, stays the same.
     * Only when a sorted column's string comparator changed, from its own `accentedSort` or `caseInsensitiveSort` or the grid option it falls
     * back to, and the sort uses it. Also when the `sortMissingValues` the sort uses changed: the sorted column's own, or
     * that of the primary column an auto group column takes it from, unless a user comparator orders the column.
     */
    private onStringComparatorsChanged({
        gridOption,
        columns,
        missingValuesColumns,
    }: StringComparatorsChangedEvent): void {
        if (!this.gos.get('serverSideEnableClientSideSort')) {
            return;
        }
        const sortedColAffected = this.sortSvc.getSortOptions().some(({ column, colComparator, type }) => {
            const colDef = column.getColDef();

            // a column comparator replaces the string comparator for every row; a leaf comparator only for leaves
            const stringComparatorChanged =
                columns.includes(column) || (gridOption && colDef.accentedSort === undefined);
            if (!colComparator && stringComparatorChanged) {
                return true;
            }

            // a user comparator orders every row, so `sortMissingValues` has no effect
            if (_isUserSortComparator(colComparator)) {
                return false;
            }
            // the column's own setting, which an auto group column can have cleared to take its primary column's
            const agColumn = column as AgColumn;
            return (
                missingValuesColumns.includes(agColumn) ||
                missingValuesColumns.includes(_getSortMissingValuesColumn(agColumn, type, this.colModel))
            );
        });
        if (sortedColAffected) {
            this.serverSideRowModel.clientSideResort();
        }
    }

    private onSortChanged(): void {
        const storeParams = this.serverSideRowModel.getParams();
        if (!storeParams) {
            return;
        } // params is undefined if no datasource set

        const newSortModel = _getSortModel(this.sortSvc);
        const oldSortModel = storeParams.sortModel;

        const changedColumns = this.findChangedColumnsInSort(newSortModel, oldSortModel);
        const valueColChanged = this.listenerUtils.isSortingWithValueColumn(changedColumns);
        const secondaryColChanged = this.listenerUtils.isSortingWithSecondaryColumn(changedColumns);

        const params: StoreRefreshAfterParams = {
            valueColChanged,
            secondaryColChanged,
            changedColumns,
        };

        this.serverSideRowModel.refreshAfterSort(newSortModel, params);
    }

    // returns back all the cols that were effected by the sorting. eg if we were sorting by col A,
    // and now we are sorting by col B, the list of impacted cols should be A and B. so if a cache
    // is impacted by sorting on A or B then it needs to be refreshed. this includes where the cache
    // was previously sorted by A and then the A sort now needs to be cleared.
    private findChangedColumnsInSort(newSortModel: SortModelItem[], oldSortModel: SortModelItem[]): string[] {
        let allColsInBothSorts: string[] = [];

        for (const sortModel of [newSortModel, oldSortModel]) {
            if (sortModel) {
                const ids = sortModel.map((sm) => sm.colId);
                allColsInBothSorts = allColsInBothSorts.concat(ids);
            }
        }

        const differentSorts = (oldSortItem: SortModelItem | undefined, newSortItem: SortModelItem | undefined) => {
            const oldSort = oldSortItem ? oldSortItem.sort : null;
            const newSort = newSortItem ? newSortItem.sort : null;
            return oldSort !== newSort;
        };

        const differentIndexes = (oldSortItem: SortModelItem | undefined, newSortItem: SortModelItem | undefined) => {
            const oldIndex = oldSortItem ? oldSortModel.indexOf(oldSortItem) : -1;
            const newIndex = newSortItem ? newSortModel.indexOf(newSortItem) : -1;
            return oldIndex !== newIndex;
        };

        return allColsInBothSorts.filter((colId) => {
            const oldSortItem = oldSortModel.find((sm) => sm.colId === colId);
            const newSortItem = newSortModel.find((sm) => sm.colId === colId);
            return differentSorts(oldSortItem, newSortItem) || differentIndexes(oldSortItem, newSortItem);
        });
    }
}
