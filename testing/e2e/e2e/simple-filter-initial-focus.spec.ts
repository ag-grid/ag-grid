import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test.describe('simple filter initial focus', () => {
    for (const field of ['text', 'number', 'date']) {
        test(`${field}: opening a filter focuses the operator before the value input`, async ({ page }) => {
            const { headerCell } = await mountGrid(page, {
                options: () => ({
                    columnDefs: [
                        { field: 'text', filter: 'agTextColumnFilter' },
                        { field: 'number', filter: 'agNumberColumnFilter' },
                        { field: 'date', filter: 'agDateColumnFilter' },
                    ],
                    rowData: [{ text: 'Ireland', number: 1, date: new Date(2026, 0, 1) }],
                }),
            });

            await headerCell(field).locator('.ag-header-cell-filter-button').click();
            const filter = page.locator('.ag-filter-menu');
            await expect(filter.locator('.ag-filter-select [role="combobox"]').first()).toBeFocused();

            await page.keyboard.press('Tab');
            await expect(filter.locator('.ag-filter-body input').first()).toBeFocused();
        });

        test(`${field}: a disabled single-option operator falls back to the value input`, async ({ page }) => {
            const { headerCell } = await mountGrid(page, {
                options: () => ({
                    defaultColDef: { filterParams: { filterOptions: ['equals'] } },
                    columnDefs: [
                        { field: 'text', filter: 'agTextColumnFilter' },
                        { field: 'number', filter: 'agNumberColumnFilter' },
                        { field: 'date', filter: 'agDateColumnFilter' },
                    ],
                    rowData: [{ text: 'Ireland', number: 1, date: new Date(2026, 0, 1) }],
                }),
            });

            await headerCell(field).locator('.ag-header-cell-filter-button').click();
            await expect(page.locator('.ag-filter-menu .ag-filter-body input').first()).toBeFocused();
        });
    }

    test('a read-only filter keeps focus on its body on Tab and Shift+Tab', async ({ page }) => {
        await mountGrid(page, {
            options: () => ({
                columnDefs: [
                    {
                        field: 'athlete',
                        filter: 'agTextColumnFilter',
                        floatingFilter: true,
                        filterParams: { readOnly: true },
                    },
                ],
                rowData: [{ athlete: 'Michael Phelps' }],
            }),
        });

        await page.locator('.ag-floating-filter input').click();
        const body = page.locator('.ag-filter-menu .ag-simple-filter-body-wrapper');
        await expect(body).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(body).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(body).toBeFocused();
    });

    test('expanding a filter in the new filters tool panel focuses its operator', async ({ page }) => {
        await mountGrid(page, {
            enterprise: true,
            options: () => ({
                enableFilterHandlers: true,
                columnDefs: [{ field: 'country', filter: 'agTextColumnFilter' }],
                rowData: [{ country: 'Ireland' }],
                sideBar: 'filters-new',
                initialState: {
                    sideBar: {
                        visible: true,
                        position: 'right',
                        openToolPanel: 'filters-new',
                        toolPanels: { 'filters-new': { filters: [{ colId: 'country', expanded: false }] } },
                    },
                },
            }),
        });

        await page.locator('.ag-filter-card-expand').click();
        const filter = page.locator('.ag-filter-card');
        await expect(filter.locator('.ag-filter-select [role="combobox"]').first()).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(filter.locator('.ag-filter-body input').first()).toBeFocused();
    });
});
