import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test.beforeEach(async ({ page }) => {
    await mountGrid(page, {
        width: 600,
        height: 400,
        options: () => ({
            defaultColDef: { width: 200 },
            columnDefs: [
                { field: 'make' },
                {
                    headerName: 'GrpMedals',
                    children: [{ field: 'gold' }, { field: 'silver' }, { field: 'bronze' }],
                },
                { headerName: 'GrpMiddle', children: [{ field: 'a' }, { field: 'b' }, { field: 'c' }] },
                { field: 'd' },
                { headerName: 'GrpTail', children: [{ field: 'e' }, { field: 'f' }, { field: 'g' }] },
                { headerName: 'GrpEnd', children: [{ field: 'h' }, { field: 'i' }, { field: 'j' }] },
            ],
            rowData: [
                { make: 'Ford', gold: 1 },
                { make: 'Fiat', gold: 2 },
                { make: 'Audi', gold: 3 },
            ],
        }),
    });
});

const measureAlignment = (page: Page) =>
    page.evaluate(() => {
        const viewport = document.querySelector('.ag-grid-viewport')!;
        const offsets = Array.from(document.querySelectorAll('.ag-header-row-column .ag-header-cell[col-id]'))
            .map((header) => {
                const colId = header.getAttribute('col-id');
                const cell = document.querySelector(`.ag-row .ag-cell[col-id="${colId}"]`)!;
                return { colId, offset: header.getBoundingClientRect().left - cell.getBoundingClientRect().left };
            })
            .filter(({ offset }) => offset !== 0);
        return { scrollLeft: viewport.scrollLeft, misaligned: offsets };
    });

test('every drawn column of a group has a columnheader, and the repeats are not rendered', async ({ page }) => {
    const grid = page.locator('#myGrid');
    const headers = grid.getByRole('columnheader', { name: 'GrpMedals', exact: true });
    await expect(headers).toHaveCount(3);

    const hidden = grid.locator('.ag-header-aria-cell');
    expect(await hidden.count()).toBeGreaterThan(2);
    for (const box of await hidden.evaluateAll((els) =>
        els.map((el) => {
            const { width, height } = el.getBoundingClientRect();
            return { width, height };
        })
    )) {
        expect(box.width).toBeLessThanOrEqual(1);
        expect(box.height).toBeLessThanOrEqual(1);
    }

    const groupCell = grid.locator('.ag-header-group-cell', { hasText: 'GrpMedals' });
    await expect(groupCell).toBeVisible();
    const box = (await groupCell.boundingBox())!;
    expect(box.width).toBeGreaterThan(100);
    expect(box.height).toBeGreaterThan(20);
});

test('a click on the group header reaches the real group cell, not a hidden cell', async ({ page }) => {
    const grid = page.locator('#myGrid');
    const groupCell = grid.locator('.ag-header-group-cell', { hasText: 'GrpMedals' });
    await grid.getByText('GrpMedals', { exact: true }).first().click();
    await expect(groupCell).toBeFocused();

    const hiddenCellTargets = await grid.locator('.ag-header-aria-cell').evaluateAll((els) =>
        els.map((el) => {
            const { left, top, width, height } = el.getBoundingClientRect();
            const target = document.elementFromPoint(left + width / 2, top + height / 2);
            return target?.closest('.ag-header-aria-cell') != null;
        })
    );
    expect(hiddenCellTargets).not.toContain(true);
});

test('scrolling a hidden cell into view leaves the header aligned with the body', async ({ page }) => {
    await page.evaluate(() => window.gridApi.ensureColumnVisible('j'));
    await expect
        .poll(() => page.evaluate(() => document.querySelector('.ag-grid-viewport')!.scrollLeft))
        .toBeGreaterThan(1000);
    const before = await measureAlignment(page);

    const picked = await page.evaluate(() => {
        const viewportRect = document.querySelector('.ag-grid-viewport')!.getBoundingClientRect();
        for (const aria of document.querySelectorAll(
            '.ag-header-row-group .ag-grid-scrolling-cells .ag-header-aria-cell'
        )) {
            const colIndex = aria.getAttribute('aria-colindex');
            const header = document.querySelector(`.ag-header-row-column .ag-header-cell[aria-colindex="${colIndex}"]`);
            const rect = header?.getBoundingClientRect();
            if (rect && rect.left >= viewportRect.left && rect.right <= viewportRect.right) {
                aria.scrollIntoView();
                return colIndex;
            }
        }
        return null;
    });
    expect(picked).not.toBeNull();

    const after = await measureAlignment(page);
    expect(after.misaligned).toEqual([]);
    expect(after.scrollLeft).toBe(before.scrollLeft);
});

for (const target of ['body', 'header'] as const) {
    test(`leaving an offscreen header for a ${target} cell removes its retained group cell`, async ({ page }) => {
        const retained = page.locator('.ag-header-cell[col-id="gold"]');
        await retained.click();
        await page.evaluate(() => window.gridApi.ensureColumnVisible('j'));
        await expect(retained).toBeFocused();

        const next = page.locator(
            target === 'body' ? '.ag-row[row-index="0"] [col-id="j"]' : '.ag-header-cell[col-id="j"]'
        );
        await next.click();
        await expect(next).toBeFocused();
        await expect(retained).toHaveCount(0);
        await expect
            .poll(() =>
                page.evaluate(() => {
                    const bodyCells = Array.from(document.querySelectorAll('.ag-row[row-index="0"] [role="gridcell"]'));
                    const groupCells = Array.from(
                        document.querySelectorAll('.ag-header-row-group [role="columnheader"]')
                    ).filter((cell) => !cell.closest('[aria-hidden="true"]'));
                    const expectedGroups: Record<string, string> = {
                        make: '',
                        gold: 'GrpMedals',
                        silver: 'GrpMedals',
                        bronze: 'GrpMedals',
                        a: 'GrpMiddle',
                        b: 'GrpMiddle',
                        c: 'GrpMiddle',
                        d: '',
                        e: 'GrpTail',
                        f: 'GrpTail',
                        g: 'GrpTail',
                        h: 'GrpEnd',
                        i: 'GrpEnd',
                        j: 'GrpEnd',
                    };
                    return (
                        groupCells.length === bodyCells.length &&
                        bodyCells.every(
                            (cell, index) =>
                                groupCells[index].textContent!.trim() === expectedGroups[cell.getAttribute('col-id')!]
                        )
                    );
                })
            )
            .toBe(true);
    });
}
