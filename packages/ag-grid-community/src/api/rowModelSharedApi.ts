import type { BeanCollection } from '../context/context';

export function expandAll(beans: BeanCollection) {
    beans.expansionSvc?.expandAll(true);
}

export function collapseAll(beans: BeanCollection) {
    beans.expansionSvc?.expandAll(false);
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function onRowHeightChanged(beans: BeanCollection) {
    beans.rowModel?.onRowHeightChanged();
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function resetRowHeights(beans: BeanCollection) {
    beans.pinnedRowModel?.resetRowHeights(); // first: the rows' refresh then lays the body out against the new sections
    beans.rowModel?.resetRowHeights();
}

export function resetRowGroupExpansion(beans: BeanCollection) {
    beans.expansionSvc?.resetExpansion();
}
