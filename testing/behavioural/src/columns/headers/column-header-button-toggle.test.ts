import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, TextFilterModule } from 'ag-grid-community';
import { ColumnMenuModule } from 'ag-grid-enterprise';

const OPEN_MENU_CLASS = 'ag-has-menu-open';

function mouseDown(element: HTMLElement, button: number = 0): MouseEvent {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button });
    element.dispatchEvent(event);
    return event;
}

function mouseClick(element: HTMLElement, detail: number): void {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
}

function dispatchTouchEvent(
    target: EventTarget,
    type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
    touch: Touch
): Event {
    const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
    const isActive = type === 'touchstart' || type === 'touchmove';
    Object.defineProperties(event, {
        touches: { value: isActive ? [touch] : [] },
        targetTouches: { value: isActive ? [touch] : [] },
        changedTouches: { value: [touch] },
    });
    target.dispatchEvent(event);
    return event;
}

function touchStart(element: HTMLElement): Touch {
    const touch = { identifier: 1, target: element, clientX: 5, clientY: 5 } as unknown as Touch;
    dispatchTouchEvent(element, 'touchstart', touch);
    return touch;
}

function touchEnd(touch: Touch): Event {
    return dispatchTouchEvent(document, 'touchend', touch);
}

function touchCancel(touch: Touch): void {
    dispatchTouchEvent(document, 'touchcancel', touch);
}

describe('column header popup toggle buttons (AG-16350)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextFilterModule, ColumnMenuModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    async function createGrid(gridId: string, gridOptions: GridOptions): Promise<HTMLElement> {
        const api: GridApi = await gridsManager.createGridAndWait(gridId, gridOptions);
        return TestGridsManager.getHTMLElement(api)!;
    }

    const buttonCases: [string, string, GridOptions][] = [
        ['column menu', '.ag-header-cell-menu-button', { columnDefs: [{ field: 'athlete' }] }],
        ['header filter', '.ag-header-cell-filter-button', { columnDefs: [{ field: 'athlete', filter: true }] }],
        [
            'floating filter',
            '.ag-floating-filter-button-button',
            { columnDefs: [{ field: 'athlete', filter: true, floatingFilter: true }] },
        ],
    ];

    test.each(buttonCases)(
        '%s toggles on primary mousedown and ignores the following mouse click',
        async (_, selector, options) => {
            const visibilityEvents: boolean[] = [];
            const eGridDiv = await createGrid(`mouse-${selector}`, {
                ...options,
                rowData: [{ athlete: 'Michael Phelps' }],
                suppressMenuHide: true,
                onColumnMenuVisibleChanged: (event) => visibilityEvents.push(event.visible),
            });
            const button = eGridDiv.querySelector<HTMLElement>(selector)!;
            const headerCell = eGridDiv.querySelector<HTMLElement>('.ag-header-cell[col-id="athlete"]')!;

            const openEvent = mouseDown(button);
            expect(openEvent.defaultPrevented).toBe(true);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(true);
            expect(headerCell.classList.contains('ag-column-menu-visible')).toBe(true);
            if (selector === '.ag-header-cell-menu-button') {
                expect(document.querySelector('.ag-popup')?.contains(document.activeElement)).toBe(true);
            }

            mouseClick(button, 1);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(true);

            const closeEvent = mouseDown(button);
            expect(closeEvent.defaultPrevented).toBe(false);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(false);
            expect(headerCell.classList.contains('ag-column-menu-visible')).toBe(false);

            mouseClick(button, 1);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
            await asyncSetTimeout(0);
            expect(visibilityEvents).toEqual([true, false]);
        }
    );

    test.each(buttonCases)(
        '%s supports keyboard clicks and lets middle mousedown dismiss an open popup',
        async (_, selector, options) => {
            const eGridDiv = await createGrid(`keyboard-${selector}`, {
                ...options,
                rowData: [{ athlete: 'Michael Phelps' }],
                suppressMenuHide: true,
            });
            const button = eGridDiv.querySelector<HTMLElement>(selector)!;

            mouseDown(button, 1);
            mouseDown(button, 2);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);

            mouseClick(button, 0);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(true);
            await asyncSetTimeout(0);
            mouseDown(button, 1);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(false);

            mouseClick(button, 0);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
            mouseClick(button, 0);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
        }
    );

    test.each([
        [
            'column menu',
            '.ag-header-cell-menu-button',
            { columnDefs: [{ field: 'athlete' }] },
            { key: 'ArrowDown', altKey: true },
        ],
        [
            'header filter',
            '.ag-header-cell-filter-button',
            { columnDefs: [{ field: 'athlete', filter: true }] },
            { key: 'Enter', ctrlKey: true },
        ],
    ] as [string, string, GridOptions, KeyboardEventInit][])(
        '%s opened through its header shortcut closes on primary mousedown',
        async (_, selector, options, keyboardEvent) => {
            const eGridDiv = await createGrid(`shortcut-${selector}`, {
                ...options,
                rowData: [{ athlete: 'Michael Phelps' }],
                suppressMenuHide: true,
            });
            const headerCell = eGridDiv.querySelector<HTMLElement>('.ag-header-cell')!;
            const button = eGridDiv.querySelector<HTMLElement>(selector)!;

            headerCell.focus();
            headerCell.dispatchEvent(
                new KeyboardEvent('keydown', { ...keyboardEvent, bubbles: true, cancelable: true })
            );
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(true);

            mouseDown(button);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(false);
        }
    );

    test.each(buttonCases)(
        '%s closes on a confirmed second touch tap, not on touchstart',
        async (_, selector, options) => {
            const eGridDiv = await createGrid(`touch-${selector}`, {
                ...options,
                rowData: [{ athlete: 'Michael Phelps' }],
                suppressMenuHide: true,
            });
            const button = eGridDiv.querySelector<HTMLElement>(selector)!;
            const touchTarget = (button.firstElementChild as HTMLElement | null) ?? button;

            let touch = touchStart(touchTarget);
            touchEnd(touch);
            await waitFor(() => expect(document.querySelectorAll('.ag-popup')).toHaveLength(1));

            touch = touchStart(touchTarget);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
            touchEnd(touch);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);

            mouseClick(button, 1);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
        }
    );

    test.each(['new', 'legacy'] as const)(
        'Escape restores focus to the floating-filter button with the %s column menu',
        async (columnMenu) => {
            const eGridDiv = await createGrid(`floating-filter-focus-${columnMenu}`, {
                columnDefs: [{ field: 'athlete', filter: true, floatingFilter: true }],
                rowData: [{ athlete: 'Michael Phelps' }],
                suppressMenuHide: true,
                columnMenu,
            });
            const button = eGridDiv.querySelector<HTMLElement>('.ag-floating-filter-button-button')!;

            mouseDown(button);
            expect(document.querySelector('.ag-popup')?.contains(document.activeElement)).toBe(true);
            // The popup registers its close-on-Escape document listener in a setTimeout(0), so the
            // Escape must be dispatched after that tick or it is ignored.
            await asyncSetTimeout(0);

            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await asyncSetTimeout(0);

            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
            expect(button.classList.contains(OPEN_MENU_CLASS)).toBe(false);
            expect(document.activeElement).toBe(button);
        }
    );

    test('moving or cancelling after touchstart does not toggle the popup', async () => {
        const eGridDiv = await createGrid('touch-move', {
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'Michael Phelps' }],
            suppressMenuHide: true,
        });
        const button = eGridDiv.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
        const touchTarget = (button.firstElementChild as HTMLElement | null) ?? button;
        const touch = touchStart(touchTarget);
        const movedTouch = { ...touch, clientX: 50, clientY: 50 } as Touch;

        dispatchTouchEvent(touchTarget, 'touchmove', movedTouch);
        touchEnd(movedTouch);

        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);

        touchCancel(touchStart(touchTarget));
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
    });

    test('switching triggers closes the old popup before opening the new one', async () => {
        const visibilityEvents: boolean[] = [];
        const eGridDiv = await createGrid('switch-trigger', {
            columnDefs: [{ field: 'athlete', filter: true }],
            rowData: [{ athlete: 'Michael Phelps' }],
            suppressMenuHide: true,
            onColumnMenuVisibleChanged: (event) => visibilityEvents.push(event.visible),
        });
        const menuButton = eGridDiv.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
        const filterButton = eGridDiv.querySelector<HTMLElement>('.ag-header-cell-filter-button')!;

        mouseDown(menuButton);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
        expect(menuButton.classList.contains(OPEN_MENU_CLASS)).toBe(true);
        expect(filterButton.classList.contains(OPEN_MENU_CLASS)).toBe(false);
        mouseDown(filterButton);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
        expect(menuButton.classList.contains(OPEN_MENU_CLASS)).toBe(false);
        expect(filterButton.classList.contains(OPEN_MENU_CLASS)).toBe(true);
        await asyncSetTimeout(0);
        expect(visibilityEvents).toEqual([true, false, true]);
        mouseDown(filterButton);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
        expect(filterButton.classList.contains(OPEN_MENU_CLASS)).toBe(false);
    });

    test('switching between triggers owned by the same menu factory closes the old popup first', async () => {
        const eGridDiv = await createGrid('switch-same-factory', {
            columnDefs: [
                { field: 'athlete', filter: true },
                { field: 'country', filter: true },
            ],
            rowData: [{ athlete: 'Michael Phelps', country: 'United States' }],
            suppressMenuHide: true,
        });
        const buttons = eGridDiv.querySelectorAll<HTMLElement>('.ag-header-cell-filter-button');

        mouseDown(buttons[0]);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
        mouseDown(buttons[1]);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
        mouseDown(buttons[1]);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
    });

    test('right-clicking an open trigger replaces the popup through the show-only context-menu path', async () => {
        const eGridDiv = await createGrid('context-menu-show', {
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'Michael Phelps' }],
            suppressMenuHide: true,
        });
        const button = eGridDiv.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;

        mouseDown(button);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
        // The popup registers its document mousedown listener in a setTimeout(0), so the right-click
        // must land after that tick for the close-then-reopen path to run.
        await asyncSetTimeout(0);

        mouseDown(button, 2);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);

        button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
    });

    test('a declined open does not prevent the same trigger from retrying', async () => {
        let includeMenuItem = false;
        const eGridDiv = await createGrid('declined-open', {
            columnDefs: [
                {
                    field: 'athlete',
                    sortable: true,
                    mainMenuItems: () => (includeMenuItem ? ['sortAscending'] : []),
                },
            ],
            rowData: [{ athlete: 'Michael Phelps' }],
            suppressMenuHide: true,
        });
        const button = eGridDiv.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;

        expect(mouseDown(button).defaultPrevented).toBe(false);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);

        includeMenuItem = true;
        expect(mouseDown(button).defaultPrevented).toBe(true);
        expect(document.querySelectorAll('.ag-popup')).toHaveLength(1);
    });

    test('destroying the header removes mouse and touch toggle listeners', async () => {
        const eGridDiv = await createGrid('listener-cleanup', {
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'Michael Phelps' }],
            suppressMenuHide: true,
        });
        const button = eGridDiv.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;

        gridsManager.reset();
        mouseDown(button);
        const touch = touchStart(button);
        touchEnd(touch);

        expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
    });

    describe('a header updated to an option reacts to touch as one created with it', () => {
        const longTapOpensMenu = async (eGridDiv: HTMLElement): Promise<boolean> => {
            const header = eGridDiv.querySelector<HTMLElement>(
                '.ag-header-cell[col-id="athlete"] .ag-header-cell-label'
            )!;
            const touch = touchStart(header);
            await asyncSetTimeout(0);
            const opened = document.querySelectorAll('.ag-popup').length > 0;
            touchEnd(touch);
            return opened;
        };

        test.each([true, false])('suppressHeaderContextMenu %s, on a long tap', async (suppressHeaderContextMenu) => {
            const columnDefs = (suppress: boolean) => [{ field: 'athlete', suppressHeaderContextMenu: suppress }];
            const rowData = [{ athlete: 'Michael Phelps' }];
            const api = await gridsManager.createGridAndWait('updated', {
                columnDefs: columnDefs(!suppressHeaderContextMenu),
                rowData,
            });
            api.setGridOption('columnDefs', columnDefs(suppressHeaderContextMenu));
            await asyncSetTimeout(0);
            const updated = await longTapOpensMenu(TestGridsManager.getHTMLElement(api)!);
            gridsManager.reset();

            const created = await createGrid('created', { columnDefs: columnDefs(suppressHeaderContextMenu), rowData });

            expect(updated).toBe(await longTapOpensMenu(created));
        });
    });

    describe('touch on a header without a column menu', () => {
        const label = (eGridDiv: HTMLElement, colId: string): HTMLElement =>
            eGridDiv.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`)!;

        test('a tap on a header with no sort and no long-tap menu keeps the compatibility click', async () => {
            const eGridDiv = await createGrid('tap-click', {
                columnDefs: [
                    { field: 'none', sortable: false, suppressHeaderMenuButton: true, suppressHeaderContextMenu: true },
                    { field: 'sorted', suppressHeaderMenuButton: true, suppressHeaderContextMenu: true },
                    { field: 'menu', sortable: false },
                ],
                rowData: [{ none: 1, sorted: 2, menu: 3 }],
            });
            const tapPreventsClick = (colId: string) => touchEnd(touchStart(label(eGridDiv, colId))).defaultPrevented;

            expect({
                none: tapPreventsClick('none'),
                sorted: tapPreventsClick('sorted'),
                menu: tapPreventsClick('menu'),
            }).toEqual({ none: false, sorted: true, menu: true });
        });

        test('a long press on a sortable fixed header with no column menu leaves the native context menu', async () => {
            const eGridDiv = await createGrid('native-menu', {
                columnDefs: [{ field: 'athlete', suppressHeaderMenuButton: true, suppressHeaderContextMenu: true }],
                rowData: [{ athlete: 'Michael Phelps' }],
                suppressMovableColumns: true,
            });
            const header = label(eGridDiv, 'athlete');
            const touch = touchStart(header);
            const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
            header.dispatchEvent(contextMenu);
            await asyncSetTimeout(0);
            touchEnd(touch);

            expect(contextMenu.defaultPrevented).toBe(false);
            expect(document.querySelectorAll('.ag-popup')).toHaveLength(0);
        });
    });
});
