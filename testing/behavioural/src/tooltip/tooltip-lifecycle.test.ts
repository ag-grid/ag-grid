import { getByRole, queryAllByRole, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { AgPromise } from 'ag-stack';
import { TestGridsManager, fakeElementAttribute, getRegisteredTooltipSources, getVisibleTooltips } from 'ag-test-utils';

import { AllCommunityModule, enableDevValidations, getGridElement } from 'ag-grid-community';
import type {
    ColDef,
    ColGroupDef,
    GridApi,
    GridOptions,
    ICellEditorComp,
    ICellEditorParams,
    ICellRendererComp,
    ICellRendererParams,
    IHeaderComp,
    IHeaderGroupComp,
    IHeaderGroupParams,
    IHeaderParams,
    ITooltipComp,
    ITooltipParams,
    Params,
} from 'ag-grid-community';
import { ColumnMenuModule, ContextMenuModule, RowGroupingModule } from 'ag-grid-enterprise';

import { setTruncated } from './showModeTooltipTestUtils';

class InteractiveTooltip implements ITooltipComp {
    private readonly eGui = document.createElement('div');

    public init(params: ITooltipParams): void {
        const input = document.createElement('input');
        const button = document.createElement('button');
        button.textContent = String(params.value);
        this.eGui.append(input, button);
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }
}

describe('Tooltip lifecycle', () => {
    const gridMgr = new TestGridsManager({ modules: [AllCommunityModule] });

    afterEach(() => {
        gridMgr.reset();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    async function createGrid(options: GridOptions = {}, params?: Params) {
        const api = await gridMgr.createGridAndWait(
            'tooltip-lifecycle',
            {
                columnDefs: [{ field: 'value', tooltip: true }],
                rowData: [{ value: 'First' }, { value: 'Second' }],
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
                ...options,
            },
            params
        );
        const grid = getGridElement(api)!;
        const cells = grid.querySelectorAll<HTMLElement>('.ag-cell');
        vi.useFakeTimers();
        return { api, first: cells[0], second: cells[1] };
    }

    const enter = (element: HTMLElement) => element.dispatchEvent(new MouseEvent('mouseenter'));
    const leave = (element: HTMLElement) => element.dispatchEvent(new MouseEvent('mouseleave'));
    const visibleText = () => getVisibleTooltips().map((element) => element.textContent);

    test('a header crossed on the way from a tooltip shows its own, though the pointer rests on its empty sort indicator', async () => {
        const api = gridMgr.createGrid('grace-nested', {
            columnDefs: [
                { field: 'a', headerTooltip: 'A' },
                { field: 'b', headerTooltip: 'B' },
            ],
            rowData: [{ a: 1, b: 2 }],
            enableControlTooltips: true,
            tooltipShowDelay: 0,
            tooltipHideDelay: 100000,
            tooltipInteraction: true,
        });
        const grid = getGridElement(api)!;
        const headerA = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="a"]')!;
        const headerB = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
        vi.useFakeTimers();
        enter(headerA);
        await vi.advanceTimersByTimeAsync(10);
        expect(visibleText()).toEqual(['A']);

        headerA.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: headerB }));
        enter(headerB);
        enter(headerB.querySelector<HTMLElement>('.ag-sort-indicator-container')!);
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual(['B']);
    });

    test('a header entered from a header showing its tooltip shows its own, though the browser reports leaving it for its own text', async () => {
        const api = gridMgr.createGrid('leave-into-child', {
            columnDefs: [
                { field: 'a', headerTooltip: 'A' },
                { field: 'b', headerTooltip: 'B' },
            ],
            rowData: [{ a: 1, b: 2 }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const grid = getGridElement(api)!;
        const headerA = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="a"]')!;
        const headerB = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
        const textB = headerB.querySelector<HTMLElement>('.ag-header-cell-text')!;
        vi.useFakeTimers();
        enter(headerA);
        await vi.advanceTimersByTimeAsync(10);
        expect(visibleText()).toEqual(['A']);

        // The events Chrome dispatches as the pointer moves from header A onto header B's text.
        headerA.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: headerB }));
        headerB.dispatchEvent(new MouseEvent('mouseenter', { relatedTarget: headerA }));
        headerB.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: textB }));
        textB.dispatchEvent(new MouseEvent('mouseenter', { relatedTarget: headerB }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual(['B']);
    });

    test('a slow gap crossing protects its tooltip from an intervening source, but not sideways movement', async () => {
        const { api, first, second } = await createGrid();
        const viewport = getGridElement(api)!.querySelector<HTMLElement>('.ag-grid-viewport')!;
        vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 300));
        fakeElementAttribute('clientWidth', 800, '.ag-grid-viewport');
        fakeElementAttribute('clientHeight', 300, '.ag-grid-viewport');
        vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 200, 40));
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 100, 30));

        const point = { clientX: 130, clientY: 95 };
        first.dispatchEvent(new MouseEvent('mouseleave', point));
        second.dispatchEvent(new MouseEvent('mouseenter', point));
        document.dispatchEvent(new MouseEvent('mousemove', point));
        await vi.advanceTimersByTimeAsync(1500);
        expect(getVisibleTooltips()).toEqual([tooltip]);

        second.dispatchEvent(new MouseEvent('mousemove', { clientX: 290, clientY: 95, bubbles: true }));
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['Second']);
    });

    test('a header holds no tooltip source until its first hover or focus, which shows its tooltip', async () => {
        const api = await gridMgr.createGridAndWait(
            'tooltip-lifecycle-headers',
            {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    {
                        headerName: 'Group',
                        headerTooltip: 'Group tip',
                        children: [{ field: 'value', headerTooltip: 'Value tip', filter: true, floatingFilter: true }],
                    },
                    { field: 'left', pinned: 'left', headerTooltip: 'Left tip' },
                    { field: 'right', pinned: 'right', headerTooltip: 'Right tip' },
                ],
                autoGroupColumnDef: { headerTooltip: 'Auto tip' },
                rowSelection: { mode: 'multiRow' },
                selectionColumnDef: { headerTooltip: 'Selection tip' },
                rowData: [{ country: 'UK', value: 'One', left: 1, right: 2 }],
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [RowGroupingModule] }
        );
        const grid = getGridElement(api)!;
        const header = (selector: string) => grid.querySelector<HTMLElement>(selector)!;
        const headers: [string, HTMLElement][] = [
            ['Group tip', header('.ag-header-group-cell-with-group')],
            ['Value tip', header('.ag-header-cell:not(.ag-floating-filter)[col-id="value"]')],
            ['Left tip', header('.ag-header-cell[col-id="left"]')],
            ['Auto tip', header('.ag-header-cell[col-id="ag-Grid-AutoColumn"]')],
            ['Selection tip', header('.ag-header-cell[col-id="ag-Grid-SelectionColumn"]')],
            ['Right tip', header('.ag-header-cell[col-id="right"]')],
        ];
        const floatingFilter = header('.ag-floating-filter[col-id="value"]');
        const sources = () => headers.map(([tip, element]) => [tip, getRegisteredTooltipSources([element]).length]);
        vi.useFakeTimers();

        expect(sources()).toEqual(headers.map(([tip]) => [tip, 0]));
        expect(getRegisteredTooltipSources([floatingFilter])).toHaveLength(0);

        for (const [tip, element] of headers.slice(0, -1)) {
            enter(element);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual([tip]);
            leave(element);
            await vi.advanceTimersByTimeAsync(1000);
            expect(visibleText()).toEqual([]);
        }
        const right = headers[headers.length - 1][1];
        right.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(right).toHaveFocus();
        expect(visibleText()).toEqual(['Right tip']);
        expect(sources()).toEqual(headers.map(([tip]) => [tip, 1]));

        enter(floatingFilter);
        expect(getRegisteredTooltipSources([floatingFilter])).toHaveLength(0);
    });

    test('a header, floating filter or pagination button holds no tooltip source until its first hover, which shows it', async () => {
        const api = await gridMgr.createGridAndWait(
            'tooltip-lifecycle-buttons',
            {
                columnDefs: [
                    { field: 'menu', filter: true },
                    { field: 'floating', filter: true, floatingFilter: true },
                ],
                rowData: [{ menu: 1, floating: 2 }],
                pagination: true,
                columnMenu: 'new',
                enableControlTooltips: true,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ColumnMenuModule] }
        );
        const grid = getGridElement(api)!;
        const button = (selector: string) => grid.querySelector<HTMLElement>(selector)!;
        const buttons: [string, HTMLElement][] = [
            ['Open column menu', button('.ag-header-cell[col-id="menu"] .ag-header-cell-menu-button')],
            ['Open filter', button('.ag-header-cell[col-id="menu"] .ag-header-cell-filter-button')],
            ['Open filter', button('.ag-floating-filter[col-id="floating"] .ag-floating-filter-button-button')],
            ['Go to next page', getByRole(document.body, 'button', { name: 'Go to next page' })],
        ];
        vi.useFakeTimers();

        expect(buttons.map(([tip, element]) => [tip, element?.isConnected])).toEqual(
            buttons.map(([tip]) => [tip, true])
        );
        expect(buttons.map(([tip, element]) => [tip, getRegisteredTooltipSources([element]).length])).toEqual(
            buttons.map(([tip]) => [tip, 0])
        );
        for (const [tip, element] of buttons) {
            enter(element);
            await vi.advanceTimersByTimeAsync(0);
            expect({ tip, shown: visibleText(), sources: getRegisteredTooltipSources([element]).length }).toEqual({
                tip,
                shown: [tip],
                sources: 1,
            });
            leave(element);
            await vi.advanceTimersByTimeAsync(1000);
        }
    });

    test.each(['header', 'group'] as const)(
        'with browser tooltips a %s carries its title before any hover',
        async (kind) => {
            const api = await gridMgr.createGridAndWait('tooltip-lifecycle-header-title', {
                columnDefs: [
                    {
                        headerName: 'Group',
                        headerTooltip: 'Group tip',
                        children: [{ field: 'value', headerTooltip: 'Value tip' }],
                    },
                ],
                rowData: [{ value: 'One' }],
                enableBrowserTooltips: true,
            });
            const selector = kind === 'header' ? '.ag-header-cell[col-id="value"]' : '.ag-header-group-cell-with-group';
            expect(getGridElement(api)!.querySelector(selector)).toHaveAttribute(
                'title',
                kind === 'header' ? 'Value tip' : 'Group tip'
            );
        }
    );

    // unsetComp ignores an earlier mount's comp, so a second setComp without an unset releases the first element.
    test.each([
        ['header', 'tooltip'],
        ['group', 'tooltip'],
        ['cell', 'tooltip'],
        ['header', 'title'],
        ['cell', 'title'],
    ] as const)(
        'a %s given a second element without an unset shows its %s on the new one and none on the old',
        async (kind, shown) => {
            const title = shown === 'title';
            const api = await gridMgr.createGridAndWait('tooltip-lifecycle-remount', {
                columnDefs: [
                    {
                        headerName: 'Group',
                        headerTooltip: 'Group tip',
                        // a title shows the label or value only once truncated
                        children: [
                            title ? { field: 'value' } : { field: 'value', headerTooltip: 'Value tip', tooltip: true },
                        ],
                    },
                ],
                rowData: [{ value: 'One' }],
                enableBrowserTooltips: title,
                tooltipShowMode: 'auto',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const selector = {
                header: '.ag-header-cell[col-id="value"]',
                group: '.ag-header-group-cell-with-group',
                cell: '.ag-cell[col-id="value"]',
            }[kind];
            const expected = { header: title ? 'Value' : 'Value tip', group: 'Group tip', cell: 'One' }[kind];
            const first = getGridElement(api)!.querySelector<HTMLElement>(selector)!;
            const second = document.createElement('div');
            if (title) {
                const textElements =
                    kind === 'cell' ? [first, second] : document.querySelectorAll<HTMLElement>('.ag-header-cell-text');
                for (const element of textElements) {
                    setTruncated(element, true);
                }
            }
            const shownOn = (element: HTMLElement) => (title ? element.getAttribute('title') : visibleText()[0]);
            const errors: unknown[] = [];
            const onError = (event: ErrorEvent) => errors.push(event.error);
            window.addEventListener('error', onError);
            onTestFinished(() => window.removeEventListener('error', onError));
            vi.useFakeTimers();
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            const onFirst = shownOn(first);
            leave(first);
            await vi.advanceTimersByTimeAsync(1000);
            const afterLeave = visibleText();

            const domData = Object.keys(first).find((key) => key.startsWith('__AG_'))!;
            first.after(second);
            if (kind === 'cell') {
                const cellCtrl = Reflect.get(first, domData).cellCtrl;
                second.className = 'ag-cell ag-cell-value';
                second.textContent = 'One';
                cellCtrl.setComp(Reflect.get(cellCtrl, 'comp'), second, undefined, undefined, false, false, undefined);
            } else {
                const headerCtrl = Reflect.get(first, domData).headerCtrl;
                const [eResize, eWrapper] = [document.createElement('div'), document.createElement('div')];
                headerCtrl.setComp(Reflect.get(headerCtrl, 'comp'), second, eResize, eWrapper, undefined);
            }
            enter(second);
            await vi.advanceTimersByTimeAsync(0);
            const onNew = shownOn(second);
            leave(second);
            await vi.advanceTimersByTimeAsync(1000);
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            expect({
                onFirst,
                afterLeave,
                onNew,
                onOld: {
                    visible: visibleText(),
                    title: first.getAttribute('title'),
                    sources: getRegisteredTooltipSources([first]).length,
                },
                errors,
            }).toEqual({
                onFirst: expected,
                afterLeave: [],
                onNew: expected,
                onOld: { visible: [], title: null, sources: 0 },
                errors: [],
            });
        }
    );

    // A header's own mouseenter listener fails after such a destroy on the base branch too, so its title row refreshes.
    test.each([
        ['a header', 'tooltip', 'hover'],
        ['a header', 'tooltip', 'focus'],
        ['a header', 'tooltip', 'title on refresh'],
        ['a header', 'display', 'hover'],
        ['a header', 'display', 'focus'],
        ['a cell', 'tooltip', 'hover'],
        ['a cell', 'tooltip', 'focus'],
        ['a cell', 'tooltip', 'title on hover'],
        ['a cell', 'tooltip', 'title on refresh'],
        ['a cell', 'display', 'hover'],
        ['a cell', 'display', 'focus'],
    ] as const)(
        '%s whose %s callback destroys it as its tooltip resolves (%s) shows nothing and throws nothing',
        async (kind, callback, trigger) => {
            let armed = false;
            let destroyed = false;
            let callsOnceDestroyed = 0;
            const destroyOnce = () => {
                if (destroyed) {
                    callsOnceDestroyed++;
                } else if (armed) {
                    destroyed = true;
                    api.setGridOption('columnDefs', [{ field: 'other' }]);
                }
            };
            const tooltip = () => {
                destroyOnce();
                return 'Tip';
            };
            // A display callback lets the tooltip show after destroying its source.
            const display = () => {
                destroyOnce();
                return true;
            };
            const header = kind === 'a header';
            const byDisplay = callback === 'display';
            // A header component's own tooltip refreshes the title with its display callback.
            let setComponentTooltip: IHeaderParams['setTooltip'] | undefined;
            class TooltipHeader implements IHeaderComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderParams): void {
                    setComponentTooltip = params.setTooltip;
                    if (byDisplay) {
                        params.setTooltip('Tip', display);
                    }
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            class TooltipRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');
                public init(params: ICellRendererParams): void {
                    params.setTooltip('Tip', display);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            const api: GridApi = await gridMgr.createGridAndWait('tooltip-lifecycle-callback-destroys', {
                columnDefs: [
                    header
                        ? {
                              field: 'value',
                              headerTooltip: byDisplay ? undefined : tooltip,
                              headerComponent: TooltipHeader,
                          }
                        : byDisplay
                          ? { field: 'value', cellRenderer: TooltipRenderer }
                          : { field: 'value', tooltip },
                ],
                rowData: [{ value: 'One', other: 'Two' }],
                enableBrowserTooltips: trigger.startsWith('title'),
                tooltipTrigger: trigger === 'focus' ? 'focus' : 'hover',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const grid = getGridElement(api)!;
            const source = grid.querySelector<HTMLElement>(
                header ? '.ag-header-cell[col-id="value"]' : '.ag-cell[col-id="value"]'
            )!;
            const errors: unknown[] = [];
            const onError = (event: ErrorEvent) => errors.push(event.error);
            window.addEventListener('error', onError);
            onTestFinished(() => window.removeEventListener('error', onError));
            vi.useFakeTimers();
            enter(source);
            await vi.advanceTimersByTimeAsync(0);
            leave(source);
            await vi.advanceTimersByTimeAsync(1000);

            // A tooltip resolves as it shows after its delay, a title and a focus description at once.
            armed = trigger !== 'hover';
            if (trigger === 'focus') {
                source.focus();
            } else if (trigger === 'title on refresh') {
                if (header) {
                    setComponentTooltip!('Tip', () => tooltip() !== null);
                } else {
                    api.refreshCells({ force: true });
                }
            } else {
                enter(source);
            }
            armed = true;
            await vi.advanceTimersByTimeAsync(0);
            // a later change to its detached text reaches no callback
            source.append('!');
            await vi.advanceTimersByTimeAsync(0);

            expect({
                destroyed: destroyed && !source.isConnected,
                errors,
                visible: visibleText(),
                callsOnceDestroyed,
                registered: getRegisteredTooltipSources([source]).length,
            }).toEqual({ destroyed: true, errors: [], visible: [], callsOnceDestroyed: 0, registered: 0 });
        }
    );

    test.each([
        ['a header whose label getter', '.ag-header-cell[col-id="value"]'],
        ['a full-width group row whose value formatter', '.ag-full-width-row'],
    ] as const)('%s destroys it as its component tooltip resolves runs no display callback', async (kind, selector) => {
        let armed = false;
        let destroyed = false;
        let displayCallsOnceDestroyed = 0;
        const display = () => {
            if (destroyed) {
                displayCallsOnceDestroyed++;
            }
            return true;
        };
        // `auto` compares the tooltip with the label and reads a group row's display, so resolving it runs these
        const destroyOnce = (value: unknown) => {
            if (armed && !destroyed) {
                destroyed = true;
                api.setGridOption('columnDefs', [{ field: 'other' }]);
            }
            return String(value);
        };
        let setTooltip: ((value: string, shouldDisplayTooltip?: () => boolean) => void) | undefined;
        class TooltipComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams | ICellRendererParams): void {
                setTooltip = params.setTooltip;
                setTooltip!('Tip', display);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }
        const api: GridApi = await gridMgr.createGridAndWait(
            'tooltip-lifecycle-label-destroys',
            {
                columnDefs: [
                    kind === 'a header whose label getter'
                        ? {
                              field: 'value',
                              headerComponent: TooltipComp,
                              headerValueGetter: () => destroyOnce('Value'),
                          }
                        : { field: 'value', rowGroup: true, hide: true, valueFormatter: (p) => destroyOnce(p.value) },
                ],
                rowData: [{ value: 'One', other: 'Two' }],
                groupDisplayType: 'groupRows',
                groupRowRenderer: TooltipComp,
                enableBrowserTooltips: true,
                tooltipShowMode: 'auto',
            },
            { modules: [RowGroupingModule] }
        );
        const source = getGridElement(api)!.querySelector<HTMLElement>(selector)!;
        const errors: unknown[] = [];
        const onError = (event: ErrorEvent) => errors.push(event.error);
        window.addEventListener('error', onError);
        onTestFinished(() => window.removeEventListener('error', onError));
        // a refresh, as the header's own hover listener fails after such a destroy on the base branch too
        armed = true;
        setTooltip!('Tip', display);
        expect({ destroyed: destroyed && !source.isConnected, errors, displayCallsOnceDestroyed }).toEqual({
            destroyed: true,
            errors: [],
            displayCallsOnceDestroyed: 0,
        });
    });

    test('a cell whose tooltip callback destroys it as its tooltip resolves for the first time leaves no source or listener on its element', async () => {
        let armed = false;
        let destroyed = false;
        let callsOnceDestroyed = 0;
        const tooltip = () => {
            if (destroyed) {
                callsOnceDestroyed++;
            } else if (armed) {
                destroyed = true;
                api.destroy();
            }
            return 'Tip';
        };
        const api: GridApi = await gridMgr.createGridAndWait('tooltip-lifecycle-first-resolve-destroys', {
            columnDefs: [{ field: 'value', tooltip }],
            rowData: [{ value: 'Seed' }],
            enableBrowserTooltips: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const errors: unknown[] = [];
        const onError = (event: ErrorEvent) => errors.push(event.error);
        window.addEventListener('error', onError);
        onTestFinished(() => window.removeEventListener('error', onError));
        vi.useFakeTimers();

        // With browser tooltips a cell resolves its tooltip as it renders; its new element is read from those created.
        const created: HTMLElement[] = [];
        const createElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((...args: Parameters<typeof createElement>) => {
            const element = createElement(...args);
            created.push(element);
            return element;
        });
        armed = true;
        api.applyTransaction({ add: [{ value: 'One' }] });
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(0);

        const cells = created.filter((element) => element.matches('.ag-cell'));
        // a later hover or focus of the detached element reaches no callback
        for (const cell of cells) {
            enter(cell);
            cell.dispatchEvent(new FocusEvent('focusin'));
        }
        await vi.advanceTimersByTimeAsync(1000);
        expect({
            destroyed,
            errors,
            cells: cells.map((cell) => ({
                text: cell.textContent,
                connected: cell.isConnected,
                sources: getRegisteredTooltipSources([cell]).length,
            })),
            callsOnceDestroyed,
            visible: visibleText(),
        }).toEqual({
            destroyed: true,
            errors: [],
            cells: [{ text: 'One', connected: false, sources: 0 }],
            callsOnceDestroyed: 0,
            visible: [],
        });
    });

    test('leaving the gap into blank space dismisses the tooltip', async () => {
        const { api, first } = await createGrid();
        const viewport = getGridElement(api)!.querySelector<HTMLElement>('.ag-grid-viewport')!;
        vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 300));
        fakeElementAttribute('clientWidth', 800, '.ag-grid-viewport');
        fakeElementAttribute('clientHeight', 300, '.ag-grid-viewport');
        vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 200, 40));
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 150, 100, 30));
        first.dispatchEvent(new MouseEvent('mouseleave', { clientX: 130, clientY: 145 }));
        await vi.advanceTimersByTimeAsync(1500);
        expect(getVisibleTooltips()).toEqual([tooltip]);
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 700, clientY: 145 }));
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
    });

    test('live select-all refresh preserves gap tracking until the pointer leaves', async () => {
        const { api } = await createGrid({
            enableControlTooltips: true,
            rowSelection: { mode: 'multiRow' },
        });
        const source = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-select-all')!;
        vi.spyOn(source, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 20, 20));
        enter(source);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(140, 100, 100, 30));
        source.dispatchEvent(new MouseEvent('mouseleave', { clientX: 125, clientY: 110 }));
        await vi.advanceTimersByTimeAsync(1500);
        expect(getVisibleTooltips()).toEqual([tooltip]);

        api.selectAll();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Deselect all rows']);
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 700, clientY: 110 }));
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
    });

    test.each(['hover', 'focus', 'hoverOrFocus'] as const)(
        '%s tooltips describe the source without changing its accessible name',
        async (tooltipTrigger) => {
            const { first } = await createGrid({
                columnDefs: [{ field: 'value', tooltip: () => 'Tooltip for First' }],
                tooltipTrigger,
            });
            if (tooltipTrigger === 'hover') {
                enter(first);
            } else {
                first.focus();
            }
            await vi.advanceTimersByTimeAsync(0);

            const tooltip = getVisibleTooltips()[0];
            expect(tooltip).toHaveAttribute('role', 'tooltip');
            expect(tooltip).toHaveAccessibleName('Tooltip for First');
            expect(first).toHaveAccessibleName('First');
            expect(first).toHaveAccessibleDescription('Tooltip for First');
            expect(first).not.toHaveAttribute('aria-owns');
        }
    );

    test('invalid triggers fall back to hover without a focus description', async () => {
        enableDevValidations({ throwOn: [] });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const options: GridOptions = { tooltipShowDelay: 200 };
        Object.assign(options, { tooltipTrigger: 'hoverAnddFocus' });
        const { first } = await createGrid(options);
        first.focus();
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
        expect(first).not.toHaveAttribute('aria-describedby');

        enter(first);
        await vi.advanceTimersByTimeAsync(199);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(visibleText()).toEqual(['First']);
    });

    test.each([false, true])(
        'a stationary pointer does not reclaim a focus tooltip (dismissed: %s)',
        async (dismiss) => {
            const { first, second } = await createGrid({ tooltipTrigger: 'hoverOrFocus', tooltipMouseTrack: true });
            const point = { clientX: 20, clientY: 80 };
            first.dispatchEvent(new MouseEvent('mouseenter', point));
            await vi.advanceTimersByTimeAsync(0);
            second.focus();
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual(['Second']);

            leave(first);
            first.dispatchEvent(new MouseEvent('mouseenter', point));
            first.dispatchEvent(new MouseEvent('mousemove', point));
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual(['Second']);
            if (dismiss) {
                second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            }
            first.dispatchEvent(new MouseEvent('mousemove', { ...point, clientX: 30 }));
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual(dismiss ? [] : ['First']);
            expect(second).toHaveFocus();
        }
    );

    test('has no default timeout and remains open while the tooltip is hovered', async () => {
        const { first } = await createGrid();
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        await vi.advanceTimersByTimeAsync(15000);
        expect(visibleText()).toEqual(['First']);

        const tooltip = getVisibleTooltips()[0];
        expect(tooltip).toHaveAttribute('role', 'tooltip');
        leave(first);
        enter(tooltip);
        await vi.advanceTimersByTimeAsync(200);
        expect(getVisibleTooltips()).toEqual([tooltip]);
        leave(tooltip);
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
    });

    test.each(['hover', 'hoverOrFocus'] as const)(
        'crossing another source preserves the %s tooltip',
        async (trigger) => {
            const { first, second } = await createGrid({ tooltipTrigger: trigger });
            enter(first);
            if (trigger === 'hoverOrFocus') {
                first.focus();
            }
            await vi.advanceTimersByTimeAsync(0);
            const tooltip = getVisibleTooltips()[0];

            leave(first);
            enter(second);
            await vi.advanceTimersByTimeAsync(50);
            expect(getVisibleTooltips()).toEqual([tooltip]);
            leave(second);
            enter(tooltip);
            await vi.advanceTimersByTimeAsync(200);
            expect(getVisibleTooltips()).toEqual([tooltip]);

            leave(tooltip);
            enter(second);
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual(['Second']);
        }
    );

    const createCrossingHeaders = (sortedB = false) => {
        const api = gridMgr.createGrid('grace-hidden', {
            columnDefs: [
                { field: 'a', headerTooltip: 'A' },
                { field: 'b', headerTooltip: 'B', sort: sortedB ? 'asc' : undefined },
            ],
            rowData: [{ a: 1, b: 2 }],
            enableControlTooltips: true,
            tooltipShowDelay: 0,
            tooltipHideDelay: 100000,
            tooltipInteraction: true,
        });
        const grid = getGridElement(api)!;
        const headerA = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="a"]')!;
        const headerB = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
        return {
            api,
            headerA,
            headerB,
            indicatorB: headerB.querySelector<HTMLElement>('.ag-sort-indicator-container')!,
        };
    };

    test.each([
        { sortedBefore: true, title: 'shows its tooltip', offered: ['Sorted ascending'] },
        { sortedBefore: false, title: 'names the sort applied meanwhile', offered: ['B'] },
    ])('a sort indicator crossed on the way to a tooltip $title', async ({ sortedBefore, offered }) => {
        vi.useFakeTimers();
        // What hovering the indicator shows before any crossing, on a twin grid so the crossing meets it unhovered.
        const twin = createCrossingHeaders(sortedBefore);
        enter(twin.headerB);
        enter(twin.indicatorB);
        await vi.advanceTimersByTimeAsync(10);
        const offeredBefore = visibleText();
        twin.api.destroy();
        expect(offeredBefore).toEqual(offered);

        const { api, headerA, indicatorB } = createCrossingHeaders(sortedBefore);
        enter(headerA);
        await vi.advanceTimersByTimeAsync(10);
        expect(visibleText()).toEqual(['A']);

        headerA.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: indicatorB }));
        enter(indicatorB);
        await vi.advanceTimersByTimeAsync(10);
        expect(visibleText()).toEqual(['A']);
        if (!sortedBefore) {
            api.applyColumnState({ state: [{ colId: 'b', sort: 'asc' }] });
        }
        await vi.advanceTimersByTimeAsync(3000);
        expect(visibleText()).toEqual(['Sorted ascending']);
    });

    test.each([
        { change: 'shown', sortedBefore: false, sort: 'asc' as const },
        { change: 'hidden', sortedBefore: true, sort: null },
    ])(
        'a sort indicator $change does not cancel the header crossed on the way to a tooltip',
        async ({ sortedBefore, sort }) => {
            const { api, headerA, headerB } = createCrossingHeaders(sortedBefore);
            const ascendingShown = () =>
                !headerB.querySelector('.ag-sort-ascending-icon')!.classList.contains('ag-hidden');
            vi.useFakeTimers();
            enter(headerA);
            await vi.advanceTimersByTimeAsync(10);
            expect(visibleText()).toEqual(['A']);

            headerA.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: headerB }));
            enter(headerB);
            await vi.advanceTimersByTimeAsync(10);
            expect(visibleText()).toEqual(['A']);
            const shownBefore = ascendingShown();
            api.applyColumnState({ state: [{ colId: 'b', sort }] });
            await vi.advanceTimersByTimeAsync(3000);
            expect({
                ascending: [shownBefore, ascendingShown()],
                shown: visibleText(),
            }).toEqual({ ascending: [sortedBefore, !sortedBefore], shown: ['B'] });
        }
    );

    test('crossing a focused source does not replace the hovered tooltip', async () => {
        const { first, second } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
        second.focus();
        await vi.advanceTimersByTimeAsync(0);
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        expect(tooltip).toHaveTextContent('First');

        leave(first);
        enter(second);
        await vi.advanceTimersByTimeAsync(50);
        leave(second);
        enter(tooltip);
        await vi.advanceTimersByTimeAsync(200);
        expect(second).toHaveFocus();
        expect(getVisibleTooltips()).toEqual([tooltip]);

        leave(tooltip);
        enter(second);
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['Second']);
    });

    test('Escape outside the grid dismisses without moving focus or reaching other handlers', async () => {
        const { first } = await createGrid();
        const button = document.createElement('button');
        const onKeyDown = vi.fn();
        button.addEventListener('keydown', onKeyDown);
        document.body.appendChild(button);
        try {
            button.focus();
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            expect(visibleText()).toEqual([]);
            expect(button).toHaveFocus();
            expect(onKeyDown).not.toHaveBeenCalled();
            first.dispatchEvent(new MouseEvent('mousemove'));
            await vi.advanceTimersByTimeAsync(500);
            expect(visibleText()).toEqual([]);
            leave(first);
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual(['First']);
        } finally {
            button.remove();
        }
    });

    test('combined triggers retain the tooltip until both hover and focus leave', async () => {
        const { first } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
        enter(first);
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        leave(first);
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['First']);
        enter(first);
        first.blur();
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['First']);
        leave(first);
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
    });

    test.each(['focus', 'hover'] as const)(
        'latest %s activation wins without restoring an older source',
        async (last) => {
            const { first, second } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
            if (last === 'focus') {
                enter(first);
            } else {
                first.focus();
            }
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual(['First']);
            if (last === 'focus') {
                second.focus();
            } else {
                enter(second);
            }
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual(['Second']);
            first.dispatchEvent(new MouseEvent('mousemove'));
            expect(visibleText()).toEqual(['Second']);
            if (last === 'focus') {
                second.blur();
            } else {
                leave(second);
            }
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual([]);
        }
    );

    test.each(['focus', 'hoverOrFocus'] as const)(
        'exposes the description immediately but delays rendering in %s mode',
        async (tooltipTrigger) => {
            const { first, second } = await createGrid({ tooltipTrigger, tooltipShowDelay: 200 });
            first.setAttribute('aria-describedby', 'customer-description');
            first.focus();
            const ids = first.getAttribute('aria-describedby')!.split(/\s+/);
            expect(ids).toContain('customer-description');
            expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain('First');
            expect(visibleText()).toEqual([]);
            await vi.advanceTimersByTimeAsync(100);
            expect(visibleText()).toEqual([]);
            second.focus();
            await vi.advanceTimersByTimeAsync(199);
            expect(visibleText()).toEqual([]);
            await vi.advanceTimersByTimeAsync(1);
            expect(visibleText()).toEqual(['Second']);
            expect(first).toHaveAttribute('aria-describedby', 'customer-description');

            first.focus();
            await vi.advanceTimersByTimeAsync(199);
            expect(visibleText()).toEqual([]);
            await vi.advanceTimersByTimeAsync(1);
            expect(visibleText()).toEqual(['First']);
        }
    );

    test('Escape on a focused source does not immediately reopen the tooltip', async () => {
        const { first } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
        enter(first);
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual([]);
        expect(first).toHaveFocus();
        first.blur();
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
    });

    test('interactive focus protects the tooltip from timeouts and competing hover', async () => {
        const { first, second } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: InteractiveTooltip }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipInteraction: true,
            tooltipHideDelay: 50,
        });
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
        const input = tooltip.querySelector('input')!;
        expect(input).toHaveFocus();
        enter(second);
        await vi.advanceTimersByTimeAsync(1000);
        expect(getVisibleTooltips()).toEqual([tooltip]);
        expect(input).toHaveFocus();
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(first).toHaveFocus();
        expect(visibleText()).toEqual([]);
    });

    test('leaving interactive content closes the tooltip without stealing focus', async () => {
        const { first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: InteractiveTooltip }],
            tooltipTrigger: 'focus',
            tooltipInteraction: true,
        });
        const button = document.createElement('button');
        document.body.appendChild(button);
        try {
            first.focus();
            await vi.advanceTimersByTimeAsync(0);
            getVisibleTooltips()[0].querySelector('input')!.focus();
            button.focus();
            await vi.advanceTimersByTimeAsync(200);
            expect(visibleText()).toEqual([]);
            expect(button).toHaveFocus();
        } finally {
            button.remove();
        }
    });

    test('a touch on an element covering the tooltip, inside its box, dismisses it', async () => {
        const { first } = await createGrid();
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        expect(visibleText()).toEqual(['First']);
        vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 150, 100, 30));
        const overlay = document.body.appendChild(document.createElement('div'));
        onTestFinished(() => overlay.remove());

        const touch = new Touch({ identifier: 1, target: overlay, clientX: 120, clientY: 160 });
        overlay.dispatchEvent(
            new TouchEvent('touchstart', { bubbles: true, touches: [touch], changedTouches: [touch] })
        );
        await vi.advanceTimersByTimeAsync(1000);

        expect(visibleText()).toEqual([]);
    });

    test.each(['moves onto', 'touches'] as const)(
        'an interactive tooltip stays open as the pointer, crossing the gap, %s its content drawn outside its box',
        async (action) => {
            class OverflowingTooltip implements ITooltipComp {
                private readonly eGui = document.createElement('div');
                public init(params: ITooltipParams): void {
                    const more = document.createElement('button');
                    more.textContent = 'More';
                    more.style.position = 'absolute';
                    this.eGui.append(String(params.value), more);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
            }
            const { api, first } = await createGrid({
                columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: OverflowingTooltip }],
                tooltipInteraction: true,
            });
            const viewport = getGridElement(api)!.querySelector<HTMLElement>('.ag-grid-viewport')!;
            vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 300));
            fakeElementAttribute('clientWidth', 800, '.ag-grid-viewport');
            fakeElementAttribute('clientHeight', 300, '.ag-grid-viewport');
            vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 200, 40));
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            const tooltip = getVisibleTooltips()[0];
            const more = tooltip.querySelector('button')!;
            vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 150, 100, 30));
            vi.spyOn(more, 'getBoundingClientRect').mockReturnValue(new DOMRect(500, 250, 60, 20));
            const onMore = { clientX: 510, clientY: 255 };
            const touchStart = (target: HTMLElement, point: { clientX: number; clientY: number }) => {
                const touch = new Touch({ identifier: 1, target, ...point });
                target.dispatchEvent(
                    new TouchEvent('touchstart', { bubbles: true, touches: [touch], changedTouches: [touch] })
                );
            };
            const steps: { step: string; shown: (string | null)[]; same: boolean }[] = [];
            const record = (step: string) => {
                const shown = getVisibleTooltips();
                steps.push({ step, shown: visibleText(), same: shown[0] === tooltip });
            };
            record('shown');

            first.dispatchEvent(new MouseEvent('mouseleave', { clientX: 130, clientY: 145 }));
            document.dispatchEvent(new MouseEvent('mousemove', { clientX: 130, clientY: 147 }));
            await vi.advanceTimersByTimeAsync(1500);
            record('pointer in the gap');

            if (action === 'moves onto') {
                // Entering a descendant enters the tooltip first, as a browser fires it.
                tooltip.dispatchEvent(new MouseEvent('mouseenter', onMore));
                more.dispatchEvent(new MouseEvent('mousemove', { ...onMore, bubbles: true }));
            } else {
                touchStart(more, onMore);
            }
            await vi.advanceTimersByTimeAsync(1500);
            record(`${action} the content`);

            // The positive control: the same action away from the tooltip closes it.
            if (action === 'moves onto') {
                document.dispatchEvent(new MouseEvent('mousemove', { clientX: 700, clientY: 290 }));
            } else {
                touchStart(document.body, { clientX: 700, clientY: 290 });
            }
            await vi.advanceTimersByTimeAsync(1500);
            record(`${action} elsewhere`);

            expect(steps).toEqual([
                { step: 'shown', shown: ['FirstMore'], same: true },
                { step: 'pointer in the gap', shown: ['FirstMore'], same: true },
                { step: `${action} the content`, shown: ['FirstMore'], same: true },
                { step: `${action} elsewhere`, shown: [], same: false },
            ]);
        }
    );

    test.each([
        { hover: 'source', hideDelay: 300 },
        { hover: 'tooltip', hideDelay: 300 },
        { hover: 'tooltip', hideDelay: undefined },
    ])(
        'respects the hide delay after focus leaves (hover: $hover, delay: $hideDelay)',
        async ({ hover, hideDelay }) => {
            const { first } = await createGrid({
                columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: InteractiveTooltip }],
                tooltipTrigger: 'hoverOrFocus',
                tooltipInteraction: true,
                tooltipHideDelay: hideDelay,
            });
            const button = document.createElement('button');
            document.body.appendChild(button);
            try {
                enter(first);
                await vi.advanceTimersByTimeAsync(0);
                const tooltip = getVisibleTooltips()[0];
                tooltip.querySelector('input')!.focus();
                if (hover === 'tooltip') {
                    leave(first);
                    enter(tooltip);
                }
                await vi.advanceTimersByTimeAsync(1000);
                expect(getVisibleTooltips()).toEqual([tooltip]);

                button.focus();
                await vi.advanceTimersByTimeAsync(299);
                expect(getVisibleTooltips()).toEqual([tooltip]);
                await vi.advanceTimersByTimeAsync(1);
                expect(getVisibleTooltips()).toEqual(hideDelay == null ? [tooltip] : []);
                expect(button).toHaveFocus();

                leave(hover === 'tooltip' ? tooltip : first);
                await vi.advanceTimersByTimeAsync(200);
                expect(getVisibleTooltips()).toHaveLength(0);
            } finally {
                button.remove();
            }
        }
    );

    test('uses an explicit description for structured custom values before creating the component', async () => {
        const description = vi.fn((params: ITooltipParams) => `Description: ${params.value.text}`);
        const { first } = await createGrid({
            columnDefs: [
                { field: 'value', tooltip: (params) => ({ text: params.value }), tooltipComponent: InteractiveTooltip },
            ],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 200,
            getTooltipAriaDescription: description,
        });
        first.focus();
        expect(first).toHaveAccessibleDescription('Description: First');
        expect(description).toHaveBeenCalledWith(
            expect.objectContaining({ value: { text: 'First' }, location: 'cell' })
        );
        expect(visibleText()).toEqual([]);
        const describedBy = first.getAttribute('aria-describedby');
        await vi.advanceTimersByTimeAsync(200);
        expect(getVisibleTooltips()).toHaveLength(1);
        expect(first).toHaveAttribute('aria-describedby', describedBy);
        expect(first).toHaveAccessibleDescription('Description: First');
    });

    test('a description callback hiding the tooltip as it shows leaves no popup behind', async () => {
        const shown = vi.fn();
        // Answering nothing on focus has the description asked again as the tooltip shows.
        const describe = vi.fn<() => string>().mockReturnValueOnce('');
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true }, { field: 'other' }],
            tooltipTrigger: 'focus',
            getTooltipAriaDescription: describe,
            onTooltipShow: shown,
        });
        describe.mockImplementation(() => {
            api.moveColumns(['other'], 0);
            return 'Description';
        });
        first.focus();
        await vi.advanceTimersByTimeAsync(1000);
        expect(describe).toHaveBeenCalledTimes(2);
        expect(document.querySelectorAll('.ag-tooltip')).toHaveLength(0);
        expect(shown).not.toHaveBeenCalled();
    });

    test('refreshes focused descriptions and removes them when the grid is destroyed', async () => {
        const { api, first } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(first).toHaveAccessibleDescription('First');
        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Updated');
        await vi.advanceTimersByTimeAsync(0);
        expect(first).toHaveAccessibleDescription('Updated');
        expect(visibleText()).toEqual([]);
        const id = first.getAttribute('aria-describedby')!;
        api.destroy();
        expect(document.getElementById(id)).toBeNull();
        await vi.advanceTimersByTimeAsync(2000);
        expect(visibleText()).toEqual([]);
    });

    test('a refreshed focused description keeps its element and id, with the new text', async () => {
        const { api, first } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        const id = first.getAttribute('aria-describedby')!;
        const description = document.getElementById(id)!;
        expect(description).toHaveTextContent('First');
        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Updated');
        await vi.advanceTimersByTimeAsync(0);
        expect({
            describedBy: first.getAttribute('aria-describedby'),
            sameElement: document.getElementById(id) === description,
            text: description.textContent,
        }).toEqual({ describedBy: id, sameElement: true, text: 'Updated' });
    });

    test.each([
        ['hover', 'First'],
        ['hoverOrFocus', 'First'],
        ['hover', ''],
        ['hoverOrFocus', ''],
    ] as const)(
        'refreshing a pending %s tooltip preserves its show delay (initial value: "%s")',
        async (tooltipTrigger, value) => {
            const { api, first } = await createGrid({
                tooltipTrigger,
                tooltipShowDelay: 200,
                rowData: [{ value }, { value: 'Second' }],
            });
            if (tooltipTrigger === 'hoverOrFocus') {
                first.focus();
            } else {
                enter(first);
            }
            await vi.advanceTimersByTimeAsync(100);
            api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Updated');
            if (tooltipTrigger === 'hoverOrFocus') {
                expect(first).toHaveAccessibleDescription('Updated');
            }
            await vi.advanceTimersByTimeAsync(99);
            expect(visibleText()).toEqual([]);
            await vi.advanceTimersByTimeAsync(1);
            expect(visibleText()).toEqual(['Updated']);
        }
    );

    test.each([null, ''])('allows an explicit empty focus description (%s)', async (description) => {
        const { first } = await createGrid({
            tooltipTrigger: 'hoverOrFocus',
            getTooltipAriaDescription: () => description,
        });
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(first).not.toHaveAttribute('aria-describedby');
        expect(visibleText()).toEqual(['First']);
    });

    test('cancels a pending tooltip when its source is removed', async () => {
        const { api, first } = await createGrid({ tooltipTrigger: 'hoverOrFocus', tooltipShowDelay: 200 });
        first.focus();
        const id = first.getAttribute('aria-describedby')!;
        api.setGridOption('rowData', []);
        await vi.advanceTimersByTimeAsync(1000);
        expect(document.getElementById(id)).toBeNull();
        expect(visibleText()).toEqual([]);
    });

    test.each([false, true])('focus respects whenTruncated (truncated: %s)', async (truncated) => {
        const { first } = await createGrid({ tooltipTrigger: 'hoverOrFocus', tooltipShowMode: 'whenTruncated' });
        fakeElementAttribute('clientWidth', 100, '.ag-cell, .ag-cell-value');
        fakeElementAttribute('scrollWidth', truncated ? 200 : 100, '.ag-cell, .ag-cell-value');
        fakeElementAttribute('clientHeight', 100, '.ag-cell, .ag-cell-value');
        fakeElementAttribute('scrollHeight', 100, '.ag-cell, .ag-cell-value');
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(truncated ? ['First'] : []);
        expect(first.hasAttribute('aria-describedby')).toBe(truncated);
    });

    test('discards an asynchronous tooltip component after its source is removed', async () => {
        const destroy = vi.fn();
        class DelayedTooltip implements ITooltipComp {
            private readonly gui = document.createElement('div');
            public init(params: ITooltipParams): AgPromise<void> {
                return new AgPromise((resolve) =>
                    window.setTimeout(() => {
                        this.gui.textContent = String(params.value);
                        resolve();
                    }, 50)
                );
            }
            public getGui(): HTMLElement {
                return this.gui;
            }
            public destroy = destroy;
        }
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: DelayedTooltip }],
        });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        api.setGridOption('rowData', []);
        await vi.advanceTimersByTimeAsync(100);
        expect(visibleText()).toEqual([]);
        expect(destroy).toHaveBeenCalledTimes(1);
    });

    test.each([false, true])('rechecks visibility after async tooltip creation (clipped: %s)', async (clipped) => {
        let finishInit: () => void;
        const destroy = vi.fn();
        const postProcessPopup = vi.fn();
        class DelayedTooltip implements ITooltipComp {
            private readonly gui = document.createElement('div');
            public init(params: ITooltipParams): AgPromise<void> {
                this.gui.textContent = String(params.value);
                return new AgPromise((resolve) => {
                    finishInit = resolve;
                });
            }
            public getGui(): HTMLElement {
                return this.gui;
            }
            public destroy = destroy;
        }
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: DelayedTooltip }],
            tooltipTrigger: 'focus',
            popupParent: document.body,
            postProcessPopup,
        });
        const viewport = getGridElement(api) as HTMLElement;
        viewport.style.overflowY = 'hidden';
        vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 300));
        const sourceRect = vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 200, 40));
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(finishInit!).toBeDefined();
        expect(visibleText()).toEqual([]);

        sourceRect.mockReturnValue(new DOMRect(0, clipped ? -100 : 80, 200, 40));
        viewport.dispatchEvent(new Event('scroll'));
        finishInit!();
        expect(visibleText()).toEqual(clipped ? [] : ['First']);
        expect(destroy).toHaveBeenCalledTimes(clipped ? 1 : 0);
        expect(postProcessPopup).toHaveBeenCalledTimes(clipped ? 0 : 1);
        expect(first).toHaveFocus();
        expect(first).toHaveAccessibleDescription('First');

        if (clipped) {
            first.blur();
            sourceRect.mockReturnValue(new DOMRect(0, 100, 200, 40));
            first.focus();
            await vi.advanceTimersByTimeAsync(0);
            finishInit!();
            expect(visibleText()).toEqual(['First']);
        }
    });

    test.each(['hover', 'focus'] as const)('only responds to the %s trigger', async (tooltipTrigger) => {
        const { first } = await createGrid({ tooltipTrigger, tooltipShowDelay: 200 });
        if (tooltipTrigger === 'hover') {
            first.focus();
            await vi.advanceTimersByTimeAsync(300);
            expect(visibleText()).toEqual([]);
            expect(first).not.toHaveAttribute('aria-describedby');
            enter(first);
        } else {
            enter(first);
            await vi.advanceTimersByTimeAsync(300);
            expect(visibleText()).toEqual([]);
            first.focus();
        }
        await vi.advanceTimersByTimeAsync(199);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(visibleText()).toEqual(['First']);
    });

    test('a cell adds no listener and holds no tooltip source until its first hover', async () => {
        const added = vi.spyOn(HTMLElement.prototype, 'addEventListener');
        const { first, second } = await createGrid();
        const sourcesPerCell = () => [first, second].map((cell) => getRegisteredTooltipSources([cell]).length);
        const cellListeners = () =>
            added.mock.contexts.flatMap((cell, i) =>
                cell instanceof HTMLElement && cell.classList.contains('ag-cell')
                    ? [{ cell: cell === first ? 'first' : 'second', type: added.mock.calls[i][0] }]
                    : []
            );

        expect(cellListeners()).toEqual([]);
        expect(sourcesPerCell()).toEqual([0, 0]);

        enter(first);
        leave(first);
        enter(first);
        expect(sourcesPerCell()).toEqual([1, 0]);

        enter(second);
        expect(sourcesPerCell()).toEqual([1, 1]);
        expect(cellListeners()).toEqual([]);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Second']);
    });

    test('a tooltip adds no event routing, shown inside the grid or outside it, as it holds no tooltip sources, unlike a filter popup outside it', async () => {
        const routed = async (options: GridOptions, popup: 'tooltip' | 'filter' = 'tooltip') => {
            const { api, first } = await createGrid({
                ...options,
                columnDefs: [{ field: 'value', tooltip: true, filter: true }],
            });
            const added = vi.spyOn(HTMLElement.prototype, 'addEventListener');
            if (popup === 'tooltip') {
                enter(first);
                await vi.advanceTimersByTimeAsync(0);
                expect(visibleText()).toEqual(['First']);
            } else {
                api.showColumnFilter('value');
                await vi.advanceTimersByTimeAsync(500);
                expect(document.querySelector('.ag-filter')).not.toBeNull();
            }
            const roots = added.mock.calls.filter(
                ([type], i) =>
                    type === 'mouseenter' &&
                    added.mock.contexts[i] instanceof HTMLElement &&
                    added.mock.contexts[i].classList.contains('ag-styled-root')
            );
            added.mockRestore();
            vi.useRealTimers();
            gridMgr.reset();
            return roots.length;
        };
        expect(await routed({})).toBe(0);
        expect(await routed({ popupParent: document.body })).toBe(0);
        expect(await routed({ popupParent: document.body }, 'filter')).toBe(1);
    });

    test('any cell builds its tooltip source on its first hover, as a tooltip can still reach it', async () => {
        const hoverSources = async (id: string, options: GridOptions) => {
            const api = await gridMgr.createGridAndWait(id, {
                ...options,
                columnDefs: [{ field: 'plain' }, { field: 'tip', tooltip: true }],
                rowData: [{ plain: 'Plain', tip: 'Tip' }],
            });
            return ['plain', 'tip'].map((colId) => {
                const cell = getGridElement(api)!.querySelector<HTMLElement>(`.ag-cell[col-id="${colId}"]`)!;
                enter(cell);
                leave(cell);
                return getRegisteredTooltipSources([cell]).length;
            });
        };

        expect(await hoverSources('tooltip-lifecycle-standard', {})).toEqual([1, 1]);
        expect(await hoverSources('tooltip-lifecycle-auto', { tooltipShowMode: 'auto' })).toEqual([1, 1]);
    });

    test('destroyed cells, editors and grids leave no tooltip source referenced from their elements', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-lifecycle-release', {
            columnDefs: [
                { field: 'value', tooltip: true, headerTooltip: 'Value' },
                {
                    field: 'done',
                    tooltip: true,
                    editable: true,
                    cellEditor: 'agCheckboxCellEditor',
                    cellEditorParams: { getValidationErrors: () => ['Rejected'] },
                },
            ],
            rowData: [{ value: 'First', done: true }],
            tooltipShowDelay: 0,
        });
        const grid = getGridElement(api)!;
        const heldSources = (elements: Element[]) => getRegisteredTooltipSources(elements).length;

        enter(grid.querySelector<HTMLElement>('.ag-cell')!);
        api.startEditingCell({ rowIndex: 0, colKey: 'done' });
        const editingCell = grid.querySelector('.ag-cell-inline-editing')!;
        expect(heldSources([editingCell])).toBe(2);

        api.stopEditing(true);
        expect(heldSources([editingCell])).toBe(1);

        const cells = Array.from(grid.querySelectorAll('.ag-cell'));
        const allElements = [grid, ...Array.from(grid.querySelectorAll('*'))];
        expect(heldSources(cells)).toBe(2);

        api.startEditingCell({ rowIndex: 0, colKey: 'done' });
        expect(heldSources(cells)).toBe(3);
        api.setGridOption('rowData', []);
        expect(heldSources(cells)).toBe(0);
        expect(heldSources(allElements)).toBeGreaterThan(0);

        api.destroy();
        expect(heldSources(allElements)).toBe(0);
    });

    test('a destroyed filter leaves no tooltip source on its apply button', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-lifecycle-filter-apply', {
            columnDefs: [{ field: 'value', filter: 'agTextColumnFilter', filterParams: { buttons: ['apply'] } }],
            rowData: [{ value: 'First' }],
        });
        api.showColumnFilter('value');
        const applyButton = await waitFor(() => getByRole(document.body, 'button', { name: 'Apply' }));
        expect(getRegisteredTooltipSources([applyButton]).length).toBe(1);

        api.destroyFilter('value');
        expect(getRegisteredTooltipSources([applyButton]).length).toBe(0);
    });

    test('a floating filter value source sits on its input and on its header for focus, until the grid is destroyed', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-lifecycle-floating-release', {
            columnDefs: [{ field: 'text', filter: 'agTextColumnFilter', floatingFilter: true }],
            rowData: [{ text: 'Filtered' }],
            tooltipShowDelay: 0,
            tooltipShowMode: 'auto',
            tooltipTrigger: 'hoverOrFocus',
        });
        const grid = getGridElement(api)!;
        await api.setColumnFilterModel('text', { filterType: 'text', type: 'contains', filter: 'Filt' });
        api.onFilterChanged();
        const floatingFilter = grid.querySelector<HTMLElement>('.ag-floating-filter[col-id="text"]')!;
        const floatingInput = floatingFilter.querySelector<HTMLInputElement>('input')!;
        await waitFor(() => expect(floatingInput.value).toBe('Filt'));
        vi.spyOn(floatingInput, 'scrollWidth', 'get').mockReturnValue(2000);
        vi.spyOn(floatingInput, 'clientWidth', 'get').mockReturnValue(100);
        const floatingValue = floatingFilter.querySelector<HTMLElement>('.ag-floating-filter-input')!;
        const allElements = [grid, ...Array.from(grid.querySelectorAll('*'))];
        enter(floatingValue);

        const [valueSource] = getRegisteredTooltipSources([floatingValue]);
        expect({
            onValue: getRegisteredTooltipSources([floatingValue]).map((entry) => entry.ctrl.getLocation?.()),
            onHeader: getRegisteredTooltipSources([floatingFilter]).map((entry) => entry === valueSource),
        }).toEqual({ onValue: ['floatingFilter'], onHeader: [true] });

        api.destroy();
        expect(getRegisteredTooltipSources(allElements)).toHaveLength(0);
    });

    test.each([false, true])(
        'a cell keeps a title its renderer set, enableBrowserTooltips %s',
        async (enableBrowserTooltips) => {
            class TitledRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');
                public init(params: ICellRendererParams): void {
                    this.eGui.textContent = String(params.value);
                    params.eGridCell.setAttribute('title', 'App title');
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return true;
                }
            }
            const api = await gridMgr.createGridAndWait('tooltip-titles', {
                columnDefs: [
                    { field: 'app', cellRenderer: TitledRenderer },
                    { field: 'tip', tooltip: (params) => (params.value === 'T' ? 'Browser tip' : undefined) },
                ],
                rowData: [{ app: 'A', tip: 'T' }],
                enableBrowserTooltips,
            });
            const grid = getGridElement(api)!;
            const appCell = grid.querySelector<HTMLElement>('[col-id="app"].ag-cell')!;
            const tipCell = grid.querySelector<HTMLElement>('[col-id="tip"].ag-cell')!;
            const titles = () => ({ app: appCell.getAttribute('title'), tip: tipCell.getAttribute('title') });
            const row = api.getDisplayedRowAtIndex(0)!;
            enter(appCell);
            leave(appCell);

            row.setDataValue('app', 'B');
            expect(titles()).toEqual({ app: 'App title', tip: enableBrowserTooltips ? 'Browser tip' : null });

            row.setDataValue('tip', 'U');
            expect(titles()).toEqual({ app: 'App title', tip: null });
        }
    );

    test("a cell's first hover keeps the empty title its renderer set, which a cell refresh then clears", async () => {
        class EmptyTitleRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                this.eGui.textContent = String(params.value);
                // An empty title hides an ancestor's browser tooltip.
                params.eGridCell.setAttribute('title', '');
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return true;
            }
        }
        const api = await gridMgr.createGridAndWait('tooltip-empty-title', {
            columnDefs: [{ field: 'value', tooltip: () => 'Tip', cellRenderer: EmptyTitleRenderer }],
            rowData: [{ value: 'A' }],
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        enter(cell);
        const hovered = cell.getAttribute('title');
        leave(cell);
        api.refreshCells({ force: true });
        expect({ hovered, refreshed: cell.getAttribute('title') }).toEqual({ hovered: '', refreshed: null });
    });

    test('an edit validation of its row keeps the empty title the app set on a hovered cell, which a cell refresh then clears', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-validation-empty-title', {
            columnDefs: [
                { field: 'edited', editable: true, cellEditorParams: { getValidationErrors: () => ['Invalid value'] } },
                { field: 'other', tooltip: () => 'Tip' },
            ],
            rowData: [{ edited: 'A', other: 'B' }],
        });
        const grid = getGridElement(api)!;
        const other = grid.querySelector<HTMLElement>('[col-id="other"].ag-cell')!;
        api.startEditingCell({ rowIndex: 0, colKey: 'edited' });
        await waitFor(() => expect(api.getEditingCells()).toHaveLength(1));
        // An empty title hides an ancestor's browser tooltip.
        other.setAttribute('title', '');
        enter(other);
        leave(other);
        const hovered = other.getAttribute('title');

        const input = grid.querySelector<HTMLInputElement>('.ag-cell input')!;
        input.value = 'C';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await waitFor(() => expect(api.getCellEditorInstances()[0].getValue?.()).toBe('C'));
        const validated = other.getAttribute('title');

        api.refreshCells({ force: true });
        expect({ hovered, validated, refreshed: other.getAttribute('title') }).toEqual({
            hovered: '',
            validated: '',
            refreshed: null,
        });
    });

    test('a truncation-only browser tooltip keeps a title the renderer set on its cell when the cell value refreshes', async () => {
        class TitledRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                this.eGui.textContent = String(params.value);
                params.eGridCell.setAttribute('title', 'App title');
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return true;
            }
        }
        const api = await gridMgr.createGridAndWait('tooltip-truncation-titles', {
            columnDefs: [{ field: 'value', tooltip: true, cellRenderer: TitledRenderer }],
            rowData: [{ value: 'A' }],
            enableBrowserTooltips: true,
            tooltipShowMode: 'whenTruncated',
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        const before = cell.getAttribute('title');

        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'B');
        expect({ before, after: cell.getAttribute('title') }).toEqual({ before: 'App title', after: 'App title' });
    });

    test('a hovered truncation-only browser tooltip keeps a title the app set on its cell while the text fits', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-truncation-hovered-titles', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'A' }],
            enableBrowserTooltips: true,
            tooltipShowMode: 'whenTruncated',
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        vi.spyOn(cell, 'clientWidth', 'get').mockReturnValue(100);
        vi.spyOn(cell, 'scrollWidth', 'get').mockReturnValue(80);
        vi.spyOn(cell, 'clientHeight', 'get').mockReturnValue(20);
        vi.spyOn(cell, 'scrollHeight', 'get').mockReturnValue(20);
        enter(cell);
        cell.setAttribute('title', 'App title');

        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'B');
        expect(cell.getAttribute('title')).toBe('App title');
    });

    test('focusing a cell whose tooltip callback removes its row shows no tooltip', async () => {
        let removed = false;
        const api: GridApi = await gridMgr.createGridAndWait('tooltip-lifecycle-focus-removes-row', {
            columnDefs: [
                {
                    field: 'value',
                    tooltip: (params) => {
                        if (!removed) {
                            removed = true;
                            api.setGridOption('rowData', []);
                        }
                        return `Tip ${params.value}`;
                    },
                },
            ],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            animateRows: false,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        vi.useFakeTimers();
        cell.focus();
        await vi.advanceTimersByTimeAsync(500);
        expect({
            removed,
            attached: cell.isConnected,
            shown: visibleText(),
            describedBy: cell.getAttribute('aria-describedby'),
        }).toEqual({ removed: true, attached: false, shown: [], describedBy: null });
    });

    test('a tooltip leaves an aria-describedby the app rewrote with other whitespace holding only the app ids', async () => {
        const first = (await createGrid()).first;
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const id = getVisibleTooltips()[0].id;
        first.setAttribute('aria-describedby', `app\t${id}`);
        leave(first);
        await vi.advanceTimersByTimeAsync(500);
        expect({ shown: visibleText(), describedBy: first.getAttribute('aria-describedby') }).toEqual({
            shown: [],
            describedBy: 'app',
        });
    });

    test('a popup cell editor validating on its own element starts editing with no tooltip source on its cell', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-lifecycle-popup-validation-editor', {
            columnDefs: [{ field: 'value', tooltip: true, editable: true, cellEditor: 'agLargeTextCellEditor' }],
            rowData: [{ value: 'First' }],
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;

        api.startEditingCell({ rowIndex: 0, colKey: 'value' });
        const textArea = await waitFor(() => document.querySelector<HTMLElement>('.ag-large-text textarea')!);
        expect({
            cell: getRegisteredTooltipSources([cell]).length,
            editor: getRegisteredTooltipSources([textArea]).length,
        }).toEqual({
            cell: 0,
            editor: 1,
        });
    });

    test('a popup cell editor with no validation element starts editing with no tooltip source on its cell', async () => {
        class PopupEditor implements ICellEditorComp {
            private readonly eGui = document.createElement('input');

            public init(): void {}

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public getValue(): string {
                return this.eGui.value;
            }

            public isPopup(): boolean {
                return true;
            }
        }
        const api = await gridMgr.createGridAndWait('tooltip-lifecycle-popup-editor', {
            columnDefs: [{ field: 'value', tooltip: true, editable: true, cellEditor: PopupEditor }],
            rowData: [{ value: 'First' }],
        });
        const cell = getGridElement(api)!.querySelector('.ag-cell')!;
        expect(getRegisteredTooltipSources([cell])).toHaveLength(0);

        api.startEditingCell({ rowIndex: 0, colKey: 'value' });
        await waitFor(() => expect(api.getEditingCells().map((editing) => editing.rowIndex)).toEqual([0]));
        expect(getRegisteredTooltipSources([cell])).toHaveLength(0);

        // the control: once editing stops, a hover gives the cell its source
        api.stopEditing(true);
        cell.dispatchEvent(new MouseEvent('mouseenter'));
        expect(getRegisteredTooltipSources([cell])).toHaveLength(1);
    });

    test.each([
        { columnTooltip: undefined, kept: [] },
        { columnTooltip: 'Same', kept: [true] },
    ])(
        "a refresh rebuilding the renderer that set a cell's tooltip closes it, unless the column tooltip $columnTooltip has its text",
        async ({ columnTooltip, kept }) => {
            class TooltipRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');
                public init(params: ICellRendererParams): void {
                    this.eGui.textContent = String(params.value);
                    params.setTooltip('Same');
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            const { api, first } = await createGrid({
                columnDefs: [{ field: 'value', tooltip: columnTooltip, cellRenderer: TooltipRenderer }],
            });
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            const shown = getVisibleTooltips();
            expect(visibleText()).toEqual(['Same']);

            const rendererBefore = first.querySelector('span');
            api.refreshCells({ force: true });
            await vi.advanceTimersByTimeAsync(0);
            expect({
                rebuilt: first.querySelector('span') !== rendererBefore,
                kept: getVisibleTooltips().map((element) => element === shown[0]),
            }).toEqual({ rebuilt: true, kept });
        }
    );

    test('a cell keeps a title the app set over the grid title, even one matching it, when its tooltip value later empties', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-title-replaced', {
            columnDefs: [{ field: 'tip', tooltip: (params) => (params.value === 'T' ? 'Browser tip' : undefined) }],
            rowData: [{ tip: 'T' }],
            enableBrowserTooltips: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('[col-id="tip"].ag-cell')!;
        expect(cell.getAttribute('title')).toBe('Browser tip');

        cell.setAttribute('title', 'App title');
        const row = api.getDisplayedRowAtIndex(0)!;
        row.setDataValue('tip', 'U');
        expect(cell.getAttribute('title')).toBe('App title');

        cell.setAttribute('title', 'Browser tip');
        row.setDataValue('tip', 'W');
        expect(cell.getAttribute('title')).toBe('Browser tip');
    });

    test('a numeric browser title the grid set is cleared when its tooltip value later empties', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-title-numeric', {
            columnDefs: [{ field: 'n', tooltip: (params) => (params.value > 0 ? params.value : undefined) }],
            rowData: [{ n: 5 }],
            enableBrowserTooltips: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('[col-id="n"].ag-cell')!;
        const shown = cell.getAttribute('title');

        api.getDisplayedRowAtIndex(0)!.setDataValue('n', 0);
        expect({ shown, after: cell.getAttribute('title') }).toEqual({ shown: '5', after: null });
    });

    test('a cell tooltip value of the number 0 shows as the browser title "0", as any other number does', async () => {
        const api = await gridMgr.createGridAndWait('tooltip-title-zero', {
            columnDefs: [{ field: 'n', tooltip: (params) => params.value }],
            rowData: [{ n: 1 }],
            enableBrowserTooltips: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('[col-id="n"].ag-cell')!;
        const row = api.getDisplayedRowAtIndex(0)!;
        const titles: (string | null)[] = [cell.getAttribute('title')];

        for (const value of [2, 0]) {
            cell.setAttribute('title', 'App title');
            row.setDataValue('n', value);
            titles.push(cell.getAttribute('title'));
        }
        expect(titles).toEqual(['1', '2', '0']);
    });

    test('moving a column hides the shown tooltip and cancels a pending one', async () => {
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true }, { field: 'other' }],
        });

        const secondValue = getGridElement(api)!.querySelectorAll<HTMLElement>('[col-id="value"].ag-cell')[1];
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        api.moveColumns(['other'], 0);
        expect(visibleText()).toEqual([]);

        api.setGridOption('tooltipShowDelay', 500);
        enter(secondValue);
        api.moveColumns(['value'], 0);
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual([]);

        leave(secondValue);
        enter(secondValue);
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual(['Second']);
    });
    test.each(['tooltip', 'tooltipPosition', 'tooltipInteraction'] as const)(
        'a column move from the %s callback cancels that tooltip before any later callback or its component, leaving the next pending one intact',
        async (mover) => {
            const calls: string[] = [];
            class CountedTooltip implements ITooltipComp {
                private readonly eGui = document.createElement('div');
                public init(params: ITooltipParams): void {
                    calls.push('component');
                    this.eGui.textContent = String(params.value);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
            }
            let armed = false;
            const record = (callback: typeof mover, api: GridApi) => {
                calls.push(callback);
                if (armed && callback === mover) {
                    armed = false;
                    api.moveColumns(['other'], 0);
                }
            };
            const api = await gridMgr.createGridAndWait('tooltip-lifecycle-callback-move', {
                rowData: [{ value: 'First' }, { value: 'Second' }],
                tooltipShowDelay: 0,
                columnDefs: [
                    {
                        field: 'value',
                        tooltipComponent: CountedTooltip,
                        tooltip: (params) => {
                            record('tooltip', params.api);
                            return params.value;
                        },
                    },
                    { field: 'other' },
                ],
                tooltipPosition: (params) => {
                    record('tooltipPosition', params.api);
                    return 'top';
                },
                tooltipInteraction: (params) => {
                    record('tooltipInteraction', params.api);
                    return false;
                },
            });
            const [first, second] = getGridElement(api)!.querySelectorAll<HTMLElement>('[col-id="value"].ag-cell');
            vi.useFakeTimers();
            enter(first);
            calls.length = 0;
            armed = true;
            await vi.advanceTimersByTimeAsync(0);
            const order = ['tooltip', 'tooltipPosition', 'tooltipInteraction'];
            expect(calls).toEqual(order.slice(0, order.indexOf(mover) + 1));
            expect(visibleText()).toEqual([]);

            api.setGridOption('tooltipShowDelay', 500);
            leave(first);
            enter(second);
            api.getDisplayedRowAtIndex(1)!.setDataValue('value', 'Changed');
            await vi.advanceTimersByTimeAsync(500);
            expect(visibleText()).toEqual(['Changed']);
        }
    );

    test('a focused source whose tooltip was dropped for being clipped shows it on hover once back in view', async () => {
        const finishInits: (() => void)[] = [];
        class DelayedTooltip implements ITooltipComp {
            private readonly gui = document.createElement('div');
            public init(params: ITooltipParams): AgPromise<void> {
                this.gui.textContent = String(params.value);
                return new AgPromise((resolve) => {
                    finishInits.push(resolve);
                });
            }
            public getGui(): HTMLElement {
                return this.gui;
            }
        }
        const first = (
            await createGrid({
                columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: DelayedTooltip }],
                tooltipTrigger: 'hoverOrFocus',
                popupParent: document.body,
            })
        ).first;
        const viewport = first.closest<HTMLElement>('.ag-root-wrapper')!;
        viewport.style.overflowY = 'hidden';
        vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 300));
        const sourceRect = vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 200, 40));
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        sourceRect.mockReturnValue(new DOMRect(0, -100, 200, 40));
        finishInits[0]();
        expect(visibleText()).toEqual([]);

        sourceRect.mockReturnValue(new DOMRect(0, 100, 200, 40));
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(finishInits).toHaveLength(2);
        finishInits[1]();
        expect(visibleText()).toEqual(['First']);
    });

    test("a replaced tooltip's hide callback does not cancel the next tooltip", async () => {
        const hideCallbacks: (() => void)[] = [];
        class CallbackTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');
            public init(params: ITooltipParams): void {
                this.eGui.textContent = String(params.value);
                const hide = params.hideTooltipCallback;
                if (hide) {
                    hideCallbacks.push(hide);
                }
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }
        const { first, second } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: CallbackTooltip }],
            tooltipSwitchShowDelay: 200,
        });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        enter(second);
        hideCallbacks[0]();
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['Second']);
        hideCallbacks[0]();
        expect(visibleText()).toEqual(['Second']);
        hideCallbacks[1]();
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual([]);
    });

    test('a tooltip shown after switching sources stays open while the pointer moves over it', async () => {
        const { first, second } = await createGrid();
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        enter(second);
        await vi.advanceTimersByTimeAsync(0);
        const [tooltip] = getVisibleTooltips();
        expect(tooltip).toHaveTextContent('Second');
        leave(second);
        enter(tooltip);
        tooltip.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(500);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
    });

    test('a client-side loading row shows no tooltip on hover, and its loaded row does', async () => {
        const api = gridMgr.createGrid('loading-row', {
            columnDefs: [{ field: 'value', tooltip: () => 'Tip' }],
            rowData: [{ value: 'First' }],
            loading: true,
            loadingRows: { rowCount: 1 },
            tooltipShowDelay: 0,
        });
        const cell = () => getGridElement(api)!.querySelector<HTMLElement>('.ag-row .ag-cell')!;
        await waitFor(() => expect(cell()).not.toBeNull());
        expect(api.getDisplayedRowAtIndex(0)!.stub).toBe(true);
        vi.useFakeTimers();
        enter(cell());
        await vi.advanceTimersByTimeAsync(50);
        expect(visibleText()).toEqual([]);
        vi.useRealTimers();

        api.setGridOption('loading', false);
        await waitFor(() => expect(cell()).toHaveTextContent('First'));
        enter(cell());
        await waitFor(() => expect(visibleText()).toEqual(['Tip']));
    });

    test.each(['a column move', 'the context menu'])('%s closes a tooltip the user is inside', async (action) => {
        const { api, first } = await createGrid(
            {
                columnDefs: [
                    { field: 'value', tooltip: true, tooltipComponent: InteractiveTooltip },
                    { field: 'other' },
                ],
                tooltipTrigger: 'focus',
                tooltipInteraction: true,
                getContextMenuItems: () => [{ name: 'Action' }],
            },
            { modules: [ContextMenuModule] }
        );
        first.focus();
        await vi.advanceTimersByTimeAsync(300);
        getVisibleTooltips()[0].querySelector('input')!.focus();
        expect(visibleText()).toEqual(['First']);
        if (action === 'a column move') {
            api.moveColumns(['value'], 1);
        } else {
            api.showContextMenu();
        }
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual([]);
    });

    test('an open context menu holds back a cell tooltip, one opened during its show delay too, until it closes', async () => {
        const { api, first, second } = await createGrid(
            { tooltipShowDelay: 500, tooltipSwitchShowDelay: 500, getContextMenuItems: () => [{ name: 'Action' }] },
            { modules: [ContextMenuModule] }
        );
        api.showContextMenu();
        await vi.advanceTimersByTimeAsync(0);
        enter(first);
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual([]);

        api.hidePopupMenu();
        await vi.advanceTimersByTimeAsync(0);
        enter(second);
        await vi.advanceTimersByTimeAsync(100);
        api.showContextMenu();
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual([]);

        api.hidePopupMenu();
        await vi.advanceTimersByTimeAsync(0);
        enter(first);
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual(['First']);
    });

    test("a scroll of a hidden tooltip's ancestors leaves the next tooltip shown", async () => {
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, headerTooltip: 'Header' }],
        });
        const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);

        leave(first);
        enter(header);
        await vi.advanceTimersByTimeAsync(1000);
        expect(visibleText()).toEqual(['Header']);
        first.parentElement!.dispatchEvent(new Event('scroll'));
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Header']);
    });

    test('a tooltip hidden as focus leaves is removed at once; one hidden as the pointer leaves fades out first', async () => {
        const first = (await createGrid({ tooltipTrigger: 'hoverOrFocus' })).first;
        const button = document.body.appendChild(document.createElement('button'));
        onTestFinished(() => button.remove());
        const tooltipsInDom = () => document.querySelectorAll('.ag-tooltip').length;

        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        button.focus();
        await vi.advanceTimersByTimeAsync(200);
        expect(tooltipsInDom()).toBe(0);

        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        leave(first);
        await vi.advanceTimersByTimeAsync(200);
        expect({ visible: visibleText(), inDom: tooltipsInDom() }).toEqual({ visible: [], inDom: 1 });
        await vi.advanceTimersByTimeAsync(1000);
        expect(tooltipsInDom()).toBe(0);
    });

    test.each(['column', 'group'] as const)(
        "a %s header component's setTooltip updates the browser tooltip, and its replacement does not inherit it",
        async (kind) => {
            const setTooltips: ((value?: string, shouldDisplayTooltip?: () => boolean) => void)[] = [];
            class TooltipHeader implements IHeaderComp {
                private readonly eGui = document.createElement('span');
                public init(params: IHeaderParams): void {
                    setTooltips.push(params.setTooltip);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            class TooltipGroupHeader implements IHeaderGroupComp {
                private readonly eGui = document.createElement('span');
                public init(params: IHeaderGroupParams): void {
                    setTooltips.push(params.setTooltip);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
            }
            const columnDefs = (headerName: string): (ColDef | ColGroupDef)[] =>
                kind === 'column'
                    ? [{ field: 'value', headerName, headerTooltip: 'Plain', headerComponent: TooltipHeader }]
                    : [
                          {
                              groupId: 'g',
                              headerName,
                              headerTooltip: 'Plain',
                              headerGroupComponent: TooltipGroupHeader,
                              children: [{ field: 'value' }],
                          },
                      ];
            const api = (await createGrid({ columnDefs: columnDefs('Named'), enableBrowserTooltips: true })).api;
            const header = () =>
                getGridElement(api)!.querySelector<HTMLElement>(
                    kind === 'column' ? '.ag-header-cell[col-id="value"]' : '.ag-header-group-cell[col-id^="g"]'
                )!;
            const headerBefore = header();
            expect({ comps: setTooltips.length, title: headerBefore.getAttribute('title') }).toEqual({
                comps: 1,
                title: 'Plain',
            });

            setTooltips[0]('Custom');
            expect(header().getAttribute('title')).toBe('Custom');
            setTooltips[0]('Hidden', () => false);
            expect(header().getAttribute('title')).toBe('');

            // A new name the component cannot take in place replaces it, on the same header cell.
            api.setGridOption('columnDefs', columnDefs('Renamed'));
            await vi.advanceTimersByTimeAsync(0);
            expect({
                comps: setTooltips.length,
                kept: header() === headerBefore,
                title: header().getAttribute('title'),
            }).toEqual({
                comps: 2,
                kept: true,
                title: 'Plain',
            });
        }
    );

    test('a refresh that changes nothing a tooltip shows leaves it open', async () => {
        const { api, first } = await createGrid({ tooltipInteraction: true });
        const events: string[] = [];
        api.addEventListener('tooltipShow', () => events.push('show'));
        api.addEventListener('tooltipHide', () => events.push('hide'));
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        expect(visibleText()).toEqual(['First']);

        api.refreshCells();
        await vi.advanceTimersByTimeAsync(1000);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
        leave(first);
        enter(tooltip);
        api.refreshCells();
        await vi.advanceTimersByTimeAsync(1000);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
        expect(events).toEqual(['show']);
    });

    test.each([
        ['group row, column tooltip', 'groupRows', undefined, true, 'Column tip', 'Column tip'],
        ['group row, same renderer text', 'groupRows', 'Same', true, 'Same', 'Same'],
        ['full-width row, same renderer text', 'fullWidth', 'Same', true, 'Same', 'Same'],
        ['full-width row, other renderer text', 'fullWidth', 'Changed', true, undefined, 'Changed'],
        ['full-width row, renderer text hidden', 'fullWidth', 'Same', false, undefined, undefined],
    ] as const)(
        'a refresh keeping the renderer of a %s closes an open tooltip only if what it shows changes',
        async (_, rowKind, refreshText, refreshShows, keptText, nextText) => {
            class KeptRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');

                public init(params: ICellRendererParams): void {
                    this.eGui.textContent = 'Row';
                    if (refreshText) {
                        params.setTooltip!('Same');
                    }
                }

                public getGui(): HTMLElement {
                    return this.eGui;
                }

                public refresh(params: ICellRendererParams): boolean {
                    if (refreshText) {
                        params.setTooltip!(refreshText, () => refreshShows);
                    }
                    return true;
                }
            }
            const api = (
                await createGrid(
                    rowKind === 'groupRows'
                        ? {
                              columnDefs: [{ field: 'value', rowGroup: true, hide: true, tooltip: 'Column tip' }],
                              groupDisplayType: 'groupRows',
                              groupRowRenderer: KeptRenderer,
                          }
                        : { isFullWidthRow: () => true, fullWidthCellRenderer: KeptRenderer },
                    { modules: [RowGroupingModule] }
                )
            ).api;
            const events: string[] = [];
            api.addEventListener('tooltipShow', () => events.push('show'));
            api.addEventListener('tooltipHide', () => events.push('hide'));
            const row = getGridElement(api)!.querySelector<HTMLElement>('.ag-full-width-row')!;
            enter(row);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual([rowKind === 'groupRows' && !refreshText ? 'Column tip' : 'Same']);

            api.refreshCells({ rowNodes: [api.getDisplayedRowAtIndex(0)!] });
            await vi.advanceTimersByTimeAsync(1000);
            expect(visibleText()).toEqual(keptText ? [keptText] : []);
            expect(events).toEqual(keptText ? ['show'] : ['show', 'hide']);
            expect(getRegisteredTooltipSources([row])).toHaveLength(1);

            leave(row);
            await vi.advanceTimersByTimeAsync(1000);
            enter(row);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual(nextText ? [nextText] : []);
        }
    );

    test.each([
        ['another value', { value: 'Changed' }],
        ['a new data object with the same value', { value: 'First' }],
        ['no value', { value: '' }],
    ])('a refresh with %s closes the tooltip', async (_, data) => {
        const { api, first } = await createGrid();
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);

        api.getDisplayedRowAtIndex(0)!.setData(data);
        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual([]);
    });

    test('editing the cell closes a fixed-text tooltip whose component shows the formatted value', async () => {
        class FormattedTooltip extends InteractiveTooltip {
            public override init(params: ITooltipParams): void {
                this.getGui().textContent = String(params.valueFormatted);
            }
        }
        const { api, first } = await createGrid({
            columnDefs: [
                {
                    field: 'value',
                    tooltip: 'Fixed',
                    tooltipComponent: FormattedTooltip,
                    valueFormatter: (params) => `Formatted ${params.value}`,
                },
            ],
        });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Formatted First']);

        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Changed');
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual([]);
    });

    test('a refresh that changes nothing keeps a tooltip whose component is still initialising', async () => {
        let initialised = () => {};
        class DelayedTooltip extends InteractiveTooltip {
            public override init(params: ITooltipParams): AgPromise<void> {
                super.init(params);
                return new AgPromise<void>((resolve) => {
                    initialised = () => resolve();
                });
            }
        }
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: DelayedTooltip }],
        });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        api.refreshCells();
        initialised();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
    });

    test('a refresh updates the focus description of a cell whose tooltip stays open', async () => {
        let description: string | null = 'Before';
        const { api, first } = await createGrid({
            tooltipTrigger: 'hoverOrFocus',
            getTooltipAriaDescription: () => description,
        });
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['First']);
        expect(first).toHaveAccessibleDescription('Before');

        for (const next of ['After', null]) {
            description = next;
            api.refreshCells();
            expect(first).toHaveAccessibleDescription(next ?? '');
            expect(visibleText()).toEqual(['First']);
        }
    });

    test.each(['hovered', 'focused'] as const)(
        'a tooltip callback refreshing the cells of a %s cell runs once a refresh, its tooltip kept',
        async (state) => {
            let calls = 0;
            const { api, first } = await createGrid({
                columnDefs: [
                    {
                        field: 'value',
                        tooltip: (params) => {
                            ++calls;
                            params.api.refreshCells();
                            return 'Help';
                        },
                    },
                ],
                tooltipTrigger: state === 'hovered' ? 'hover' : 'focus',
            });
            if (state === 'hovered') {
                enter(first);
            } else {
                first.focus();
            }
            await vi.advanceTimersByTimeAsync(0);
            const shown = getVisibleTooltips();
            expect(visibleText()).toEqual(['Help']);

            const before = calls;
            api.refreshCells();
            await vi.advanceTimersByTimeAsync(0);
            expect({
                calls: calls - before,
                kept: getVisibleTooltips().map((element) => element === shown[0]),
            }).toEqual({
                calls: 1,
                kept: [true],
            });
        }
    );

    test('a refresh after rows above it change its row index closes the tooltip of a cell', async () => {
        const { api, first } = await createGrid({ columnDefs: [{ field: 'value', tooltip: 'Help' }] });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Help']);

        api.applyTransaction({ add: [{ value: 'Zero' }], addIndex: 0 });
        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect({ rowIndex: first.closest('.ag-row')!.getAttribute('row-index'), shown: visibleText() }).toEqual({
            rowIndex: '1',
            shown: [],
        });
    });

    test('a refresh after its cell value changes closes a tooltip whose text stays the same', async () => {
        const { api, first } = await createGrid({ columnDefs: [{ field: 'value', tooltip: 'Help' }] });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Help']);

        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Changed');
        await vi.advanceTimersByTimeAsync(0);
        expect({ cell: first.textContent, shown: visibleText() }).toEqual({ cell: 'Changed', shown: [] });
    });

    test('a refresh keeps the tooltip of a cell whose value getter returns a new value its column equals', async () => {
        const row = { id: 1 };
        const { api, first } = await createGrid({
            columnDefs: [
                {
                    colId: 'id',
                    valueGetter: (params) => [params.data.id],
                    equals: (shown, latest) => shown[0] === latest[0],
                    tooltip: 'Help',
                },
            ],
            rowData: [row],
        });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const shown = getVisibleTooltips();
        expect(visibleText()).toEqual(['Help']);

        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips().map((element) => element === shown[0])).toEqual([true]);

        row.id = 2;
        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect({ cell: first.textContent, shown: visibleText() }).toEqual({ cell: '2', shown: [] });
    });

    test('a refresh keeps the tooltip of a cell whose value stays NaN', async () => {
        const row = { value: NaN };
        const { api, first } = await createGrid({ columnDefs: [{ field: 'value', tooltip: 'Help' }], rowData: [row] });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const shown = getVisibleTooltips();
        expect(visibleText()).toEqual(['Help']);

        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips().map((element) => element === shown[0])).toEqual([true]);

        row.value = 1;
        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual([]);
    });

    test('a refresh keeps a tooltip whose callback returns the same object, and closes one returning a new object or whose formatted value changed, even where its column equals the values', async () => {
        class TextTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');
            public init(params: ITooltipParams): void {
                this.eGui.textContent = params.value.text;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }
        const sameTip = { text: 'Same' };
        let suffix = '';
        const api = (
            await createGrid({
                columnDefs: [
                    { colId: 'same', field: 'value', tooltip: () => sameTip, tooltipComponent: TextTooltip },
                    {
                        colId: 'fresh',
                        field: 'value',
                        tooltip: () => ({ text: 'Fresh' }),
                        tooltipComponent: TextTooltip,
                    },
                    {
                        colId: 'formatted',
                        field: 'value',
                        tooltip: 'Help',
                        valueFormatter: (params) => params.value + suffix,
                    },
                    {
                        colId: 'equal',
                        field: 'value',
                        tooltip: 'Help',
                        equals: () => true,
                        valueFormatter: (params) => params.value + suffix,
                    },
                ],
                rowData: [{ value: 'First' }],
            })
        ).api;
        const grid = getGridElement(api)!;
        const refreshWhileShown = async (colId: string, beforeRefresh?: () => void) => {
            const cell = grid.querySelector<HTMLElement>(`.ag-cell[col-id="${colId}"]`)!;
            enter(cell);
            await vi.advanceTimersByTimeAsync(0);
            const shown = getVisibleTooltips()[0];
            const text = visibleText();
            beforeRefresh?.();
            api.refreshCells();
            await vi.advanceTimersByTimeAsync(0);
            const after = getVisibleTooltips().map((tooltip) => (tooltip === shown ? 'kept' : tooltip.textContent));
            leave(cell);
            await vi.advanceTimersByTimeAsync(1000);
            return { colId, shown: text, after };
        };

        expect([
            await refreshWhileShown('same'),
            await refreshWhileShown('fresh'),
            await refreshWhileShown('formatted'),
            await refreshWhileShown('formatted', () => (suffix = ' changed')),
            await refreshWhileShown('equal', () => (suffix = ' again')),
        ]).toEqual([
            { colId: 'same', shown: ['Same'], after: ['kept'] },
            { colId: 'fresh', shown: ['Fresh'], after: [] },
            { colId: 'formatted', shown: ['Help'], after: ['kept'] },
            { colId: 'formatted', shown: ['Help'], after: [] },
            { colId: 'equal', shown: ['Help'], after: [] },
        ]);
    });

    test('moving focus from a shown tooltip to another cell keeps the document listeners the first added', async () => {
        const { first, second } = await createGrid({ tooltipTrigger: 'focus' });
        const added = vi.spyOn(first.ownerDocument, 'addEventListener');
        const keydowns = () => added.mock.calls.filter(([type]) => type === 'keydown').length;
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        const firstShown = { keydowns: keydowns(), shown: visibleText() };
        second.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect([firstShown, { keydowns: keydowns(), shown: visibleText() }]).toEqual([
            { keydowns: 1, shown: ['First'] },
            { keydowns: 1, shown: ['Second'] },
        ]);
    });

    test('locale text that hides an interactive tooltip as it opens leaves no tooltip element behind', async () => {
        let moveColumns = false;
        const { api, first } = await createGrid({
            columnDefs: [{ field: 'value', tooltip: 'Help' }, { field: 'other' }],
            tooltipInteraction: true,
            getLocaleText: (params) => {
                if (moveColumns && params.key === 'ariaLabelTooltip') {
                    moveColumns = false;
                    params.api.moveColumnByIndex(0, 1);
                }
                return params.defaultValue;
            },
        });
        moveColumns = true;
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect({
            moved: api.getColumnState()[0].colId,
            tooltips: document.querySelectorAll('.ag-tooltip').length,
        }).toEqual({
            moved: 'other',
            tooltips: 0,
        });
    });

    test('a tooltip callback removing its row during a refresh leaves no tooltip source on the removed cell', async () => {
        let removeRow = false;
        const { api, first } = await createGrid({
            columnDefs: [
                {
                    field: 'value',
                    tooltip: (params) => {
                        if (removeRow) {
                            removeRow = false;
                            params.api.applyTransaction({ remove: [params.data] });
                        }
                        return 'Help';
                    },
                },
            ],
        });
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        expect(getRegisteredTooltipSources([first])).toHaveLength(1);

        removeRow = true;
        api.refreshCells();
        await vi.advanceTimersByTimeAsync(0);
        expect({
            removed: !first.isConnected,
            shown: visibleText(),
            sources: getRegisteredTooltipSources([first]).length,
        }).toEqual({ removed: true, shown: [], sources: 0 });
    });

    test.each([
        ['destroys the grid', (api: GridApi) => api.destroy()],
        ['hides its column', (api: GridApi) => api.setColumnsVisible(['value'], false)],
    ])(
        'a custom header tooltip check that %s as its tooltip refreshes, keeping the text shown, leaves no tooltip',
        async (_action, act) => {
            let headerParams: IHeaderParams | undefined;
            class TooltipHeader implements IHeaderComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderParams): void {
                    headerParams = params;
                    this.eGui.textContent = params.displayName;
                    params.setTooltip('Help', () => true);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            const { api } = await createGrid({
                columnDefs: [{ field: 'value', headerComponent: TooltipHeader }, { field: 'other' }],
            });
            const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
            enter(header);
            await vi.advanceTimersByTimeAsync(0);
            const shownBefore = visibleText();

            let checks = 0;
            headerParams!.setTooltip('Help', () => {
                if (checks++ === 0) {
                    act(api);
                }
                return true;
            });
            await vi.advanceTimersByTimeAsync(0);
            expect({ checks, removed: !header.isConnected, shownBefore, shown: visibleText() }).toEqual({
                checks: 1,
                removed: true,
                shownBefore: ['Help'],
                shown: [],
            });
        }
    );

    test('a header name getter hiding its column as the header tooltip reads its label shows no tooltip', async () => {
        let armed = false;
        const { api } = await createGrid({
            columnDefs: [
                {
                    field: 'value',
                    headerValueGetter: (params) => {
                        if (armed) {
                            armed = false;
                            params.api.setColumnsVisible(['value'], false);
                        }
                        return 'Value';
                    },
                    headerTooltip: (params) => `${params.value} help`,
                },
                { field: 'other' },
            ],
        });
        const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
        armed = true;
        enter(header);
        await vi.advanceTimersByTimeAsync(0);
        expect({ armed, removed: !header.isConnected, shown: visibleText() }).toEqual({
            armed: false,
            removed: true,
            shown: [],
        });
    });

    test.each([
        ['removes its column', { shown: [] }],
        ['moves a column', { shown: ['Open column menu'], hiddenByScroll: [] }],
    ] as const)(
        'a column menu locale text that %s as the pointer moves from the header tooltip onto the button shows a tooltip only for a live button, and a body scroll hides it',
        async (action, expected) => {
            let armed = false;
            const api = (
                await createGrid(
                    {
                        columnDefs: [{ field: 'value', headerTooltip: 'Header' }, { field: 'other' }],
                        rowData: Array.from({ length: 50 }, (_, i) => ({ value: `Row ${i}` })),
                        rowHeight: 40,
                        enableControlTooltips: true,
                        getLocaleText: (params) => {
                            if (armed && params.key === 'tooltipColumnMenu') {
                                armed = false;
                                if (action === 'removes its column') {
                                    params.api.setGridOption('columnDefs', [{ field: 'other' }]);
                                } else {
                                    params.api.moveColumnByIndex(1, 0);
                                }
                            }
                            return params.defaultValue;
                        },
                    },
                    { modules: [ColumnMenuModule] }
                )
            ).api;
            fakeElementAttribute('clientHeight', 300, '.ag-grid-viewport');
            const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
            enter(header);
            await vi.advanceTimersByTimeAsync(0);
            const shownBefore = visibleText();

            armed = true;
            enter(header.querySelector<HTMLElement>('.ag-header-cell-menu-button')!);
            await vi.advanceTimersByTimeAsync(1000);
            const shown = visibleText();
            // a scroll hides only a tooltip that is shown
            let hiddenByScroll: string[] | undefined;
            if (shown.length) {
                api.ensureIndexVisible(40, 'top');
                await vi.advanceTimersByTimeAsync(20);
                hiddenByScroll = visibleText();
            }
            expect({ shownBefore, armed, shown, hiddenByScroll }).toEqual({
                shownBefore: ['Header'],
                armed: false,
                ...expected,
            });
        }
    );

    test.each(['removes its column', 'redraws its row'] as const)(
        'moving from a shown tooltip to a cell whose tooltip callback %s shows no tooltip for that cell and throws nothing',
        async (action) => {
            let destroyNext = false;
            let destroyed = false;
            const { first, second } = await createGrid({
                columnDefs: [
                    { field: 'value', tooltip: true },
                    {
                        field: 'other',
                        tooltip: (params) => {
                            if (destroyNext) {
                                destroyNext = false;
                                destroyed = true;
                                if (action === 'removes its column') {
                                    params.api.setGridOption('columnDefs', [{ field: 'value', tooltip: true }]);
                                } else {
                                    params.api.redrawRows();
                                }
                            }
                            return 'Other tip';
                        },
                    },
                ],
                rowData: [{ value: 'First', other: 'Other' }],
            });
            const errors: unknown[] = [];
            const onError = (event: ErrorEvent) => errors.push(event.error);
            window.addEventListener('error', onError);
            try {
                enter(first);
                await vi.advanceTimersByTimeAsync(0);
                const shownBefore = visibleText();

                leave(first);
                destroyNext = true;
                enter(second);
                await vi.advanceTimersByTimeAsync(1000);
                expect({
                    shownBefore,
                    destroyed,
                    attached: second.isConnected,
                    otherShown: visibleText().includes('Other tip'),
                    errors,
                }).toEqual({ shownBefore: ['First'], destroyed: true, attached: false, otherShown: false, errors: [] });
            } finally {
                window.removeEventListener('error', onError);
            }
        }
    );

    test.each([
        ['hovered', 'setTooltip'],
        ['focused', 'setTooltip'],
        ['hovered', 'columnDefs'],
        ['focused', 'columnDefs'],
    ])('a %s cell shows a tooltip given by %s before the show delay ends', async (state, source) => {
        let rendererParams!: ICellRendererParams;
        const { api, first } = await createGrid({
            columnDefs: [
                {
                    field: 'value',
                    cellRenderer: (params: ICellRendererParams) => {
                        rendererParams ??= params;
                        return String(params.value);
                    },
                },
            ],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 500,
        });
        if (state === 'hovered') {
            enter(first);
        } else {
            first.focus();
        }
        await vi.advanceTimersByTimeAsync(100);
        if (source === 'setTooltip') {
            rendererParams.setTooltip('Late', () => true);
        } else {
            api.setGridOption('columnDefs', [{ field: 'value', tooltip: 'Late' }]);
        }
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(500);
        expect(visibleText()).toEqual(['Late']);
    });

    test.each(['a shadow root of its own', "the application's own container"])(
        'a validation element in %s shows its message on hover',
        async (place) => {
            const container = document.createElement('div');
            onTestFinished(() => container.remove());
            const input = document.createElement('input');
            class Editor implements ICellEditorComp {
                private readonly eGui = document.createElement('div');
                public init(): void {
                    if (place.startsWith('a shadow')) {
                        this.eGui.attachShadow({ mode: 'closed' }).append(input);
                    } else {
                        container.append(input);
                        document.body.append(container);
                    }
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public getValue(): string {
                    return 'Bad';
                }
                public getValidationErrors(): string[] {
                    return ['Invalid value'];
                }
                public getValidationElement(): HTMLElement {
                    return input;
                }
            }
            const api = (
                await createGrid({
                    columnDefs: [{ field: 'value', editable: true, cellEditor: Editor }],
                    invalidEditValueMode: 'block',
                })
            ).api;
            const added = vi.spyOn(input, 'addEventListener');
            const removed = vi.spyOn(input, 'removeEventListener');
            api.startEditingCell({ rowIndex: 0, colKey: 'value' });
            await vi.advanceTimersByTimeAsync(0);
            enter(input);
            await vi.advanceTimersByTimeAsync(300);
            expect(visibleText()).toEqual(['Invalid value']);

            leave(input);
            await vi.advanceTimersByTimeAsync(1000);
            api.stopEditing(true);
            const types = added.mock.calls.map(([type]) => type).sort();
            expect(types).toContain('mouseenter');
            expect(removed.mock.calls.map(([type]) => type).sort()).toEqual(types);
        }
    );

    test('a validation element in a shadow root shows its message when it takes focus, which need not be visible focus', async () => {
        const input = document.createElement('input');
        class Editor implements ICellEditorComp {
            private readonly eGui = document.createElement('div');
            public init(): void {
                this.eGui.attachShadow({ mode: 'closed' }).append(input);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public getValue(): string {
                return 'Bad';
            }
            public getValidationErrors(): string[] {
                return ['Invalid value'];
            }
            public getValidationElement(): HTMLElement {
                return input;
            }
        }
        const api = (
            await createGrid({
                columnDefs: [{ field: 'value', editable: true, cellEditor: Editor }],
                invalidEditValueMode: 'block',
                tooltipTrigger: 'focus',
            })
        ).api;
        api.startEditingCell({ rowIndex: 0, colKey: 'value' });
        await vi.advanceTimersByTimeAsync(0);
        input.focus();
        await vi.advanceTimersByTimeAsync(300);
        expect(visibleText()).toEqual(['Invalid value']);
    });

    test.each([
        { tooltipInteraction: false, shown: [] },
        { tooltipInteraction: true, shown: ['First'] },
    ])(
        'a tooltip holding focus as the pointer leaves its cell stays only while interactive: $tooltipInteraction',
        async ({ tooltipInteraction, shown }) => {
            const first = (
                await createGrid({
                    columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: InteractiveTooltip }],
                    tooltipInteraction,
                })
            ).first;
            enter(first);
            await vi.advanceTimersByTimeAsync(0);
            getVisibleTooltips()[0].querySelector('input')!.focus();
            leave(first);
            await vi.advanceTimersByTimeAsync(1000);
            expect(visibleText()).toEqual(shown);
        }
    );

    test('a validation element two editors of a row share formats each message once per hover, still shows and records touches for the one left when the other is destroyed, and keeps no listener once both are', async () => {
        const container = document.createElement('div');
        const input = document.createElement('input');
        container.append(input);
        document.body.append(container);
        onTestFinished(() => container.remove());
        const added = vi.spyOn(input, 'addEventListener');
        const removed = vi.spyOn(input, 'removeEventListener');
        const destroyed: string[] = [];
        class Editor implements ICellEditorComp {
            private readonly eGui = document.createElement('div');
            private colId = '';
            public init(params: ICellEditorParams): void {
                this.colId = params.column.getColId();
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public getValue(): string {
                return 'Bad';
            }
            public getValidationErrors(): string[] {
                return [`Invalid ${this.colId}`];
            }
            public getValidationElement(): HTMLElement {
                return input;
            }
            public destroy(): void {
                destroyed.push(this.colId);
            }
        }
        let messagesFormatted = 0;
        const api = (
            await createGrid({
                columnDefs: [
                    { field: 'a', editable: true, cellEditor: Editor },
                    { field: 'b', editable: true, cellEditor: Editor },
                ],
                rowData: [{ a: 'A', b: 'B' }],
                editType: 'fullRow',
                invalidEditValueMode: 'block',
                getLocaleText: ({ key, defaultValue }) => {
                    if (key === 'tooltipValidationErrorSeparator') {
                        messagesFormatted++;
                    }
                    return defaultValue;
                },
            })
        ).api;
        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await vi.advanceTimersByTimeAsync(0);
        const formattedBefore = messagesFormatted;
        enter(input);
        await vi.advanceTimersByTimeAsync(300);
        expect(messagesFormatted - formattedBefore).toBe(2);
        leave(input);
        await vi.advanceTimersByTimeAsync(1000);

        api.setColumnsVisible(['b'], false);
        await vi.advanceTimersByTimeAsync(0);
        expect(destroyed).toEqual(['b']);
        enter(input);
        await vi.advanceTimersByTimeAsync(300);
        expect(visibleText()).toEqual(['Invalid a']);
        leave(input);
        await vi.advanceTimersByTimeAsync(1000);

        // A swipe's compatibility mouseenter, past the window from its touchstart but within it from its touchend.
        const touchAt = (clientX: number) => {
            const touch = new Touch({ identifier: 1, target: input, clientX, clientY: 0 });
            return { bubbles: true, touches: [touch], changedTouches: [touch] };
        };
        input.dispatchEvent(new TouchEvent('touchstart', touchAt(0)));
        input.dispatchEvent(new TouchEvent('touchmove', touchAt(100)));
        await vi.advanceTimersByTimeAsync(300);
        input.dispatchEvent(new TouchEvent('touchend', { ...touchAt(100), touches: [] }));
        await vi.advanceTimersByTimeAsync(600);
        enter(input);
        await vi.advanceTimersByTimeAsync(300);
        expect(visibleText()).toEqual([]);

        api.stopEditing(true);
        const listenerIds = new Map<unknown, number>();
        const listeners = (spy: typeof added) =>
            spy.mock.calls
                .map(([type, listener, options]) => {
                    const capture = typeof options === 'boolean' ? options : !!options?.capture;
                    if (!listenerIds.has(listener)) {
                        listenerIds.set(listener, listenerIds.size);
                    }
                    return `${type} ${listenerIds.get(listener)} ${capture}`;
                })
                .sort();
        expect(listeners(removed)).toEqual(listeners(added));
    });

    test.each(['Escape', 'tooltipHideDelay'])(
        'a header tooltip closed by %s stays closed as the pointer leaves an empty nested control',
        async (closedBy) => {
            const api = (
                await createGrid({
                    columnDefs: [{ field: 'value', headerTooltip: 'Header' }],
                    enableControlTooltips: true,
                    tooltipHideDelay: 2000,
                })
            ).api;
            const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell')!;
            const indicator = header.querySelector<HTMLElement>('.ag-sort-indicator-container')!;
            enter(header);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual(['Header']);
            if (closedBy === 'Escape') {
                document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            }
            await vi.advanceTimersByTimeAsync(4000);
            expect(visibleText()).toEqual([]);

            indicator.dispatchEvent(new MouseEvent('mouseenter', { relatedTarget: header }));
            await vi.advanceTimersByTimeAsync(1000);
            indicator.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: header }));
            await vi.advanceTimersByTimeAsync(1000);
            expect(visibleText()).toEqual([]);
        }
    );

    test.each(['tooltip', 'headerTooltip'])('a number given as %s shows as it is', async (property) => {
        const { api, first } = await createGrid({
            columnDefs: [Object.assign({ field: 'value' }, { [property]: 2024 })],
        });
        enter(property === 'tooltip' ? first : getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell')!);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['2024']);
    });

    test.each(['singleColumn', 'groupRows'] as const)(
        'a group tooltip never reads a tooltipField its tooltipValueGetter overrides (%s)',
        async (groupDisplayType) => {
            enableDevValidations({ suppress: [306] });
            const readHint = vi.fn(() => 'Hint');
            const row = Object.defineProperty({ country: 'Ireland', value: 1 }, 'hint', { get: readHint });
            const api = (
                await createGrid(
                    {
                        columnDefs: [
                            {
                                field: 'country',
                                rowGroup: true,
                                tooltipField: 'hint',
                                tooltipValueGetter: () => 'Getter',
                            },
                            { field: 'value', tooltipField: 'hint', tooltipValueGetter: () => 'Getter' },
                        ],
                        rowData: [row],
                        groupDisplayType,
                        groupDefaultExpanded: -1,
                        autoGroupColumnDef: { tooltipField: 'hint', tooltipValueGetter: () => 'Getter' },
                    },
                    { modules: [RowGroupingModule] }
                )
            ).api;
            const shown: (string | null)[][] = [];
            for (const element of getGridElement(api)!.querySelectorAll<HTMLElement>(
                '[col-id="ag-Grid-AutoColumn"].ag-cell, .ag-full-width-row'
            )) {
                enter(element);
                await vi.advanceTimersByTimeAsync(300);
                shown.push(visibleText());
                leave(element);
                await vi.advanceTimersByTimeAsync(1000);
            }
            expect(shown).toContainEqual(['Getter']);
            expect(readHint).not.toHaveBeenCalled();
        }
    );

    test('Enter on a blocked invalid edit keeps its validation message open', async () => {
        const { api, first } = await createGrid({
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditorParams: { getValidationErrors: () => ['Invalid value'] },
                },
            ],
            tooltipTrigger: 'hoverOrFocus',
            invalidEditValueMode: 'block',
        });
        api.startEditingCell({ rowIndex: 0, colKey: 'value' });
        await vi.advanceTimersByTimeAsync(0);
        const input = first.querySelector('input')!;
        enter(input);
        await vi.advanceTimersByTimeAsync(300);
        const tooltip = getVisibleTooltips()[0];
        expect(visibleText()).toEqual(['Invalid value']);

        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await vi.advanceTimersByTimeAsync(300);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
        expect(api.getEditingCells()).toHaveLength(1);
    });

    test("an open editor's validation message passes its cell to the tooltip callbacks", async () => {
        const position = vi.fn(() => 'top' as const);
        const { api, first } = await createGrid({
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditorParams: { getValidationErrors: () => ['Invalid value'] },
                },
            ],
            tooltipPosition: position,
        });
        api.startEditingCell({ rowIndex: 1, colKey: 'value' });
        await vi.advanceTimersByTimeAsync(0);
        const second = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell')[1];
        enter(second.querySelector('input')!);
        await vi.advanceTimersByTimeAsync(300);
        expect(visibleText()).toEqual(['Invalid value']);

        const column = api.getColumn('value')!;
        const node = api.getDisplayedRowAtIndex(1)!;
        expect(position).toHaveBeenCalledWith(
            expect.objectContaining({
                location: 'cellEditor',
                value: 'Invalid value',
                column,
                colDef: column.getColDef(),
                rowIndex: 1,
                node,
                data: node.data,
            })
        );
        expect(first.querySelector('input')).toBeNull();
    });

    test('hidden tooltips leave no listener on the document', async () => {
        const api = await gridMgr.createGridAndWait('document-listeners', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }, { value: 'Second' }],
            tooltipShowDelay: 0,
        });
        const cells = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell');
        const shown: string[] = [];
        const add = vi.spyOn(document, 'addEventListener');
        const remove = vi.spyOn(document, 'removeEventListener');
        vi.useFakeTimers();
        for (const cell of cells) {
            enter(cell);
            await vi.advanceTimersByTimeAsync(10);
            shown.push(...visibleText());
            cell.dispatchEvent(new MouseEvent('mouseleave', { clientX: 900, clientY: 900 }));
            await vi.advanceTimersByTimeAsync(2000);
        }
        const left = add.mock.calls.filter(
            ([type, listener]) => !remove.mock.calls.some((removed) => removed[0] === type && removed[1] === listener)
        );
        expect(shown).toEqual(['First', 'Second']);
        expect(add).toHaveBeenCalledWith('keydown', expect.any(Function), true);
        expect(left.map(([type]) => type)).toEqual([]);
    });

    test('a tooltip the pointer leaves fades out hidden from assistive technology, its component destroyed after the fade', async () => {
        const destroy = vi.fn();
        class DestroyedTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');
            public init(params: ITooltipParams): void {
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public destroy = destroy;
        }
        const first = (
            await createGrid({ columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: DestroyedTooltip }] })
        ).first;
        enter(first);
        await vi.advanceTimersByTimeAsync(0);
        const [tooltip] = queryAllByRole(document.body, 'tooltip');
        expect(tooltip).toHaveTextContent('First');
        leave(first);
        await vi.advanceTimersByTimeAsync(100);
        expect(queryAllByRole(document.body, 'tooltip')).toEqual([]);
        expect(tooltip).toBeInTheDocument();
        expect(tooltip).not.toHaveStyle({ display: 'none' });
        expect(destroy).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1000);
        expect(destroy).toHaveBeenCalledTimes(1);
    });

    describe('control tooltips', () => {
        beforeEach(() => {
            const matches = Element.prototype.matches;
            vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
                return selector === ':focus-visible' ? document.activeElement === this : matches.call(this, selector);
            });
        });

        const createPagedGrid = async (options: GridOptions = {}) => {
            const grid = await createGrid({
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                enableControlTooltips: true,
                localeText: { tooltipNextPage: 'Next page action' },
                ...options,
            });
            return { api: grid.api, next: getByRole(document.body, 'button', { name: 'Go to next page' }) };
        };

        test('a control tooltip dismissed from the keyboard disappears at once', async () => {
            const next = (await createPagedGrid()).next;
            next.focus();
            await vi.advanceTimersByTimeAsync(0);
            const [tooltip] = getVisibleTooltips();
            expect(tooltip).toBeVisible();
            next.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            expect(tooltip).not.toBeVisible();
        });

        test('a control with empty tooltip text gets no browser title', async () => {
            const next = (await createPagedGrid({ enableBrowserTooltips: true, localeText: { tooltipNextPage: '' } }))
                .next;
            expect(next).not.toHaveAttribute('title');
        });
    });

    test('a cell whose grid title the app removed gets an empty title on hover once its tooltip text empties', async () => {
        let tip = 'Browser tip';
        const api = await gridMgr.createGridAndWait('tooltip-title-removed', {
            columnDefs: [{ field: 'value', tooltip: () => tip }],
            rowData: [{ value: 'A' }],
            enableBrowserTooltips: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        expect(cell.getAttribute('title')).toBe('Browser tip');

        cell.removeAttribute('title');
        tip = '';
        enter(cell);
        expect(cell.getAttribute('title')).toBe('');
    });
});
