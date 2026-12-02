import { getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, asyncSetTimeout, canvasPolyfill } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, agTestIdFor, getGridElement, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

import type { Zone } from './dropZoneMoveMenuHarness';
import { disabledEntries, open, order, panel, pill, setupDropZoneMoveMenuSuite } from './dropZoneMoveMenuHarness';

const MENU_BUTTON = '.ag-column-drop-cell-menu-button';

const columnSorts = (api: GridApi, key: 'sort' | 'pivotSort') =>
    Object.fromEntries(
        api
            .getColumnState()
            .filter(({ colId }) => ['a', 'b', 'c'].includes(colId))
            .map((state) => [state.colId, state[key] ?? null])
    );

const visibleSortIcon = (chip: HTMLElement) =>
    (['ascending', 'descending'] as const).find((direction) =>
        chip.querySelector(`.ag-sort-${direction}-icon:not(.ag-hidden)`)
    ) ?? null;

const menuButton = (chip: HTMLElement) => {
    const button = chip.querySelector<HTMLElement>(MENU_BUTTON);
    expect(button).not.toBeNull();
    return button!;
};
const menus = (api: GridApi) => getGridElement(api)!.querySelectorAll('[role="menu"]');

function mouseDown(element: HTMLElement, button = 0): MouseEvent {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button });
    element.dispatchEvent(event);
    return event;
}

function clickSequence(element: HTMLElement): MouseEvent {
    const down = mouseDown(element);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    return down;
}

function keyDown(element: HTMLElement, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    element.dispatchEvent(event);
    return event;
}

function dispatchTouchEvent(target: EventTarget, type: 'touchstart' | 'touchend', touch: Touch): void {
    const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
    const isActive = type === 'touchstart';
    Object.defineProperties(event, {
        touches: { value: isActive ? [touch] : [] },
        targetTouches: { value: isActive ? [touch] : [] },
        changedTouches: { value: [touch] },
    });
    target.dispatchEvent(event);
}

function tap(element: HTMLElement): void {
    const touch = { identifier: 1, target: element, clientX: 5, clientY: 5 } as unknown as Touch;
    dispatchTouchEvent(element, 'touchstart', touch);
    dispatchTouchEvent(document, 'touchend', touch);
}

interface ChipLocation {
    zone: Zone;
    horizontal: boolean;
    deferred: boolean;
}

const LOCATIONS: ChipLocation[] = [
    ...([false, true] as const).flatMap((deferred) =>
        (['rowGroup', 'aggregation', 'pivot'] as const).map((zone) => ({ zone, horizontal: false, deferred }))
    ),
    { zone: 'rowGroup', horizontal: true, deferred: false },
    { zone: 'pivot', horizontal: true, deferred: false },
];

const SORT_STEPS: Record<Zone, { key: 'sort' | 'pivotSort'; before: string | null; after: string; icon: string }> = {
    rowGroup: { key: 'sort', before: null, after: 'asc', icon: 'ascending' },
    aggregation: { key: 'sort', before: null, after: 'asc', icon: 'ascending' },
    pivot: { key: 'pivotSort', before: 'asc', after: 'desc', icon: 'descending' },
};

describe('drop zone chip interaction', () => {
    const { create, createDeferred } = setupDropZoneMoveMenuSuite();

    const createAt = ({ zone, horizontal, deferred }: ChipLocation, options: GridOptions = {}) =>
        deferred ? createDeferred(zone, options) : create(zone, horizontal ? { sideBar: false, ...options } : options);

    describe.each(LOCATIONS)('$zone horizontal=$horizontal deferred=$deferred', (location) => {
        const { zone, horizontal, deferred } = location;
        const { key, before, after, icon } = SORT_STEPS[zone];

        test.each(['click', 'Enter'])(
            '%s on the chip sorts it, and the kebab opens the menu without sorting',
            async (trigger) => {
                const api = await createAt(location);
                expect(columnSorts(api, key).b).toBe(before);

                const chip = pill(api, zone, horizontal);
                if (trigger === 'click') {
                    await userEvent.click(chip);
                } else {
                    chip.focus();
                    await userEvent.keyboard('{Enter}');
                }

                const sorted = pill(api, zone, horizontal);
                expect(visibleSortIcon(sorted)).toBe(icon);
                expect(columnSorts(api, key).b).toBe(deferred ? before : after);

                clickSequence(menuButton(sorted));
                expect(menus(api)).toHaveLength(1);
                expect(visibleSortIcon(pill(api, zone, horizontal))).toBe(icon);
                await userEvent.keyboard('{Escape}');

                if (deferred) {
                    await userEvent.click(getByRole(getGridElement(api) as HTMLElement, 'button', { name: 'Apply' }));
                    await waitFor(() => expect(columnSorts(api, key).b).toBe(after));
                }
            }
        );
    });

    test.each(LOCATIONS.filter(({ deferred }) => !deferred))(
        '$zone horizontal=$horizontal chip shows the sort indicator and an untabbable kebab, no remove button, and DELETE removes it',
        async (location) => {
            const { zone, horizontal } = location;
            const api = await createAt(location);
            const chip = pill(api, zone, horizontal);

            expect(chip.querySelector('.ag-sort-indicator-container')).not.toBeNull();
            expect(chip.querySelector('.ag-column-drop-cell-button')).toBeNull();
            const kebab = menuButton(chip);
            expect(kebab.hasAttribute('tabindex')).toBe(false);
            expect(chip.getAttribute('aria-haspopup')).toBe('menu');

            chip.focus();
            await userEvent.tab();
            expect(document.activeElement).not.toBe(kebab);
            expect(panel(api, zone, horizontal).contains(document.activeElement)).toBe(false);

            pill(api, zone, horizontal).focus();
            await userEvent.keyboard('{Delete}');
            await waitFor(() => expect(order(api, zone)).not.toContain('b'));
        }
    );

    test('Values chips in pivot mode neither sort nor open a popup on click and ENTER', async () => {
        const api = await create('pivot');
        const valueSort = () => api.getColumnState().find(({ colId }) => colId === 'value')!.sort ?? null;

        await userEvent.click(pill(api, 'aggregation', false, 'Value'));
        pill(api, 'aggregation', false, 'Value').focus();
        await userEvent.keyboard('{Enter}');

        expect(valueSort()).toBeNull();
        expect(visibleSortIcon(pill(api, 'aggregation', false, 'Value'))).toBeNull();
        expect(document.querySelector('.ag-popup')).toBeNull();
    });

    test('Values click and ENTER render no aggregation picker and post-process no aggFuncSelect popup', async () => {
        const popupTypes: string[] = [];
        const api = await create('aggregation', { postProcessPopup: ({ type }) => popupTypes.push(type) });

        await userEvent.click(pill(api, 'aggregation'));
        pill(api, 'aggregation').focus();
        await userEvent.keyboard('{Enter}');

        expect(document.querySelector('[class*="ag-select-agg-func"]')).toBeNull();
        expect(popupTypes).not.toContain('aggFuncSelect');
    });

    test.each([false, true])(
        'horizontal=%s kebab toggles the menu on mousedown and never sorts',
        async (horizontal) => {
            const zone: Zone = horizontal ? 'rowGroup' : 'aggregation';
            const api = await create(zone, horizontal ? { sideBar: false } : {});
            const kebab = menuButton(pill(api, zone, horizontal));

            expect(mouseDown(kebab).defaultPrevented).toBe(true);
            expect(menus(api)).toHaveLength(1);
            expect(kebab.classList.contains('ag-has-menu-open')).toBe(true);

            clickSequence(kebab);
            expect(menus(api)).toHaveLength(0);

            expect(clickSequence(kebab).defaultPrevented).toBe(true);
            expect(menus(api)).toHaveLength(1);

            expect(columnSorts(api, 'sort')).toEqual({ a: null, b: null, c: null });
        }
    );

    test('a touch tap on the kebab opens the menu', async () => {
        const api = await create('rowGroup');
        const kebab = menuButton(pill(api, 'rowGroup'));

        tap(kebab.firstElementChild as HTMLElement);
        await waitFor(() => expect(menus(api)).toHaveLength(1));
        expect(columnSorts(api, 'sort')).toEqual({ a: null, b: null, c: null });
    });

    test.each(['A', 'C'])('ALT+DOWN on chip %s opens the menu without moving focus to another chip', async (name) => {
        const api = await create('rowGroup');
        const chip = pill(api, 'rowGroup', false, name);
        chip.focus();

        const event = keyDown(chip, { key: 'ArrowDown', altKey: true });

        expect(event.defaultPrevented).toBe(true);
        expect(menus(api)).toHaveLength(1);
        const otherChips = Array.from(panel(api, 'rowGroup').querySelectorAll('.ag-column-drop-cell')).filter(
            (el) => el !== chip
        );
        expect(otherChips).not.toContain(document.activeElement);
        expect(menus(api)[0].contains(document.activeElement)).toBe(true);
    });

    test.each([
        { horizontal: false, enableRtl: false, keys: ['ArrowUp'] },
        { horizontal: true, enableRtl: false, keys: ['ArrowLeft', 'ArrowRight'] },
        { horizontal: true, enableRtl: true, keys: ['ArrowLeft', 'ArrowRight'] },
    ])(
        'horizontal=$horizontal enableRtl=$enableRtl ALT with $keys neither moves focus nor reaches the browser',
        async ({ horizontal, enableRtl, keys }) => {
            const api = await create('rowGroup', { enableRtl, ...(horizontal ? { sideBar: false } : {}) });
            const chip = pill(api, 'rowGroup', horizontal);
            chip.focus();

            for (const key of keys) {
                expect(keyDown(chip, { key, altKey: true }).defaultPrevented).toBe(true);
                expect(document.activeElement).toBe(chip);
            }
            expect(menus(api)).toHaveLength(0);
        }
    );

    test('with no menu items the kebab stays but opens nothing, and ALT+DOWN is still consumed', async () => {
        const api = await create('rowGroup', { getColumnDropZoneMenuItems: () => [] });
        const chip = pill(api, 'rowGroup');
        const kebab = menuButton(chip);
        expect(chip.getAttribute('aria-haspopup')).toBe('menu');

        clickSequence(kebab);
        chip.focus();
        const event = keyDown(chip, { key: 'ArrowDown', altKey: true });
        await asyncSetTimeout(0);

        expect(event.defaultPrevented).toBe(true);
        expect(menus(api)).toHaveLength(0);
        expect(columnSorts(api, 'sort')).toEqual({ a: null, b: null, c: null });
    });

    test('right-click and Shift+F10 open the menu and mark the kebab open', async () => {
        const api = await create('rowGroup');

        await open(api, 'rowGroup');
        expect(menuButton(pill(api, 'rowGroup')).classList.contains('ag-has-menu-open')).toBe(true);
        await userEvent.keyboard('{Escape}');
        expect(menuButton(pill(api, 'rowGroup')).classList.contains('ag-has-menu-open')).toBe(false);

        const chip = pill(api, 'rowGroup');
        chip.focus();
        keyDown(chip, { key: 'F10', shiftKey: true });
        expect(menus(api)).toHaveLength(1);
        expect(menuButton(chip).classList.contains('ag-has-menu-open')).toBe(true);
    });

    test.each([
        { options: {}, icon: 'ag-icon-menu-alt' },
        { options: { columnMenu: 'legacy' }, icon: 'ag-icon-menu' },
    ] as { options: GridOptions; icon: string }[])(
        'columnMenu=$options.columnMenu kebab shows $icon',
        async ({ options, icon }) => {
            const api = await create('rowGroup', options);
            expect(menuButton(pill(api, 'rowGroup')).firstElementChild!.classList.contains(icon)).toBe(true);
        }
    );

    test.each([{ functionsReadOnly: true }, { groupLockGroupColumns: -1 }] as GridOptions[])(
        '%o chip opens the menu from its kebab with Remove Field disabled, and ignores DELETE',
        async (options) => {
            const api = await create('rowGroup', options);
            const chip = pill(api, 'rowGroup');

            mouseDown(menuButton(chip));
            expect(menus(api)).toHaveLength(1);
            expect(disabledEntries(menus(api)[0] as HTMLElement)).toContain('Remove Field');
            await userEvent.keyboard('{Escape}');

            pill(api, 'rowGroup').focus();
            await userEvent.keyboard('{Delete}');
            await asyncSetTimeout(0);
            expect(order(api, 'rowGroup')).toEqual(['a', 'b', 'c']);
        }
    );

    describe('test ids', () => {
        beforeAll(() => {
            setupAgTestIds();
        });

        test.each<{ zone: Zone; horizontal: boolean; source: 'panel' | 'toolbar'; area: string; label: string }>([
            { zone: 'rowGroup', horizontal: false, source: 'toolbar', area: 'Row Groups', label: 'B' },
            { zone: 'aggregation', horizontal: false, source: 'toolbar', area: 'Values', label: 'sum(B)' },
            { zone: 'rowGroup', horizontal: true, source: 'panel', area: 'Row Groups', label: 'B' },
        ])(
            '$zone horizontal=$horizontal kebab has the $source menu button test id',
            async ({ zone, horizontal, source, area, label }) => {
                const api = await create(zone);
                const kebab = menuButton(pill(api, zone, horizontal));
                await waitFor(() =>
                    expect(kebab.getAttribute('data-testid')).toBe(
                        agTestIdFor.columnDropCellMenuButton(source, area, label)
                    )
                );
            }
        );
    });
});

describe('integrated charts pill', () => {
    const chartGrids = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellSelectionModule, IntegratedChartsModule.with(AgChartsEnterpriseModule)],
    });

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => chartGrids.reset());

    test('keeps its remove button and DELETE instruction, and has no kebab', async () => {
        const api = await chartGrids.createGridAndWait('chartGrid', {
            columnDefs: [
                { field: 'athlete', chartDataType: 'category' },
                { field: 'gold', chartDataType: 'series' },
                { field: 'silver', chartDataType: 'series' },
            ],
            rowData: [{ athlete: 'Michael Phelps', gold: 8, silver: 0 }],
            cellSelection: true,
            popupParent: document.body,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['athlete', 'gold', 'silver'] },
            chartType: 'groupedColumn',
        })!;
        await chartRef.chart.waitForUpdate();
        api.openChartToolPanel({ chartId: chartRef.chartId, panel: 'data' });

        const chip = await waitFor(() => {
            const el = document.querySelector<HTMLElement>('.ag-chart-data-wrapper .ag-column-drop-cell');
            expect(el).not.toBeNull();
            return el!;
        });
        expect(chip.querySelector('.ag-column-drop-cell-button .ag-icon-cancel')).not.toBeNull();
        expect(chip.querySelector(MENU_BUTTON)).toBeNull();
        expect(chip.getAttribute('aria-label')).toMatch(/Press DELETE to remove$/);
    });
});
