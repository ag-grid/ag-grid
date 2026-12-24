import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test('whenTruncated measures plain text returned by a cell renderer', async ({ page }) => {
    const { cell, withApi } = await mountGrid(page, {
        width: 600,
        height: 200,
        options: () => ({
            tooltipShowMode: 'whenTruncated',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            columnDefs: [
                { field: 'truncated', width: 60, tooltipField: 'truncated' },
                { field: 'plain', width: 250, tooltipField: 'plain' },
                {
                    field: 'custom',
                    width: 250,
                    tooltipField: 'custom',
                    cellRenderer: (params: { value: string }) => params.value,
                },
            ],
            rowData: [{ truncated: 'a value too long to fit', plain: 'short', custom: 'short value' }],
        }),
    });
    const tooltip = page.locator('.ag-tooltip');
    const nextFrames = () =>
        page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

    await cell(0, 'truncated').hover();
    await expect(tooltip, 'truncated cell').toHaveCount(1);
    await page.mouse.move(0, 0);
    await expect(tooltip).toHaveCount(0);

    await cell(0, 'plain').hover();
    await nextFrames();
    await expect(tooltip, 'plain cell, not truncated').toHaveCount(0);

    await page.mouse.move(0, 0);
    await cell(0, 'custom').hover();
    await nextFrames();
    await expect(tooltip, 'custom renderer cell, not truncated').toHaveCount(0);

    await page.mouse.move(0, 0);
    await withApi((api) => api.setColumnWidths([{ key: 'custom', newWidth: 60 }]));
    await cell(0, 'custom').hover();
    await expect(tooltip).toHaveText('short value');
});
