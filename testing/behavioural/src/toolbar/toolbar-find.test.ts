import { fireEvent, getByRole, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    getVisibleTooltips,
    mockGridLayout,
    waitForEvent,
} from 'ag-test-utils';

import type { GridOptions, ToolbarBuiltInItemDef } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    LocaleModule,
    PinnedRowModule,
    TooltipModule,
    enableDevValidations,
} from 'ag-grid-community';
import { FindModule, ToolbarModule } from 'ag-grid-enterprise';

describe('Toolbar find item', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, FindModule, LocaleModule, PinnedRowModule, ToolbarModule],
    });

    afterEach(() => {
        gridMgr.reset();
        vi.useRealTimers();
        vi.restoreAllMocks();
        mockGridLayout.useRealOffsetDimensions = false;
    });

    test('renders input with placeholder', async () => {
        const api = gridMgr.createGrid('find-render', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            toolbar: {
                items: ['agFindToolbarItem'],
            },
        });
        await new GridColumns(api, `renders input with placeholder setup`).checkColumns(`
            CENTER
            └── name "Name" width:200
        `);
        await new GridRows(api, `renders input with placeholder setup`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Alice"
        `);

        await waitForEvent('firstDataRendered', api);

        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const input = gridDiv.querySelector<HTMLInputElement>('.ag-toolbar-input-field');
        expect(input).not.toBeNull();
        expect(input!.type).toBe('text');
        expect(input!.placeholder).toBe('Find...');
        expect(input!.getAttribute('aria-label')).toBe('Find');
        await new GridRows(api, `renders input with placeholder final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Alice"
        `);
    });

    test('accepts pre-existing ToolbarBuiltInItemDef typing for input items', async () => {
        // compile-time compatibility pin: this assignment must keep compiling for released user code
        const legacyDef: ToolbarBuiltInItemDef = { toolbarItem: 'agFindToolbarItem' };
        const api = gridMgr.createGrid('find-legacy-def', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            toolbar: { items: [legacyDef] },
        });
        await waitForEvent('firstDataRendered', api);

        expect(TestGridsManager.getHTMLElement(api)!.querySelector('.ag-toolbar-input-field')).not.toBeNull();
    });

    test('toolbarItemParams.browserAutoComplete overrides enableInputAutoComplete', async () => {
        const api = gridMgr.createGrid('find-autocomplete-override', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            enableInputAutoComplete: true,
            toolbar: {
                items: [{ toolbarItem: 'agFindToolbarItem', toolbarItemParams: { browserAutoComplete: false } }],
            },
        });
        await waitForEvent('firstDataRendered', api);

        const input = TestGridsManager.getHTMLElement(api)!.querySelector<HTMLInputElement>('.ag-toolbar-input-field')!;
        expect(input.getAttribute('autocomplete')).toBe('off');
    });

    test('sets findSearchValue on input', async () => {
        const api = gridMgr.createGrid('find-input', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            toolbar: {
                items: ['agFindToolbarItem'],
            },
        });
        await new GridColumns(api, `sets findSearchValue on input setup`).checkColumns(`
            CENTER
            └── name "Name" width:200
        `);
        await new GridRows(api, `sets findSearchValue on input setup`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Alice"
        `);

        await waitForEvent('firstDataRendered', api);

        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const input = gridDiv.querySelector<HTMLInputElement>('.ag-toolbar-input-field')!;
        input.value = 'Alice';
        input.dispatchEvent(new Event('input'));

        await waitFor(() => expect(api.getGridOption('findSearchValue')).toBe('Alice'));
        const clearButton = gridDiv.querySelector<HTMLButtonElement>('.ag-input-field-clear-button')!;
        const findButtons = gridDiv.querySelectorAll<HTMLButtonElement>('.ag-toolbar-find-button');
        expect(clearButton.classList.contains('ag-hidden')).toBe(false);
        expect(findButtons).toHaveLength(2);
        expect(clearButton.compareDocumentPosition(findButtons[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        const user = userEvent.setup();
        input.focus();
        await user.tab();
        expect(document.activeElement).toBe(clearButton);
        await user.tab({ shift: true });
        expect(document.activeElement).toBe(input);

        fireEvent.mouseDown(clearButton);
        fireEvent.click(clearButton);

        expect(input.value).toBe('');
        expect(api.getGridOption('findSearchValue')).toBe('');
        expect(document.activeElement).toBe(input);
        expect(clearButton.classList.contains('ag-hidden')).toBe(true);
        await new GridRows(api, `sets findSearchValue on input final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Alice"
        `);
    });

    test('input follows an external findSearchValue change', async () => {
        const api = gridMgr.createGrid('find-external-change', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            toolbar: {
                items: ['agFindToolbarItem'],
            },
        });
        await waitForEvent('firstDataRendered', api);

        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const input = gridDiv.querySelector<HTMLInputElement>('.ag-toolbar-input-field')!;
        const matchCount = gridDiv.querySelector<HTMLLabelElement>('.ag-toolbar-find-match-count')!;
        expect(input.value).toBe('');

        api.setGridOption('findSearchValue', 'Alice');

        await waitFor(() => {
            expect(input.value).toBe('Alice');
            expect(matchCount.textContent).toBe('0/1');
        });

        api.setGridOption('findSearchValue', undefined);

        await waitFor(() => {
            expect(input.value).toBe('');
            expect(matchCount.textContent).toBe('');
        });
    });

    test('match count is a label associated with the input', async () => {
        const api = gridMgr.createGrid('find-match-count-label', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            toolbar: {
                items: ['agFindToolbarItem'],
            },
        });
        await new GridColumns(api, `match count is a label associated with the input setup`).checkColumns(`
            CENTER
            └── name "Name" width:200
        `);
        await new GridRows(api, `match count is a label associated with the input setup`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Alice"
        `);

        await waitForEvent('firstDataRendered', api);

        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const input = gridDiv.querySelector<HTMLInputElement>('.ag-toolbar-input-field')!;
        const matchCount = gridDiv.querySelector<HTMLLabelElement>('.ag-toolbar-find-match-count')!;

        expect(matchCount.tagName).toBe('LABEL');
        expect(input.id).toBeTruthy();
        expect(matchCount.getAttribute('for')).toBe(input.id);
        await new GridRows(api, `match count is a label associated with the input final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Alice"
        `);
    });

    test.each([
        ['Go to next match', [1, 2, 3], 'Go to next match'],
        ['Go to previous match', [3, 2, 1], 'Go to previous match'],
    ] as const)('%s dismisses its hint on activation while keeping navigation focus', async (name, matches, hint) => {
        // Keep matches in the viewport so navigation does not trigger scroll dismissal.
        mockGridLayout.useRealOffsetDimensions = true;
        const rowData = [{ name: 'Alice' }, { name: 'Anna' }];
        const api = await gridMgr.createGridAndWait(
            'find-tooltip',
            {
                columnDefs: [{ field: 'name' }],
                rowData,
                toolbar: { items: ['agFindToolbarItem'] },
                findSearchValue: 'a',
                enableControlTooltips: true,
            },
            { modules: [TooltipModule] }
        );
        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const buttons = ['Go to next match', 'Go to previous match'].map((label) =>
            getByRole(gridDiv, 'button', { name: label })
        );
        const button = getByRole(gridDiv, 'button', { name });
        const matchesSelector = button.matches;
        vi.spyOn(button, 'matches').mockImplementation((selector) =>
            selector === ':focus-visible' ? document.activeElement === button : matchesSelector.call(button, selector)
        );
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });

        expect(api.findGetTotalMatches()).toBe(3);
        for (const button of buttons) {
            expect(button).toBeEnabled();
        }
        button.focus();
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        expect(tooltip).toHaveTextContent(hint);

        for (const activeMatch of matches) {
            await user.keyboard('{Enter}');
            await vi.advanceTimersByTimeAsync(0);
            expect(api.findGetActiveMatch()?.numOverall).toBe(activeMatch);
            expect(button).toHaveFocus();
            expect(getVisibleTooltips()).toEqual([]);
        }

        await user.keyboard('{Escape}{Enter}');
        await vi.advanceTimersByTimeAsync(0);
        expect(api.findGetActiveMatch()?.numOverall).toBe(matches[0]);
        expect(button).toHaveFocus();
        expect(getVisibleTooltips()).toEqual([]);

        button.blur();
        button.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent(hint);

        api.setGridOption('rowData', [{ name: 'Bob' }]);
        await vi.advanceTimersByTimeAsync(0);
        for (const button of buttons) {
            expect(button).toBeDisabled();
        }
        expect(getVisibleTooltips()).toEqual([]);

        api.setGridOption('rowData', rowData);
        await vi.advanceTimersByTimeAsync(0);
        for (const button of buttons) {
            expect(button).toBeEnabled();
        }
        button.blur();
        button.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent(hint);
    });

    describe('current match announcement', () => {
        const rowData = [
            { name: 'Alice', age: 30 },
            { name: 'Anna', age: 25 },
            { name: 'Bob', age: 40 },
        ];

        async function createFindGrid(id: string, options: Partial<GridOptions> = {}) {
            const api = gridMgr.createGrid(id, {
                columnDefs: [{ field: 'name' }, { field: 'age' }],
                rowData,
                toolbar: { items: ['agFindToolbarItem'] },
                ...options,
            });
            await waitForEvent('firstDataRendered', api);
            const gridDiv = TestGridsManager.getHTMLElement(api)!;
            const input = gridDiv.querySelector<HTMLInputElement>('.ag-toolbar-input-field')!;
            const announcement = gridDiv.querySelector<HTMLElement>('.ag-aria-description-container')!;
            const matchCount = gridDiv.querySelector<HTMLLabelElement>('.ag-toolbar-find-match-count')!;
            return { api, gridDiv, input, announcement, matchCount };
        }

        function pressEnter(input: HTMLInputElement, shiftKey = false): void {
            fireEvent.keyDown(input, { key: 'Enter', shiftKey });
        }

        async function expectAnnouncement(announcement: HTMLElement, text: string): Promise<void> {
            await waitFor(() => expect(announcement.textContent).toBe(text));
        }

        // the announcement is debounced and then written on a second timer
        async function settleAnnouncement(): Promise<void> {
            for (let i = 0; i < 3; ++i) {
                await asyncSetTimeout(0);
            }
        }

        function activeMarks(gridDiv: HTMLElement): HTMLElement[] {
            return Array.from(gridDiv.querySelectorAll<HTMLElement>('mark.ag-find-active-match'));
        }

        test('announces the match position, column and row as the user navigates', async () => {
            const { api, gridDiv, input, announcement, matchCount } = await createFindGrid('find-announce-navigate');
            await new GridRows(api, 'announces the match position setup').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 name:"Alice" age:30
                ├── LEAF id:1 name:"Anna" age:25
                └── LEAF id:2 name:"Bob" age:40
            `);

            input.value = 'a';
            pressEnter(input);
            await expectAnnouncement(announcement, 'Match 1 of 3, Name, row 1');
            expect(matchCount.textContent).toBe('1/3');

            pressEnter(input);
            await expectAnnouncement(announcement, 'Match 2 of 3, Name, row 2');

            pressEnter(input, true);
            await expectAnnouncement(announcement, 'Match 1 of 3, Name, row 1');

            gridDiv.querySelectorAll<HTMLButtonElement>('.ag-toolbar-find-button')[1].click();
            await expectAnnouncement(announcement, 'Match 2 of 3, Name, row 2');
        });

        test('match count label is not a live region', async () => {
            const { input, matchCount } = await createFindGrid('find-match-count-not-live');

            input.value = 'a';
            pressEnter(input);

            await waitFor(() => expect(matchCount.textContent).toBe('1/3'));
            expect(matchCount.tagName).toBe('LABEL');
            expect(matchCount.getAttribute('for')).toBe(input.id);
            expect(matchCount.hasAttribute('aria-live')).toBe(false);
        });

        test('does not re-announce when findChanged fires without the match moving', async () => {
            const { api, input, announcement } = await createFindGrid('find-announce-gated', {
                getRowId: (params) => params.data.name,
            });

            input.value = 'a';
            pressEnter(input);
            await expectAnnouncement(announcement, 'Match 1 of 3, Name, row 1');

            announcement.textContent = '';
            api.applyTransaction({ update: [{ name: 'Bob', age: 41 }] });
            await settleAnnouncement();
            expect(announcement.textContent).toBe('');

            api.findNext();
            await expectAnnouncement(announcement, 'Match 2 of 3, Name, row 2');
        });

        test('re-announces a single match when navigation wraps onto it', async () => {
            const { input, announcement } = await createFindGrid('find-announce-single');

            input.value = 'bob';
            pressEnter(input);
            await expectAnnouncement(announcement, 'Match 1 of 1, Name, row 3');

            announcement.textContent = '';
            pressEnter(input);
            await waitFor(() => expect(announcement.textContent).toContain('Match 1 of 1, Name, row 3'));
        });

        test('does not announce an initial findSearchValue on load', async () => {
            const { announcement, matchCount } = await createFindGrid('find-announce-initial', {
                findSearchValue: 'a',
            });

            await waitFor(() => expect(matchCount.textContent).toBe('0/3'));
            await settleAnnouncement();
            expect(announcement.textContent).toBe('');
        });

        test('announces the match count in words while the user types', async () => {
            const { input, announcement } = await createFindGrid('find-announce-typing');

            input.focus();
            input.value = 'a';
            input.dispatchEvent(new Event('input'));
            await expectAnnouncement(announcement, '3 matches');

            input.value = 'bob';
            input.dispatchEvent(new Event('input'));
            await expectAnnouncement(announcement, '1 match');

            input.value = 'zzz';
            input.dispatchEvent(new Event('input'));
            await expectAnnouncement(announcement, 'No matches');
        });

        test('a locale phrases the match count announcement', async () => {
            const { input, announcement } = await createFindGrid('find-announce-locale', {
                localeText: { ariaFindMatchCount: '${total} 件一致' },
            });

            input.focus();
            input.value = 'a';
            input.dispatchEvent(new Event('input'));

            await expectAnnouncement(announcement, '3 件一致');
        });

        test.each<[string, Partial<GridOptions>]>([
            ['localeText', { localeText: { contains: 'Enthält' } }],
            ['getLocaleText', { getLocaleText: ({ defaultValue }) => defaultValue }],
        ])('an app locale set through %s without the count keys announces the bare counter', async (_, options) => {
            const { input, announcement } = await createFindGrid('find-announce-app-locale', options);

            input.focus();
            input.value = 'a';
            input.dispatchEvent(new Event('input'));

            await expectAnnouncement(announcement, '0/3');
        });

        test('a silent update cancels a pending announcement with the same text', async () => {
            const { api, input, announcement } = await createFindGrid('find-announce-silent-cancel');

            input.focus();
            api.setGridOption('findSearchValue', 'a');
            input.blur();
            api.findRefresh();

            await settleAnnouncement();
            expect(announcement.textContent).toBe('');
        });

        test('row number counts pinned top rows', async () => {
            const { input, announcement } = await createFindGrid('find-announce-pinned', {
                pinnedTopRowData: [{ name: 'Zed', age: 1 }],
            });

            input.value = 'bob';
            pressEnter(input);
            await expectAnnouncement(announcement, 'Match 1 of 1, Name, row 4');
        });

        test('a localeText written with ${variable} still fills the values by position', async () => {
            const { input, announcement } = await createFindGrid('find-announce-positional-locale', {
                localeText: {
                    ariaFindActiveMatch: 'Treffer ${variable} von ${variable}, ${variable}, Zeile ${variable}',
                },
            });

            input.value = 'a';
            pressEnter(input);
            await expectAnnouncement(announcement, 'Treffer 1 von 3, Name, Zeile 1');
        });

        test('marks only the active match with aria-current', async () => {
            const { api, gridDiv } = await createFindGrid('find-aria-current', { findSearchValue: 'a' });

            api.findNext();
            await waitFor(() => expect(activeMarks(gridDiv)).toHaveLength(1));
            const first = activeMarks(gridDiv)[0];
            expect(first.getAttribute('aria-current')).toBe('true');
            const others = Array.from(gridDiv.querySelectorAll('mark.ag-find-match:not(.ag-find-active-match)'));
            expect(others.length).toBeGreaterThan(0);
            for (const mark of others) {
                expect(mark.hasAttribute('aria-current')).toBe(false);
            }

            api.findNext();
            await waitFor(() => expect(activeMarks(gridDiv)[0]).not.toBe(first));
            expect(activeMarks(gridDiv)[0].getAttribute('aria-current')).toBe('true');
            expect(gridDiv.querySelectorAll('mark[aria-current]')).toHaveLength(1);
        });
    });

    describe('missing FindModule', () => {
        const minimalGridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, ToolbarModule],
        });

        afterEach(() => {
            minimalGridMgr.reset();
        });

        test('hides find and logs error when FindModule is not registered', async () => {
            // This test deliberately triggers error #302 (module not registered) and asserts it via a console spy.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [302] });
            const errorSpy = vitest.spyOn(console, 'error').mockImplementation(() => {});

            const api = minimalGridMgr.createGrid('find-no-module', {
                columnDefs: [{ field: 'name' }],
                rowData: [{ name: 'Alice' }],
                toolbar: { items: ['agFindToolbarItem'] },
            });
            await new GridColumns(api, `hides find and logs error when FindModule is not registered setup`)
                .checkColumns(`
                    CENTER
                    └── name "Name" width:200
                `);
            await new GridRows(api, `hides find and logs error when FindModule is not registered setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 name:"Alice"
            `);

            await waitForEvent('firstDataRendered', api);

            const gridDiv = TestGridsManager.getHTMLElement(api)!;
            const item = gridDiv.querySelector<HTMLElement>('.ag-toolbar-find');
            expect(item).not.toBeNull();
            expect(item!.classList.contains('ag-hidden')).toBe(true);

            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('error #302'),
                expect.stringContaining('agFindToolbarItem'),
                expect.anything()
            );

            errorSpy.mockRestore();
            await new GridRows(api, `hides find and logs error when FindModule is not registered final state`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0 name:"Alice"
                `
            );
        });
    });
});
