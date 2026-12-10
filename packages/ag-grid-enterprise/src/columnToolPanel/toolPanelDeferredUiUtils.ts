import type { BeanCollection, IDeferredColumnStaging } from 'ag-grid-community';

import type { ColumnToolPanel } from './columnToolPanel';
import type { ColumnStateUpdateParams } from './updates/columnStateUpdateTypes';

export function isDeferredMode(params?: ColumnStateUpdateParams): boolean {
    return !!params?.buttons?.includes('apply');
}

/** What a deferred panel stages, for the names and items it shows until Apply; none without Apply. */
export function getDeferredStaging(
    beans: BeanCollection,
    params: ColumnStateUpdateParams | undefined
): IDeferredColumnStaging | undefined {
    return isDeferredMode(params) ? beans.columnStateUpdateStrategy.getDeferredStaging() : undefined;
}

export function refreshDeferredToolPanelUi(beans: BeanCollection, params?: ColumnStateUpdateParams): void {
    getOpenedDeferredToolPanel(beans, params)?.refreshDeferredUi();
}

/** Shows the staged names in each Columns tool panel, which a staged name leaves laid out as it is. */
export function refreshDeferredToolPanelNames(beans: BeanCollection): void {
    const toolPanels = getColumnsToolPanels(beans);
    for (let i = 0, len = toolPanels.length; i < len; ++i) {
        toolPanels[i].refreshDeferredNames();
    }
}

function getOpenedDeferredToolPanel(
    beans: BeanCollection,
    params: ColumnStateUpdateParams | undefined
): ColumnToolPanel | undefined {
    const openedPanelId = isDeferredMode(params) ? beans.sideBar?.comp.openedItem() : null;
    return openedPanelId
        ? (beans.sideBar?.comp.getToolPanelInstance(openedPanelId) as ColumnToolPanel | undefined)
        : undefined;
}

/** Refreshes each Columns tool panel, after a change outside them rebased what they staged. */
export function refreshDeferredToolPanels(beans: BeanCollection): void {
    const toolPanels = getColumnsToolPanels(beans);
    for (let i = 0, len = toolPanels.length; i < len; ++i) {
        toolPanels[i].refreshDeferredUi();
    }
}

/** Discards what each deferred Columns tool panel staged, as a change made outside them applies at once. */
export function discardDeferredToolPanelChanges(beans: BeanCollection): void {
    const toolPanels = getColumnsToolPanels(beans);
    for (let i = 0, len = toolPanels.length; i < len; ++i) {
        toolPanels[i].onExternalGridChange();
    }
}

function getColumnsToolPanels(beans: BeanCollection): ColumnToolPanel[] {
    const sideBar = beans.sideBar?.comp;
    const toolPanels = sideBar?.getDef()?.toolPanels;
    const result: ColumnToolPanel[] = [];
    if (!toolPanels) {
        return result;
    }
    for (const def of toolPanels) {
        const toolPanel =
            typeof def === 'string' || def.toolPanel !== 'agColumnsToolPanel'
                ? undefined
                : (sideBar.getToolPanelInstance(def.id) as ColumnToolPanel | undefined);
        if (toolPanel) {
            result.push(toolPanel);
        }
    }
    return result;
}
