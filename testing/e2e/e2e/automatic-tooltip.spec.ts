import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

for (const native of [false, true]) {
    test(`automatic text tooltips follow real overflow and resizing (native=${native})`, async ({ page }) => {
        const { grid, withApi } = await mountGrid(page, {
            enterprise: true,
            options: native
                ? () => ({
                      tooltipShowMode: 'auto',
                      columnDefs: [{ field: 'value', headerName: 'A very long column header name', width: 140 }],
                      rowData: [{ value: 'A very long displayed cell value that will be truncated' }],
                      enableBrowserTooltips: true,
                  })
                : () => ({
                      tooltipShowMode: 'auto',
                      columnDefs: [{ field: 'value', headerName: 'A very long column header name', width: 140 }],
                      rowData: [{ value: 'A very long displayed cell value that will be truncated' }],
                      tooltipShowDelay: 0,
                      tooltipSwitchShowDelay: 0,
                  }),
        });
        const cell = grid.locator('.ag-cell[col-id="value"]');
        const header = grid.locator('.ag-header-cell[col-id="value"]');
        const tooltip = page.getByRole('tooltip');
        for (const source of [header, cell]) {
            await source.hover();
            const text = await (source === header ? header.locator('.ag-header-cell-text') : cell).textContent();
            if (native) {
                await expect(source).toHaveAttribute('title', text!);
            } else {
                await expect(tooltip).toHaveText(text!);
            }
            await page.mouse.move(0, 0);
            await expect(tooltip).toHaveCount(0);
        }
        await withApi((api) => api.setColumnWidths([{ key: 'value', newWidth: 700 }]));
        await expect.poll(() => cell.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await page.clock.install();
        await cell.hover();
        await page.clock.runFor(1);
        if (native) {
            await expect(cell).toHaveAttribute('title', '');
        }
        await expect(tooltip).toHaveCount(0);
    });
}

test('Set Filter item previews do not expose the enclosing panel label tooltip', async ({ page }) => {
    const { grid } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            tooltipShowMode: 'auto',
            columnDefs: [
                {
                    field: 'value',
                    headerName: 'Different header information',
                    headerTooltip: 'Header information',
                    filter: 'agSetColumnFilter',
                },
            ],
            rowData: [{ value: 'A very long Set Filter option that cannot fit inside the tool panel' }],
            sideBar: { toolPanels: ['filters'], defaultToolPanel: 'filters' },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    await grid.locator('.ag-filter-toolpanel-group-title-bar').click();
    const option = grid.locator('.ag-set-filter-item .ag-label').filter({ hasText: 'A very long' });
    await option.hover();
    await expect(page.getByRole('tooltip')).toHaveText(
        'A very long Set Filter option that cannot fit inside the tool panel'
    );
});

test('automatic previews use the current virtualised row after scrolling', async ({ page }) => {
    const { cell, withApi } = await mountGrid(page, {
        height: 240,
        options: () => ({
            tooltipShowMode: 'auto',
            columnDefs: [{ field: 'value', width: 140 }],
            rowData: Array.from({ length: 200 }, (_, index) => ({ value: `Long displayed value for row ${index}` })),
            rowBuffer: 0,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            context: { scrollEnds: 0 },
            onBodyScrollEnd: ({ context }) => context.scrollEnds++,
        }),
    });
    const first = cell(0, 'value');
    const box = (await first.boundingBox())!;
    const point = { x: box.x + 40, y: box.y + box.height / 2 };
    await page.mouse.move(point.x, point.y);
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toHaveText('Long displayed value for row 0');
    await page.mouse.wheel(0, 1200);
    await expect.poll(() => withApi((api) => api.getGridOption('context').scrollEnds)).toBeGreaterThan(0);
    await expect(first).toHaveCount(0);
    const currentText = await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest('.ag-cell')?.textContent,
        point
    );
    expect(currentText).toMatch(/^Long displayed value for row \d+$/);
    await expect(tooltip).toHaveText(currentText!);
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
});

for (const kind of ['header', 'group header']) {
    test(`moving straight from one truncated ${kind} to the next shows the next one's preview`, async ({ page }) => {
        const mounted = await mountGrid(page, {
            options: () => ({
                tooltipShowMode: 'auto',
                columnDefs: [
                    {
                        headerName: 'First long group name',
                        children: [{ field: 'a', headerName: 'First long header', width: 80 }],
                    },
                    {
                        headerName: 'Second long group name',
                        children: [{ field: 'b', headerName: 'Second long header', width: 80 }],
                    },
                ],
                rowData: [{ a: 1, b: 2 }],
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            }),
        });
        const grid = mounted.grid;
        const tooltip = page.locator('.ag-tooltip:not(.ag-tooltip-hiding)');
        const texts =
            kind === 'header'
                ? grid.locator('.ag-header-cell .ag-header-cell-text')
                : grid.locator('.ag-header-group-cell .ag-header-group-text');
        const first = (await texts.nth(0).boundingBox())!;
        await page.mouse.move(first.x + 5, first.y + first.height / 2);
        await expect(tooltip).toHaveText(kind === 'header' ? 'First long header' : 'First long group name');
        const second = (await texts.nth(1).boundingBox())!;
        await page.mouse.move(second.x + 5, second.y + second.height / 2, { steps: 4 });
        await expect(tooltip).toHaveText(kind === 'header' ? 'Second long header' : 'Second long group name');
    });
}
