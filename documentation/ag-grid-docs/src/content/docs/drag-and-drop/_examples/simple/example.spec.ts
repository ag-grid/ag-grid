import {
    clickHeaderToSort,
    ensureGridReady,
    expect,
    test,
    waitForGridContent,
    waitForRowAnimations,
} from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Data renders with the drag source column', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        // Data rows keep their original order; ids run 100..108, colours cycle Red/Green/Blue.
        await expect(agIdFor.cell('0', 'id')).toContainText('100');
        await expect(agIdFor.cell('0', 'color')).toContainText('Red');
        await expect(agIdFor.cell('2', 'color')).toContainText('Blue');
        await expect(agIdFor.cell('8', 'color')).toContainText('Blue');
    });

    test.eachFramework('Sorting by id reorders the rows', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const firstRow = agIdFor.rowNode('0'); // id 100, the minimum
        await expect(firstRow).toHaveAttribute('row-index', '0');

        await clickHeaderToSort(agIdFor.headerCell('id')); // ascending: 100 stays on top
        await waitForRowAnimations(page);
        await expect(firstRow).toHaveAttribute('row-index', '0');

        await clickHeaderToSort(agIdFor.headerCell('id')); // descending: 108 floats up, 100 sinks
        await waitForRowAnimations(page);
        await expect(firstRow).toHaveAttribute('row-index', '8');
    });
});
