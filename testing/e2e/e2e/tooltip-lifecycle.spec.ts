import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

const dispatchTouch = (target: Locator, type: 'touchstart' | 'touchend') =>
    target.evaluate((element, type) => {
        const touch = { identifier: 1, target: element, clientX: 10, clientY: 50 };
        const event = new Event(type, { bubbles: true, composed: true, cancelable: true });
        const touches = type === 'touchstart' ? [touch] : [];
        Object.defineProperties(event, {
            touches: { value: touches },
            targetTouches: { value: touches },
            changedTouches: { value: [touch] },
        });
        element.dispatchEvent(event);
        return event.defaultPrevented;
    }, type);

test('the default tooltip accepts the pointer across the gap and dismisses on Escape', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First tooltip' }, { value: 'Second tooltip' }, { value: 'Third tooltip' }],
            tooltipShowDelay: 0,
        }),
    });
    await page.evaluate(() => {
        const button = document.createElement('button');
        button.textContent = 'Outside';
        document.body.appendChild(button);
        button.focus();
    });
    const sourceBox = (await cell(0, 'value').boundingBox())!;
    await cell(0, 'value').hover({ position: { x: sourceBox.width - 5, y: sourceBox.height - 2 } });
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toHaveText('First tooltip');
    const box = (await tooltip.boundingBox())!;
    const gapY =
        box.y > sourceBox.y ? (sourceBox.y + sourceBox.height + box.y) / 2 : (box.y + box.height + sourceBox.y) / 2;
    await page.mouse.move(sourceBox.x + sourceBox.width - 5, gapY);
    // A slow pointer must be able to pause between the source and tooltip.
    await page.waitForTimeout(1200);
    await expect(tooltip).toBeVisible();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    // Past the leave delay: pointer events must hit the tooltip, not the underlying row.
    await page.waitForTimeout(200);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText('First tooltip');
    await expect(tooltip).not.toBeFocused();
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Outside' })).toBeFocused();
});

test('an intervening source takes over outside the gap without pointer re-entry', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            columnDefs: [{ field: 'value', tooltip: true, width: 300 }],
            rowData: [{ value: 'First' }, { value: 'Second' }, { value: 'Third' }],
            tooltipPosition: 'bottom-start',
            tooltipOffset: { vertical: 80, horizontal: 6 },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    const first = cell(0, 'value');
    const second = cell(1, 'value');
    await second.evaluate((element: HTMLElement) => {
        element.dataset.enterCount = '0';
        element.addEventListener('mouseenter', () => {
            element.dataset.enterCount = String(Number(element.dataset.enterCount) + 1);
        });
    });
    const firstBox = (await first.boundingBox())!;
    const secondBox = (await second.boundingBox())!;
    const x = firstBox.x + 180;
    const y = secondBox.y + 10;
    await page.clock.install();
    await page.mouse.move(x, firstBox.y + firstBox.height - 2);
    await page.clock.runFor(1);
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toHaveText('First');

    await page.mouse.move(x, y);
    // Let the competing source's grace timer expire while paused in the corridor.
    await page.clock.runFor(1500);
    await expect(tooltip).toHaveText('First');
    await expect(second).toHaveAttribute('data-enter-count', '1');

    await page.mouse.move(secondBox.x + secondBox.width - 5, y);
    await page.clock.runFor(200);
    await expect(tooltip).toHaveText('Second');
    await expect(second).toHaveAttribute('data-enter-count', '1');
});

test('resumes hover tooltips after wheel scrolling virtualised rows', async ({ page }) => {
    const { cell, withApi } = await mountGrid(page, {
        height: 240,
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: Array.from({ length: 200 }, (_, i) => ({ value: `Row ${i}` })),
            rowBuffer: 0,
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 200,
            context: { scrollEnds: 0 },
            onBodyScrollEnd: ({ context }) => context.scrollEnds++,
        }),
    });
    const source = cell(0, 'value');
    const box = (await source.boundingBox())!;
    const point = { x: box.x + 80, y: box.y + box.height / 2 };
    await page.mouse.move(point.x, point.y);
    await expect(page.getByRole('tooltip')).toHaveText('Row 0');

    await page.mouse.wheel(0, 10);
    await expect.poll(() => withApi((api) => api.getGridOption('context').scrollEnds)).toBe(1);
    await expect(page.getByRole('tooltip')).toHaveText('Row 0');

    await page.mouse.wheel(0, 1200);
    await expect.poll(() => withApi((api) => api.getGridOption('context').scrollEnds)).toBe(2);
    await expect(source).toHaveCount(0);
    const hoveredText = await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest('.ag-cell')?.textContent,
        point
    );
    expect(hoveredText).toMatch(/^Row \d+$/);
    await expect(page.getByRole('tooltip')).toHaveText(hoveredText!);

    await page.keyboard.press('Escape');
    // Past both the scroll-end debounce and show delay: Escape must not rearm the tooltip.
    await page.waitForTimeout(500);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('a tooltip recreated after scrolling closes when the pointer leaves its source', async ({ page }) => {
    const { cell, withApi } = await mountGrid(page, {
        width: 400,
        height: 400,
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true, width: 200 }],
            rowData: Array.from({ length: 100 }, (_, i) => ({ value: `Row ${i}` })),
            tooltipPosition: 'right',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 500,
        }),
    });
    await withApi((api) => api.setGridOption('popupParent', document.querySelector<HTMLElement>('.ag-grid-viewport')));
    const source = cell(3, 'value');
    const tooltip = page.getByRole('tooltip');
    await source.hover();
    await expect(tooltip).toHaveText('Row 3');
    await tooltip.hover();

    // Hosting the popup in the viewport lets wheel input over it scroll the grid.
    await page.mouse.wheel(0, 5);
    await expect.poll(() => withApi((api) => api.getVerticalPixelRange().top)).toBeGreaterThan(0);
    await expect(tooltip).toHaveCount(0);
    await source.hover();
    await expect(tooltip).toHaveText('Row 3');

    await page.mouse.move(500, 350);
    await expect(tooltip).toHaveCount(0);
});

for (const action of ['Escape', 'leave', 'remove', 'focus', 'tap away'] as const) {
    test(`cancels the cached scroll hover on ${action}`, async ({ page }) => {
        const { cell, withApi } = await mountGrid(page, {
            height: 240,
            options: () => ({
                tooltipShowMode: 'standard',
                columnDefs: [{ field: 'value', tooltip: true }],
                rowData: Array.from({ length: 200 }, (_, i) => ({ value: `Row ${i}` })),
                rowBuffer: 0,
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 200,
                context: { scrollEnds: 0 },
                onBodyScrollEnd: ({ context }) => context.scrollEnds++,
            }),
        });
        await cell(0, 'value').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Row 0');
        if (action === 'remove') {
            await withApi((api) => {
                const removeRows = () => {
                    api.removeEventListener('bodyScroll', removeRows);
                    api.setGridOption('rowData', []);
                };
                api.addEventListener('bodyScroll', removeRows);
            });
        }
        await page.mouse.wheel(0, 10);
        // The wheel suspends the visible tooltip; apply the cancellation while the scroll retry is still pending.
        await expect(page.getByRole('tooltip')).toHaveCount(0);
        if (action === 'Escape') {
            await page.keyboard.press('Escape');
        } else if (action === 'leave') {
            await page.mouse.move(790, 590);
        } else if (action === 'focus') {
            await cell(2, 'value').focus();
        } else if (action === 'tap away') {
            await dispatchTouch(page.locator('body'), 'touchstart');
            await dispatchTouch(page.locator('body'), 'touchend');
        }
        await expect.poll(() => withApi((api) => api.getGridOption('context').scrollEnds)).toBeGreaterThan(0);
        // Wait beyond the show delay to catch an unwanted retry from the cached hover.
        await page.waitForTimeout(500);
        if (action === 'focus') {
            await expect(cell(2, 'value')).toBeFocused();
            await expect(page.getByRole('tooltip')).toHaveText('Row 2');
        } else {
            await expect(page.getByRole('tooltip')).toHaveCount(0);
        }
    });
}

test('focus tooltips describe cells and headers without changing their accessible names', async ({ page }) => {
    const { cell, headerCell } = await mountGrid(page, {
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [
                {
                    field: 'age',
                    tooltipValueGetter: () => 'The athlete age',
                    headerTooltip: 'Tooltip for Age Column Header',
                },
            ],
            rowData: [{ age: 23 }],
            tooltipTrigger: 'focus',
            tooltipShowDelay: 500,
        }),
    });
    const source = cell(0, 'age');
    await source.focus();
    await expect(page.getByRole('tooltip')).toHaveText('The athlete age');
    await expect(source).toHaveAccessibleName('23');
    await expect(source).toHaveAccessibleDescription('The athlete age');
    await expect(source).not.toHaveAttribute('aria-owns');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await expect(source).toHaveAccessibleDescription('The athlete age');

    const header = headerCell('age');
    await header.focus();
    await expect(page.getByRole('tooltip')).toHaveText('Tooltip for Age Column Header');
    await expect(header).toHaveAccessibleName('Age');
    await expect(header).toHaveAccessibleDescription('Tooltip for Age Column Header');
    await expect(header).not.toHaveAttribute('aria-owns');
});

test('focus tooltips survive keyboard scrolling into view', async ({ page }) => {
    const { cell, withApi } = await mountGrid(page, {
        width: 400,
        height: 210,
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: ['a', 'b', 'c', 'd'].map((field) => ({ field, tooltip: true, width: 180 })),
            rowData: Array.from({ length: 30 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}`, d: `d${i}` })),
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 100,
        }),
    });
    await cell(0, 'a').focus();
    await expect(page.getByRole('tooltip')).toHaveText('a0');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(cell(0, 'c')).toBeFocused();
    await expect(page.getByRole('tooltip')).toHaveText('c0');
    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('ArrowDown');
    }
    await expect(cell(4, 'c')).toBeFocused();
    await expect(page.getByRole('tooltip')).toHaveText('c4');

    await cell(3, 'c').focus();
    await withApi((api) => api.ensureIndexVisible(10, 'top'));
    await expect(cell(3, 'c')).toBeFocused();
    // Past the show delay: a still-focused cell outside the viewport must not open a tooltip.
    await page.waitForTimeout(200);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('keyboard navigation keeps the tooltip at the focused cell until the pointer moves', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: Array.from({ length: 6 }, (_, i) => ({ value: `Row ${i}` })),
            tooltipTrigger: 'hoverOrFocus',
            tooltipMouseTrack: true,
            tooltipShowDelay: 100,
        }),
    });
    const tooltip = page.getByRole('tooltip');
    await cell(4, 'value').click({ position: { x: 40, y: 15 } });
    await expect(tooltip).toHaveText('Row 4');
    await page.keyboard.press('ArrowUp');
    await expect(tooltip).toHaveText('Row 3');
    await page.keyboard.press('ArrowUp');
    await expect(cell(2, 'value')).toBeFocused();
    await expect(tooltip).toHaveText('Row 2');
    // Allow the synthetic mouseenter from removing the overlapping tooltip to settle.
    await page.waitForTimeout(300);
    await expect(tooltip).toHaveText('Row 2');

    await cell(4, 'value').hover({ position: { x: 60, y: 15 } });
    await expect(tooltip).toHaveText('Row 4');
    await expect(cell(2, 'value')).toBeFocused();
    const initialBox = (await tooltip.boundingBox())!;
    await cell(4, 'value').hover({ position: { x: 80, y: 15 } });
    await expect.poll(async () => (await tooltip.boundingBox())!.x).toBeGreaterThan(initialBox.x);
});

test('a shadow-root grid opens its cell menu once and suppresses the later native menu', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        enterprise: true,
        shadowDom: true,
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'First' }],
            getContextMenuItems: ({ column, value }) => [{ name: `${column?.getColId()}: ${value}` }],
        }),
    });
    const source = cell(0, 'value');
    await dispatchTouch(source, 'touchstart');
    await expect(page.getByRole('menuitem', { name: 'value: First' })).toBeVisible();
    await source.dispatchEvent('contextmenu');
    await expect(page.locator('.ag-menu')).toHaveCount(1);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    expect(await dispatchTouch(source, 'touchend')).toBe(true);
});

test('selectively interactive tooltips support native Tab navigation and restore source focus on Escape', async ({
    page,
}) => {
    const { cell } = await mountGrid(page, {
        options: () => {
            class Tooltip {
                private readonly gui = document.createElement('div');
                init() {
                    this.gui.innerHTML = '<input aria-label="Tooltip value"><button tabindex="0">Apply</button>';
                }
                getGui() {
                    return this.gui;
                }
            }
            return {
                tooltipShowMode: 'standard',
                columnDefs: [
                    { field: 'plain', tooltip: true },
                    { field: 'value', tooltip: true, tooltipComponent: Tooltip },
                ],
                rowData: [{ plain: 'Text tooltip', value: 'First tooltip' }],
                tooltipTrigger: 'hoverOrFocus',
                tooltipInteraction: ({ location, column, api }) =>
                    location === 'cell' && column === api.getColumn('value'),
                tooltipShowDelay: 0,
            };
        },
    });
    const source = cell(0, 'value');
    await cell(0, 'plain').focus();
    await expect(page.getByRole('tooltip')).toHaveText('Text tooltip');
    await expect(page.getByRole('dialog', { name: 'Tooltip' })).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(source).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Tooltip' })).toBeVisible();
    await expect(source).toHaveAccessibleDescription('First tooltip');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: 'Tooltip value' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Apply' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('textbox', { name: 'Tooltip value' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(source).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Tooltip' })).toHaveCount(0);
});

test('focus descriptions resolve inside a shadow root before visual display', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        shadowDom: true,
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'Shadow tooltip' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 2000,
        }),
    });
    await cell(0, 'value').focus();
    await expect(cell(0, 'value')).toHaveAccessibleDescription('Shadow tooltip');
    await expect(page.getByRole('tooltip')).toHaveCount(0);
});

for (const mode of ['open', 'closed'] as const) {
    test(`hovering a cell inside a ${mode} shadow root shows its tooltip`, async ({ page }) => {
        await mountGrid(page, { options: () => ({ columnDefs: [{ field: 'value' }], rowData: [] }) });
        const gridDiv = await page.evaluateHandle((mode) => {
            const host = document.createElement('div');
            document.body.appendChild(host);
            const div = document.createElement('div');
            div.style.width = '400px';
            div.style.height = '200px';
            host.attachShadow({ mode }).appendChild(div);
            window.agGrid.createGrid(div, {
                columnDefs: [{ field: 'value', tooltip: true }],
                rowData: [{ value: 'Shadow tooltip' }],
                tooltipShowDelay: 0,
            });
            return div;
        }, mode);
        // a closed root is out of reach of locators, so the spec reads the grid through its own handle
        await page.waitForFunction((div) => !!div.querySelector('.ag-cell[col-id="value"]'), gridDiv);
        const box = await gridDiv.evaluate((div) => {
            const rect = div.querySelector('.ag-cell[col-id="value"]')!.getBoundingClientRect();
            return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        });
        await page.mouse.move(box.x, box.y, { steps: 3 });
        await expect
            .poll(() => gridDiv.evaluate((div) => div.querySelector('[role="tooltip"]')?.textContent ?? null))
            .toBe('Shadow tooltip');
    });
}

for (const mode of ['open', 'closed'] as const) {
    test(`an interactive tooltip inside a ${mode} shadow root stays open while it is used`, async ({ page }) => {
        await mountGrid(page, { options: () => ({ columnDefs: [{ field: 'value' }], rowData: [] }) });
        const gridDiv = await page.evaluateHandle((mode) => {
            class LinkTooltip {
                private readonly eGui = document.createElement('div');
                public init(): void {
                    this.eGui.className = 'ag-tooltip';
                    this.eGui.innerHTML = '<a href="#first">First link</a><br /><a href="#second">Second link</a>';
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
            }
            const host = document.createElement('div');
            document.body.appendChild(host);
            const div = document.createElement('div');
            div.style.width = '400px';
            div.style.height = '300px';
            host.attachShadow({ mode }).appendChild(div);
            window.agGrid.createGrid(div, {
                columnDefs: [{ field: 'value', tooltip: true, tooltipComponent: LinkTooltip }],
                rowData: [{ value: 'Shadow tooltip' }],
                tooltipShowDelay: 0,
                tooltipTrigger: 'hoverOrFocus',
                tooltipInteraction: true,
            });
            return div;
        }, mode);
        const centre = (selector: string) =>
            gridDiv.evaluate((div, selector) => {
                const rect = div.querySelector(selector)!.getBoundingClientRect();
                return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
            }, selector);
        const links = () =>
            gridDiv.evaluate((div) => div.querySelectorAll('.ag-tooltip:not(.ag-tooltip-hiding) a').length);
        const focusedText = () => gridDiv.evaluate((div) => div.querySelector('.ag-tooltip a:focus')?.textContent);

        await page.waitForFunction((div) => !!div.querySelector('.ag-cell[col-id="value"]'), gridDiv);
        const cell = await centre('.ag-cell[col-id="value"]');
        await page.mouse.move(cell.x, cell.y, { steps: 3 });
        await expect.poll(links).toBe(2);
        for (const link of ['a:first-of-type', 'a:last-of-type']) {
            const target = await centre(`.ag-tooltip ${link}`);
            await page.mouse.move(target.x, target.y, { steps: 10 });
            // Longer than the delay after which a left tooltip hides.
            await page.waitForTimeout(400);
            expect(await links()).toBe(2);
        }

        await page.mouse.move(1, 1);
        await expect.poll(links).toBe(0);
        await gridDiv.evaluate((div) => div.querySelector<HTMLElement>('.ag-cell[col-id="value"]')!.focus());
        await expect.poll(links).toBe(2);
        await page.keyboard.press('Tab');
        expect(await focusedText()).toBe('First link');

        const touch = (selector: string, point: { x: number; y: number }) =>
            gridDiv.evaluate(
                (div, { selector, point }) => {
                    const event = new Event('touchstart', { bubbles: true, composed: true });
                    const changedTouches = [{ identifier: 1, clientX: point.x, clientY: point.y }];
                    Object.defineProperties(event, {
                        touches: { value: changedTouches },
                        changedTouches: { value: changedTouches },
                    });
                    div.querySelector(selector)!.dispatchEvent(event);
                },
                { selector, point }
            );
        await touch('.ag-tooltip a', await centre('.ag-tooltip a'));
        expect(await links()).toBe(2);
        await touch('.ag-header', await centre('.ag-header'));
        await expect.poll(links).toBe(0);
    });
}

test('long press resolves a tooltip inside Shadow DOM after the touch event finishes dispatching', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        shadowDom: true,
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: [{ value: 'Shadow tooltip' }],
            suppressContextMenu: true,
        }),
    });
    await dispatchTouch(cell(0, 'value'), 'touchstart');
    await expect(page.getByRole('tooltip')).toHaveText('Shadow tooltip');
});

for (const header of [false, true]) {
    for (const nativeFirst of [false, true]) {
        test(`${header ? 'header' : 'cell'} long press opens one menu (native contextmenu first: ${nativeFirst})`, async ({
            page,
        }) => {
            const { cell, headerCell, withApi } = await mountGrid(page, {
                enterprise: true,
                options: () => ({
                    tooltipShowMode: 'standard',
                    columnDefs: [{ field: 'value', tooltip: true, headerTooltip: true }],
                    rowData: [{ value: 'First' }],
                    context: { opened: 0 },
                    tooltipShowDelay: 0,
                    getContextMenuItems: () => [{ name: 'Action' }],
                    onContextMenuVisibleChanged: (event) => {
                        if (event.visible) {
                            event.context.opened++;
                        }
                    },
                    onColumnMenuVisibleChanged: (event) => {
                        if (event.visible) {
                            event.context.opened++;
                        }
                    },
                }),
            });
            const source = header ? headerCell('value').locator('.ag-header-cell-text') : cell(0, 'value');
            await dispatchTouch(source, 'touchstart');
            if (!nativeFirst) {
                await expect(page.locator('.ag-menu')).toBeVisible();
            }
            await source.dispatchEvent('contextmenu');
            await expect(page.locator('.ag-menu')).toBeVisible();
            // Observe past the long-press threshold, including when the native menu opened first.
            await page.waitForTimeout(600);
            await expect(page.locator('.ag-menu')).toHaveCount(1);
            await expect(page.getByRole('tooltip')).toHaveCount(0);
            expect(await withApi((api) => api.getGridOption('context').opened)).toBe(1);
            expect(await dispatchTouch(source, 'touchend')).toBe(true);
        });
    }
}

test('pressing a validation element inside a closed shadow root hides its message', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        options: () => {
            class ShadowEditor {
                private readonly eGui = document.createElement('div');
                private readonly eInput = document.createElement('input');
                public init(): void {
                    this.eGui.attachShadow({ mode: 'closed' }).append(this.eInput);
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
                    return this.eInput;
                }
            }
            return {
                columnDefs: [{ field: 'value', editable: true, cellEditor: ShadowEditor }],
                rowData: [{ value: 'First' }],
                tooltipShowDelay: 0,
                invalidEditValueMode: 'block',
            };
        },
    });
    await withApi((api) => api.startEditingCell({ rowIndex: 0, colKey: 'value' }));
    const box = (await page.locator('.ag-cell[col-id="value"]').boundingBox())!;
    const tooltip = page.getByRole('tooltip');
    await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 3 });
    await expect(tooltip).toContainText('Invalid value');
    await page.mouse.down();
    await expect(tooltip).toHaveCount(0);
});

test('Escape dismisses a validation tooltip without cancelling editing', async ({ page }) => {
    const { cell, withApi } = await mountGrid(page, {
        options: () => ({
            tooltipShowMode: 'standard',
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    tooltip: true,
                    cellEditorParams: { getValidationErrors: () => ['Invalid value'] },
                },
            ],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            invalidEditValueMode: 'block',
        }),
    });
    await cell(0, 'value').dblclick();
    await page.keyboard.press('Enter');
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toContainText('Invalid value');
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    expect(await withApi((api) => api.getEditingCells().length)).toBe(1);
});

for (const applyMode of ['live', 'deferred'] as const) {
    test(`Escape dismisses a focused ${applyMode} calculated-column error before closing the dialog`, async ({
        page,
    }) => {
        await mountGrid(page, {
            enterprise: true,
            options: () => ({
                tooltipShowMode: 'standard',
                columnDefs: [{ colId: 'profit', headerName: 'Profit', calculatedExpression: '3' }],
                rowData: [{}],
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 100,
            }),
        });
        await page.evaluate((applyMode) => {
            window.gridApi.setGridOption('calculatedColumns', { applyMode });
            window.gridApi.openCalculatedColumnDialog('profit');
        }, applyMode);
        const dialog = page.getByRole('dialog');
        const expression = dialog.getByRole('textbox', { name: 'Expression', exact: true });
        const tooltip = page.getByRole('tooltip');
        await expression.fill('1 +');
        await expect(expression).toHaveAttribute('aria-invalid', 'true');
        await expect(tooltip).toBeVisible();
        await expect(expression).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(tooltip).toHaveCount(0);
        await expect(dialog).toBeVisible();
        await expect(expression).toBeFocused();
        // Observe beyond the show delay so unchanged validation cannot silently reopen the tooltip.
        await expression.press('Space');
        await page.waitForTimeout(200);
        await expect(tooltip).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
    });
}
