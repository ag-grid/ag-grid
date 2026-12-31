import { demoContent, demoNames } from '@components/demos/demoContent';
import { expect, test } from '@playwright/test';
import { blockConsentAndAnalytics, setupConsoleExpectations, waitForGridContent } from '@utils/grid/test-utils';

// These could be extended to actually interact with the examples more
// but for now just a basic load test to ensure no errors / warnings in console
// and the grid loads without issues

// The demo pages' title, meta description and H1 come from the frontmatter contract in
// content/demos/demos.json (SE-125). Asserting them here guards the copy against a page that
// stops reading the contract — the failure that left every demo on a "Demo - {name}" title.
test.describe('Demo page SEO copy', () => {
    for (const demo of demoNames) {
        test(`${demo} serves its title, meta description and H1`, async ({ page }) => {
            const content = demoContent(demo);
            // The default `load` waits for every subresource of the heaviest demo, exceeding the
            // test timeout; nothing asserted below needs them.
            await page.goto(content.href.replace(/^\//, ''), { waitUntil: 'domcontentloaded' });

            await expect(page).toHaveTitle(content.seoTitle);
            await expect(page.locator('head meta[name="description"]')).toHaveAttribute(
                'content',
                content.seoDescription
            );
            await expect(page.locator('head meta[property="og:title"]')).toHaveAttribute('content', content.seoTitle);
            await expect(page.getByRole('heading', { level: 1 })).toHaveText(content.seoH1);
            // The intro paragraph also closes with the demo's use-case links (DemosPageHeader). Those come
            // from the solutions collection rather than the demo contract, so only the intro copy and
            // its framework links are asserted here, and they must come first.
            const intro = page.locator('[class*="topHeader"] p');
            await expect(intro).toContainText(content.intro);

            const renderedLinks = await intro
                .getByRole('link')
                .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
            const introLinks = content.introSegments.filter(({ href }) => href).map(({ href }) => href);
            expect(renderedLinks.slice(0, introLinks.length)).toEqual(introLinks);
        });
    }
});

// The copy column reserves a measured height (pages-styles/example.module.scss) so that a longer
// intro on one demo cannot shift the links or the page; copy that outgrows the reserve would
// regress that silently.
//
// Two things legitimately differ per demo and per engine, so neither is compared here:
//   - the H1's own height, because the longest demo heading wraps to a second line inside the
//     fixed copy column while the others do not;
//   - the whole header's height, because the demo tab strip beside the copy measures differently
//     across rendering engines.
// Everything below the heading is therefore measured relative to the heading's bottom edge, and
// against the copy column rather than the header. That leaves exactly what the reserve owns.
test.describe('Demo page header layout', () => {
    const viewports = [
        { width: 1920, height: 1080 },
        { width: 1280, height: 900 },
        { width: 430, height: 900 },
    ];

    for (const viewport of viewports) {
        test(`every demo places its header copy the same way at ${viewport.width}x${viewport.height}`, async ({
            page,
        }) => {
            const layouts: Record<string, unknown> = {};

            for (const demo of demoNames) {
                await page.setViewportSize(viewport);
                await page.goto(demoContent(demo).href.replace(/^\//, ''), { waitUntil: 'domcontentloaded' });
                // Text metrics, so the fonts must have settled before the boxes are read. The
                // promise is resolved to `undefined` rather than returned as-is: `document.fonts`
                // is a `FontFaceSet`, which cannot cross the evaluate boundary.
                await page.evaluate(() => document.fonts.ready.then(() => undefined));

                const copy = page.locator('[class*="headerCopy"]');
                const heading = copy.getByRole('heading', { level: 1 });
                await expect(heading).toBeVisible();

                // One synchronous read: a scrollbar appearing shifts the centred header sideways between round trips.
                layouts[demo] = await copy.evaluate((copyEl) => {
                    const copyBox = copyEl.getBoundingClientRect();
                    const headingBox = copyEl.querySelector('h1')!.getBoundingClientRect();
                    const links = Array.from(copyEl.querySelectorAll('a'));
                    const linksBox = links
                        .find((link) => link.textContent?.includes('See On GitHub'))!
                        .getBoundingClientRect();

                    const headingBottom = headingBox.y + headingBox.height;
                    return {
                        // The height the reserve owns: the links and intro, without the heading's own height.
                        copyHeightBelowHeading: Math.round(copyBox.y + copyBox.height - headingBottom),
                        linksX: Math.round(linksBox.x - copyBox.x),
                        linksYBelowHeading: Math.round(linksBox.y - headingBottom),
                    };
                });
            }

            const distinctLayouts = new Set(Object.values(layouts).map((layout) => JSON.stringify(layout)));
            expect(distinctLayouts.size, `demo header layouts: ${JSON.stringify(layouts, null, 2)}`).toBe(1);
        });
    }
});

test.describe(`Demo Examples`, async () => {
    let errors: string[];

    test.beforeEach(async ({ page }) => {
        await blockConsentAndAnalytics(page);
        errors = setupConsoleExpectations(page);
    });

    test.afterEach(async () => {
        expect(errors, 'Example Errors').toEqual([]);
    });

    test('example', async ({ page }) => {
        await page.goto('example');
        await page.waitForSelector('.ag-root-wrapper', { state: 'visible' });
        await waitForGridContent(page);

        await page.locator('button').filter({ hasText: 'Rows, 22 Cols' }).click();
        await page.getByRole('option', { name: '1,000 Rows, 22 Cols' }).click();
        await page.locator('button').filter({ hasText: 'Quartz' }).click();
        await page.getByText('Opal').click();
        await page.getByRole('textbox', { name: 'Filter', exact: true }).click();
        await page.getByRole('textbox', { name: 'Filter', exact: true }).fill('');
        await page.getByText('Drag here to set row groups').first().click();
        await page.getByRole('grid').getByText('Country').click();
        await page.locator('.ag-cell-label-container.ag-header-cell-sorted-asc > .ag-header-icon > .ag-icon').click();
        await page.getByText('Group by Country').click();
        await page.getByRole('tab', { name: 'Columns' }).click();
    });

    test('example-finance', async ({ page }) => {
        await page.goto('example-finance');
        await page.waitForSelector('.ag-root-wrapper', { state: 'visible' });
        await waitForGridContent(page);

        await page
            .locator(
                '.ag-header-cell.ag-header-parent-hidden.ag-header-cell-sortable.ag-right-aligned-header > .ag-header-cell-comp-wrapper > .ag-cell-label-container > .ag-header-icon.ag-header-cell-menu-button > .ag-icon'
            )
            .first()
            .click();
        await page.getByText('Group by Instrument').click();
        await page.locator('.ag-header-cell .ag-icon.ag-icon-menu-alt').first().click();
        await page.getByText('Collapse All Row Groups').click();
    });

    test('example-hr', async ({ page }) => {
        await page.goto('example-hr');
        await page.waitForSelector('.ag-root-wrapper', { state: 'visible' });
        await waitForGridContent(page);
        await page
            .locator(
                '.ag-cell-wrapper.ag-cell-expandable.ag-row-group.ag-row-group-indent-1 > .ag-group-expanded > .ag-icon'
            )
            .first()
            .click();
        await page.getByRole('columnheader', { name: 'Department' }).locator('div').nth(3).click();
        await page.getByRole('columnheader', { name: 'Department' }).locator('div').nth(3).click();
    });

    test('example-inventory', async ({ page }) => {
        await page.goto('example-inventory');
        await page.waitForSelector('.ag-root-wrapper', { state: 'visible' });
        await waitForGridContent(page);

        // Hold Selling triggers an in-cell row update; afterEach guards that it completes without console errors.
        const firstRow = page.getByRole('row').filter({ hasText: 'Dreams of You' });
        await firstRow.getByRole('button', { name: 'Hold Selling' }).click();
        await expect(firstRow.getByText('On Hold')).toBeVisible();

        await page.getByRole('textbox', { name: 'Search product...' }).fill('Lon');
        await page.getByRole('button', { name: 'Active' }).click();
        await page.getByRole('button', { name: 'On Hold' }).click();
        await page.getByRole('button', { name: 'Out of Stock' }).click();
        // `exact` so the page's own "All" tab cannot be confused with any other button whose name
        // merely contains it (e.g. a consent banner's "Allow All").
        await page.getByRole('button', { name: 'All', exact: true }).click();
    });
});
