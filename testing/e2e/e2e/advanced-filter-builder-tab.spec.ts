import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

for (const scenario of [
    { column: 'Age', keys: [], label: '=', type: 'equals', kind: 'number' },
    { column: 'Date', keys: ['ArrowDown', 'ArrowDown'], label: 'is in last 7 days', type: 'last7Days', kind: 'date' },
    { column: 'Country', keys: ['End', 'ArrowUp'], label: 'is any of', type: 'isAnyOf', kind: 'set' },
    { column: 'Country', keys: ['End'], label: 'is none of', type: 'isNoneOf', kind: 'set' },
    { column: 'Age', keys: [], label: '=', type: 'equals', kind: 'number', backwards: true },
]) {
    const tabKey = 'backwards' in scenario ? 'Shift+Tab' : 'Tab';
    test(`${tabKey} commits ${scenario.column} ${scenario.label} and moves focus`, async ({ page }) => {
        const { withApi } = await mountGrid(page, {
            enterprise: true,
            options: () => ({
                enableAdvancedFilter: true,
                columnDefs: [
                    { field: 'age', filter: 'agNumberColumnFilter' },
                    {
                        field: 'date',
                        cellDataType: 'date',
                        filter: 'agDateColumnFilter',
                        filterParams: { filterOptions: ['equals', 'inRange', 'last7Days'] },
                    },
                    { field: 'country', filter: 'agSetColumnFilter' },
                ],
                rowData: [{ age: 25, date: new Date(), country: 'Jamaica' }],
            }),
        });
        await withApi((api) => api.showAdvancedFilterBuilder());
        const builder = page.locator('.ag-advanced-filter-builder');
        await builder.getByRole('combobox', { name: 'Add Filter or Group', exact: true }).click();
        await page.getByRole('option', { name: 'Add Filter', exact: true }).click();
        const column = builder.getByRole('combobox', { name: 'Column', exact: true });
        await column.click();
        await page.getByRole('option', { name: scenario.column, exact: true }).click();
        await expect(column).toHaveText(scenario.column);
        await expect(column).toHaveAttribute('aria-expanded', 'false');
        await column.press('Tab');
        const operator = builder.getByRole('combobox', { name: 'Option', exact: true });
        await expect(operator).toBeFocused();
        await operator.press('Enter');
        await expect(operator).toHaveAttribute('aria-expanded', 'true');
        for (const key of scenario.keys) {
            await operator.press(key);
        }
        await expect(page.locator('.ag-rich-select-row-highlighted')).toHaveText(scenario.label);
        await operator.press(tabKey);
        await expect(operator).toHaveText(scenario.label);
        await expect(operator).toHaveAttribute('aria-expanded', 'false');
        if ('backwards' in scenario) {
            await expect(column).toBeFocused();
            await column.press('Tab');
            await expect(operator).toBeFocused();
            await operator.press('Tab');
        }

        const valuePill = builder.locator('.ag-advanced-filter-builder-value-pill');
        const apply = builder.getByRole('button', { name: 'Apply', exact: true });
        if (scenario.kind === 'date') {
            await expect(valuePill).toHaveCount(0);
            const row = builder
                .locator('.ag-advanced-filter-builder-item-wrapper')
                .filter({ has: page.getByRole('combobox', { name: 'Option', exact: true }) });
            await expect(row.getByRole('combobox', { name: 'Add Filter or Group', exact: true })).toBeFocused();
        } else {
            await expect(valuePill).toBeFocused();
            await expect(apply).toBeDisabled();
            await valuePill.press('Shift+Tab');
            await expect(operator).toBeFocused();
            await operator.press('Tab');
            await expect(valuePill).toBeFocused();
            await valuePill.press('Enter');
            if (scenario.kind === 'number') {
                const input = builder.getByRole('spinbutton', { name: 'Value', exact: true });
                await input.fill('25');
                await input.press('Enter');
            } else {
                const picker = page.locator('.ag-advanced-filter-builder-set-picker');
                await picker.getByText('Jamaica', { exact: true }).click();
                await page.keyboard.press('Escape');
            }
        }
        await expect(apply).toBeEnabled();
        await apply.click();
        const condition = {
            colId: scenario.column.toLowerCase(),
            filterType: scenario.kind,
            type: scenario.type,
            ...(scenario.kind === 'number' ? { filter: 25 } : {}),
            ...(scenario.kind === 'set' ? { values: ['Jamaica'] } : {}),
        };
        expect(await withApi((api) => api.getAdvancedFilterModel())).toEqual(condition);
    });
}
