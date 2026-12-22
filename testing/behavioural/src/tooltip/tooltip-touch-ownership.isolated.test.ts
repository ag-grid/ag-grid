import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { TestGridsManager, getVisibleTooltips } from 'ag-test-utils';

import { AllCommunityModule, getGridElement } from 'ag-grid-community';
import type { GetDetailRowDataParams, GridApi, ICellEditorComp, ICellRendererComp } from 'ag-grid-community';
import { ContextMenuModule, MasterDetailModule } from 'ag-grid-enterprise';

vi.mock(import('ag-stack'), async (importOriginal) => ({
    ...(await importOriginal()),
    _isIOSUserAgent: () => true,
}));

describe('Tooltip touch ownership', () => {
    const grids = new TestGridsManager({ modules: [AllCommunityModule, ContextMenuModule, MasterDetailModule] });

    afterEach(() => {
        grids.reset();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    function touchEvent(
        target: HTMLElement,
        type: 'touchstart' | 'touchend' | 'touchcancel',
        identifier = 1
    ): TouchEvent {
        const touch = new Touch({ identifier, target, clientX: 5, clientY: 5 });
        const event = new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === 'touchstart' ? [touch] : [],
            changedTouches: [touch],
        });
        target.dispatchEvent(event);
        return event;
    }

    test('a long press on a checkbox cell being edited shows its validation error', async () => {
        const api = await grids.createGridAndWait('checkbox-editor-touch', {
            tooltipShowMode: 'standard',
            columnDefs: [
                {
                    field: 'done',
                    tooltip: true,
                    editable: true,
                    cellEditor: 'agCheckboxCellEditor',
                    cellEditorParams: { getValidationErrors: () => ['Rejected'] },
                },
            ],
            rowData: [{ done: true }],
            suppressContextMenu: true,
        });
        api.startEditingCell({ rowIndex: 0, colKey: 'done' });
        const cell = await waitFor(() => {
            const element = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell-inline-editing');
            expect(element).not.toBeNull();
            return element!;
        });
        vi.useFakeTimers();
        touchEvent(cell, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Rejected']);
        touchEvent(cell, 'touchend');
    });

    test('a long press on a validation element outside the grid is not redirected by a second touch in the grid', async () => {
        const input = document.body.appendChild(document.createElement('input'));
        onTestFinished(() => input.remove());
        class Editor implements ICellEditorComp {
            private readonly eGui = document.createElement('div');
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public getValue(): string {
                return 'Bad';
            }
            public getValidationErrors(): string[] {
                return ['Rejected'];
            }
            public getValidationElement(): HTMLElement {
                return input;
            }
        }
        const api = await grids.createGridAndWait('overlapping-touches', {
            columnDefs: [{ field: 'edited', editable: true, cellEditor: Editor }, { field: 'other' }],
            rowData: [{ edited: 'First', other: 'Second' }],
            suppressContextMenu: true,
        });
        api.startEditingCell({ rowIndex: 0, colKey: 'edited' });
        const other = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell[col-id="other"]')!;
        vi.useFakeTimers();
        touchEvent(input, 'touchstart');
        touchEvent(other, 'touchstart', 2);
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Rejected']);
        touchEvent(input, 'touchend');
        touchEvent(other, 'touchend', 2);
    });

    test.each([
        ['open', 'open', false],
        ['closed', 'closed', false],
        ['nested closed', 'closed', true],
        ['closed in open', 'open', true],
    ] as const)(
        'a long press in a grid inside a %s shadow root shows the tooltip, which a later touch keeps only on the tooltip',
        async (mode, outerMode, nested) => {
            const host = document.body.appendChild(document.createElement('div'));
            onTestFinished(() => host.remove());
            const shadowRoot = host.attachShadow({ mode: outerMode });
            const innerHost = nested ? shadowRoot.appendChild(document.createElement('div')) : null;
            const gridRoot = innerHost ? innerHost.attachShadow({ mode: 'closed' }) : shadowRoot;
            const gridDiv = gridRoot.appendChild(document.createElement('div'));
            await grids.createGridAndWait(gridDiv, {
                columnDefs: [{ field: 'value', tooltip: true }],
                rowData: [{ value: 'First' }],
                tooltipShowMode: 'standard',
                suppressContextMenu: true,
            });
            const cell = await waitFor(() => {
                const element = gridDiv.querySelector<HTMLElement>('.ag-cell');
                expect(element).not.toBeNull();
                return element!;
            });
            vi.useFakeTimers();
            touchEvent(cell, 'touchstart');
            await vi.advanceTimersByTimeAsync(600);
            const texts = () => Array.from(gridDiv.querySelectorAll('.ag-tooltip'), (tooltip) => tooltip.textContent);
            expect(texts()).toEqual(['First']);
            touchEvent(cell, 'touchend');

            // A closed root retargets a touch to its host, so its position places it; an open one's path names it.
            const tooltip = gridDiv.querySelector<HTMLElement>('.ag-tooltip')!;
            const box = vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 30));
            const open = mode === 'open';
            // a document listener sees the outermost closed host in place of the tooltip
            const closedHost = outerMode === 'open' && innerHost ? innerHost : host;
            const onTooltip = open ? tooltip : closedHost;
            touchEvent(onTooltip, 'touchstart', 2);
            touchEvent(onTooltip, 'touchend', 2);
            await vi.advanceTimersByTimeAsync(1000);
            expect(texts()).toEqual(['First']);
            // an element of the open root laid over the tooltip's box, or a touch beside the box in a closed one
            const offTooltip = open ? gridRoot.appendChild(document.createElement('div')) : closedHost;
            if (!open) {
                box.mockReturnValue(new DOMRect(50, 50, 100, 30));
            }
            touchEvent(offTooltip, 'touchstart', 3);
            await vi.advanceTimersByTimeAsync(1000);
            expect(texts()).toEqual([]);
            touchEvent(offTooltip, 'touchend', 3);

            // a touch outside every shadow root is placed by its target, though it lands on the tooltip's box
            touchEvent(cell, 'touchstart', 4);
            await vi.advanceTimersByTimeAsync(600);
            touchEvent(cell, 'touchend', 4);
            expect(texts()).toEqual(['First']);
            const shownAgain = gridDiv.querySelector<HTMLElement>('.ag-tooltip')!;
            vi.spyOn(shownAgain, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 30));
            const outside = document.body.appendChild(document.createElement('div'));
            onTestFinished(() => outside.remove());
            touchEvent(outside, 'touchstart', 5);
            await vi.advanceTimersByTimeAsync(1000);
            expect(texts()).toEqual([]);
            touchEvent(outside, 'touchend', 5);
        }
    );

    test('a shadow-based renderer retains the cell tooltip', async () => {
        class ShadowRenderer implements ICellRendererComp {
            private readonly gui = document.createElement('div');

            init(): void {
                this.gui.attachShadow({ mode: 'open' }).innerHTML = '<span>Shadow content</span>';
            }

            getGui(): HTMLElement {
                return this.gui;
            }

            refresh(): boolean {
                return false;
            }
        }
        const api = await grids.createGridAndWait('shadow-renderer-tooltip', {
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true, cellRenderer: ShadowRenderer }],
            rowData: [{ value: 'Cell tooltip' }],
            suppressContextMenu: true,
        });
        const renderer = getGridElement(api)!.querySelector('.ag-cell-value > div')!;
        const content = renderer.shadowRoot!.querySelector('span')!;
        vi.useFakeTimers();
        touchEvent(content, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Cell tooltip']);
        touchEvent(content, 'touchend');
    });

    test.each([false, true])('the nested grid owns its long press (shadow root: %s)', async (shadow) => {
        let childGrid: HTMLElement;
        let childApi: GridApi;
        class NestedGrid implements ICellRendererComp {
            private readonly gui = document.createElement('div');

            init(): void {
                childGrid = document.createElement('div');
                const root = shadow ? this.gui.attachShadow({ mode: 'open' }) : this.gui;
                root.appendChild(childGrid);
                childApi = grids.createGrid(childGrid, {
                    columnDefs: [{ field: 'value', tooltip: true }],
                    rowData: [{ value: 'Child tooltip' }],
                    tooltipShowDelay: 0,
                    getContextMenuItems: () => [{ name: 'Child menu' }],
                });
            }

            getGui(): HTMLElement {
                return this.gui;
            }

            refresh(): boolean {
                return false;
            }
        }
        await grids.createGridAndWait('parent-grid', {
            columnDefs: [{ field: 'value', tooltip: true, cellRenderer: NestedGrid }],
            rowData: [{ value: 'Parent tooltip' }],
            getContextMenuItems: () => [{ name: 'Parent menu' }],
        });
        const child = await waitFor(() => {
            const element = childGrid.querySelector<HTMLElement>('.ag-cell');
            expect(element).not.toBeNull();
            return element!;
        });
        vi.useFakeTimers();
        const root = childGrid!.getRootNode() as Document | ShadowRoot;
        touchEvent(child, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(root.querySelectorAll('.ag-menu')).toHaveLength(1);
        expect(root.querySelector('.ag-menu')).toHaveTextContent('Child menu');
        expect(root.querySelector('.ag-menu')).not.toHaveTextContent('Parent menu');
        expect(root.querySelectorAll('.ag-tooltip')).toHaveLength(0);
        expect(touchEvent(child, 'touchend').defaultPrevented).toBe(true);

        childApi!.hidePopupMenu();
        childApi!.setGridOption('suppressContextMenu', true);
        touchEvent(child, 'touchstart', 2);
        await vi.advanceTimersByTimeAsync(600);
        const tooltips = root.querySelectorAll('.ag-tooltip:not(.ag-tooltip-hiding)');
        expect(tooltips).toHaveLength(1);
        expect(tooltips[0]).toHaveTextContent('Child tooltip');
        expect(document.querySelector('.ag-menu')).toBeNull();
        touchEvent(child, 'touchend', 2);
    });

    test('touch compatibility hover does not block unrelated mouse or keyboard activation', async () => {
        const api = await grids.createGridAndWait('touch-compatibility', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }, { value: 'Second' }],
            suppressContextMenu: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const [first, second] = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell');
        vi.useFakeTimers();
        touchEvent(first, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips()[0]).toHaveTextContent('First');
        touchEvent(first, 'touchend');
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        first.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()).toHaveLength(0);

        second.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Second');
        const button = document.createElement('button');
        const activate = vi.fn();
        button.addEventListener('click', activate);
        document.body.appendChild(button);
        try {
            button.click();
            button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
            expect(activate).toHaveBeenCalledTimes(2);
        } finally {
            button.remove();
        }
    });

    test.each([false, true])(
        'a tap suppresses compatibility hover only for its source (shadow root: %s)',
        async (shadow) => {
            const api = await grids.createGridAndWait('tap-compatibility', {
                tooltipShowMode: 'standard',
                columnDefs: [
                    {
                        field: 'value',
                        tooltip: true,
                        cellRenderer: () => {
                            const host = document.createElement('div');
                            const root = shadow ? host.attachShadow({ mode: 'open' }) : host;
                            root.innerHTML = '<span>Touch content</span>';
                            return host;
                        },
                    },
                ],
                rowData: [{ value: 'First' }, { value: 'Second' }],
                suppressContextMenu: true,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const [first, second] = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell');
            const renderer = first.querySelector('.ag-cell-value > div')!;
            const content = (renderer.shadowRoot ?? renderer).querySelector('span')!;
            vi.useFakeTimers();
            touchEvent(content, 'touchstart');
            touchEvent(content, 'touchend');
            first.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()).toHaveLength(0);

            second.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent('Second');
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            await vi.advanceTimersByTimeAsync(800);
            first.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent('First');
        }
    );

    test.each(['touchend', 'touchcancel'] as const)(
        'compatibility hover is measured from the %s of a press held past the window',
        async (end) => {
            const api = await grids.createGridAndWait('long-press-compatibility', {
                tooltipShowMode: 'standard',
                columnDefs: [{ field: 'value', tooltip: true }],
                rowData: [{ value: 'First' }, { value: 'Second' }],
                suppressContextMenu: true,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const [first, second] = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell');
            vi.useFakeTimers();
            first.addEventListener(end, (event) => event.stopPropagation());
            touchEvent(first, 'touchstart');
            await vi.advanceTimersByTimeAsync(1000);
            expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['First']);
            touchEvent(first, end);
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()).toHaveLength(0);

            first.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()).toHaveLength(0);

            second.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent('Second');
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            await vi.advanceTimersByTimeAsync(800);
            first.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent('First');
        }
    );

    test('a touch beside the cells shows no earlier tooltip and holds back no hover', async () => {
        const api = await grids.createGridAndWait('touch-beside-cells', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }, { value: 'Second' }],
            tooltipShowMode: 'standard',
            suppressContextMenu: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const visibleText = () => getVisibleTooltips().map((tooltip) => tooltip.textContent);
        const [first, second] = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell');
        vi.useFakeTimers();
        touchEvent(first, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(visibleText()).toEqual(['First']);
        touchEvent(first, 'touchend');
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await vi.advanceTimersByTimeAsync(1000);

        const rows = first.closest<HTMLElement>('.ag-row')!.parentElement!;
        touchEvent(rows, 'touchstart', 2);
        await vi.advanceTimersByTimeAsync(600);
        expect(visibleText()).toEqual([]);
        touchEvent(rows, 'touchend', 2);

        second.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Second']);
    });

    test('a grid destroyed during a press leaves no listener on the document', async () => {
        const api = await grids.createGridAndWait('press-then-destroy', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }],
            suppressContextMenu: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        const add = vi.spyOn(document, 'addEventListener');
        const remove = vi.spyOn(document, 'removeEventListener');
        touchEvent(cell, 'touchstart');
        expect(add).toHaveBeenCalledWith('touchend', expect.any(Function), expect.anything());
        api.destroy();
        const left = add.mock.calls.filter(
            ([type, listener]) => !remove.mock.calls.some((removed) => removed[0] === type && removed[1] === listener)
        );
        expect(left.map(([type]) => type)).toEqual([]);
    });

    test('master/detail long press uses only the detail grid menu or tooltip', async () => {
        const getDetailMenuItems = vi.fn(() => [{ name: 'Detail menu' }]);
        const onDetailDataRendered = vi.fn();
        const api = await grids.createGridAndWait('master-detail-tooltips', {
            columnDefs: [{ field: 'name', cellRenderer: 'agGroupCellRenderer', tooltip: true }],
            rowData: [{ name: 'Alex' }],
            masterDetail: true,
            groupDefaultExpanded: 1,
            getContextMenuItems: () => [{ name: 'Master menu' }],
            detailCellRendererParams: {
                detailGridOptions: {
                    columnDefs: [{ field: 'sport', tooltip: true }],
                    suppressRowVirtualisation: true,
                    onFirstDataRendered: onDetailDataRendered,
                    getContextMenuItems: getDetailMenuItems,
                },
                getDetailRowData: (params: GetDetailRowDataParams) => params.successCallback([{ sport: 'Swimming' }]),
            },
        });
        await waitFor(() => expect(onDetailDataRendered).toHaveBeenCalledTimes(1));
        const cell = await waitFor(() => {
            const element = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell[col-id="sport"]');
            expect(element).not.toBeNull();
            return element!;
        });
        vi.useFakeTimers();
        touchEvent(cell, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(getDetailMenuItems).toHaveBeenCalledTimes(1);
        expect(document.querySelectorAll('.ag-menu')).toHaveLength(1);
        expect(document.querySelector('.ag-menu')).toHaveTextContent('Detail menu');
        expect(getVisibleTooltips()).toHaveLength(0);
        touchEvent(cell, 'touchend');
        const detailApi = api.getDetailGridInfo('detail_0')!.api!;
        detailApi.hidePopupMenu();
        detailApi.setGridOption('suppressContextMenu', true);
        touchEvent(cell, 'touchstart', 2);
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Swimming']);
        touchEvent(cell, 'touchend', 2);
    });

    test('suppressTouch prevents tooltip activation', async () => {
        const api = await grids.createGridAndWait('suppressed-touch', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }],
            suppressTouch: true,
            suppressContextMenu: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        vi.useFakeTimers();
        touchEvent(cell, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips()).toHaveLength(0);
        touchEvent(cell, 'touchend');
    });

    test.each([
        { removed: false, title: 'shows the cell tooltip', expected: ['First'] },
        {
            removed: true,
            title: 'shows no tooltip when its cell is destroyed before the press completes',
            expected: [],
        },
    ])('a long press that raised a native context menu event $title', async ({ removed, expected }) => {
        const api = await grids.createGridAndWait('long-press-destroyed-cell', {
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }, { value: 'Second' }],
            suppressContextMenu: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        expect(cell).toHaveTextContent('First');
        vi.useFakeTimers();
        touchEvent(cell, 'touchstart');
        cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        if (removed) {
            api.applyTransaction({ remove: [api.getDisplayedRowAtIndex(0)!.data] });
            await vi.advanceTimersByTimeAsync(0);
            expect(cell.isConnected).toBe(false);
        }
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(expected);
        touchEvent(cell, 'touchend');
    });

    test.each([false, true])('menu item long press supports an external popup parent: %s', async (external) => {
        const api = await grids.createGridAndWait('popup-menu-tooltip', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'First' }],
            popupParent: external ? document.body : undefined,
            tooltipTrigger: 'hover',
            getContextMenuItems: () => [{ name: 'Action', tooltip: 'Menu tooltip' }],
        });
        api.showContextMenu();
        const item = await waitFor(() => {
            const element = document.querySelector<HTMLElement>('.ag-menu-option');
            expect(element).not.toBeNull();
            return element!;
        });
        expect(getVisibleTooltips()).toHaveLength(0);
        vi.useFakeTimers();
        touchEvent(item, 'touchstart');
        await vi.advanceTimersByTimeAsync(600);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Menu tooltip']);
        touchEvent(item, 'touchend');
    });
});
