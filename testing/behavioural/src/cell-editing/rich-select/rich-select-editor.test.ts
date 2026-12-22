import { fireEvent, waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { AgAbstractBean } from 'ag-stack';
import {
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    fakeElementAttribute,
    getAllRows,
    getRevealedElements,
    installFocusScroll,
} from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import { CustomEditorModule, getGridElement } from 'ag-grid-community';
import type { GridApi, GridOptions } from 'ag-grid-community';
import { RichSelectModule } from 'ag-grid-enterprise';

/**
 * End-to-end behavioural coverage for the Rich Select cell editor (`agRichSelectCellEditor`).
 *
 * These tests drive the real open -> render list -> search / keyboard-navigate -> commit path
 * through the public GridApi, verifying committed cell values and the rendered popup DOM.
 *
 * happy-dom has no layout, so the VirtualList only renders rows once a non-zero `offsetHeight` is
 * faked on its viewport (see `fakeElementAttribute`). Row clicks resolve the target from the
 * pointer `clientY` (not the event target), hence the `clientY` maths when committing by click.
 */

async function openEditor(api: GridApi, gridDiv: HTMLElement, rowIndex: number, colKey: string): Promise<HTMLElement> {
    api.startEditingCell({ rowIndex, colKey });
    // Poll until the picker is actually mounted — `waitForPopup` resolves with `null` on the first
    // tick if `.ag-popup` is not there yet, so it cannot gate the editor opening on its own.
    return waitFor(() => {
        const popup = gridDiv.querySelector<HTMLElement>('.ag-popup');
        if (!popup || !gridDiv.querySelector('.ag-rich-select-list')) {
            throw new Error('Rich Select picker did not open');
        }
        return popup;
    });
}

function getRows(popup: HTMLElement): HTMLElement[] {
    return Array.from(popup.querySelectorAll<HTMLElement>('.ag-rich-select-row'));
}

function getRowLabels(popup: HTMLElement): string[] {
    return getRows(popup).map((row) => row.textContent?.trim() ?? '');
}

/** Commits a Rich Select row by clicking it. The editor reads the row from `clientY`, so a plain
 * click always lands on row 0 — we compute a `clientY` inside the target row's band. */
async function commitByClick(popup: HTMLElement, label: string): Promise<void> {
    // The row list renders asynchronously (and re-renders on filter/selection), so poll for the row.
    const { target, index } = await waitFor(() => {
        const rows = getRows(popup);
        const rowIndex = rows.findIndex((row) => row.textContent?.trim() === label);
        if (rowIndex < 0) {
            throw new Error(`Rich Select row "${label}" not found. Available: ${getRowLabels(popup).join(', ')}`);
        }
        return { target: rows[rowIndex], index: rowIndex };
    });
    const rowHeight = target.getBoundingClientRect().height || 20;
    const clientY = rowHeight * index + rowHeight / 2;
    fireEvent(target, new MouseEvent('click', { bubbles: true, clientY }));
}

/** Fires a keydown on the picker aria/wrapper element (the element the editor listens on). */
function pressKey(gridDiv: HTMLElement, key: string): void {
    const wrapper = gridDiv.querySelector<HTMLElement>('.ag-picker-field-wrapper')!;
    fireEvent.keyDown(wrapper, { key });
}

function getHighlightedRow(popup: HTMLElement): HTMLElement | undefined {
    return getRows(popup).find((row) => row.classList.contains('ag-rich-select-row-highlighted'));
}

describe('Rich Select cell editor', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [CustomEditorModule, RichSelectModule],
    });

    beforeEach(() => {
        // VirtualList skips rendering rows when the viewport height is 0 (no layout in happy-dom).
        fakeElementAttribute('offsetHeight', 100, '.ag-virtual-list-viewport');
    });

    afterEach(() => gridMgr.reset());

    const createGrid = (options: GridOptions): Promise<GridApi> => gridMgr.createGridAndWait('grid', options);

    const baseColDef = (params: object = {}) => ({
        field: 'a',
        editable: true,
        cellEditor: 'agRichSelectCellEditor',
        cellEditorParams: { values: ['Alpha', 'Beta', 'Gamma'], ...params },
    });

    test('hover and mouse exit preserve the keyboard option and committed selection', async () => {
        const api = await createGrid({ columnDefs: [baseColDef()], rowData: [{ a: 'Beta' }] });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');
        await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Beta'));

        const rows = getRows(popup);
        const list = popup.querySelector<HTMLElement>('.ag-rich-select-list')!;
        const rowHeight = rows[0].getBoundingClientRect().height || 20;
        fireEvent.mouseMove(rows[2], { clientY: rowHeight * 2.5 });
        fireEvent.mouseOut(list, { relatedTarget: gridDiv });
        expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Beta');
        pressKey(gridDiv, 'ArrowUp');
        await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Alpha'));
        expect(rows.filter((row) => row.classList.contains('ag-rich-select-row-selected'))).toEqual([rows[1]]);

        pressKey(gridDiv, 'Tab');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Alpha'));
    });

    class InputEditor {
        private readonly eGui = document.createElement('input');

        public init(params: { value: string }): void {
            this.eGui.value = params.value;
        }

        public getGui(): HTMLElement {
            return this.eGui;
        }

        public getValue(): string {
            return this.eGui.value;
        }
    }

    test.each([
        ['a Rich Select', 'agRichSelectCellEditor'],
        ['a custom editor the grid focuses', InputEditor],
    ])('Tab while editing scrolls %s in the next row into view', async (_, cellEditor) => {
        const api = await createGrid({
            columnDefs: [{ ...baseColDef(), cellEditor }],
            rowData: [{ a: 'Alpha' }, { a: 'Beta' }],
            domLayout: 'autoHeight',
        });
        api.setFocusedCell(0, 'a');
        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        const nextCell = getGridElement(api)!.querySelector<HTMLElement>('[row-index="1"] [col-id="a"]')!;
        await asyncSetTimeout(0);
        onTestFinished(installFocusScroll());

        await userEvent.tab();

        await waitFor(() => expect(nextCell.contains(document.activeElement)).toBe(true));
        expect(getRevealedElements().some((element) => nextCell.contains(element))).toBe(true);
    });

    test('every list item has a tick, for the selected item to show', async () => {
        const api = await createGrid({ columnDefs: [baseColDef()], rowData: [{ a: 'Beta' }] });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await waitFor(() => expect(getRows(popup)).toHaveLength(3));
        for (const row of getRows(popup)) {
            expect(row.querySelector('.ag-rich-select-row-tick')).not.toBeNull();
        }
    });

    test.each([false, true])(
        'suppressSelectionCheckmark preserves selection (multiSelect: %s)',
        async (multiSelect) => {
            const selected = multiSelect ? ['Alpha', 'Beta'] : ['Beta'];
            const api = await createGrid({
                columnDefs: [{ ...baseColDef({ multiSelect, suppressSelectionCheckmark: true }), cellDataType: false }],
                rowData: [{ a: multiSelect ? selected : selected[0] }],
            });
            const gridDiv = getGridElement(api)! as HTMLElement;
            const popup = await openEditor(api, gridDiv, 0, 'a');

            await waitFor(() => expect(getRowLabels(popup)).toEqual(['Alpha', 'Beta', 'Gamma']));
            expect(popup.querySelector('.ag-rich-select-row-tick')).toBeNull();
            for (const row of getRows(popup)) {
                const isSelected = selected.includes(row.textContent ?? '');
                expect(row.classList.contains('ag-rich-select-row-selected')).toBe(isSelected);
                expect(row.parentElement?.getAttribute('aria-selected')).toBe(String(isSelected));
            }
        }
    );

    class AsyncRenderer {
        private readonly eGui = document.createElement('b');

        public init(params: { value: string }): Promise<void> {
            return new Promise((resolve) =>
                setTimeout(() => {
                    this.eGui.textContent = params.value;
                    resolve();
                })
            );
        }

        public getGui(): HTMLElement {
            return this.eGui;
        }

        public refresh(): boolean {
            return false;
        }
    }

    test.each([
        ['no renderer', {}, 'span'],
        ['a function renderer', { cellRenderer: (p: { value: string }) => `<i>${p.value}</i>` }, 'span'],
        ['an async renderer', { cellRenderer: AsyncRenderer }, 'b'],
    ])('with %s, the value is inside the row content, before the tick', async (_, params, valueTag) => {
        const api = await createGrid({ columnDefs: [baseColDef(params)], rowData: [{ a: 'Beta' }] });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Alpha', 'Beta', 'Gamma']));
        for (const row of getRows(popup)) {
            const [eContent, eTick, ...rest] = Array.from(row.children);
            expect(eContent.classList.contains('ag-rich-select-row-content')).toBe(true);
            expect(eTick.classList.contains('ag-rich-select-row-tick')).toBe(true);
            expect(rest).toEqual([]);
            expect(eContent.children).toHaveLength(1);
            expect(eContent.firstElementChild!.tagName.toLowerCase()).toBe(valueTag);
        }
    });

    test('a renderer gets the grid common params and cellRendererParams', async () => {
        const rendererParams: Record<string, unknown>[] = [];
        class ParamsRenderer {
            private readonly eGui = document.createElement('span');

            public init(params: Record<string, unknown>): void {
                rendererParams.push(params);
                this.eGui.textContent = String(params.value);
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public refresh(): boolean {
                return false;
            }
        }
        const cellRendererParams = { colour: 'red' };
        const context = { app: 'test' };
        const api = await createGrid({
            context,
            columnDefs: [baseColDef({ cellRenderer: ParamsRenderer, cellRendererParams })],
            rowData: [{ a: 'Beta' }],
        });
        const popup = await openEditor(api, getGridElement(api)! as HTMLElement, 0, 'a');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Alpha', 'Beta', 'Gamma']));
        const alpha = rendererParams.find((params) => params.value === 'Alpha')!;
        expect(alpha).toMatchObject({ valueFormatted: 'Alpha', cellRendererParams, context });
        expect(alpha.api).toBe(api);
    });

    test('the selected value renderer is recreated for each value, even when its refresh would accept new params', async () => {
        class AcceptingRenderer {
            private readonly eGui = document.createElement('b');

            public init(params: { value: unknown }): void {
                this.eGui.className = 'test-accepting-renderer';
                this.eGui.textContent = String(params.value);
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public refresh(): boolean {
                return true;
            }
        }
        const api = await createGrid({
            columnDefs: [
                {
                    ...baseColDef({
                        multiSelect: true,
                        suppressMultiSelectPillRenderer: true,
                        cellRenderer: AcceptingRenderer,
                    }),
                    cellDataType: false,
                },
            ],
            rowData: [{ a: ['Beta'] }],
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');
        const display = () => gridDiv.querySelector('.ag-picker-field-display .test-accepting-renderer');
        await waitFor(() => expect(display()?.textContent).toBe('Beta'));
        const before = display();

        pressKey(gridDiv, 'ArrowUp');
        await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Alpha'));
        const wrapper = gridDiv.querySelector<HTMLElement>('.ag-picker-field-wrapper')!;
        fireEvent.keyDown(wrapper, { key: ' ' });
        fireEvent.keyUp(wrapper, { key: ' ' });

        await waitFor(() => expect(display()?.textContent).toContain('Alpha'));
        expect(display() === before).toBe(false);
    });

    test('the selected value renderer is destroyed before its replacement finishes loading', async () => {
        const destroyed: LoadingRenderer[] = [];
        let holdNextLoad = false;
        let finishLoading: (() => void) | undefined;
        class LoadingRenderer {
            private readonly eGui = document.createElement('b');

            public init(params: { value: unknown }): void | Promise<void> {
                this.eGui.className = 'test-loading-renderer';
                this.eGui.textContent = String(params.value);
                if (holdNextLoad) {
                    holdNextLoad = false;
                    return new Promise<void>((resolve) => {
                        finishLoading = resolve;
                    });
                }
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public destroy(): void {
                destroyed.push(this);
            }
        }
        const api = await createGrid({
            columnDefs: [
                {
                    ...baseColDef({
                        multiSelect: true,
                        suppressMultiSelectPillRenderer: true,
                        cellRenderer: LoadingRenderer,
                    }),
                    cellDataType: false,
                },
            ],
            rowData: [{ a: ['Beta'] }],
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');
        const display = () => gridDiv.querySelector('.ag-picker-field-display .test-loading-renderer');
        await waitFor(() => expect(display()?.textContent).toBe('Beta'));
        const shownBeta = display();

        pressKey(gridDiv, 'ArrowUp');
        await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Alpha'));
        holdNextLoad = true;
        const wrapper = gridDiv.querySelector<HTMLElement>('.ag-picker-field-wrapper')!;
        fireEvent.keyDown(wrapper, { key: ' ' });
        fireEvent.keyUp(wrapper, { key: ' ' });

        await waitFor(() => expect(finishLoading).toBeDefined());
        expect({
            betaDestroyed: destroyed.some((renderer) => renderer.getGui() === shownBeta),
            shown: display(),
        }).toEqual({ betaDestroyed: true, shown: null });

        finishLoading!();
        await waitFor(() => expect(display()?.textContent).toContain('Alpha'));
    });

    // 1. Opening the editor renders the values list; clicking an item commits it and closes the popup.
    test('opening renders the values list, clicking an item commits and closes the popup', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef()],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;

        const popup = await openEditor(api, gridDiv, 0, 'a');
        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Alpha', 'Beta', 'Gamma']));

        await commitByClick(popup, 'Gamma');

        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Gamma'));
        await waitFor(() => expect(gridDiv.querySelector('.ag-popup')).toBeNull());
        await new GridRows(api, 'after commit Gamma').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 a:"Gamma"
        `);
    });

    test('typing to filter registers no teardown on the list per refresh', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef({ values: ['Alpha', 'Beta', 'Gamma', 'Gadget'], filterList: true })],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const addDestroyFunc = vi.spyOn(AgAbstractBean.prototype, 'addDestroyFunc');
        try {
            const popup = await openEditor(api, gridDiv, 0, 'a');
            await waitFor(() => expect(getRowLabels(popup)).toEqual(['Alpha', 'Beta', 'Gamma', 'Gadget']));
            const list = addDestroyFunc.mock.contexts.find(
                (bean) => typeof bean === 'object' && bean !== null && 'awaitStable' in bean
            );
            expect(list).toBeDefined();
            const listRegistrations = () => addDestroyFunc.mock.contexts.filter((bean) => bean === list).length;
            const registered = listRegistrations();

            for (let i = 0; i < 10; ++i) {
                pressKey(gridDiv, 'G');
                pressKey(gridDiv, 'Backspace');
            }
            pressKey(gridDiv, 'G');
            await waitFor(() => expect(getRowLabels(popup).sort()).toEqual(['Gadget', 'Gamma']));

            expect(listRegistrations()).toBe(registered);
        } finally {
            addDestroyFunc.mockRestore();
        }
    });

    // 2. Keyboard flow: type-to-filter narrows the list, arrows move highlight, Enter commits.
    test('keyboard: type-to-filter narrows the list, arrows move highlight, Enter commits', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef({ values: ['Alpha', 'Beta', 'Gamma', 'Gadget'], filterList: true })],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        pressKey(gridDiv, 'G');
        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Gamma', 'Gadget']));

        // ArrowDown moves the highlight down the filtered list; commit whichever row it lands on.
        pressKey(gridDiv, 'ArrowDown');
        await asyncSetTimeout(0);
        const highlighted = getHighlightedRow(popup)?.textContent?.trim();
        expect(['Gamma', 'Gadget']).toContain(highlighted);

        pressKey(gridDiv, 'Enter');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe(highlighted));
        await waitFor(() => expect(gridDiv.querySelector('.ag-popup')).toBeNull());
    });

    // 2b. Escape cancels without committing.
    test('keyboard: Escape closes the picker without committing', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef()],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await openEditor(api, gridDiv, 0, 'a');

        pressKey(gridDiv, 'ArrowDown');
        await asyncSetTimeout(0);
        pressKey(gridDiv, 'Escape');

        // The picker teardown can only be observed after Escape, so gate the negative on it.
        await waitFor(() => expect(gridDiv.querySelector('.ag-rich-select-list')).toBeNull());
        expect(getAllRows(api)[0].data.a).toBe('Alpha');
        expect(gridDiv.querySelector('.ag-popup')).toBeNull();
    });

    // 3. allowTyping: true filters via the typed text using formatValue.
    test('allowTyping filters the list via the typed text', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef({ values: ['Alpha', 'Beta', 'Gamma'], allowTyping: true, filterList: true })],
            enableInputAutoComplete: true,
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        const input = gridDiv.querySelector<HTMLInputElement>('.ag-rich-select-field-input input')!;
        expect(input).toBeTruthy();
        expect(input.getAttribute('autocomplete')).toBe('off');
        input.focus();
        await userEvent.clear(input);
        await userEvent.type(input, 'Be');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Beta']), { timeout: 2000 });
    });

    // 4. Object values with formatValue: display text and committed value are correct.
    test('object values with formatValue commit the object and display formatted text', async () => {
        type Country = { code: string; name: string };
        const values: Country[] = [
            { code: 'IE', name: 'Ireland' },
            { code: 'FR', name: 'France' },
            { code: 'DE', name: 'Germany' },
        ];
        const api = await createGrid({
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellDataType: false,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: {
                        values,
                        formatValue: (value: Country) => value?.name ?? '',
                    },
                    valueFormatter: (p: { value?: Country }) => p.value?.name ?? '',
                },
            ],
            rowData: [{ id: '0', a: values[0] }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Ireland', 'France', 'Germany']));

        await commitByClick(popup, 'France');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toEqual({ code: 'FR', name: 'France' }));
    });

    // 4b. Without cellEditorParams.formatValue, object values are searched by their formatted text.
    test('object values are searched by formatted text and colDef.keyCreator is ignored', async () => {
        type Country = { code: string; name: string };
        const values: Country[] = [
            { code: 'IE', name: 'Ireland' },
            { code: 'FR', name: 'France' },
            { code: 'DE', name: 'Germany' },
        ];
        const keyCreator = vi.fn(({ value }: { value: Country }) => `code-${value.code}`);

        const api = await createGrid({
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellDataType: false,
                    keyCreator,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: {
                        values,
                        filterList: true,
                        searchType: 'match',
                    },
                    valueFormatter: (p: { value?: Country }) => p.value?.name ?? '',
                },
            ],
            rowData: [{ id: '0', a: values[0] }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        pressKey(gridDiv, 'F');
        pressKey(gridDiv, 'r');
        pressKey(gridDiv, 'a');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['France']));
        expect(keyCreator).not.toHaveBeenCalled();
    });

    // 5. Async values promise populates the list.
    test('async values promise populates the list once resolved', async () => {
        const api = await createGrid({
            columnDefs: [
                baseColDef({
                    values: () =>
                        new Promise<string[]>((resolve) => setTimeout(() => resolve(['One', 'Two', 'Three']), 10)),
                }),
            ],
            rowData: [{ id: '0', a: 'One' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['One', 'Two', 'Three']));

        await commitByClick(popup, 'Two');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Two'));
    });

    test('delayed values focus the first option when there is no committed value', async () => {
        let resolveValues!: (values: string[]) => void;
        const api = await createGrid({
            columnDefs: [baseColDef({ values: () => new Promise<string[]>((resolve) => (resolveValues = resolve)) })],
            rowData: [{ id: '0', a: null }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        resolveValues(['One', 'Two']);

        await waitFor(() => expect(popup.querySelector('.ag-rich-select-row-highlighted')?.textContent).toBe('One'));
        expect(popup.querySelector('[aria-selected="true"]')).toBeNull();
        pressKey(gridDiv, 'Enter');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('One'));
    });

    // 6. Paged/lazy loading: valuesPage loads the initial page and renders its rows.
    test('paged values load the initial page and render its rows', async () => {
        const dataset = Array.from({ length: 30 }, (_, i) => `Item-${i}`);
        const pageRequests: { startRow: number; endRow: number }[] = [];
        const valuesPage = ({ startRow, endRow }: { startRow: number; endRow: number }) => {
            pageRequests.push({ startRow, endRow });
            return {
                values: dataset.slice(startRow, endRow),
                lastRow: dataset.length,
            };
        };
        const api = await createGrid({
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: { valuesPage, valuesPageSize: 10 },
                },
            ],
            rowData: [{ id: '0', a: 'Item-0' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await waitFor(() => expect(getRows(popup).length).toBeGreaterThan(0));

        // The initial page requests the first block (startRow 0) sized to valuesPageSize.
        expect(pageRequests[0]).toEqual({ startRow: 0, endRow: 10 });
        // Rendered rows are the leading, in-order slice of the loaded first page.
        const rendered = getRowLabels(popup);
        expect(rendered).toEqual(dataset.slice(0, rendered.length));
        expect(rendered[0]).toBe('Item-0');

        await commitByClick(popup, 'Item-0');
        // The cell already held 'Item-0', so gate on the editor closing — only true post-commit.
        await waitFor(() => expect(api.getEditingCells()).toHaveLength(0));
        expect(getAllRows(api)[0].data.a).toBe('Item-0');
    });

    // 7. multiSelect: true selects several values; committed cell value is the expected collection.
    test('multiSelect commits the selected collection', async () => {
        const api = await createGrid({
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellDataType: false,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: { values: ['Alpha', 'Beta', 'Gamma'], multiSelect: true },
                },
            ],
            rowData: [{ id: '0', a: ['Alpha'] }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await commitByClick(popup, 'Beta');
        await commitByClick(popup, 'Gamma');

        api.stopEditing();

        await waitFor(() =>
            expect([...(getAllRows(api)[0].data.a as string[])].sort()).toEqual(['Alpha', 'Beta', 'Gamma'])
        );
    });

    test('multiSelect toggles the highlighted item once, when a held Space is released', async () => {
        const api = await createGrid({
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellDataType: false,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: { values: ['Alpha', 'Beta', 'Gamma'], multiSelect: true },
                },
            ],
            rowData: [{ id: '0', a: ['Alpha'] }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');
        const wrapper = gridDiv.querySelector<HTMLElement>('.ag-picker-field-wrapper')!;
        const isAlphaSelected = () =>
            getRows(popup)
                .find((row) => row.textContent?.trim() === 'Alpha')!
                .classList.contains('ag-rich-select-row-selected');
        await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Alpha'));
        expect(isAlphaSelected()).toBe(true);

        fireEvent.keyDown(wrapper, { key: ' ' });
        fireEvent.keyDown(wrapper, { key: ' ', repeat: true });
        fireEvent.keyDown(wrapper, { key: ' ', repeat: true });
        await asyncSetTimeout(0);
        expect(isAlphaSelected()).toBe(true);

        fireEvent.keyUp(wrapper, { key: ' ' });
        await waitFor(() => expect(isAlphaSelected()).toBe(false));
    });

    test('allowTyping with multiSelect does not add a second clear button', async () => {
        const api = await createGrid({
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellDataType: false,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: {
                        values: ['Alpha', 'Beta', 'Gamma'],
                        allowTyping: true,
                        multiSelect: true,
                    },
                },
            ],
            rowData: [{ id: '0', a: ['Alpha'] }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await openEditor(api, gridDiv, 0, 'a');

        const typingField = gridDiv.querySelector<HTMLElement>('.ag-rich-select-field-input')!;
        expect(typingField.querySelector('.ag-input-field-clear-button')).toBeNull();
        expect(gridDiv.querySelector('.ag-rich-select-deselect-button')).not.toBeNull();
    });

    test.each([
        { mode: 'light', key: 'Delete' },
        { mode: 'light', key: 'Backspace' },
        { mode: 'open', key: 'Delete' },
        { mode: 'open', key: 'Backspace' },
    ] as const)(
        'in a $mode grid, $key on a focused pill removes only that pill and focuses the next',
        async ({ mode, key }) => {
            const host = document.body.appendChild(document.createElement('div'));
            onTestFinished(() => host.remove());
            const gridDiv = (mode === 'light' ? host : host.attachShadow({ mode })).appendChild(
                document.createElement('div')
            );
            const api = await gridMgr.createGridAndWait(gridDiv, {
                columnDefs: [
                    {
                        field: 'a',
                        editable: true,
                        cellDataType: false,
                        cellEditor: 'agRichSelectCellEditor',
                        cellEditorParams: { values: ['Alpha', 'Beta', 'Gamma'], multiSelect: true },
                    },
                ],
                rowData: [{ id: '0', a: ['Alpha', 'Beta'] }],
                getRowId: (p) => p.data.id,
            });
            const pillTexts = () => Array.from(gridDiv.querySelectorAll('.ag-pill-text'), (el) => el.textContent);

            api.startEditingCell({ rowIndex: 0, colKey: 'a' });
            await waitFor(() => expect(pillTexts()).toEqual(['Alpha', 'Beta']));
            const alphaPill = gridDiv.querySelector<HTMLElement>('.ag-pill')!;
            alphaPill.focus();
            fireEvent.keyDown(alphaPill, { key });

            expect(pillTexts()).toEqual(['Beta']);
            const focused = (gridDiv.getRootNode() as Document | ShadowRoot).activeElement;
            expect(gridDiv.querySelector('.ag-pill')!.contains(focused)).toBe(true);
            api.stopEditing();
            await waitFor(() => expect(getAllRows(api)[0].data.a).toEqual(['Beta']));
        }
    );

    // 8. filterList + searchType 'match' filters on a leading-substring match.
    test('searchType "match" filters rows whose text contains the search string', async () => {
        const api = await createGrid({
            columnDefs: [
                baseColDef({
                    values: ['Apple', 'Apricot', 'Banana'],
                    filterList: true,
                    searchType: 'match',
                }),
            ],
            rowData: [{ id: '0', a: 'Apple' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        pressKey(gridDiv, 'A');
        pressKey(gridDiv, 'p');

        await waitFor(() => expect(getRowLabels(popup)).toEqual(['Apple', 'Apricot']));
    });

    // 9. allowTyping: false blocks free-text entry; there is no typing input, selection is list-only.
    test('allowTyping false renders no text input and commits only from the list', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef({ allowTyping: false })],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        // With allowTyping:false the editor hides the text input via `setDisplayed(false)`,
        // which adds `ag-hidden` to the input field element (happy-dom has no layout to assert on).
        const inputField = gridDiv.querySelector<HTMLElement>('.ag-rich-select-field-input');
        expect(inputField?.classList.contains('ag-hidden')).toBe(true);

        await commitByClick(popup, 'Beta');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Beta'));
    });

    // 10. highlightMatch marks matched substrings in filtered results.
    test('highlightMatch wraps the matched substring in the rendered rows', async () => {
        const api = await createGrid({
            columnDefs: [
                baseColDef({
                    values: ['Apple', 'Apricot', 'Banana'],
                    filterList: true,
                    searchType: 'match',
                    highlightMatch: true,
                }),
            ],
            rowData: [{ id: '0', a: 'Apple' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        pressKey(gridDiv, 'A');
        pressKey(gridDiv, 'p');

        await waitFor(() => expect(popup.querySelector('.ag-rich-select-row-text-highlight')?.textContent).toBe('Ap'));
    });

    // 11. Clicking outside the picker closes it.
    test('clicking outside the picker closes it', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef()],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await openEditor(api, gridDiv, 0, 'a');
        expect(gridDiv.querySelector('.ag-rich-select-list')).not.toBeNull();

        // A real click on an element outside the picker collapses it.
        const outside = document.createElement('button');
        document.body.appendChild(outside);
        try {
            await userEvent.click(outside);
            await waitFor(() => expect(gridDiv.querySelector('.ag-rich-select-list')).toBeNull());
        } finally {
            outside.remove();
        }
    });

    test('null initial value focuses the first row without selecting it', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef()],
            rowData: [{ id: '0', a: null }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        await waitFor(() => expect(getRows(popup).length).toBeGreaterThan(0));
        expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Alpha');
        expect(getRows(popup).some((row) => row.classList.contains('ag-rich-select-row-selected'))).toBe(false);

        await commitByClick(popup, 'Alpha');
        await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Alpha'));
    });

    // 13. Navigation keys while the picker is open drive the list, not grid cell navigation.
    test('arrow keys navigate the picker list and do not move the focused grid cell', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef({ values: ['Alpha', 'Beta', 'Gamma'], filterList: true })],
            rowData: [
                { id: '0', a: 'Alpha' },
                { id: '1', a: 'Beta' },
            ],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const popup = await openEditor(api, gridDiv, 0, 'a');

        pressKey(gridDiv, 'ArrowDown');
        pressKey(gridDiv, 'ArrowDown');
        await asyncSetTimeout(0);

        // Highlight moved within the list; the editing cell is still row 0 (grid did not navigate).
        expect(getHighlightedRow(popup)).toBeTruthy();
        const editingCells = api.getEditingCells();
        expect(editingCells).toHaveLength(1);
        expect(editingCells[0].rowIndex).toBe(0);
    });

    // 14. enterNavigatesVerticallyAfterEdit: committing a rich-select edit with Enter moves
    // focus like the default Text Cell Editor, without loosening the general gate that keeps
    // click / focus-loss commits from navigating.
    describe('enterNavigatesVerticallyAfterEdit', () => {
        const twoRows = [
            { id: '0', a: 'Alpha' },
            { id: '1', a: 'Beta' },
        ];

        test('Enter commit moves focus to the cell below when the option is on', async () => {
            const api = await createGrid({
                columnDefs: [baseColDef()],
                rowData: twoRows,
                getRowId: (p) => p.data.id,
                enterNavigatesVerticallyAfterEdit: true,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;

            api.setFocusedCell(0, 'a');
            await openEditor(api, gridDiv, 0, 'a');

            pressKey(gridDiv, 'Enter');

            await waitFor(() => expect(api.getFocusedCell()?.rowIndex).toBe(1));
        });

        test('Shift+Enter commit moves focus to the cell above when the option is on', async () => {
            const api = await createGrid({
                columnDefs: [baseColDef()],
                rowData: twoRows,
                getRowId: (p) => p.data.id,
                enterNavigatesVerticallyAfterEdit: true,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;

            api.setFocusedCell(1, 'a');
            await openEditor(api, gridDiv, 1, 'a');

            const wrapper = gridDiv.querySelector<HTMLElement>('.ag-picker-field-wrapper')!;
            fireEvent.keyDown(wrapper, { key: 'Enter', shiftKey: true });

            await waitFor(() => expect(api.getFocusedCell()?.rowIndex).toBe(0));
        });

        test('Enter commit does not move focus when the option is off (default)', async () => {
            const api = await createGrid({
                columnDefs: [baseColDef()],
                rowData: twoRows,
                getRowId: (p) => p.data.id,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;

            api.setFocusedCell(0, 'a');
            await openEditor(api, gridDiv, 0, 'a');

            pressKey(gridDiv, 'Enter');

            await waitFor(() => expect(api.getEditingCells()).toHaveLength(0));
            expect(api.getFocusedCell()?.rowIndex).toBe(0);
        });

        test('a non-Enter (click) commit does not navigate even when the option is on', async () => {
            const api = await createGrid({
                columnDefs: [baseColDef()],
                rowData: twoRows,
                getRowId: (p) => p.data.id,
                enterNavigatesVerticallyAfterEdit: true,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;

            api.setFocusedCell(0, 'a');
            const popup = await openEditor(api, gridDiv, 0, 'a');

            await commitByClick(popup, 'Beta');

            await waitFor(() => expect(api.getEditingCells()).toHaveLength(0));
            expect(getAllRows(api)[0].data.a).toBe('Beta');
            expect(api.getFocusedCell()?.rowIndex).toBe(0);
        });
    });

    // Opening and closing without picking must leave the stored value alone, so a `parseValue`
    // supplied for committed picks does not rewrite it.
    test('an untouched editor commits the stored value without running parseValue', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef({ parseValue: (v: unknown) => `${String(v)}!` })],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await openEditor(api, gridDiv, 0, 'a');

        api.stopEditing();
        await waitFor(() => expect(api.getEditingCells()).toHaveLength(0));
        expect(getAllRows(api)[0].data.a).toBe('Alpha');
    });

    // `setDataValue(..., 'edit')` hands the editor a model value, and the widget normalises an
    // `undefined` push to `null`, so the seed has to be what was pushed rather than what it holds.
    test('an undefined value pushed into an open editor commits as undefined', async () => {
        const api = await createGrid({
            columnDefs: [baseColDef()],
            rowData: [{ id: '0', a: 'Alpha' }],
            getRowId: (p) => p.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await openEditor(api, gridDiv, 0, 'a');

        getAllRows(api)[0].setDataValue('a', undefined, 'edit');
        api.stopEditing();
        await waitFor(() => expect(api.getEditingCells()).toHaveLength(0));
        expect(getAllRows(api)[0].data.a).toBeUndefined();
    });

    // With `allowTyping` off and no `searchType`, typing moves the highlight like the grid's other dropdowns.
    describe('typing without allowTyping', () => {
        const ANIMALS = ['Ant', 'Lemur', 'Lion', 'Llama', 'Lynx'];

        afterEach(() => vi.useRealTimers());

        const openWithValues = async (values: string[], value: string, params: object = {}) => {
            const api = await createGrid({
                columnDefs: [baseColDef({ values, ...params })],
                rowData: [{ id: '0', a: value }],
                getRowId: (p) => p.data.id,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;
            const popup = await openEditor(api, gridDiv, 0, 'a');
            const type = (text: string) => {
                for (const key of text) {
                    pressKey(gridDiv, key);
                }
            };
            const highlighted = () => getHighlightedRow(popup)?.textContent?.trim();
            return { type, highlighted };
        };

        test('the same character cycles through matching values and wraps round', async () => {
            const { type, highlighted } = await openWithValues(ANIMALS, 'Ant');

            const visited: (string | undefined)[] = [];
            for (let i = 0; i < 5; ++i) {
                type('l');
                visited.push(highlighted());
            }

            expect(visited).toEqual(['Lemur', 'Lion', 'Llama', 'Lynx', 'Lemur']);
        });

        test('a repeated character followed by another matches the combined text', async () => {
            const { type, highlighted } = await openWithValues(ANIMALS, 'Ant');

            type('ll');
            expect(highlighted()).toBe('Lion');

            type('a');
            expect(highlighted()).toBe('Llama');
        });

        test('typed text matches the start of a value, ignoring case, accents and leading spaces', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            const { type, highlighted } = await openWithValues(['Cambodia', '  Chad', 'Côte d’Ivoire'], 'Cambodia');

            type('CHA');
            expect(highlighted()).toBe('Chad');

            vi.setSystemTime(Date.now() + 1001);
            type('co');
            expect(highlighted()).toBe('Côte d’Ivoire');
        });

        test('the highlight stays put when no value starts with the typed text', async () => {
            const { type, highlighted } = await openWithValues(ANIMALS, 'Lion');

            type('q');

            expect(highlighted()).toBe('Lion');
        });

        test('characters combine while each pause is within one second', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            const { type, highlighted } = await openWithValues(['Bisque', 'Black', 'Blue'], 'Bisque');

            type('b');
            vi.setSystemTime(Date.now() + 999);
            type('l');
            vi.setSystemTime(Date.now() + 999);
            type('u');
            expect(highlighted()).toBe('Blue');

            vi.setSystemTime(Date.now() + 1001);
            type('b');
            expect(highlighted()).toBe('Bisque');
        });

        test('an explicit searchDebounceDelay sets the longest pause that combines characters', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            const { type, highlighted } = await openWithValues(['Bisque', 'Black', 'Blue'], 'Bisque', {
                searchDebounceDelay: 200,
            });

            type('b');
            vi.setSystemTime(Date.now() + 201);
            type('lu');

            expect(highlighted()).toBe('Black');
        });

        test('Space continues the typed text in a single-select editor', async () => {
            const { type, highlighted } = await openWithValues(['Newark', 'New York', 'New Delhi'], 'Newark');

            type('new d');

            expect(highlighted()).toBe('New Delhi');
        });

        test('the character that starts editing begins the typed text', async () => {
            const api = await createGrid({
                columnDefs: [baseColDef({ values: ANIMALS })],
                rowData: [{ id: '0', a: 'Ant' }],
                getRowId: (p) => p.data.id,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;
            api.setFocusedCell(0, 'a');
            api.startEditingCell({ rowIndex: 0, colKey: 'a', key: 'l' });
            const highlighted = () => gridDiv.querySelector('.ag-rich-select-row-highlighted')?.textContent?.trim();
            await waitFor(() => expect(highlighted()).toBe('Lemur'));

            pressKey(gridDiv, 'l');

            expect(highlighted()).toBe('Lion');
        });

        describe('with values from a Promise', () => {
            const COLOURS = ['Ant', 'Blue', 'Bloom'];

            const startEditingWithKey = async (values: () => Promise<string[]>, key: string) => {
                const api = await createGrid({
                    columnDefs: [baseColDef({ values })],
                    rowData: [{ id: '0', a: 'Ant' }],
                    getRowId: (p) => p.data.id,
                });
                const gridDiv = getGridElement(api)! as HTMLElement;
                api.setFocusedCell(0, 'a');
                api.startEditingCell({ rowIndex: 0, colKey: 'a', key });
                const highlighted = () => gridDiv.querySelector('.ag-rich-select-row-highlighted')?.textContent?.trim();
                return { gridDiv, highlighted };
            };

            test('the character that starts editing applies once the values load', async () => {
                let resolveValues!: (values: string[]) => void;
                const { gridDiv, highlighted } = await startEditingWithKey(
                    () => new Promise<string[]>((resolve) => (resolveValues = resolve)),
                    'b'
                );
                await waitFor(() => expect(gridDiv.querySelector('.ag-rich-select-list')).not.toBeNull());

                resolveValues(COLOURS);
                await waitFor(() => expect(highlighted()).toBe('Blue'));

                pressKey(gridDiv, 'l');
                expect(highlighted()).toBe('Blue');
            });

            test('the character that starts editing applies when the values load before the list opens', async () => {
                const { gridDiv, highlighted } = await startEditingWithKey(() => Promise.resolve(COLOURS), 'b');

                await waitFor(() => expect(highlighted()).toBe('Blue'));

                pressKey(gridDiv, 'l');
                expect(highlighted()).toBe('Blue');
            });

            test('characters typed while the values load combine with the one that starts editing', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                let resolveValues!: (values: string[]) => void;
                const { gridDiv, highlighted } = await startEditingWithKey(
                    () => new Promise<string[]>((resolve) => (resolveValues = resolve)),
                    'b'
                );
                await waitFor(() => expect(gridDiv.querySelector('.ag-rich-select-list')).not.toBeNull());

                pressKey(gridDiv, 'l');
                pressKey(gridDiv, 'o');
                vi.setSystemTime(Date.now() + 2000);
                resolveValues(COLOURS);

                await waitFor(() => expect(highlighted()).toBe('Bloom'));
            });

            test('characters typed into an open list apply once the values load', async () => {
                let resolveValues!: (values: string[]) => void;
                const api = await createGrid({
                    columnDefs: [
                        baseColDef({ values: () => new Promise<string[]>((resolve) => (resolveValues = resolve)) }),
                    ],
                    rowData: [{ id: '0', a: 'Newark' }],
                    getRowId: (p) => p.data.id,
                });
                const gridDiv = getGridElement(api)! as HTMLElement;
                const popup = await openEditor(api, gridDiv, 0, 'a');

                for (const key of 'new d') {
                    pressKey(gridDiv, key);
                }
                resolveValues(['Newark', 'New York', 'New Delhi']);

                await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('New Delhi'));
            });

            test('the pause after a character typed while the values load is timed from its key press', async () => {
                vi.useFakeTimers({ toFake: ['Date'] });
                let resolveValues!: (values: string[]) => void;
                const api = await createGrid({
                    columnDefs: [
                        baseColDef({ values: () => new Promise<string[]>((resolve) => (resolveValues = resolve)) }),
                    ],
                    rowData: [{ id: '0', a: 'Ant' }],
                    getRowId: (p) => p.data.id,
                });
                const gridDiv = getGridElement(api)! as HTMLElement;
                const popup = await openEditor(api, gridDiv, 0, 'a');
                const highlighted = () => getHighlightedRow(popup)?.textContent?.trim();

                pressKey(gridDiv, 'b');
                vi.setSystemTime(Date.now() + 900);
                resolveValues(['Ant', 'Bloom', 'Lemur']);
                await waitFor(() => expect(highlighted()).toBe('Bloom'));

                vi.setSystemTime(Date.now() + 200);
                pressKey(gridDiv, 'l');

                expect(highlighted()).toBe('Lemur');
            });
        });

        test('an explicit searchType keeps its own search', async () => {
            const { type, highlighted } = await openWithValues(ANIMALS, 'Ant', { searchType: 'match' });

            type('ll');

            expect(highlighted()).toBe('Llama');
        });
    });

    describe('asynchronous filtering', () => {
        const typeSearch = async (gridDiv: HTMLElement, text: string): Promise<void> => {
            const input = gridDiv.querySelector<HTMLInputElement>('.ag-rich-select-field-input input')!;
            input.focus();
            await userEvent.clear(input);
            await userEvent.type(input, text);
        };

        test('search results highlight the first match, and Enter commits it', async () => {
            const values = ({ search }: { search?: string }) =>
                new Promise<string[]>((resolve) =>
                    setTimeout(() => resolve(['English', 'Spanish', 'French'].filter((v) => v.includes(search ?? ''))))
                );
            const api = await createGrid({
                columnDefs: [
                    baseColDef({
                        values,
                        allowTyping: true,
                        filterList: true,
                        filterListAsync: true,
                        searchDebounceDelay: 0,
                    }),
                ],
                rowData: [{ id: '0', a: 'English' }],
                getRowId: (p) => p.data.id,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;
            const popup = await openEditor(api, gridDiv, 0, 'a');

            await typeSearch(gridDiv, 'an');

            await waitFor(() => expect(getRowLabels(popup)).toEqual(['Spanish']));
            await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Spanish'));

            await userEvent.keyboard('{Enter}');
            await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Spanish'));
        });

        test('paged search results replace the highlight of the current value with the first match', async () => {
            const dataset = Array.from({ length: 100 }, (_, i) => `Item-${i + 1}`);
            const valuesPage = ({ search, startRow, endRow }: { search: string; startRow: number; endRow: number }) =>
                new Promise((resolve) =>
                    setTimeout(() => {
                        const filtered = dataset.filter((v) => v.includes(search));
                        resolve({ values: filtered.slice(startRow, endRow), lastRow: filtered.length });
                    })
                );
            const api = await createGrid({
                columnDefs: [
                    {
                        field: 'a',
                        editable: true,
                        cellEditor: 'agRichSelectCellEditor',
                        cellEditorParams: {
                            valuesPage,
                            valuesPageSize: 80,
                            // the current value, Item-61, opens at index 40 of the first page
                            valuesPageInitialStartRow: () => 20,
                            allowTyping: true,
                            filterList: true,
                            filterListAsync: true,
                            searchDebounceDelay: 0,
                        },
                    },
                ],
                rowData: [{ id: '0', a: 'Item-61' }],
                getRowId: (p) => p.data.id,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;
            const popup = await openEditor(api, gridDiv, 0, 'a');
            await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Item-61'));

            // 19 matches, so none sits at the current value's index 40
            await typeSearch(gridDiv, '7');

            await waitFor(() => expect(getRowLabels(popup)[0]).toBe('Item-7'));
            await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Item-7'));

            await userEvent.keyboard('{ArrowDown}');
            await waitFor(() => expect(getHighlightedRow(popup)?.textContent?.trim()).toBe('Item-17'));

            await userEvent.keyboard('{Enter}');
            await waitFor(() => expect(getAllRows(api)[0].data.a).toBe('Item-17'));
        });
    });
});
