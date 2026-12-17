import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';
import { mountThemedGrid } from '../src/mountThemedGrid';

for (const enableRtl of [false, true]) {
    test(`a narrow Select fits its labels and selection tick (RTL: ${enableRtl})`, async ({ page }) => {
        const { cell, withApi } = await mountGrid(page, {
            options: new Function(`return () => ({
                enableRtl: ${enableRtl},
                columnDefs: [{
                    field: 'size', width: 50, minWidth: 40, editable: true,
                    cellEditor: 'agSelectCellEditor',
                    cellEditorParams: { values: [8, 17, 36, 100], valueListMaxHeight: 70 },
                }],
                rowData: [{ size: 17 }],
            })`)(),
        });
        await cell(0, 'size').dblclick();
        await page.keyboard.press('Enter');
        const list = page.getByRole('listbox');
        await expect(list).toBeVisible();
        await expect
            .poll(() =>
                list
                    .locator('.ag-list-item-text')
                    .evaluateAll((labels) => labels.every((label) => label.scrollWidth <= label.clientWidth))
            )
            .toBe(true);
        await expect(list.locator('.ag-selected-item .ag-list-item-tick')).toBeVisible();
        await list.getByRole('option', { name: '36', exact: true }).click();
        expect(await withApi((api) => api.getDisplayedRowAtIndex(0)!.data.size)).toBe(36);
    });
}

test('short Select options keep the editor width as their minimum', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            columnDefs: [
                {
                    field: 'value',
                    width: 240,
                    editable: true,
                    cellEditor: 'agSelectCellEditor',
                    cellEditorParams: { values: ['A', 'B'] },
                },
            ],
            rowData: [{ value: 'A' }],
        }),
    });
    await cell(0, 'value').dblclick();
    await page.keyboard.press('Enter');
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    const field = page.locator('.ag-cell-inline-editing .ag-picker-field-wrapper');
    expect((await list.boundingBox())!.width).toBeCloseTo((await field.boundingBox())!.width, 0);
});

for (const maxWidth of [120, '120px']) {
    test(`Select respects an explicit maximum narrower than the field (${typeof maxWidth})`, async ({ page }) => {
        const { cell } = await mountGrid(page, {
            options: () => ({
                columnDefs: [{ field: 'value', width: 240, editable: true, cellEditor: 'agSelectCellEditor' }],
                rowData: [{ value: 'Short' }],
            }),
        });
        await page.evaluate(
            (valueListMaxWidth) =>
                window.gridApi.setGridOption('columnDefs', [
                    {
                        field: 'value',
                        width: 240,
                        editable: true,
                        cellEditor: 'agSelectCellEditor',
                        cellEditorParams: {
                            values: ['Short', 'A label much wider than the configured popup maximum'],
                            valueListMaxWidth,
                        },
                    },
                ]),
            maxWidth
        );
        await cell(0, 'value').dblclick();
        await page.keyboard.press('Enter');
        const list = page.getByRole('listbox');
        await expect(list).toBeVisible();
        expect((await list.boundingBox())!.width).toBeLessThanOrEqual(120);
        expect(
            await list
                .locator('.ag-list-item-text')
                .last()
                .evaluate((label) => label.scrollWidth > label.clientWidth)
        ).toBe(true);
    });
}

test('Select caps checkmark-driven growth to its popup parent and recalculates on reopening', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        options: () => {
            const popupParent = document.createElement('div');
            popupParent.id = 'select-popup-parent';
            popupParent.style.cssText = 'position: absolute; left: 20px; top: 200px; width: 50px; height: 300px';
            document.body.appendChild(popupParent);
            return {
                popupParent,
                columnDefs: [
                    {
                        field: 'value',
                        width: 50,
                        minWidth: 40,
                        editable: true,
                        cellEditor: 'agSelectCellEditor',
                        cellEditorParams: { values: ['8', '17', '100'] },
                    },
                ],
                rowData: [{ value: '17' }],
            };
        },
    });
    await cell(0, 'value').dblclick();
    await page.keyboard.press('Enter');
    const parent = page.locator('#select-popup-parent');
    const list = parent.getByRole('listbox');
    await expect(list).toBeVisible();
    expect((await list.boundingBox())!.width).toBeLessThanOrEqual(50);
    await page.keyboard.press('Escape');
    await parent.evaluate((element) => (element.style.width = '80px'));
    await page.keyboard.press('Enter');
    await expect(list).toBeVisible();
    expect((await list.boundingBox())!.width).toBeLessThanOrEqual(80);
    expect(
        await list
            .locator('.ag-list-item-text')
            .evaluateAll((labels) => labels.every((label) => label.scrollWidth <= label.clientWidth))
    ).toBe(true);
    await list.getByRole('option', { name: '17', exact: true }).click();
    await expect(list).toHaveCount(0);
});

test('genuinely long Select options keep the original width and truncation tooltip', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            columnDefs: [
                {
                    field: 'value',
                    width: 180,
                    editable: true,
                    cellEditor: 'agSelectCellEditor',
                    cellEditorParams: { values: ['Short', 'Long option '.repeat(50)] },
                },
            ],
            rowData: [{ value: 'Short' }],
            tooltipShowMode: 'whenTruncated',
            tooltipShowDelay: 0,
        }),
    });
    await cell(0, 'value').dblclick();
    await page.keyboard.press('Enter');
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    const field = page.locator('.ag-cell-inline-editing .ag-picker-field-wrapper');
    expect((await list.boundingBox())!.width).toBeCloseTo((await field.boundingBox())!.width, 0);
    await page.keyboard.press('ArrowDown');
    await list.getByRole('option').last().hover();
    await expect(page.locator('.ag-tooltip:not(.ag-tooltip-hiding)')).toHaveText('Long option '.repeat(50).trim());
});

test('mixed Select options recover short labels without expanding to long labels or resizing during navigation', async ({
    page,
}) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            columnDefs: [
                {
                    field: 'value',
                    width: 50,
                    minWidth: 40,
                    editable: true,
                    cellEditor: 'agSelectCellEditor',
                    cellEditorParams: { values: ['8', '17', '100', 'A genuinely long option that needs a tooltip'] },
                },
            ],
            rowData: [{ value: '17' }],
            tooltipShowMode: 'whenTruncated',
            tooltipShowDelay: 0,
        }),
    });
    await cell(0, 'value').dblclick();
    await page.keyboard.press('Enter');
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    const shortLabel = list.getByRole('option', { name: '100', exact: true }).locator('.ag-list-item-text');
    expect(await shortLabel.evaluate((label) => label.scrollWidth <= label.clientWidth)).toBe(true);
    const longLabel = list
        .getByRole('option', { name: 'A genuinely long option that needs a tooltip', exact: true })
        .locator('.ag-list-item-text');
    expect(await longLabel.evaluate((label) => label.scrollWidth > label.clientWidth)).toBe(true);
    const width = (await list.boundingBox())!.width;
    const fieldWidth = (await page.locator('.ag-cell-inline-editing .ag-picker-field-wrapper').boundingBox())!.width;
    const tickWidth = await list
        .locator('.ag-list-item-tick')
        .first()
        .evaluate((tick) => tick.clientWidth);
    expect(width).toBeGreaterThan(fieldWidth);
    expect(width - fieldWidth).toBeLessThanOrEqual(tickWidth);
    await page.keyboard.press('End');
    await longLabel.hover();
    await expect(page.locator('.ag-tooltip:not(.ag-tooltip-hiding)')).toHaveText(
        'A genuinely long option that needs a tooltip'
    );
    expect((await list.boundingBox())!.width).toBe(width);
    await page.keyboard.press('Home');
    expect((await list.boundingBox())!.width).toBe(width);
    await page.mouse.move(0, 0);
    await expect(page.locator('.ag-tooltip:not(.ag-tooltip-hiding)')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(list).toBeVisible();
    expect((await list.boundingBox())!.width).toBe(width);
});

for (const legacy of [false, true]) {
    test(`only selected Rich Select options reserve checkmark space (legacy: ${legacy})`, async ({ page }) => {
        const { cell } = await mountThemedGrid(page, legacy, {
            enterprise: true,
            options: () => ({
                theme: window.legacyTheme ? 'legacy' : undefined,
                columnDefs: [
                    {
                        field: 'country',
                        width: 140,
                        editable: true,
                        cellEditor: 'agRichSelectCellEditor',
                        cellEditorParams: { values: ['Ireland', 'United Kingdom', 'Saint Vincent and the Grenadines'] },
                    },
                ],
                rowData: [{ country: 'Ireland' }],
            }),
        });
        await cell(0, 'country').dblclick();
        const list = page.locator('.ag-rich-select-list');
        const selected = list.getByRole('option', { selected: true });
        const uk = list.getByRole('option', { name: 'United Kingdom' });
        await expect(selected.locator('.ag-rich-select-row-tick')).toBeVisible();
        const contentWidth = (option: Locator) =>
            option.locator('.ag-rich-select-row-content').evaluate((content) => content.clientWidth);
        expect(await contentWidth(uk)).toBeGreaterThan(await contentWidth(selected));
        const isClipped = (option: Locator) =>
            option
                .locator('.ag-rich-select-row-content > span')
                .evaluate((label) => label.scrollWidth > label.clientWidth);
        expect(await isClipped(uk)).toBe(false);
        expect(await isClipped(list.getByRole('option', { name: 'Saint Vincent and the Grenadines' }))).toBe(true);
    });
}

test('Rich Select retains its field width with a custom renderer and long values', async ({ page }) => {
    const { cell } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            columnDefs: [
                {
                    field: 'value',
                    width: 160,
                    editable: true,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: {
                        values: ['Short', 'United Kingdom', 'Long option '.repeat(50)],
                        cellRenderer: (params: { value: string }) => {
                            const span = document.createElement('span');
                            span.style.paddingInlineStart = '18px';
                            span.textContent = params.value;
                            return span;
                        },
                    },
                },
            ],
            rowData: [{ value: 'Short' }],
        }),
    });
    await cell(0, 'value').dblclick();
    const list = page.locator('.ag-rich-select-list');
    await expect(list).toBeVisible();
    const content = list.getByRole('option', { name: 'United Kingdom' }).locator('.ag-rich-select-row-content');
    expect(await content.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const field = page.locator('.ag-cell-inline-editing .ag-picker-field-wrapper');
    expect((await list.boundingBox())!.width).toBeCloseTo((await field.boundingBox())!.width, 0);
});
