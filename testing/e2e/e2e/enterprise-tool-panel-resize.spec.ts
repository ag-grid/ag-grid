import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

declare global {
    interface Window {
        toolPanelTestRtl: boolean;
        toolPanelResizeEvents: { width: number; started: boolean; ended: boolean }[];
    }
}

function width(panel: Locator): Promise<number> {
    return panel.evaluate((element) => (element as HTMLElement).offsetWidth);
}

for (const enableRtl of [false, true]) {
    for (const position of ['left', 'right'] as const) {
        test(`tool panel arrows follow physical direction (${position}, RTL ${enableRtl})`, async ({ page }) => {
            await page.evaluate((rtl) => (window.toolPanelTestRtl = rtl), enableRtl);
            const { grid } = await mountGrid(page, {
                enterprise: true,
                options: () => ({
                    enableRtl: window.toolPanelTestRtl,
                    columnDefs: [{ field: 'name' }],
                    rowData: [{ name: 'Alice' }],
                    sideBar: {
                        toolPanels: [
                            {
                                id: 'columns',
                                labelKey: 'columns',
                                labelDefault: 'Columns',
                                iconKey: 'columns',
                                toolPanel: 'agColumnsToolPanel',
                                width: 250,
                                minWidth: 243,
                                maxWidth: 267,
                            },
                        ],
                        defaultToolPanel: 'columns',
                    },
                    onToolPanelSizeChanged: ({ width, started, ended }) => {
                        (window.toolPanelResizeEvents ??= []).push({ width, started, ended });
                    },
                }),
            });
            await page.evaluate((side) => window.gridApi.setSideBarPosition(side), position);
            const panel = grid.locator('.ag-tool-panel-wrapper');
            const splitter = grid.getByRole('separator', { name: 'Resize Columns panel', exact: true });
            const widen = (position === 'left') !== enableRtl ? 'ArrowRight' : 'ArrowLeft';
            const narrow = widen === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
            await expect(splitter).toHaveAttribute('aria-valuenow', '250');
            await expect(splitter).toHaveAttribute('aria-valuetext', '250 pixels');
            await splitter.focus();
            await page.evaluate(() => (window.toolPanelResizeEvents = []));
            await page.keyboard.press(widen);
            await expect.poll(() => width(panel)).toBe(260);
            await expect(splitter).toHaveAttribute('aria-valuenow', '260');
            await expect(splitter).toHaveAttribute('aria-valuetext', '260 pixels');
            await expect
                .poll(() => page.evaluate(() => window.toolPanelResizeEvents))
                .toEqual([
                    { width: 250, started: true, ended: false },
                    { width: 260, started: false, ended: true },
                ]);
            await page.keyboard.press(widen);
            await page.keyboard.press(widen);
            await expect.poll(() => width(panel)).toBe(267);
            await expect(splitter).toHaveAttribute('aria-valuenow', '267');
            await expect(splitter).toHaveAttribute('aria-valuetext', '267 pixels');
            await page.keyboard.press(narrow);
            await page.keyboard.press(narrow);
            await page.keyboard.press(narrow);
            await page.keyboard.press(narrow);
            await expect.poll(() => width(panel)).toBe(243);
            await expect(splitter).toHaveAttribute('aria-valuenow', '243');
            await expect(splitter).toHaveAttribute('aria-valuetext', '243 pixels');
            await expect(splitter).toBeFocused();
        });
    }
}

test('the available-width limit follows a shrinking grid and the panel width is restored on regrowth', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1600, height: 700 });
    const { grid } = await mountGrid(page, {
        enterprise: true,
        width: 600,
        css: '#myGrid { margin-left: 700px; }',
        options: () => ({
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            sideBar: true,
            onToolPanelSizeChanged: ({ width, started, ended }) => {
                (window.toolPanelResizeEvents ??= []).push({ width, started, ended });
            },
        }),
    });
    const panel = grid.locator('.ag-tool-panel-wrapper:not(.ag-hidden)');
    const splitter = panel.getByRole('separator', { name: 'Resize Columns panel', exact: true });
    await expect(splitter).toHaveAttribute('aria-valuenow', '250');
    await expect(splitter).toHaveAttribute('aria-valuetext', '250 pixels');
    const initialMax = Number(await splitter.getAttribute('aria-valuemax'));
    expect(initialMax).toBeGreaterThan(250);
    expect(initialMax).toBeLessThan(600);
    const box = (await splitter.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 650, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => width(panel)).toBe(initialMax);
    await expect(splitter).toHaveAttribute('aria-valuenow', String(initialMax));
    await expect(splitter).toHaveAttribute('aria-valuetext', `${initialMax} pixels`);
    await expect
        .poll(() => page.evaluate(() => window.toolPanelResizeEvents.at(-1)))
        .toEqual({ width: initialMax, started: false, ended: true });
    const fits = () =>
        grid.evaluate((element) => {
            const root = element.querySelector('.ag-root-wrapper-body')!.getBoundingClientRect();
            const sidebar = element.querySelector('.ag-side-bar')!.getBoundingClientRect();
            return sidebar.left >= root.left - 1 && sidebar.right <= root.right + 1;
        });
    await expect.poll(fits).toBe(true);
    await splitter.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => width(panel)).toBe(initialMax - 10);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => width(panel)).toBe(initialMax);
    await grid.evaluate((element) => (element.style.width = '400px'));
    await expect.poll(async () => Number(await splitter.getAttribute('aria-valuemax'))).toBeLessThan(initialMax);
    const smallerMax = Number(await splitter.getAttribute('aria-valuemax'));
    await expect.poll(() => width(panel)).toBe(smallerMax);
    await expect(splitter).toHaveAttribute('aria-valuenow', String(smallerMax));
    await expect(splitter).toHaveAttribute('aria-valuetext', `${smallerMax} pixels`);
    await expect.poll(fits).toBe(true);
    await grid.evaluate((element) => (element.style.width = '80px'));
    await expect.poll(async () => Number(await splitter.getAttribute('aria-valuemax'))).toBeLessThan(100);
    const narrowMax = Number(await splitter.getAttribute('aria-valuemax'));
    await expect.poll(() => width(panel)).toBe(narrowMax);
    await expect(splitter).toHaveAttribute('aria-valuemin', String(narrowMax));
    await expect(splitter).toHaveAttribute('aria-valuenow', String(narrowMax));
    await expect(splitter).toHaveAttribute('aria-valuetext', `${narrowMax} pixels`);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => width(panel)).toBe(narrowMax);
    await expect.poll(fits).toBe(true);
    await grid.evaluate((element) => (element.style.width = '600px'));
    await expect.poll(() => width(panel)).toBe(initialMax);
    await expect(splitter).toHaveAttribute('aria-valuenow', String(initialMax));
    await expect(splitter).toHaveAttribute('aria-valuetext', `${initialMax} pixels`);
    await expect.poll(fits).toBe(true);
});

test('a no-op mouse drag preserves the preferred width until a drag actually resizes the panel', async ({ page }) => {
    const { grid } = await mountGrid(page, {
        enterprise: true,
        width: 600,
        css: '#myGrid { margin-left: 100px; }',
        options: () => ({
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            sideBar: true,
            onToolPanelSizeChanged: ({ width, started, ended }) => {
                (window.toolPanelResizeEvents ??= []).push({ width, started, ended });
            },
        }),
    });
    const panel = grid.locator('.ag-tool-panel-wrapper:not(.ag-hidden)');
    const splitter = panel.getByRole('separator', { name: 'Resize Columns panel', exact: true });
    await expect(splitter).toHaveAttribute('aria-valuenow', '250');
    await expect(splitter).toHaveAttribute('aria-valuetext', '250 pixels');

    const constrain = async () => {
        await grid.evaluate((element) => (element.style.width = '200px'));
        await expect.poll(() => width(panel)).toBeLessThan(200);
        return width(panel);
    };
    const drag = async (delta: number) => {
        const box = (await splitter.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.evaluate(() => (window.toolPanelResizeEvents = []));
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + delta, y, { steps: 5 });
        await page.mouse.up();
    };

    const constrainedWidth = await constrain();
    await drag(-50);
    await expect
        .poll(() => page.evaluate(() => window.toolPanelResizeEvents.at(-1)))
        .toEqual({ width: constrainedWidth, started: false, ended: true });
    await grid.evaluate((element) => (element.style.width = '600px'));
    await expect.poll(() => width(panel)).toBe(250);
    await expect(splitter).toHaveAttribute('aria-valuenow', '250');
    await expect(splitter).toHaveAttribute('aria-valuetext', '250 pixels');

    await constrain();
    await drag(20);
    const resizedWidth = constrainedWidth - 20;
    await expect.poll(() => width(panel)).toBe(resizedWidth);
    await grid.evaluate((element) => (element.style.width = '600px'));
    await expect.poll(async () => Number(await splitter.getAttribute('aria-valuemax'))).toBeGreaterThan(500);
    await expect.poll(() => width(panel)).toBe(resizedWidth);
    await expect(splitter).toHaveAttribute('aria-valuenow', String(resizedWidth));
    await expect(splitter).toHaveAttribute('aria-valuetext', `${resizedWidth} pixels`);
});

test('a non-default external panel stays hidden until opened and resizes within its accessible range', async ({
    page,
}) => {
    await mountGrid(page, {
        enterprise: true,
        options: () => {
            const parent = document.createElement('div');
            parent.id = 'external-panel';
            parent.style.cssText = 'width:400px;height:300px;margin-left:350px';
            document.body.appendChild(parent);
            return {
                columnDefs: [{ field: 'name' }],
                rowData: [{ name: 'Alice' }],
                sideBar: {
                    toolPanels: [
                        'columns',
                        {
                            id: 'custom',
                            labelKey: 'customPanel',
                            labelDefault: 'External panel',
                            iconKey: 'columns',
                            parent,
                            minWidth: 100,
                            maxWidth: 300,
                            toolPanel: class {
                                private readonly gui = document.createElement('input');

                                public getGui() {
                                    return this.gui;
                                }
                            },
                        },
                    ],
                    defaultToolPanel: 'columns',
                },
            };
        },
    });
    const parent = page.locator('#external-panel');
    const panel = parent.locator('.ag-tool-panel-wrapper');
    const splitter = parent.getByRole('separator', { name: 'Resize External panel panel', exact: true });
    await expect(panel).toBeAttached();
    await expect(panel).toBeHidden();
    await expect(panel.locator('input')).toBeHidden();
    await page.evaluate(() => window.gridApi.openToolPanel('custom'));
    await expect(panel).toBeVisible();
    await expect.poll(() => width(panel)).toBe(300);
    await expect(splitter).toHaveAttribute('aria-controls', (await panel.getAttribute('id'))!);
    await expect(splitter).toHaveAttribute('aria-valuemin', '100');
    await expect(splitter).toHaveAttribute('aria-valuemax', '300');
    await expect(splitter).toHaveAttribute('aria-valuenow', '300');
    await expect(splitter).toHaveAttribute('aria-valuetext', '300 pixels');
    await expect
        .poll(() =>
            splitter.evaluate((element) => {
                const rect = element.getBoundingClientRect();
                const parentRect = document.querySelector('#external-panel')!.getBoundingClientRect();
                const centre = rect.left + rect.width / 2;
                return (
                    centre >= parentRect.left - 1 &&
                    centre <= parentRect.right + 1 &&
                    rect.top >= parentRect.top - 1 &&
                    rect.bottom <= parentRect.bottom + 1
                );
            })
        )
        .toBe(true);
    await splitter.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => width(panel)).toBe(290);
    await expect(splitter).toHaveAttribute('aria-valuenow', '290');
    await expect(splitter).toHaveAttribute('aria-valuetext', '290 pixels');
    for (let i = 0; i < 20; i++) {
        await page.keyboard.press('ArrowRight');
    }
    await expect.poll(() => width(panel)).toBe(100);
    await expect(splitter).toHaveAttribute('aria-valuenow', '100');
    await expect(splitter).toHaveAttribute('aria-valuetext', '100 pixels');
    for (let i = 0; i < 21; i++) {
        await page.keyboard.press('ArrowLeft');
    }
    await expect.poll(() => width(panel)).toBe(300);
    await expect(splitter).toHaveAttribute('aria-valuenow', '300');
    await expect(splitter).toHaveAttribute('aria-valuetext', '300 pixels');
    await expect(splitter).toBeFocused();
    await page.evaluate(() => window.gridApi.closeToolPanel());
    await expect(panel).toBeHidden();
    await page.evaluate(() => window.gridApi.openToolPanel('custom'));
    await expect(panel).toBeVisible();
    await expect(splitter).toHaveAttribute('aria-valuenow', '300');
    await expect(splitter).toHaveAttribute('aria-valuetext', '300 pixels');
});

test('keyboard resizing during panel opening uses its settled width', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const { grid } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            theme: window.agGrid.themeQuartz.withParams({ sideBarPanelAnimationDuration: 1 }),
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            sideBar: { toolPanels: ['columns'] },
            onToolPanelSizeChanged: ({ width, started, ended }) => {
                (window.toolPanelResizeEvents ??= []).push({ width, started, ended });
            },
        }),
    });
    const panel = grid.locator('.ag-tool-panel-wrapper');
    const splitter = panel.getByRole('separator', { name: 'Resize Columns panel', exact: true });
    await page.evaluate(() => {
        window.toolPanelResizeEvents = [];
        window.gridApi.openToolPanel('columns');
    });
    await page.waitForFunction(() => {
        const panel = document.querySelector<HTMLElement>('.ag-tool-panel-wrapper')!;
        return panel.classList.contains('ag-tool-panel-animating') && panel.offsetWidth > 0 && panel.offsetWidth < 250;
    });
    await splitter.focus();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => width(panel)).toBe(260);
    await expect(splitter).toHaveAttribute('aria-valuenow', '260');
    await expect(splitter).toHaveAttribute('aria-valuetext', '260 pixels');
    await expect
        .poll(() =>
            page.evaluate(() => window.toolPanelResizeEvents.filter((event) => event.ended).map((event) => event.width))
        )
        .toEqual([260]);
    await expect(splitter).toBeFocused();
});
