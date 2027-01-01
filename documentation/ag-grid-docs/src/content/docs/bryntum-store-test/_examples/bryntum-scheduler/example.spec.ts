import { ensureGridReady, expect, test } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ page, agIdFor }) => {
        await ensureGridReady(page);

        const grid = agIdFor.grid('Example');
        await expect(grid.getByRole('row', { name: /Alex Morgan/ })).toBeVisible();
        await expect(grid.getByRole('gridcell', { name: 'Boiler service' })).toBeVisible();
    });
});
