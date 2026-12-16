import '@testing-library/jest-dom/vitest';
import { TestGridsManager, fakeElementAttribute, getAttachedTooltips, getVisibleTooltips } from 'ag-test-utils';
import { expect } from 'vitest';

import { AllCommunityModule, getGridElement } from 'ag-grid-community';
import type { GridOptions, ITooltipComp, ITooltipParams } from 'ag-grid-community';

describe('Tooltips while the grid body scrolls', () => {
    const gridMgr = new TestGridsManager({ modules: [AllCommunityModule] });

    afterEach(() => {
        gridMgr.reset();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const SHOW_DELAY = 500;
    const SWITCH_SHOW_DELAY = 100;
    const POINTER = { clientX: 130, clientY: 120 };
    const UNDER_POINTER = new DOMRect(100, 100, 200, 40);
    const AWAY_FROM_POINTER = new DOMRect(100, 500, 200, 40);
    const AWAY = { clientX: 130, clientY: 520 };

    async function createGrid(options: GridOptions = {}) {
        const api = await gridMgr.createGridAndWait('tooltip-scroll', {
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: Array.from({ length: 200 }, (_, i) => ({ value: `Row ${i}` })),
            rowHeight: 40,
            tooltipShowDelay: SHOW_DELAY,
            tooltipSwitchShowDelay: SWITCH_SHOW_DELAY,
            ...options,
        });
        const grid = getGridElement(api)!;
        const cell = grid.querySelector<HTMLElement>('.ag-cell')!;
        const viewport = grid.querySelector<HTMLElement>('.ag-grid-viewport')!;
        const rect = vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue(UNDER_POINTER);
        vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 300));
        fakeElementAttribute('clientWidth', 800, '.ag-grid-viewport');
        fakeElementAttribute('clientHeight', 300, '.ag-grid-viewport');

        const events: string[] = [];
        api.addEventListener('bodyScroll', () => events.push('bodyScroll'));
        api.addEventListener('bodyScrollEnd', () => events.push('bodyScrollEnd'));
        vi.useFakeTimers();

        let index = 0;
        // one scroll step of the body viewport
        const scrollBy = async (rows: number, elapsed: number) => {
            index += rows;
            api.ensureIndexVisible(index, 'top');
            await vi.advanceTimersByTimeAsync(elapsed);
        };
        // scrolls for `duration` ms without letting the scroll end; returns the tooltips seen meanwhile
        const keepScrolling = async (duration: number) => {
            const seen: string[] = [];
            for (let elapsed = 0; elapsed < duration; elapsed += 20) {
                await scrollBy(1, 20);
                seen.push(...visibleText());
            }
            return seen;
        };
        // lets the body settle; the grid raises bodyScrollEnd once scrolling stops
        const settle = async () => {
            const ended = () => events.filter((event) => event === 'bodyScrollEnd').length;
            const before = ended();
            for (let elapsed = 0; elapsed < 2000 && ended() === before; elapsed += 20) {
                await vi.advanceTimersByTimeAsync(20);
            }
            expect(ended(), 'the body scroll never ended').toBe(before + 1);
        };
        return { api, grid, cell, rect, events, scrollBy, keepScrolling, settle };
    }

    const enterAt = (cell: HTMLElement, point = POINTER) => {
        cell.dispatchEvent(new MouseEvent('mouseenter', point));
        cell.dispatchEvent(new MouseEvent('mousemove', { ...point, bubbles: true }));
    };
    const visibleText = () => getVisibleTooltips().map((element) => element.textContent);

    test.each([
        { pointer: 'still over', cellRect: UNDER_POINTER, expected: ['Row 0'] },
        { pointer: 'on the left edge of', cellRect: new DOMRect(130, 100, 200, 40), expected: ['Row 0'] },
        { pointer: 'on the right edge of', cellRect: new DOMRect(-70, 100, 200, 40), expected: ['Row 0'] },
        { pointer: 'on the top edge of', cellRect: new DOMRect(100, 120, 200, 40), expected: ['Row 0'] },
        { pointer: 'on the bottom edge of', cellRect: new DOMRect(100, 80, 200, 40), expected: ['Row 0'] },
        { pointer: 'above', cellRect: AWAY_FROM_POINTER, expected: [] },
        { pointer: 'below', cellRect: new DOMRect(100, 40, 200, 40), expected: [] },
        { pointer: 'left of', cellRect: new DOMRect(200, 100, 200, 40), expected: [] },
        { pointer: 'right of', cellRect: new DOMRect(-100, 100, 200, 40), expected: [] },
    ])(
        'a hover tooltip taken down by scrolling shows again after the scroll only while the pointer is $pointer the cell',
        async ({ cellRect, expected }) => {
            const { cell, rect, events, scrollBy, settle } = await createGrid({ tooltipShowDelay: 0 });
            enterAt(cell);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual(['Row 0']);

            await scrollBy(1, 20);
            expect(events).toEqual(['bodyScroll']);
            expect(getAttachedTooltips()).toEqual([]);

            rect.mockReturnValue(cellRect);
            await settle();
            expect(events).toEqual(['bodyScroll', 'bodyScrollEnd']);
            expect(visibleText()).toEqual([]);

            await vi.advanceTimersByTimeAsync(SWITCH_SHOW_DELAY - 20);
            expect(visibleText()).toEqual([]);
            await vi.advanceTimersByTimeAsync(SWITCH_SHOW_DELAY + 500);
            expect(visibleText()).toEqual(expected);
        }
    );

    test('a hover tooltip taken down by a long scroll shows again on the switch delay, and waits out a scroll starting before then', async () => {
        const { cell, scrollBy, keepScrolling, settle } = await createGrid();
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);

        await scrollBy(1, 20);
        await keepScrolling(200);
        await settle();
        await vi.advanceTimersByTimeAsync(SWITCH_SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);

        await scrollBy(1, 20);
        await settle();
        await scrollBy(1, 20);
        expect(await keepScrolling(SHOW_DELAY * 2)).toEqual([]);
        await settle();
        await vi.advanceTimersByTimeAsync(SWITCH_SHOW_DELAY);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);
    });

    test('a hover tooltip taken down by scrolling stays hidden once the pointer leaves the cell', async () => {
        const { cell, scrollBy, settle } = await createGrid({ tooltipShowDelay: 0 });
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Row 0']);

        await scrollBy(1, 20);
        cell.dispatchEvent(new MouseEvent('mouseleave', AWAY));
        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY + SWITCH_SHOW_DELAY + 2000);
        expect(visibleText()).toEqual([]);
    });

    test('a hover on another cell after the pointer left a scrolled-away tooltip waits out the ongoing scroll', async () => {
        const { grid, cell, scrollBy, keepScrolling } = await createGrid();
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);

        await scrollBy(1, 20);
        cell.dispatchEvent(new MouseEvent('mouseleave', AWAY));
        enterAt(grid.querySelectorAll<HTMLElement>('.ag-cell')[1]);
        expect(await keepScrolling(SHOW_DELAY * 2)).toEqual([]);
    });

    test('a hover on another cell after a scroll shows on its own delay even where its cell no longer lies under the pointer', async () => {
        const { grid, cell, scrollBy, settle } = await createGrid({ tooltipShowDelay: 0 });
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(0);
        await scrollBy(1, 20);
        cell.dispatchEvent(new MouseEvent('mouseleave', AWAY));
        await settle();

        const other = grid.querySelectorAll<HTMLElement>('.ag-cell')[1];
        vi.spyOn(other, 'getBoundingClientRect').mockReturnValue(AWAY_FROM_POINTER);
        enterAt(other);
        await vi.advanceTimersByTimeAsync(SWITCH_SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 1']);
    });

    test('a hover that starts as the body stops scrolling shows on its own delay', async () => {
        const { cell, events, scrollBy, settle } = await createGrid();
        await scrollBy(1, 0);
        enterAt(cell);
        await settle();
        expect(events).toEqual(['bodyScroll', 'bodyScrollEnd']);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY / 2);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY / 2);
        expect(visibleText()).toEqual(['Row 0']);
    });

    test('a tooltip hidden by a scroll shows again after it when its cell is refreshed meanwhile', async () => {
        const { api, cell, scrollBy, settle } = await createGrid({ tooltipShowDelay: 0 });
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(0);
        await scrollBy(1, 20);
        api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Changed');
        await settle();
        await vi.advanceTimersByTimeAsync(SWITCH_SHOW_DELAY);
        expect(visibleText()).toEqual(['Changed']);
    });

    test('an interactive tooltip holding focus is dismissed by scrolling and does not come back', async () => {
        class ButtonTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('button');
            public init(params: ITooltipParams): void {
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }
        const { cell, scrollBy, settle } = await createGrid({
            tooltipShowDelay: 0,
            tooltipInteraction: true,
            defaultColDef: { tooltipComponent: ButtonTooltip },
        });
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(0);
        const [tooltip] = getVisibleTooltips();
        tooltip.focus();

        await scrollBy(1, 20);
        expect(visibleText()).toEqual([]);
        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY + SWITCH_SHOW_DELAY + 2000);
        expect(visibleText()).toEqual([]);
    });

    test('an interactive tooltip under the pointer when scrolling starts stays hidden once the pointer crosses its cell and leaves', async () => {
        const { cell, scrollBy, settle } = await createGrid({ tooltipShowDelay: 0, tooltipInteraction: true });
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(0);
        const [tooltip] = getVisibleTooltips();
        cell.dispatchEvent(new MouseEvent('mouseleave', { ...POINTER, relatedTarget: tooltip }));
        tooltip.dispatchEvent(new MouseEvent('mouseenter', POINTER));

        await scrollBy(1, 20);
        enterAt(cell);
        cell.dispatchEvent(new MouseEvent('mouseleave', AWAY));
        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY + SWITCH_SHOW_DELAY + 2000);
        expect(visibleText()).toEqual([]);
    });

    test('a keyboard-started tooltip left waiting under the pointer after focus moves away shows once a scroll ends', async () => {
        const { cell, scrollBy, settle } = await createGrid({ tooltipTrigger: 'hoverOrFocus' });
        cell.focus();
        enterAt(cell);
        cell.blur();
        await scrollBy(1, 20);
        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);
    });

    test('a keyboard-focus tooltip is hidden by scrolling and stays hidden after the scroll ends', async () => {
        const { cell, events, scrollBy, settle } = await createGrid({ tooltipTrigger: 'focus', tooltipShowDelay: 0 });
        cell.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Row 0']);

        await scrollBy(1, 20);
        expect(events).toEqual(['bodyScroll']);
        expect(visibleText()).toEqual([]);

        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY + SWITCH_SHOW_DELAY + 2000);
        expect(visibleText()).toEqual([]);
        expect(cell).toHaveFocus();
    });

    test('a hover tooltip still waiting to show when scrolling starts stays hidden until the scroll ends', async () => {
        const { cell, events, scrollBy, keepScrolling, settle } = await createGrid();
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY / 5);

        await scrollBy(1, 20);
        await keepScrolling(SHOW_DELAY * 2);
        expect(events).not.toContain('bodyScrollEnd');
        expect(visibleText()).toEqual([]);

        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY / 2);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);
    });

    test('a hover tooltip waiting to show after an earlier one was shown and hidden waits out a scroll on its own delay', async () => {
        const { cell, scrollBy, keepScrolling, settle } = await createGrid();
        enterAt(cell);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);
        cell.dispatchEvent(new MouseEvent('mouseleave', { clientX: 0, clientY: 0 }));
        // past the switch window, so the next attempt waits tooltipShowDelay, not tooltipSwitchShowDelay
        await vi.advanceTimersByTimeAsync(3000);
        expect(visibleText()).toEqual([]);

        enterAt(cell);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY / 5);
        await scrollBy(1, 20);
        await keepScrolling(SHOW_DELAY);
        expect(visibleText()).toEqual([]);

        await settle();
        await vi.advanceTimersByTimeAsync(SHOW_DELAY / 2);
        expect(visibleText()).toEqual([]);
        await vi.advanceTimersByTimeAsync(SHOW_DELAY);
        expect(visibleText()).toEqual(['Row 0']);
    });

    test('a keyboard-focus tooltip still waiting to show when scrolling starts shows on its own delay', async () => {
        const { cell, events, scrollBy } = await createGrid({ tooltipTrigger: 'focus' });
        cell.focus();
        await scrollBy(1, 20);
        expect(visibleText()).toEqual([]);

        // later scroll events hide a shown focus tooltip again, so note when it first appears
        let shownAfter: number | undefined;
        for (let elapsed = 20; elapsed <= SHOW_DELAY * 2; elapsed += 20) {
            await scrollBy(1, 20);
            if (shownAfter === undefined && visibleText().length > 0) {
                shownAfter = elapsed;
            }
        }
        expect(events).not.toContain('bodyScrollEnd');
        expect(shownAfter).toBeGreaterThanOrEqual(SHOW_DELAY - 40);
        expect(shownAfter).toBeLessThanOrEqual(SHOW_DELAY + 40);
    });
});
