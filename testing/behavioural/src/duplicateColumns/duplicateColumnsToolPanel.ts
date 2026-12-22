import { waitFor } from '@testing-library/dom';
import { clickMenuOption, openMenuEntries } from 'ag-test-utils';

import type { GridApi, GridOptions, ToolPanelDef } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';

import { getCalculatedColumnDialog } from '../formulas/calculatedColumnDialog';

export const order = (api: GridApi): string[] => api.getAllGridColumns().map((col) => col.getColId());

export const rowData = [
    { id: 'r1', country: 'IT', gold: 1, silver: 2 },
    { id: 'r2', country: 'IT', gold: 3, silver: 4 },
    { id: 'r3', country: 'UK', gold: 5, silver: 6 },
];

export const sideBar: GridOptions['sideBar'] = {
    toolPanels: [
        {
            id: 'columns',
            labelDefault: 'Columns',
            labelKey: 'columns',
            iconKey: 'columns',
            toolPanel: 'agColumnsToolPanel',
        },
    ],
    defaultToolPanel: 'columns',
};

/** Gives the Columns Tool Panel's virtual list a height, so it renders its rows. */
export function renderToolPanelRows(gridDiv: Element): void {
    const viewport = gridDiv.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport');
    if (viewport) {
        Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));
    }
}

/** The Columns Tool Panel row labelled `label`, once rendered. */
export function findToolPanelRow(api: GridApi, label: string, occurrence = 0): Promise<HTMLElement> {
    const gridDiv = getGridElement(api)!;
    return waitFor(() => {
        renderToolPanelRows(gridDiv);
        const rows = Array.from(gridDiv.querySelectorAll<HTMLElement>('.ag-column-select-list .ag-virtual-list-item'));
        const labelOf = (row: HTMLElement) =>
            row.querySelector('.ag-column-select-column-label, .ag-column-select-column-group-label')?.textContent;
        const found = rows.filter((row) => labelOf(row) === label)[occurrence];
        if (found === undefined) {
            throw new Error(`Tool-panel entry "${label}" not rendered; rendered: ${JSON.stringify(rows.map(labelOf))}`);
        }
        return found;
    });
}

/** Right-clicks the Columns Tool Panel entry labelled `label`. */
export async function openToolPanelMenu(api: GridApi, label: string, occurrence = 0): Promise<void> {
    const entry = await findToolPanelRow(api, label, occurrence);
    entry.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
}

export async function closeMenu(api: GridApi): Promise<void> {
    api.hidePopupMenu();
    await waitFor(() => expect(document.querySelector('.ag-menu')).toBeNull());
}

/** The column menu's entries for `colKey`, the menu closed again. */
export async function columnMenuEntries(api: GridApi, colKey: string, expectedEntry: string): Promise<string[]> {
    api.showColumnMenu(colKey);
    const entries = await waitFor(() => {
        const result = openMenuEntries();
        expect(result).toContain(expectedEntry);
        return result;
    });
    await closeMenu(api);
    return entries;
}

export const deferredPanel = (id: string): ToolPanelDef => ({
    id,
    labelDefault: 'Columns',
    labelKey: 'columns',
    iconKey: 'columns',
    toolPanel: 'agColumnsToolPanel',
    toolPanelParams: { buttons: ['apply', 'cancel'] },
});
export const deferredSideBar: GridOptions['sideBar'] = {
    toolPanels: [deferredPanel('columns')],
    defaultToolPanel: 'columns',
};
export const applyButton = (api: GridApi): HTMLButtonElement =>
    Array.from(getGridElement(api)!.querySelectorAll<HTMLButtonElement>('.ag-column-panel-buttons-button')).find(
        (button) => button.textContent?.trim() === 'Apply'
    )!;
export const cancelButton = (api: GridApi): HTMLButtonElement =>
    Array.from(getGridElement(api)!.querySelectorAll<HTMLButtonElement>('.ag-column-panel-buttons-button')).find(
        (button) => button.textContent?.trim() === 'Cancel'
    )!;
export const toolPanelLabels = (api: GridApi): (string | null)[] =>
    Array.from(getGridElement(api)!.querySelectorAll('.ag-column-select-list .ag-column-select-column-label')).map(
        (label) => label.textContent
    );

/** Clicks the checkbox of the Columns Tool Panel entry labelled `label`. */
export async function clickToolPanelCheckbox(api: GridApi, label: string): Promise<void> {
    const row = await findToolPanelRow(api, label);
    row.querySelector<HTMLInputElement>('.ag-column-select-checkbox input[type=checkbox]')!.click();
}

/** The labels of the Columns Tool Panel's rendered rows of `kind`, in list order. */
export const toolPanelRowLabels = (api: GridApi, kind: 'column' | 'group'): (string | null)[] => {
    const gridDiv = getGridElement(api)!;
    renderToolPanelRows(gridDiv);
    // the first panel's list, the one renderToolPanelRows renders
    return Array.from(
        gridDiv
            .querySelector('.ag-column-select-list')!
            .querySelectorAll(kind === 'column' ? '.ag-column-select-column' : '.ag-column-select-column-group')
    ).map((row) => row.querySelector('.ag-column-select-column-label')?.textContent ?? null);
};

/** Renames the Columns Tool Panel entry labelled `label` with Edit Column Name, committed with Enter. */
export async function renameInToolPanel(api: GridApi, label: string, name: string, occurrence = 0): Promise<void> {
    await clickToolPanelItem(api, label, 'Edit Column Name', occurrence);
    const input = await waitFor(() => {
        const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
        if (!el) {
            throw new Error('the Edit Column Name editor is not open');
        }
        return el;
    });
    input.value = name;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await waitFor(() => expect(document.querySelector('.ag-column-header-edit-popup-editor')).toBeNull());
}

export async function clickToolPanelItem(api: GridApi, label: string, item: string, occurrence = 0): Promise<void> {
    await openToolPanelMenu(api, label, occurrence);
    await clickMenuOption(item);
}

export const calculatedTitleInput = () =>
    getCalculatedColumnDialog().querySelector<HTMLInputElement>('input[type="text"], input:not([type])')!;
