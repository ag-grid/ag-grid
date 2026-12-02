import { ensureGridReady, expect, gridApiHandle, test, waitForGridContent } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    // The chart is created on first data rendered and the Chart Tool Panels are shown by default,
    // with the Chart (settings) panel active via `defaultToolPanel: 'settings'`.
    test.eachFramework('Chart tool panels open with all three tabs', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const tabbedMenu = page.locator('.ag-chart-tabbed-menu');
        await expect(tabbedMenu).toBeVisible();

        // The three tool panel tabs are present.
        await expect(page.locator('.ag-chart-tabbed-menu-header .ag-tab', { hasText: 'Chart' })).toBeVisible();
        await expect(page.locator('.ag-chart-tabbed-menu-header .ag-tab', { hasText: 'Set Up' })).toBeVisible();
        await expect(page.locator('.ag-chart-tabbed-menu-header .ag-tab', { hasText: 'Customize' })).toBeVisible();

        // The Chart (settings) panel is active by default.
        await expect(page.locator('.ag-tab.ag-tab-selected')).toContainText('Chart');
        await expect(page.locator('.ag-chart-settings-wrapper')).toBeVisible();

        // Switching to the Set Up tab shows the data panel.
        await page.locator('.ag-tab', { hasText: 'Set Up' }).click();
        await expect(page.locator('.ag-chart-data-wrapper')).toBeVisible();

        // Switching to the Customize tab shows the format panel.
        await page.locator('.ag-tab', { hasText: 'Customize' }).click();
        await expect(page.locator('.ag-chart-format-wrapper')).toBeVisible();

        // Switching back to the Chart tab shows the mini chart selector again.
        await page.locator('.ag-tab', { hasText: 'Chart' }).click();
        await expect(page.locator('.ag-chart-settings-mini-charts-container')).toBeVisible();
    });

    test.describe('the chart theme follows the colour scheme the example was loaded with', () => {
        test.describe('dark', () => {
            test.use({ loadPageOptions: { agThemeMode: 'dark-blue' } });

            test.eachFramework('chart theme is dark, matching the grid', async ({ page }) => {
                await ensureGridReady(page);
                await waitForGridContent(page);
                await expect(page.locator('.ag-chart-tabbed-menu')).toBeVisible();

                expect(await page.evaluate(() => document.documentElement.dataset.agThemeMode)).toBe('dark-blue');
                expect(await page.evaluate(() => document.documentElement.dataset.colorScheme)).toBe('dark');

                const api = await gridApiHandle(page);
                const models = await api.evaluate((api) => api.getChartModels());

                expect(models?.[0].chartThemeName).toBe('ag-default-dark');
            });
        });

        test.describe('light', () => {
            test.use({ loadPageOptions: { agThemeMode: 'light' } });

            test.eachFramework('chart theme stays light', async ({ page }) => {
                await ensureGridReady(page);
                await waitForGridContent(page);
                await expect(page.locator('.ag-chart-tabbed-menu')).toBeVisible();

                expect(await page.evaluate(() => document.documentElement.dataset.agThemeMode)).toBe('light');

                const api = await gridApiHandle(page);
                const models = await api.evaluate((api) => api.getChartModels());

                expect(models?.[0].chartThemeName).toBe('ag-default');
            });
        });
    });
});
