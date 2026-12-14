import { expect, test } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ agIdFor, page }) => {
        const rowGroupsArea = agIdFor.columnDropArea('panel', 'Row Groups');
        const pills = rowGroupsArea.locator('.ag-column-drop-cell');

        // Both initial row group columns show as pills.
        await expect(pills).toHaveCount(2);
        await expect(rowGroupsArea.getByText('Country', { exact: true })).toBeVisible();
        await expect(rowGroupsArea.getByText('Year', { exact: true })).toBeVisible();

        // `groupLockGroupColumns: -1` locks every pill.
        await expect(pills.locator('.ag-column-drop-cell-button')).toHaveCount(0);
        const menuButtons = pills.locator('.ag-column-drop-cell-menu-button');
        await expect(menuButtons).toHaveCount(2);
        await expect(menuButtons.nth(0)).toBeVisible();
        await expect(menuButtons.nth(1)).toBeVisible();

        await menuButtons.first().click();
        const removeField = agIdFor.menuOption('Remove Field');
        await expect(removeField).toBeVisible();
        await expect(removeField).toHaveClass(/ag-menu-option-disabled/);
        await expect(removeField).toHaveAttribute('aria-disabled', 'true');
        await page.keyboard.press('Escape');
        await expect(agIdFor.menu()).toHaveCount(0);

        await pills.first().press('Delete');
        await expect(pills).toHaveCount(2);

        // The drag handles carry the readonly class so the pills cannot be dragged out of the
        // panel, and are dimmed to show as disabled even though no tool panel is loaded.
        const dragHandles = pills.locator('.ag-column-drop-cell-drag-handle');
        await expect(dragHandles).toHaveCount(2);
        for (let i = 0; i < 2; i++) {
            const handle = dragHandles.nth(i);
            await expect(handle).toHaveClass(/ag-column-select-column-readonly/);
            await expect(handle).toHaveCSS('opacity', '0.5');
            await expect(handle.locator('.ag-icon')).toHaveCSS('opacity', '0.35');
        }
    });
});
