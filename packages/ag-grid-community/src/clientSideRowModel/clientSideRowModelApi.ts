import { _getClientSideRowModel } from '../api/rowModelApiUtils';
import type { BeanCollection } from '../context/context';
import type { ClientSideRowModelStep } from '../interfaces/iClientSideRowModel';
import type { IRowNode } from '../interfaces/iRowNode';
import type { ClientSideRowModelStage } from '../interfaces/iRowNodeStage';
import {
    STAGE_AGGREGATE,
    STAGE_FILTER,
    STAGE_FILTER_AGGREGATES,
    STAGE_GROUP,
    STAGE_MAP,
    STAGE_NOTHING,
    STAGE_PIVOT,
    STAGE_SORT,
} from '../interfaces/iRowNodeStage';
import type { RowDataTransaction } from '../interfaces/rowDataTransaction';
import type { RowNodeTransaction } from '../interfaces/rowNodeTransaction';

/** The stage each public step refreshes the rows from. */
const STEP_STAGES: { readonly [step in ClientSideRowModelStep]: ClientSideRowModelStage } = {
    everything: STAGE_GROUP,
    group: STAGE_GROUP,
    filter: STAGE_FILTER,
    pivot: STAGE_PIVOT,
    aggregate: STAGE_AGGREGATE,
    filter_aggregates: STAGE_FILTER_AGGREGATES,
    sort: STAGE_SORT,
    map: STAGE_MAP,
    nothing: STAGE_NOTHING,
};

export function onGroupExpandedOrCollapsed(beans: BeanCollection): void {
    beans.expansionSvc?.onGroupExpandedOrCollapsed();
}

export function refreshClientSideRowModel(beans: BeanCollection, step?: ClientSideRowModelStep): void {
    const clientSideRowModel = _getClientSideRowModel(beans);
    if (clientSideRowModel) {
        clientSideRowModel.refreshModel({
            step: (step && STEP_STAGES[step]) || STAGE_GROUP,
            keepRenderedRows: true,
            animate: !beans.gos.get('suppressAnimationFrame'),
        });
    }
}

export function isRowDataEmpty(beans: BeanCollection): boolean {
    return _getClientSideRowModel(beans)?.isEmpty() ?? true;
}

export function forEachLeafNode<TData = any>(
    beans: BeanCollection,
    callback: (rowNode: IRowNode<TData>) => void
): void {
    _getClientSideRowModel(beans)?.forEachLeafNode(callback);
}

export function forEachNodeAfterFilter<TData = any>(
    beans: BeanCollection,
    callback: (rowNode: IRowNode<TData>, index: number) => void
): void {
    _getClientSideRowModel(beans)?.forEachNodeAfterFilter(callback);
}

export function forEachNodeAfterFilterAndSort<TData = any>(
    beans: BeanCollection,
    callback: (rowNode: IRowNode<TData>, index: number) => void
): void {
    _getClientSideRowModel(beans)?.forEachNodeAfterFilterAndSort(callback);
}

export function applyTransaction<TData = any>(
    beans: BeanCollection,
    rowDataTransaction: RowDataTransaction<TData>
): RowNodeTransaction<TData> | null | undefined {
    return beans.frameworkOverrides.wrapIncoming(() =>
        _getClientSideRowModel(beans)?.updateRowData(rowDataTransaction)
    );
}

export function applyTransactionAsync<TData = any>(
    beans: BeanCollection,
    rowDataTransaction: RowDataTransaction<TData>,
    callback?: (res: RowNodeTransaction<TData>) => void
): void {
    beans.frameworkOverrides.wrapIncoming(() =>
        _getClientSideRowModel(beans)?.batchUpdateRowData(rowDataTransaction, callback)
    );
}

export function flushAsyncTransactions(beans: BeanCollection): void {
    beans.frameworkOverrides.wrapIncoming(() => _getClientSideRowModel(beans)?.flushAsyncTransactions());
}

export function getBestCostNodeSelection<TData = any>(beans: BeanCollection): IRowNode<TData>[] | undefined {
    return beans.selectionSvc?.getBestCostNodeSelection();
}
