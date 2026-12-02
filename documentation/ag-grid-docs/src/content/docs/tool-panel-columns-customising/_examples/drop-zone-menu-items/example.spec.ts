import { expect, test, waitForGridContent } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework(
        'Values pill menu has the default and custom items, other pills keep the defaults',
        async ({ agIdFor, page }) => {
            await waitForGridContent(page);

            const option = (text: string) => page.locator('.ag-menu-option-text', { hasText: text });

            // right-click the Values pill: built-in items are kept and the custom item is appended
            await agIdFor
                .columnDropArea('toolbar', 'Values')
                .locator('.ag-column-drop-cell', { hasText: 'Gold' })
                .click({ button: 'right' });
            await expect(option('Value Aggregation')).toBeVisible();
            await expect(option('Show details')).toBeVisible();

            // the custom item runs its action
            await expect(page.locator('#status')).not.toContainText('Details for');
            await option('Show details').click();
            await expect(page.locator('#status')).toHaveText('Details for gold');

            // a Row Groups pill gets the default items only
            await agIdFor
                .columnDropArea('toolbar', 'Row Groups')
                .locator('.ag-column-drop-cell')
                .first()
                .click({ button: 'right' });
            await expect(option('Remove Field')).toBeVisible();
            await expect(option('Value Aggregation')).toHaveCount(0);
            await expect(option('Show details')).toHaveCount(0);
        }
    );
});
