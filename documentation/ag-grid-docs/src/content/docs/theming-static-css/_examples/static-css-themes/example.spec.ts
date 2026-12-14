import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

// Dev validation logs an error when a static CSS file the theme needs is not loaded, and the test fails on any
// console error, so selecting each theme also checks that its CSS files are loaded.
test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const wrapper = page.locator('.ag-styled-root.ag-static-css-theme');
        await expect(wrapper).toHaveClass(/\bag-theme-quartz\b/);
        await expect(page.locator('.ag-column-select')).toBeVisible();

        const themeSelect = page.locator('#theme');
        for (const theme of ['opal', 'material', 'alpine', 'balham']) {
            await themeSelect.selectOption(theme);
            await expect(wrapper).toHaveClass(new RegExp(`\\bag-theme-${theme}\\b`));
            await expect(wrapper).toHaveClass(new RegExp(`\\bag-theme-part-icon-set-${theme}\\b`));
        }

        const iconSetSelect = page.locator('#iconSet');
        for (const [iconSet, cssName] of [
            ['quartzLight', 'quartz-light'],
            ['quartzBold', 'quartz-bold'],
        ]) {
            await iconSetSelect.selectOption(iconSet);
            await expect(wrapper).toHaveClass(/\bag-theme-balham\b/);
            await expect(wrapper).toHaveClass(new RegExp(`\\bag-theme-part-icon-set-${cssName}\\b`));
        }
        await themeSelect.selectOption('alpine');
        await expect(wrapper).toHaveClass(/\bag-theme-part-icon-set-quartz-bold\b/);
        await iconSetSelect.selectOption('');
        await expect(wrapper).toHaveClass(/\bag-theme-part-icon-set-alpine\b/);

        const themeModeSelect = page.locator('#themeMode');
        await themeModeSelect.selectOption('dark-blue');
        await expect(page.locator('html')).toHaveAttribute('data-ag-theme-mode', 'dark-blue');
        await themeModeSelect.selectOption('');
        await expect(page.locator('html')).not.toHaveAttribute('data-ag-theme-mode', 'dark-blue');
    });
});
