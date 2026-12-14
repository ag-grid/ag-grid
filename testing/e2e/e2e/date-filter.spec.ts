import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test('date range validation allows slow year entry', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        options: () => ({
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', filterParams: { defaultOption: 'inRange' } }],
            rowData: [{ date: new Date(2026, 5, 10) }, { date: new Date(2026, 10, 12) }],
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input').first();
    const to = page.locator('.ag-filter-date-to input').first();
    await from.fill('2026-06-10');
    await to.fill('2000-11-11');
    await expect(to).toHaveAttribute('aria-invalid', 'true');
    const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');
    await expect(tooltip).toContainText('Date must be after');
    await expect(to).toBeFocused();
    await to.click({ position: { x: 15, y: 12 } });
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    // Gaps long enough for any debounced validity report to land mid-entry, yet within WebKit's native
    // one-second digit-entry window.
    await page.keyboard.type('2026', { delay: 600 });

    await expect(to).toHaveValue('2026-11-11');
    await expect(to).toBeFocused();
    await expect(to).toHaveAttribute('aria-invalid', 'false');
    await expect(tooltip).toHaveCount(0);
    await expect
        .poll(() => withApi((api) => api.getFilterModel()))
        .toEqual({
            date: { filterType: 'date', type: 'inRange', dateFrom: '2026-06-10', dateTo: '2026-11-11' },
        });
});

test('date validation tooltips follow focus and hover and close with the filter', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        options: () => ({
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', filterParams: { defaultOption: 'inRange' } }],
            rowData: [{ date: new Date(2026, 5, 10) }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            tooltipInteraction: true,
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input').first();
    const to = page.locator('.ag-filter-date-to input').first();
    const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');
    await from.fill('2026-06-10');
    await to.fill('2000-11-11');
    await page.mouse.move(790, 490);
    await expect(tooltip).toContainText('Date must be after');
    await expect(tooltip).toHaveAttribute('role', 'tooltip');
    await expect(to).toBeFocused();

    await from.focus();
    await expect(tooltip).toContainText('Date must be before');
    await expect(from).toBeFocused();
    await page.locator('.ag-filter-body-wrapper [role="combobox"]').first().focus();
    await expect(tooltip).toHaveCount(0);
    await from.hover();
    await expect(tooltip).toContainText('Date must be before');
    await expect(from).not.toBeFocused();

    await withApi((api) => api.hideColumnFilter());
    await expect(tooltip).toHaveCount(0);
});

async function expectNoOverlap(a: Locator, b: Locator): Promise<void> {
    const boxA = (await a.boundingBox())!;
    const boxB = (await b.boundingBox())!;
    const overlaps =
        boxA.x < boxB.x + boxB.width &&
        boxB.x < boxA.x + boxA.width &&
        boxA.y < boxB.y + boxB.height &&
        boxB.y < boxA.y + boxA.height;
    expect(overlaps, 'validation tooltip should not cover the input').toBe(false);
}

test('date validation tooltip sits beside its input and leaves the other input clickable', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        options: () => ({
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', filterParams: { defaultOption: 'inRange' } }],
            rowData: [{ date: new Date(2026, 5, 10) }],
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input').first();
    const to = page.locator('.ag-filter-date-to input').first();
    const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');
    await from.fill('2026-06-10');
    await to.fill('2000-11-11');
    await from.click();
    await expect(tooltip).toContainText('Date must be before');
    await expect(tooltip).toHaveClass(/ag-tooltip-position-right\b/);
    const fromBox = (await from.boundingBox())!;
    const tooltipBox = (await tooltip.boundingBox())!;
    expect(tooltipBox.x).toBeGreaterThanOrEqual(fromBox.x + fromBox.width);
    expect(tooltipBox.width).toBeLessThanOrEqual(300);
    await expectNoOverlap(tooltip, to);

    await tooltip.dblclick({ position: { x: 25, y: 20 } });
    await expect(from).not.toBeFocused();
    await expect
        .poll(() =>
            tooltip.evaluate((element) => {
                const selection = element.ownerDocument.getSelection();
                return (
                    !!selection?.toString().trim() &&
                    element.contains(selection.anchorNode) &&
                    element.contains(selection.focusNode)
                );
            })
        )
        .toBe(true);
    // Outwait the leave grace period: only hovering the tooltip keeps it open after the input loses focus.
    await page.waitForTimeout(200);
    await expect(tooltip).toContainText('Date must be before');

    await to.click();
    await expect(to).toBeFocused();
    await expect(tooltip).toContainText('Date must be after');
    await expectNoOverlap(tooltip, from);
});

test('a fixed-width custom validation tooltip falls back without covering either date input', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        width: 600,
        options: () => ({
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', filterParams: { defaultOption: 'inRange' } }],
            rowData: [{ date: new Date(2026, 5, 10) }],
            components: {
                agTooltipComponent: class {
                    private readonly gui = document.createElement('div');
                    public init(params: { value: string }): void {
                        this.gui.style.cssText = 'width: 400px; height: 100px; background: white;';
                        this.gui.textContent = params.value;
                    }
                    public getGui(): HTMLElement {
                        return this.gui;
                    }
                },
            },
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input').first();
    const to = page.locator('.ag-filter-date-to input').first();
    const tooltip = page.getByRole('tooltip');
    await from.fill('2026-06-10');
    await to.fill('2000-11-11');
    await from.focus();
    await expect(tooltip).toContainText('Date must be before');
    await expectNoOverlap(tooltip, from);
    await expectNoOverlap(tooltip, to);

    await to.click();
    await expect(to).toBeFocused();
    await expect(tooltip).toContainText('Date must be after');
    await expectNoOverlap(tooltip, from);
    await expectNoOverlap(tooltip, to);
});

test('date validation tooltip sits on the left of its input in RTL', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        options: () => ({
            enableRtl: true,
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', filterParams: { defaultOption: 'inRange' } }],
            rowData: [{ date: new Date(2026, 5, 10) }],
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input').first();
    const to = page.locator('.ag-filter-date-to input').first();
    const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');
    await from.fill('2026-06-10');
    await to.fill('2000-11-11');
    await from.click();
    await expect(tooltip).toContainText('Date must be before');
    await expect(tooltip).toHaveClass(/ag-tooltip-position-left\b/);
    const fromBox = (await from.boundingBox())!;
    const tooltipBox = (await tooltip.boundingBox())!;
    expect(tooltipBox.x + tooltipBox.width).toBeLessThanOrEqual(fromBox.x);
    await expectNoOverlap(tooltip, to);
});

test('date validation tooltip moves above or below the inputs when neither side has room', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        width: 300,
        options: () => ({
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', filterParams: { defaultOption: 'inRange' } }],
            rowData: [{ date: new Date(2026, 5, 10) }],
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input').first();
    const to = page.locator('.ag-filter-date-to input').first();
    const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');
    await from.fill('2026-06-10');
    await to.fill('2000-11-11');
    await expect(tooltip).toContainText('Date must be after');
    await expect(tooltip).toHaveClass(/ag-tooltip-position-(top|bottom)-start/);
    await expectNoOverlap(tooltip, from);
    await expectNoOverlap(tooltip, to);

    await from.click();
    await expect(from).toBeFocused();
    await expect(tooltip).toContainText('Date must be before');
    await expectNoOverlap(tooltip, from);
    await expectNoOverlap(tooltip, to);
});

test('second condition date validation tooltip leaves its From input clickable', async ({ page }) => {
    const { withApi } = await mountGrid(page, {
        height: 300,
        options: () => ({
            columnDefs: [
                {
                    field: 'date',
                    filter: 'agDateColumnFilter',
                    filterParams: { defaultOption: 'inRange', numAlwaysVisibleConditions: 2 },
                },
            ],
            rowData: [{ date: new Date(2026, 5, 10) }],
        }),
    });
    await withApi((api) => api.showColumnFilter('date'));
    const from = page.locator('.ag-filter-date-from input');
    const to = page.locator('.ag-filter-date-to input');
    const tooltip = page.locator('.ag-filter-validation-tooltip:not(.ag-tooltip-hiding)');
    // Condition 2 is disabled until condition 1 is valid.
    await from.nth(0).fill('2026-06-10');
    await to.nth(0).fill('2026-11-11');
    await from.nth(1).fill('2026-06-10');
    await to.nth(1).fill('2000-11-11');
    await expect(tooltip).toContainText('Date must be after');
    await expectNoOverlap(tooltip, from.nth(1));

    await from.nth(1).click();
    await expect(from.nth(1)).toBeFocused();
    await expect(tooltip).toContainText('Date must be before');
});
