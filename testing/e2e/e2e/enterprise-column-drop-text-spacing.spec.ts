import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import type { MountGridParams } from '../src/mountGrid';
import { mountGrid } from '../src/mountGrid';

// WCAG 1.4.12 text spacing, as a user style sheet applies it
const TEXT_SPACING_CSS =
    '#myGrid * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }';

/** For each visible drop zone hint, the pixels of its text cut off by an element that clips without scrolling. */
function getClippedHintPixels(grid: Locator): Promise<number[]> {
    return grid.evaluate((gridEl) => {
        const hints = [...gridEl.querySelectorAll<HTMLElement>('.ag-column-drop-vertical-empty-message')].filter(
            (hint) => hint.offsetParent
        );
        return hints.map((hint) => {
            const range = document.createRange();
            range.selectNodeContents(hint);
            const lines = [...range.getClientRects()];
            const textTop = Math.min(...lines.map((r) => r.top));
            const textBottom = Math.max(...lines.map((r) => r.bottom));
            let clipped = 0;
            for (let el: HTMLElement | null = hint; el && el !== gridEl; el = el.parentElement) {
                const { overflowX, overflowY } = getComputedStyle(el);
                if (/auto|scroll/.test(overflowY)) {
                    break;
                }
                if (/hidden|clip/.test(overflowX) || /hidden|clip/.test(overflowY)) {
                    const box = el.getBoundingClientRect();
                    clipped = Math.max(clipped, Math.max(0, box.top - textTop) + Math.max(0, textBottom - box.bottom));
                }
            }
            return clipped;
        });
    });
}

function readLegacyThemeCss(theme: string): string {
    const styles = path.join(__dirname, '../../../packages/ag-grid-community/styles');
    return ['ag-grid.css', `ag-theme-${theme}.css`]
        .map((file) => fs.readFileSync(path.join(styles, file), 'utf8'))
        .join('\n');
}

async function expectNoClippedHints(grid: Locator, hintCount: number) {
    await expect(grid.locator('.ag-column-drop-vertical-empty-message:visible')).toHaveCount(hintCount);
    // drop zones grow to fit their hint from a resize observer, a frame after the change
    await expect.poll(async () => Math.max(...(await getClippedHintPixels(grid)))).toBeLessThan(0.5);
}

async function expectHintsUnclipped(page: Page, params: Omit<MountGridParams, 'options'>, pivotMode = false) {
    const { grid, withApi } = await mountGrid(page, {
        enterprise: true,
        ...params,
        css: TEXT_SPACING_CSS + (params.css ?? ''),
        options: () => ({
            columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true, enablePivot: true }],
            rowData: [],
            sideBar: 'columns',
        }),
    });
    if (pivotMode) {
        await withApi((api) => api.setGridOption('pivotMode', true));
    }
    await expectNoClippedHints(grid, pivotMode ? 3 : 2);
}

test.describe('Columns tool panel drop zone hints with WCAG 1.4.12 text spacing', () => {
    test('are not clipped', async ({ page }) => {
        await expectHintsUnclipped(page, { height: 500 });
    });

    test('are not clipped in a short grid', async ({ page }) => {
        await expectHintsUnclipped(page, { height: 350 });
    });

    test('are not clipped in pivot mode', async ({ page }) => {
        await expectHintsUnclipped(page, { height: 500 }, true);
    });

    test('are not clipped with longer translations', async ({ page }) => {
        const { grid } = await mountGrid(page, {
            enterprise: true,
            height: 500,
            css: TEXT_SPACING_CSS,
            options: () => ({
                columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true }],
                rowData: [],
                sideBar: 'columns',
                localeText: {
                    rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen',
                    valueColumnsEmptyMessage: 'Hierher ziehen, um zu aggregieren',
                },
            }),
        });
        await expectNoClippedHints(grid, 2);
    });

    for (const legacyTheme of [null, 'quartz']) {
        const themeName = legacyTheme ? `the legacy ${legacyTheme} theme` : 'the default theme';
        test(`keep the pivot mode toggle and column list usable in a short grid, with ${themeName}`, async ({
            page,
        }) => {
            const { grid } = await mountGrid(page, {
                enterprise: true,
                height: 250,
                className: legacyTheme ? `ag-theme-${legacyTheme}` : '',
                css: TEXT_SPACING_CSS + (legacyTheme ? readLegacyThemeCss(legacyTheme) : ''),
                options: () => ({
                    theme: document.getElementById('myGrid')!.className ? 'legacy' : undefined,
                    columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true, enablePivot: true }],
                    rowData: [],
                    sideBar: 'columns',
                    pivotMode: true,
                    localeText: { rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen' },
                }),
            });
            await expectNoClippedHints(grid, 3);

            const layout = await grid.evaluate((gridEl) => {
                const box = (selector: string) => gridEl.querySelector(selector)!.getBoundingClientRect();
                const header = box('.ag-column-select-header');
                const columnSelect = box('.ag-column-panel-column-select');
                return {
                    pivotToggleHeight: box('.ag-pivot-mode-panel').height,
                    listHeaderHeight: header.height,
                    listHeaderCutOff: Math.max(0, header.bottom - columnSelect.bottom),
                };
            });
            expect(layout.pivotToggleHeight).toBeCloseTo(layout.listHeaderHeight, 0);
            expect(layout.listHeaderCutOff).toBeLessThan(0.5);

            const column = grid.locator('.ag-column-select-virtual-list-item').first();
            await expect(column).toBeInViewport({ ratio: 1 });
            await column.getByText('Country', { exact: true }).click();
            await expect(column).toHaveAttribute('aria-checked', 'true');
        });
    }

    for (const theme of ['quartz', 'balham']) {
        test(`are not clipped with the legacy ${theme} theme`, async ({ page }) => {
            const { grid } = await mountGrid(page, {
                enterprise: true,
                height: 350,
                className: `ag-theme-${theme}`,
                css: TEXT_SPACING_CSS + readLegacyThemeCss(theme),
                options: () => ({
                    theme: 'legacy',
                    columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true }],
                    rowData: [],
                    sideBar: 'columns',
                    localeText: { rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen' },
                }),
            });
            await expectNoClippedHints(grid, 2);
        });
    }
});

test.describe('Columns tool panel column list resizing', () => {
    for (const legacyTheme of [null, 'quartz']) {
        const themeName = legacyTheme ? `the legacy ${legacyTheme} theme` : 'the default theme';
        test(`grows a resized empty zone when text spacing changes, with ${themeName}`, async ({ page }) => {
            const { grid } = await mountGrid(page, {
                enterprise: true,
                height: 500,
                className: legacyTheme ? `ag-theme-${legacyTheme}` : '',
                // Keep line height unchanged when the user later increases letter and word spacing.
                css:
                    '#myGrid * { line-height: 1.5 !important; }' + (legacyTheme ? readLegacyThemeCss(legacyTheme) : ''),
                options: () => ({
                    theme: document.getElementById('myGrid')!.className ? 'legacy' : undefined,
                    columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true }],
                    rowData: [],
                    sideBar: 'columns',
                    localeText: { rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen' },
                }),
            });
            const zone = grid.locator('.ag-column-drop-vertical').first();
            await dragBy(page, zone.locator('.ag-resizer-bottom'), 0, -300);
            expect(await zone.evaluate((el) => el.style.height)).not.toBe('');
            await expectNoClippedHints(grid, 2);

            await page.addStyleTag({ content: TEXT_SPACING_CSS });

            await expectNoClippedHints(grid, 2);
        });
    }

    test('can grow the list but never pushes a drop zone out of the panel', async ({ page }) => {
        const { grid } = await mountGrid(page, {
            enterprise: true,
            height: 500,
            options: () => ({
                columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true }],
                rowData: [],
                sideBar: 'columns',
            }),
        });
        const panel = grid.locator('.ag-column-panel');
        const columnList = grid.locator('.ag-column-select');
        const resizer = columnList.locator('.ag-resizer-bottom');
        const listHeight = async () => (await columnList.boundingBox())!.height;
        const dragResizer = (distance: number) => dragBy(page, resizer, 0, distance, 20);

        const initialHeight = await listHeight();
        await dragResizer(10);
        expect(await listHeight()).toBeGreaterThan(initialHeight);

        await dragResizer(400);
        expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    });

    test('can resize an empty drop zone', async ({ page }) => {
        const { grid } = await mountGrid(page, {
            enterprise: true,
            height: 500,
            options: () => ({
                columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true }],
                rowData: [],
                sideBar: 'columns',
                localeText: { rowGroupColumnsEmptyMessage: 'Drop', valueColumnsEmptyMessage: 'Drop' },
            }),
        });
        const zone = grid.locator('.ag-column-drop-vertical').first();
        const initialHeight = (await zone.boundingBox())!.height;
        await dragBy(page, zone.locator('.ag-resizer-bottom'), 0, -8, 4);

        expect((await zone.boundingBox())!.height).toBeLessThan(initialHeight);
    });

    test('can shrink a drop zone below its hint height once columns are dropped into it', async ({ page }) => {
        const { grid, withApi } = await mountGrid(page, {
            enterprise: true,
            height: 500,
            css: TEXT_SPACING_CSS,
            options: () => ({
                columnDefs: [{ field: 'country', enableRowGroup: true, enableValue: true }],
                rowData: [],
                sideBar: 'columns',
                localeText: { rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen' },
            }),
        });
        const zone = grid.locator('.ag-column-drop-vertical').first();
        const zoneHeight = async () => (await zone.boundingBox())!.height;
        const dragResizer = (distance: number) => dragBy(page, zone.locator('.ag-resizer-bottom'), 0, distance);

        await dragResizer(-8);
        const emptyHeight = await zoneHeight();
        await withApi((api) => api.setRowGroupColumns(['country']));
        await dragResizer(-emptyHeight);

        expect(await zoneHeight()).toBeLessThan(emptyHeight - 20);
    });

    for (const legacyTheme of [null, 'alpine', 'quartz', 'balham']) {
        const themeName = legacyTheme ? `the legacy ${legacyTheme} theme` : 'the default theme';
        test(`grows a drop zone shrunk while populated to fit its hint once emptied, with ${themeName}`, async ({
            page,
        }) => {
            const { grid, withApi } = await mountGrid(page, {
                enterprise: true,
                height: 500,
                className: legacyTheme ? `ag-theme-${legacyTheme}` : '',
                css: TEXT_SPACING_CSS + (legacyTheme ? readLegacyThemeCss(legacyTheme) : ''),
                options: () => ({
                    // a legacy theme class on the container selects the legacy theme
                    theme: document.getElementById('myGrid')!.className ? 'legacy' : undefined,
                    columnDefs: [{ field: 'country', rowGroup: true, enableRowGroup: true, enableValue: true }],
                    rowData: [],
                    sideBar: 'columns',
                    localeText: { rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen' },
                }),
            });
            const zone = grid.locator('.ag-column-drop-vertical').first();
            await expect(zone.locator('.ag-column-drop-cell')).toHaveCount(1);
            await dragBy(page, zone.locator('.ag-resizer-bottom'), 0, -300);

            await withApi((api) => api.setRowGroupColumns([]));

            await expectNoClippedHints(grid, 2);
        });
    }

    async function mountShrunkPopulatedZone(page: Page) {
        const mounted = await mountGrid(page, {
            enterprise: true,
            height: 500,
            css: TEXT_SPACING_CSS,
            options: () => ({
                columnDefs: [{ field: 'country', rowGroup: true, enableRowGroup: true, enableValue: true }],
                rowData: [],
                sideBar: 'columns',
                localeText: { rowGroupColumnsEmptyMessage: 'Ziehen Sie hierher, um Zeilengruppen festzulegen' },
            }),
        });
        const zone = mounted.grid.locator('.ag-column-drop-vertical').first();
        await expect(zone.locator('.ag-column-drop-cell')).toHaveCount(1);
        await dragBy(page, zone.locator('.ag-resizer-bottom'), 0, -300);
        return mounted;
    }

    async function dragBy(page: Page, handle: Locator, dx: number, dy: number, steps = 10) {
        const box = (await handle.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps });
        await page.mouse.up();
    }

    test('grows a drop zone emptied while the panel was closed to fit its hint once reopened', async ({ page }) => {
        const { grid, withApi } = await mountShrunkPopulatedZone(page);

        await withApi((api) => api.closeToolPanel());
        await withApi((api) => api.setRowGroupColumns([]));
        await withApi((api) => api.openToolPanel('columns'));

        await expectNoClippedHints(grid, 2);
    });

    test('grows a drop zone to fit its hint when a narrower side bar wraps it onto more lines', async ({ page }) => {
        const { grid, withApi } = await mountShrunkPopulatedZone(page);
        await withApi((api) => api.setRowGroupColumns([]));
        await expectNoClippedHints(grid, 2);

        await dragBy(page, grid.locator('.ag-tool-panel-horizontal-resize'), 80, 0);

        await expectNoClippedHints(grid, 2);
    });

    test('dragging several columns over an empty drop zone does not shrink the column list', async ({ page }) => {
        const { grid } = await mountGrid(page, {
            enterprise: true,
            height: 500,
            options: () => ({
                columnDefs: [
                    {
                        headerName: 'Group',
                        children: Array.from({ length: 6 }, (_, i) => ({ field: `col${i}`, enableRowGroup: true })),
                    },
                ],
                rowData: [],
                sideBar: 'columns',
            }),
        });
        const columnList = grid.locator('.ag-column-select');
        const zone = grid.locator('.ag-column-drop-vertical').first();
        const initialHeight = (await columnList.boundingBox())!.height;
        const handle = grid.locator('.ag-column-select-column-group .ag-drag-handle').first();
        const from = (await handle.boundingBox())!;
        const to = (await zone.boundingBox())!;
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(from.x + 20, from.y + from.height / 2 + 10, { steps: 5 });
        await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });

        await expect(zone.locator('.ag-column-drop-cell-ghost')).toHaveCount(6);
        expect((await columnList.boundingBox())!.height).toBeGreaterThanOrEqual(initialHeight);
        await page.mouse.up();
    });
});
