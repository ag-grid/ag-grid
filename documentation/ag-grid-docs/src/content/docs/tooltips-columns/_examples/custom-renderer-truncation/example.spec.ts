import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Only truncated product names show a tooltip', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);
        await page.clock.install();

        const tooltip = page.getByRole('tooltip');
        const lamp = agIdFor.cell('1', 'product');
        await expect(lamp).toContainText('L204');
        await expect(lamp).toContainText('Desk Lamp');
        await lamp.hover();
        await page.clock.runFor(600);
        await expect(tooltip).toHaveCount(0);

        const desk = agIdFor.cell('0', 'product');
        await desk.hover();
        await expect(tooltip).toHaveText('Adjustable Standing Desk with Oak Top');

        const handle = agIdFor.headerCell('product').locator('.ag-header-cell-resize');
        await handle.hover();
        const { x, y, height } = (await handle.boundingBox())!;
        await page.mouse.down();
        await page.mouse.move(x + 220, y + height / 2, { steps: 8 });
        await page.mouse.up();
        await expect(tooltip).toHaveCount(0);

        await desk.hover();
        await page.clock.runFor(600);
        await expect(tooltip).toHaveCount(0);
    });
});
