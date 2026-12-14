import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import type { GridOptions } from 'ag-grid-community';

import { mountGrid } from '../src/mountGrid';

async function overlaps(a: Locator, b: Locator): Promise<boolean> {
    const boxA = (await a.boundingBox())!;
    const boxB = (await b.boundingBox())!;
    return (
        boxA.x < boxB.x + boxB.width &&
        boxB.x < boxA.x + boxA.width &&
        boxA.y < boxB.y + boxB.height &&
        boxB.y < boxA.y + boxA.height
    );
}

// `options` is serialised into the page, so each filter gets its own literal function rather than a closure.
const FILTERS: [string, () => GridOptions][] = [
    [
        'agNumberColumnFilter',
        () => ({
            columnDefs: [
                { field: 'value', filter: 'agNumberColumnFilter', filterParams: { defaultOption: 'inRange' } },
            ],
            rowData: [{ value: 4 }],
        }),
    ],
    [
        'agBigIntColumnFilter',
        () => ({
            columnDefs: [
                {
                    field: 'value',
                    cellDataType: 'bigint',
                    filter: 'agBigIntColumnFilter',
                    filterParams: { defaultOption: 'inRange' },
                },
            ],
            rowData: [{ value: BigInt(4) }],
        }),
    ],
];

for (const [filter, options] of FILTERS) {
    test(`${filter} range validation tooltip sits beside its input and leaves the other input clickable`, async ({
        page,
    }) => {
        const { withApi } = await mountGrid(page, { options });
        await withApi((api) => api.showColumnFilter('value'));
        const from = page.locator('.ag-filter-from input').first();
        const to = page.locator('.ag-filter-to input').first();
        const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');

        await from.fill('4');
        await to.fill('1');
        await expect(tooltip).toContainText('Must be greater than 4');
        await expect(tooltip).toHaveClass(/ag-tooltip-position-right\b/);
        const toBox = (await to.boundingBox())!;
        expect((await tooltip.boundingBox())!.x).toBeGreaterThanOrEqual(toBox.x + toBox.width);
        expect(await overlaps(tooltip, from), 'validation tooltip should not cover From').toBe(false);

        await from.click();
        await expect(from).toBeFocused();
        await expect(tooltip).toContainText('Must be less than 1');
        expect(await overlaps(tooltip, to), 'validation tooltip should not cover To').toBe(false);
    });
}
