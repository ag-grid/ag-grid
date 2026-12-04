import type { BeanCollection } from 'ag-grid-community';

import type { ColumnToolPanel } from './columnToolPanel';
import type { ColumnStateUpdateParams } from './updates/columnStateUpdateTypes';

export function isDeferredMode(params?: ColumnStateUpdateParams): boolean {
    return !!params?.buttons?.includes('apply');
}

export function refreshDeferredToolPanelUi(beans: BeanCollection, params?: ColumnStateUpdateParams): void {
    if (!isDeferredMode(params)) {
        return;
    }

    const openedPanelId = beans.sideBar?.comp.openedItem();
    if (!openedPanelId) {
        return;
    }

    const toolPanel = beans.sideBar?.comp.getToolPanelInstance(openedPanelId) as ColumnToolPanel | undefined;
    toolPanel?.refreshDeferredUi();
}

/** Discards what each deferred Columns tool panel staged, as a change made outside them applies at once. */
export function discardDeferredToolPanelChanges(beans: BeanCollection): void {
    const sideBar = beans.sideBar?.comp;
    const toolPanels = sideBar?.getDef()?.toolPanels;
    if (!toolPanels) {
        return;
    }
    for (const def of toolPanels) {
        if (typeof def === 'string' || def.toolPanel !== 'agColumnsToolPanel') {
            continue;
        }
        (sideBar.getToolPanelInstance(def.id) as ColumnToolPanel | undefined)?.onExternalGridChange();
    }
}
