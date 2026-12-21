import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { source } from 'axe-core';

import type { GridApi } from 'ag-grid-community';

import { mountGrid } from '../src/mountGrid';

/** Read the roles and names exposed by Chrome itself, including any extra option around a checkbox. */
async function getAccessibleFilterItems(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    await cdp.detach();
    return nodes
        .filter((node) => !node.ignored && ['option', 'checkbox'].includes(node.role?.value))
        .map((node) => ({
            role: node.role?.value,
            name: node.name?.value,
            checked: node.properties?.find((property) => property.name === 'checked')?.value.value,
        }));
}

test.describe('Set Filter item accessible name', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'reads the Chrome accessibility tree over CDP');

    for (const { name, open, rendered, names } of [
        {
            name: 'plain',
            open: (api: GridApi) => api.showColumnFilter('athlete'),
            rendered: 'Aleksey Nemov',
            names: ['(Select All)', 'Aleksey Nemov', 'Ian Thorpe'],
        },
        {
            name: 'cell renderer',
            open: (api: GridApi) => api.showColumnFilter('country'),
            rendered: 'Russia',
            names: ['(Select All)', 'Australia', 'Russia'],
        },
    ]) {
        test(`${name} items are each named by their text once`, async ({ page }) => {
            const { withApi } = await mountGrid(page, {
                enterprise: true,
                options: () => ({
                    columnDefs: [
                        { field: 'athlete', filter: 'agSetColumnFilter' },
                        {
                            field: 'country',
                            filter: 'agSetColumnFilter',
                            filterParams: { cellRenderer: (params: { value: string }) => `<b>${params.value}</b>` },
                        },
                    ],
                    rowData: [
                        { athlete: 'Aleksey Nemov', country: 'Russia' },
                        { athlete: 'Ian Thorpe', country: 'Australia' },
                    ],
                }),
            });

            await withApi(open);
            await expect(page.locator('.ag-set-filter-item', { hasText: rendered })).toBeVisible();
            expect(await getAccessibleFilterItems(page)).toEqual(
                names.map((name) => ({ role: 'checkbox', name, checked: 'true' }))
            );
        });
    }
});

test('flat Set Filter values have no nested interactive controls', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Afghanistan' }, { country: 'Algeria' }],
        }),
    });
    await withApi((api) => api.showColumnFilter('country'));
    const list = page.locator('.ag-set-filter-list');
    await expect(list.getByRole('checkbox')).toHaveCount(3);
    await page.addScriptTag({ content: source });
    const violations = await list.evaluate(async (element) => {
        const result = await window.axe.run(element, {
            runOnly: [
                'nested-interactive',
                'aria-allowed-attr',
                'aria-required-children',
                'aria-required-parent',
                'label',
            ],
        });
        return result.violations;
    });
    expect(violations).toEqual([]);
});

test('focus follows the native checkbox through label clicks and virtual scrolling', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: ['Afghanistan', 'Algeria', ...Array.from({ length: 107 }, (_, i) => 'C' + i), 'Zimbabwe'].map(
                (country) => ({ country })
            ),
        }),
    });
    await withApi((api) => api.showColumnFilter('country'));
    const list = page.locator('.ag-set-filter-list');
    const selectAll = list.getByRole('checkbox', { name: '(Select All)' });
    const item = list.getByRole('listitem').filter({ hasText: 'Algeria' });
    await expect(item).toHaveAttribute('aria-posinset', '3');
    await expect(item).toHaveAttribute('aria-setsize', '111');
    const algeria = item.getByRole('checkbox', { name: 'Algeria', exact: true });
    await item.getByText('Algeria', { exact: true }).click();
    await expect(algeria).toBeFocused();
    await expect(algeria).not.toBeChecked();

    await page.keyboard.press('End');
    await expect(list.getByRole('checkbox', { name: 'Zimbabwe' })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(selectAll).toBeFocused();
    await expect(selectAll).toBeChecked({ indeterminate: true });
});

test('read-only Set Filter rows remain navigable with disabled checkboxes', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { readOnly: true } }],
            rowData: [{ country: 'Algeria' }],
        }),
    });
    await withApi((api) => api.showColumnFilter('country'));
    const filter = page.locator('.ag-set-filter-body-wrapper');
    await filter.locator('.ag-mini-filter input').focus();
    await page.keyboard.press('Tab');
    const items = filter.getByRole('listitem');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.last()).toBeFocused();
    const checkbox = items.last().getByRole('checkbox', { name: 'Algeria' });
    await expect(checkbox).toBeDisabled();
    await page.keyboard.press('Space');
    await expect(checkbox).toBeChecked();
});
