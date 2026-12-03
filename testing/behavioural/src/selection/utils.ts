import { escapeQuotes } from 'ag-test-utils';
import { assertSelectedRowsById, assertSelectedRowsByIndex } from 'ag-test-utils/test-utils-assertions';
import { waitForEvent } from 'ag-test-utils/test-utils-events';

import type { GridApi } from 'ag-grid-community';
import { KeyCode, getGridElement } from 'ag-grid-community';

export class GridActions {
    private parent: HTMLElement;

    constructor(
        private api: GridApi,
        parentSelector = '#myGrid'
    ) {
        this.parent = getGridElement(api) as HTMLElement;
        if (!this.parent) {
            throw new Error(`${parentSelector} not found.`);
        }
    }

    getRowByIndex(index: number): HTMLElement | null {
        return this.parent.querySelector(`[row-index="${index}"]`);
    }

    getRowById(id: string): HTMLElement | null {
        return this.parent.querySelector(`[row-id="${escapeQuotes(id)}"]`);
    }

    getCellByPosition(rowIndex: number, colId: string): HTMLElement | null {
        return this.parent.querySelector(`[row-index="${rowIndex}"] [col-id="${colId}"]`);
    }

    getCheckboxByIndex(index: number): HTMLElement | null {
        return this.parent.querySelector<HTMLElement>(
            `[row-index="${index}"] .ag-selection-checkbox input[type=checkbox]`
        );
    }

    getCheckboxById(id: string): HTMLElement | null {
        return this.parent.querySelector<HTMLElement>(
            `[row-id="${escapeQuotes(id)}"] .ag-selection-checkbox input[type=checkbox]`
        );
    }

    getHeaderCheckboxByIndex(index: number): HTMLElement | null {
        return this.parent
            .querySelectorAll<HTMLElement>('.ag-header-select-all')
            .item(index)
            .querySelector('input[type=checkbox]');
    }

    selectRowsByIndex(indices: number[], click: boolean): void {
        for (const i of indices) {
            if (click) {
                this.clickRowByIndex(i, { ctrlKey: true });
            } else {
                this.toggleCheckboxByIndex(i);
            }
        }
        assertSelectedRowsByIndex(indices, this.api);
    }

    selectRowsById(ids: string[], click: boolean): void {
        for (const i of ids) {
            if (click) {
                this.clickRowById(i, { ctrlKey: true });
            } else {
                this.toggleCheckboxById(i);
            }
        }
        assertSelectedRowsById(ids, this.api);
    }

    clickRowByIndex(index: number, opts?: MouseEventInit): MouseEvent {
        const event = new MouseEvent('click', { ...opts, bubbles: true });
        this.getRowByIndex(index)?.dispatchEvent(event);
        return event;
    }

    clickRowById(id: string, opts?: MouseEventInit): void {
        this.getRowById(id)?.dispatchEvent(new MouseEvent('click', { ...opts, bubbles: true }));
    }

    toggleCheckboxByIndex(index: number, opts?: MouseEventInit): MouseEvent {
        const event = new MouseEvent('click', { ...opts, bubbles: true });
        this.getCheckboxByIndex(index)?.dispatchEvent(event);
        return event;
    }

    toggleCheckboxById(id: string, opts?: MouseEventInit): void {
        this.getCheckboxById(id)?.dispatchEvent(new MouseEvent('click', { ...opts, bubbles: true }));
    }

    toggleHeaderCheckboxByIndex(index: number, opts?: MouseEventInit): void {
        this.getHeaderCheckboxByIndex(index)?.dispatchEvent(new MouseEvent('click', { ...opts, bubbles: true }));
    }

    clickExpandGroupRowByIndex(index: number, opts?: MouseEventInit): void {
        this.getRowByIndex(index)
            ?.querySelector<HTMLElement>('.ag-group-contracted')
            ?.dispatchEvent(new MouseEvent('click', { ...opts, bubbles: true }));
    }

    clickExpandGroupRowById(id: string, opts?: MouseEventInit): void {
        this.getRowById(id)
            ?.querySelector<HTMLElement>('.ag-group-contracted')
            ?.dispatchEvent(new MouseEvent('click', { ...opts, bubbles: true }));
    }

    clickCollapseGroupRowByIndex(index: number, opts?: MouseEventInit): void {
        this.getRowByIndex(index)
            ?.querySelector<HTMLElement>('.ag-group-expanded')
            ?.dispatchEvent(new MouseEvent('click', { ...opts, bubbles: true }));
    }

    async expandGroupRowByIndex(index: number, opts?: MouseEventInit & { count?: number }): Promise<void> {
        const updated = waitForEvent('modelUpdated', this.api, opts?.count ?? 2); // attach listener first
        this.clickExpandGroupRowByIndex(index, opts);
        await updated;
    }

    async expandGroupRowById(id: string, opts?: MouseEventInit & { count?: number }): Promise<void> {
        const updated = waitForEvent('modelUpdated', this.api, opts?.count ?? 2);
        this.clickExpandGroupRowById(id, opts);
        await updated;
    }

    async collapseGroupRowByIndex(index: number, opts?: MouseEventInit & { count?: number }): Promise<void> {
        const updated = waitForEvent('modelUpdated', this.api, opts?.count ?? 2);
        this.clickCollapseGroupRowByIndex(index, opts);
        await updated;
    }
}

function spaceKeyInit(opts?: KeyboardEventInit): KeyboardEventInit {
    return { ...opts, key: KeyCode.SPACE, bubbles: true, cancelable: true };
}

export function pressSpaceKey(element: HTMLElement, opts?: KeyboardEventInit): void {
    element.dispatchEvent(new KeyboardEvent('keydown', spaceKeyInit(opts)));
    releaseSpaceKey(element, opts);
}

/** Presses Space and keeps it held through two auto-repeats, without releasing it. */
export function holdSpaceKey(element: HTMLElement, opts?: KeyboardEventInit): void {
    element.dispatchEvent(new KeyboardEvent('keydown', spaceKeyInit(opts)));
    element.dispatchEvent(new KeyboardEvent('keydown', spaceKeyInit({ ...opts, repeat: true })));
    element.dispatchEvent(new KeyboardEvent('keydown', spaceKeyInit({ ...opts, repeat: true })));
}

export function releaseSpaceKey(element: HTMLElement, opts?: KeyboardEventInit): void {
    element.dispatchEvent(new KeyboardEvent('keyup', spaceKeyInit(opts)));
}

export function pressAKey(element: HTMLElement, opts?: KeyboardEventInit): void {
    element.dispatchEvent(new KeyboardEvent('keydown', { ...opts, key: KeyCode.A, keyCode: 65, bubbles: true }));
}
