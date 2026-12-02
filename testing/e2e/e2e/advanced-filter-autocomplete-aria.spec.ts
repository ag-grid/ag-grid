import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

async function activeOptionText(input: Locator): Promise<string | null> {
    return input.evaluate((element) => {
        const root = element.getRootNode() as Document | ShadowRoot;
        const list = root.getElementById(element.getAttribute('aria-controls') ?? '');
        const option = root.getElementById(element.getAttribute('aria-activedescendant') ?? '');
        return option && list?.contains(option) && option.getAttribute('role') === 'option'
            ? (option.textContent?.trim() ?? null)
            : null;
    });
}

for (const placement of ['header', 'external', 'shadow'] as const) {
    test(`Advanced Filter exposes active suggestions from its focused input (${placement})`, async ({ page }) => {
        const { withApi } = await mountGrid(page, {
            enterprise: true,
            shadowDom: placement === 'shadow',
            options: () => ({
                enableAdvancedFilter: true,
                columnDefs: [
                    { field: 'athlete', filter: 'agTextColumnFilter' },
                    { field: 'age', filter: 'agNumberColumnFilter' },
                ],
                rowData: [{ athlete: 'Michael', age: 23 }],
            }),
        });
        if (placement === 'external') {
            await withApi((api) => {
                const parent = document.createElement('div');
                document.querySelector('#myGrid')!.before(parent);
                api.setGridOption('advancedFilterParent', parent);
            });
        }

        const input = page.getByRole('combobox', { name: 'Advanced Filter Input', exact: true });
        await expect(input).toHaveAttribute('aria-autocomplete', 'list');
        await expect(input).toHaveAttribute('aria-expanded', 'false');
        await input.fill('a');
        await expect.poll(() => activeOptionText(input)).toBe('Age');
        await input.press('ArrowDown');
        await expect.poll(() => activeOptionText(input)).toBe('Athlete');
        await expect(input).toBeFocused();
        await expect(input).toHaveAttribute('aria-expanded', 'true');
        const columnListId = await input.getAttribute('aria-controls');

        await input.press('Enter');
        await expect(input).toHaveValue('[Athlete] ');
        await expect.poll(() => activeOptionText(input)).toBe('contains');
        expect(await input.getAttribute('aria-controls')).not.toBe(columnListId);
        await input.press('ArrowDown');
        await expect.poll(() => activeOptionText(input)).toBe('does not contain');
        await expect(input).toBeFocused();

        await input.press('Escape');
        await expect(input).toHaveAttribute('aria-expanded', 'false');
        await expect(input).not.toHaveAttribute('aria-controls');
        await expect(input).not.toHaveAttribute('aria-activedescendant');
        await expect(input).toHaveValue('[Athlete] ');

        await input.fill('[zzzz');
        await expect(page.locator('.ag-autocomplete-list-popup')).toBeVisible();
        await expect(page.getByRole('listbox')).toHaveCount(1);
        await expect(page.getByRole('option')).toHaveCount(0);
        await expect(input).not.toHaveAttribute('aria-activedescendant');
        await input.fill('[Ag');
        await expect.poll(() => activeOptionText(input)).toBe('Age');

        await input.fill('a');
        const athlete = page.getByRole('option', { name: 'Athlete', exact: true });
        await athlete.hover();
        await expect.poll(() => activeOptionText(input)).toBe('Athlete');
        await expect(input).toBeFocused();
        await athlete.click();
        await expect(input).toHaveValue('[Athlete] ');
        await expect.poll(() => activeOptionText(input)).toBe('contains');
    });
}

test('Advanced Filter omits cross-root references and restores them for a popup in the input root', async ({
    page,
}) => {
    const { withApi } = await mountGrid(page, {
        enterprise: true,
        shadowDom: true,
        options: () => ({
            enableAdvancedFilter: true,
            popupParent: document.body,
            columnDefs: [{ field: 'athlete', filter: 'agTextColumnFilter' }],
            rowData: [{ athlete: 'Michael' }],
        }),
    });
    const input = page.getByRole('combobox', { name: 'Advanced Filter Input', exact: true });
    await input.fill('[Ath');
    const option = page.getByRole('option', { name: 'Athlete', exact: true });
    await expect(option).toBeVisible();
    expect(await input.evaluate((element) => element.getRootNode() instanceof ShadowRoot)).toBe(true);
    expect(await option.evaluate((element) => element.getRootNode() === document)).toBe(true);
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).not.toHaveAttribute('aria-controls');
    await expect(input).not.toHaveAttribute('aria-activedescendant');

    await input.press('Escape');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await withApi((api) => api.setGridOption('popupParent', undefined));
    await input.press('ArrowDown');
    await expect.poll(() => activeOptionText(input)).toBe('Athlete');
    await expect(input).toBeFocused();
});

test('Advanced Filter only updates input ARIA when the hovered suggestion changes', async ({ page }) => {
    await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableAdvancedFilter: true,
            columnDefs: [
                { field: 'athlete', filter: 'agTextColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ],
            rowData: [{ athlete: 'Michael', age: 23 }],
        }),
    });
    const input = page.getByRole('combobox', { name: 'Advanced Filter Input', exact: true });
    await input.fill('a');
    const athlete = page.getByRole('option', { name: 'Athlete', exact: true });
    await athlete.hover();
    await expect.poll(() => activeOptionText(input)).toBe('Athlete');

    const observation = await input.evaluateHandle((element) => {
        const mutations: string[] = [];
        const observer = new MutationObserver((records) => {
            mutations.push(...records.map((record) => record.attributeName!));
        });
        observer.observe(element, {
            attributes: true,
            attributeFilter: ['aria-expanded', 'aria-controls', 'aria-activedescendant'],
        });
        return { observer, mutations };
    });
    try {
        await athlete.hover({ position: { x: 8, y: 8 } });
        await athlete.hover({ position: { x: 16, y: 8 } });
        expect(await observation.evaluate(({ mutations }) => mutations)).toEqual([]);
        await expect.poll(() => activeOptionText(input)).toBe('Athlete');

        await page.getByRole('option', { name: 'Age', exact: true }).hover();
        await expect.poll(() => activeOptionText(input)).toBe('Age');
        expect(await observation.evaluate(({ mutations }) => mutations)).toContain('aria-activedescendant');
        await expect(input).toBeFocused();
    } finally {
        await observation.evaluate(({ observer }) => observer.disconnect());
        await observation.dispose();
    }
});

test('Advanced Filter keeps the active reference on rendered options while paging through a long list', async ({
    page,
}) => {
    await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableAdvancedFilter: true,
            columnDefs: Array.from({ length: 60 }, (_, index) => ({
                field: `column${index}`,
                headerName: `Column ${String(index).padStart(2, '0')}`,
                filter: 'agTextColumnFilter',
                cellDataType: 'text',
            })),
            rowData: [{}],
        }),
    });
    const input = page.getByRole('combobox', { name: 'Advanced Filter Input', exact: true });
    await input.fill('Column');
    await expect.poll(() => activeOptionText(input)).toBe('Column 00');

    for (let i = 0; i < 3; i++) {
        const before = await activeOptionText(input);
        await input.press('PageDown');
        await expect.poll(() => activeOptionText(input)).not.toBe(before);
        await expect.poll(() => activeOptionText(input)).toMatch(/^Column \d+$/);
        await expect(input).toBeFocused();
    }

    await input.press('Enter');
    await expect(input).toHaveValue(/^\[Column \d+\] $/);
    await expect.poll(() => activeOptionText(input)).toBe('contains');
});
