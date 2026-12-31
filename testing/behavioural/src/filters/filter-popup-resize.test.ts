import { DragEventDispatcher, TestGridsManager, asyncSetTimeout, nextAnimationFrame } from 'ag-test-utils';

import { ClientSideRowModelModule, TextFilterModule } from 'ag-grid-community';

describe('column filter popup resize', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextFilterModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    interface ResizeCase {
        /** Viewport left of the grid, which is the popup parent. The grid is 700px wide. */
        gridLeft: number;
        /** How far into the grid the popup's left edge sits. */
        popupX: number;
        popupWidth: number;
        enableRtl: boolean;
        /** Horizontal drag distance applied to the resizer. */
        dx: number;
        /** Resizer to drag; defaults to the horizontal edge for the direction. */
        side?: 'bottomRight' | 'bottomLeft';
        /** Computed min-width of `.ag-menu`; WebKit reports `auto` unless an application sets one. */
        menuMinWidth?: string;
    }

    const GRID_WIDTH = 700;

    /** Opens the filter, drags its horizontal resizer by `dx` and returns the popup's inline width. */
    const resizeFilterPopup = async ({
        gridLeft,
        popupX,
        popupWidth,
        enableRtl,
        dx,
        side,
        menuMinWidth = 'auto',
    }: ResizeCase) => {
        // Mimics theme CSS happy-dom lacks: `.ag-menu` is the positioned popup, and WebKit reports its min sizes as `auto`.
        const originalGetComputedStyle = window.getComputedStyle;
        vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
            const style = originalGetComputedStyle(el, pseudo);
            if (!el.closest('.ag-menu')) {
                return style;
            }
            const overrides: Record<string, string> = el.classList.contains('ag-menu')
                ? { position: 'absolute', minWidth: menuMinWidth, minHeight: 'auto' }
                : { position: 'static' };
            return new Proxy(style, {
                get: (target, prop) => {
                    if (typeof prop === 'string' && prop in overrides) {
                        return overrides[prop];
                    }
                    const value = Reflect.get(target, prop);
                    return typeof value === 'function' ? value.bind(target) : value;
                },
            });
        });

        const api = gridsManager.createGrid('filterResize', {
            columnDefs: [{ field: 'make', filter: true }],
            rowData: [{ make: 'Toyota' }],
            enableRtl,
        });
        const root = TestGridsManager.getHTMLElement(api)!;
        const popupParent = root.querySelector<HTMLElement>('.ag-root-wrapper') ?? root;
        let filterEl: HTMLElement | null = null;
        let menuEl: HTMLElement | null = null;
        const currentWidth = () => Number.parseFloat(filterEl?.style.width ?? '') || popupWidth;
        const popupLeft = gridLeft + popupX;
        const rect = (left: number, width: number) =>
            ({ left, right: left + width, top: 0, bottom: 300, width, height: 300, x: left, y: 0 }) as DOMRect;
        const originalRect = Element.prototype.getBoundingClientRect;
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            if (this === popupParent) {
                return rect(gridLeft, GRID_WIDTH);
            }
            if (this === filterEl || this === menuEl) {
                return rect(popupLeft, currentWidth());
            }
            return originalRect.call(this);
        });
        Object.defineProperty(popupParent, 'clientWidth', { configurable: true, get: () => GRID_WIDTH });
        // the grid takes its size before the filter opens, as in a browser: its resize reports run first
        await nextAnimationFrame();
        await asyncSetTimeout(0);

        api.showColumnFilter('make');
        await asyncSetTimeout(0);
        filterEl = root.ownerDocument.querySelector<HTMLElement>('.ag-filter-body-wrapper')!;
        menuEl = filterEl.closest<HTMLElement>('.ag-menu')!;
        const resizer = filterEl.querySelector<HTMLElement>(`.ag-resizer-${side ?? (enableRtl ? 'left' : 'right')}`)!;
        expect(resizer).not.toBeNull();
        Object.defineProperty(filterEl, 'offsetWidth', { configurable: true, get: currentWidth });
        Object.defineProperty(menuEl, 'offsetWidth', { configurable: true, get: currentWidth });
        await nextAnimationFrame();
        await asyncSetTimeout(0);
        menuEl.style.left = `${popupX}px`;

        const startX = enableRtl ? popupLeft : popupLeft + popupWidth;
        const dispatcher = new DragEventDispatcher('mouse');
        await dispatcher.startDrag(resizer, startX, 100);
        await dispatcher.movePointer(resizer, startX + dx, 100);
        await dispatcher.finishDrag();

        return filterEl.style.width;
    };

    test.each<[string, ResizeCase, string]>([
        [
            'widens when the grid is not offset',
            { gridLeft: 0, popupX: 300, popupWidth: 200, enableRtl: false, dx: 50 },
            '250px',
        ],
        [
            'widens when the grid is offset far enough that the old cap went negative',
            { gridLeft: 416, popupX: 300, popupWidth: 200, enableRtl: false, dx: 50 },
            '250px',
        ],
        [
            'widens to the full space available when the grid is offset by less than the popup width',
            { gridLeft: 100, popupX: 300, popupWidth: 200, enableRtl: false, dx: 150 },
            '350px',
        ],
        [
            'widens from the bottom-right corner when the grid is offset',
            { gridLeft: 416, popupX: 300, popupWidth: 200, enableRtl: false, dx: 50, side: 'bottomRight' },
            '250px',
        ],
        [
            'widens from the left edge in RTL when the grid is offset',
            { gridLeft: 416, popupX: 300, popupWidth: 200, enableRtl: true, dx: -50 },
            '250px',
        ],
        [
            'widens from the bottom-left corner in RTL when the grid is offset',
            { gridLeft: 416, popupX: 300, popupWidth: 200, enableRtl: true, dx: -50, side: 'bottomLeft' },
            '250px',
        ],
        [
            'shrinks from the left edge in RTL when the grid is offset',
            { gridLeft: 416, popupX: 300, popupWidth: 300, enableRtl: true, dx: 50 },
            '250px',
        ],
        [
            'stops shrinking at a min-width the application sets on the popup',
            { gridLeft: 0, popupX: 300, popupWidth: 300, enableRtl: false, dx: -150, menuMinWidth: '250px' },
            '250px',
        ],
    ])('%s', async (_name, resizeCase, expectedWidth) => {
        expect(await resizeFilterPopup(resizeCase)).toBe(expectedWidth);
    });
});
