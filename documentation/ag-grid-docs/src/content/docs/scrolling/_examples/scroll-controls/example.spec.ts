import type { Page } from '@playwright/test';
import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

const TOLERANCE = 2;

type Box = { x: number; y: number; width: number; height: number };

/** The area of the scrolling viewport in which rows and columns are visible: excludes the sticky header and scrollbars. */
async function getVisibleArea(page: Page): Promise<Box> {
    return page.evaluate(() => {
        const viewport = document.querySelector('.ag-grid-viewport')!;
        const headerHeight = document.querySelector('.ag-header')!.getBoundingClientRect().height;
        const { x, y } = viewport.getBoundingClientRect();
        return {
            x,
            y: y + headerHeight,
            width: viewport.clientWidth,
            height: viewport.clientHeight - headerHeight,
        };
    });
}

async function getBox(page: Page, selector: string): Promise<Box> {
    const locator = page.locator(selector).first();
    if ((await locator.count()) === 0) {
        throw new Error(`Not found: ${selector}`);
    }
    return (await locator.boundingBox())!;
}

// Distance in px between where the row or column should be for a position, and where it is
const rowOffset = {
    top: (row: Box, area: Box) => row.y - area.y,
    middle: (row: Box, area: Box) => row.y + row.height / 2 - (area.y + area.height / 2),
    bottom: (row: Box, area: Box) => row.y + row.height - (area.y + area.height),
};

const columnOffset = {
    start: (column: Box, area: Box) => column.x - area.x,
    middle: (column: Box, area: Box) => column.x + column.width / 2 - (area.x + area.width / 2),
    end: (column: Box, area: Box) => column.x + column.width - (area.x + area.width),
};

test.agExample(import.meta, () => {
    test.eachFramework('scrolls to a row with ensureIndexVisible', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        await expect(agIdFor.cell('150', 'c0')).toHaveCount(0);
        await page.getByRole('button', { name: 'Scroll to row' }).click();
        await expect(agIdFor.cell('150', 'c0')).toBeVisible();
        await expect(agIdFor.cell('0', 'c0')).toHaveCount(0);
    });

    // `auto` scrolls the minimum distance, so from the top the row ends up at the bottom edge
    for (const position of ['top', 'middle', 'bottom', 'auto'] as const) {
        test.eachFramework(`scrolls to the row index with row position ${position}`, async ({ page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);

            await page.locator('#rowIndex').fill('100');
            await page.locator('#rowPosition').selectOption(position);
            await page.getByRole('button', { name: 'Scroll to row' }).click();

            const offset = rowOffset[position === 'auto' ? 'bottom' : position];
            await expect(async () => {
                const row = await getBox(page, '.ag-row[row-index="100"]');
                expect(Math.abs(offset(row, await getVisibleArea(page)))).toBeLessThanOrEqual(TOLERANCE);
            }).toPass();
        });
    }

    test.eachFramework('scrolls to a column with ensureColumnVisible', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        await expect(agIdFor.cell('0', 'c14')).toHaveCount(0);
        await page.getByRole('button', { name: 'Scroll to column' }).click();
        await expect(agIdFor.cell('0', 'c14')).toBeVisible();
        await expect(agIdFor.cell('0', 'c0')).toHaveCount(0);
    });

    // `auto` scrolls the minimum distance, so from the left the column ends up at the end edge
    for (const position of ['start', 'middle', 'end', 'auto'] as const) {
        test.eachFramework(`scrolls to the column number with column position ${position}`, async ({ page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);

            await page.locator('#columnNumber').fill('10');
            await page.locator('#columnPosition').selectOption(position);
            await page.getByRole('button', { name: 'Scroll to column' }).click();

            const offset = columnOffset[position === 'auto' ? 'end' : position];
            await expect(async () => {
                const column = await getBox(page, '.ag-header-cell[col-id="c9"]');
                expect(Math.abs(offset(column, await getVisibleArea(page)))).toBeLessThanOrEqual(TOLERANCE);
            }).toPass();
        });
    }
});
