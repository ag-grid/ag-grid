import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

const INSENSITIVE = 'Case-Insensitive (default)';
const SENSITIVE = 'Case-Sensitive Values';
const SENSITIVE_SEARCH = 'Case-Sensitive Values + Search';

async function waitForFilterItems(page: any, colLabel: string) {
    await page
        .locator(`[data-testid^="ag-filter-toolpanel-set-filter-item:colLabel=${colLabel};itemLabel="]`)
        .first()
        .waitFor();
}

test.agExample(import.meta, () => {
    test.eachFramework('Case-insensitive collapses casings to a single value', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);
        await waitForFilterItems(page, INSENSITIVE);

        const spec = { source: 'filter-toolpanel' as const, colLabel: INSENSITIVE };
        // Data has Black, BLACK and black; case-insensitive keeps only the first-seen 'Black'.
        await agIdFor.setFilterInstanceMiniFilterInput(spec).fill('black');

        // The filter list repopulates asynchronously after typing, so retry until it settles.
        await expect(async () => {
            const values = await agIdFor
                .filterToolPanelGroup(INSENSITIVE)
                .locator('.ag-set-filter-item')
                .allInnerTexts();
            const trimmed = values.map((v) => v.trim());
            expect(trimmed).toContain('Black');
            expect(trimmed).not.toContain('BLACK');
            expect(trimmed).not.toContain('black');
        }).toPass();
    });

    test.eachFramework(
        'Case-sensitive keeps each casing as a distinct value and the Mini Filter ignores case',
        async ({ agIdFor, page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);
            await waitForFilterItems(page, SENSITIVE);

            const spec = { source: 'filter-toolpanel' as const, colLabel: SENSITIVE };
            const items = () => agIdFor.filterToolPanelGroup(SENSITIVE).locator('.ag-set-filter-item');

            await agIdFor.setFilterInstanceMiniFilterInput(spec).fill('black');
            await expect(async () => {
                const trimmed = (await items().allInnerTexts()).map((v) => v.trim());
                expect(trimmed).toContain('Black');
                expect(trimmed).toContain('black');
                expect(trimmed).toContain('BLACK');
                expect(trimmed).not.toContain('Red');
            }).toPass();
        }
    );

    test.eachFramework(
        'miniFilterCaseSensitive restricts the Mini Filter to the typed casing',
        async ({ agIdFor, page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);
            await waitForFilterItems(page, SENSITIVE_SEARCH);

            const spec = { source: 'filter-toolpanel' as const, colLabel: SENSITIVE_SEARCH };
            const items = () => agIdFor.filterToolPanelGroup(SENSITIVE_SEARCH).locator('.ag-set-filter-item');

            await agIdFor.setFilterInstanceMiniFilterInput(spec).fill('black');
            await expect(async () => {
                const trimmed = (await items().allInnerTexts()).map((v) => v.trim());
                expect(trimmed).toContain('black');
                expect(trimmed).not.toContain('Black');
                expect(trimmed).not.toContain('BLACK');
            }).toPass();

            await agIdFor.setFilterInstanceMiniFilterInput(spec).fill('BLACK');
            await expect(async () => {
                const trimmed = (await items().allInnerTexts()).map((v) => v.trim());
                expect(trimmed).toContain('BLACK');
                expect(trimmed).not.toContain('black');
            }).toPass();
        }
    );

    test.eachFramework('The buttons type into every Mini Filter and clear it', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);
        await waitForFilterItems(page, SENSITIVE_SEARCH);

        await page.getByRole('button', { name: 'Search for "black"' }).click();

        const listed = async (colLabel: string) =>
            (await agIdFor.filterToolPanelGroup(colLabel).locator('.ag-set-filter-item').allInnerTexts())
                .map((v) => v.trim())
                .filter((v) => v !== '(Select All)');

        await expect(async () => {
            expect(await listed(INSENSITIVE)).toEqual(['Black']);
            expect((await listed(SENSITIVE)).sort()).toEqual(['BLACK', 'Black', 'black']);
            expect(await listed(SENSITIVE_SEARCH)).toEqual(['black']);
        }).toPass();

        for (const colLabel of [INSENSITIVE, SENSITIVE, SENSITIVE_SEARCH]) {
            await expect(
                agIdFor.setFilterInstanceMiniFilterInput({ source: 'filter-toolpanel', colLabel })
            ).toHaveValue('black');
        }

        // Only the last column matches the typed casing, and 'reen' is in both Green and green.
        await page.getByRole('button', { name: 'Search for "reen"' }).click();
        await expect(async () => {
            expect(await listed(INSENSITIVE)).toEqual(['Green']);
            expect((await listed(SENSITIVE)).sort()).toEqual(['GREEN', 'Green', 'green']);
            expect((await listed(SENSITIVE_SEARCH)).sort()).toEqual(['Green', 'green']);
        }).toPass();

        await page.getByRole('button', { name: 'Clear Searches' }).click();

        for (const colLabel of [INSENSITIVE, SENSITIVE, SENSITIVE_SEARCH]) {
            await expect(
                agIdFor.setFilterInstanceMiniFilterInput({ source: 'filter-toolpanel', colLabel })
            ).toHaveValue('');
        }
        // The lists are virtualised, so check entries near the top that the search hid.
        await expect(async () => {
            expect(await listed(INSENSITIVE)).toContain('Black');
            expect(await listed(SENSITIVE)).toContain('BLACK');
            expect(await listed(SENSITIVE_SEARCH)).toContain('BLACK');
        }).toPass();
    });
});
