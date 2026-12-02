import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

interface HostLayout {
    container: Box;
    name: Box;
    nameTruncated: boolean;
    fx: Box;
    sva: Box;
}

// The grids show the row group panel, whose stylesheet then loads before the Columns Tool Panel's: the icons' layout
// must not depend on that order.

/** Less than an icon's width: an icon this close is beside the name, not pushed away from it. */
const BESIDE = 16;

/** The medals column's name and indicator icons as laid out in the header, the Columns Tool Panel list and the Values chip. */
function readLayout(page: Page): Promise<Record<'header' | 'list' | 'chip', HostLayout>> {
    return page.evaluate(() => {
        const box = (el: Element | Range): Box => {
            const { left, right, top, bottom } = el.getBoundingClientRect();
            return { left, right, top, bottom };
        };
        const withMode = ':has(.ag-show-values-as-icon:not(.ag-hidden))';
        const read = (host: Element, nameSelector: string): HostLayout => {
            const name = host.querySelector<HTMLElement>(nameSelector)!;
            const nameText = document.createRange();
            nameText.selectNodeContents(name);
            return {
                container: box(host),
                // the rendered text, as the element itself can be wider
                name: box(nameText),
                nameTruncated: name.scrollWidth > name.clientWidth,
                fx: box(host.querySelector('.ag-calculated-column-icon')!),
                sva: box(host.querySelector('.ag-show-values-as-icon')!),
            };
        };
        return {
            header: read(document.querySelector('.ag-header-cell[col-id="medals"]')!, '.ag-header-cell-text'),
            list: read(document.querySelector(`.ag-column-select-column${withMode}`)!, '.ag-column-indicator-name'),
            chip: read(document.querySelector(`.ag-column-drop-cell${withMode}`)!, '.ag-column-indicator-name'),
        };
    });
}

function expectInside(inner: Box, outer: Box): void {
    expect(inner.left).toBeGreaterThanOrEqual(outer.left);
    expect(inner.right).toBeLessThanOrEqual(outer.right);
}

test('the ƒx icon sits before the name and Show Values As after it, in the header, list and Values chip', async ({
    page,
}) => {
    await mountGrid(page, {
        enterprise: true,
        width: 1000,
        height: 600,
        options: () => ({
            calculatedColumns: true,
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
            rowGroupPanelShow: 'always',
            columnDefs: [
                { field: 'gold', aggFunc: 'sum' },
                {
                    colId: 'medals',
                    headerName: 'Medals',
                    calculatedExpression: '[gold] * 2',
                    aggFunc: 'sum',
                    showValuesAs: 'percentOfGrandTotal',
                },
            ],
            rowData: [{ gold: 1 }, { gold: 3 }],
        }),
    });
    await expect(page.locator('.ag-column-drop-cell .ag-show-values-as-icon:not(.ag-hidden)')).toBeVisible();

    const layout = await readLayout(page);
    for (const { fx, name, sva } of Object.values(layout)) {
        expect(name.left - fx.right).toBeGreaterThanOrEqual(0);
        expect(name.left - fx.right).toBeLessThan(BESIDE);
        expect(sva.left - name.right).toBeGreaterThanOrEqual(0);
        expect(sva.left - name.right).toBeLessThan(BESIDE);
    }
});

test('in RTL the ƒx icon sits on the right of the name and Show Values As on its left', async ({ page }) => {
    await mountGrid(page, {
        enterprise: true,
        width: 1000,
        height: 600,
        options: () => ({
            enableRtl: true,
            calculatedColumns: true,
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
            rowGroupPanelShow: 'always',
            columnDefs: [
                { field: 'gold', aggFunc: 'sum' },
                {
                    colId: 'medals',
                    headerName: 'Medals',
                    calculatedExpression: '[gold] * 2',
                    aggFunc: 'sum',
                    showValuesAs: 'percentOfGrandTotal',
                },
            ],
            rowData: [{ gold: 1 }, { gold: 3 }],
        }),
    });
    await expect(page.locator('.ag-column-drop-cell .ag-show-values-as-icon:not(.ag-hidden)')).toBeVisible();

    const layout = await readLayout(page);
    for (const { fx, name, sva } of Object.values(layout)) {
        expect(fx.left - name.right).toBeGreaterThanOrEqual(0);
        expect(fx.left - name.right).toBeLessThan(BESIDE);
        expect(name.left - sva.right).toBeGreaterThanOrEqual(0);
        expect(name.left - sva.right).toBeLessThan(BESIDE);
    }
});

test('a long name truncates while both icons stay visible in the list and Values chip', async ({ page }) => {
    await mountGrid(page, {
        enterprise: true,
        width: 1000,
        height: 600,
        options: () => ({
            calculatedColumns: true,
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
            rowGroupPanelShow: 'always',
            columnDefs: [
                { field: 'gold', aggFunc: 'sum' },
                {
                    colId: 'medals',
                    headerName: 'Medal points weighted across every country and every sport',
                    calculatedExpression: '[gold] * 2',
                    aggFunc: 'sum',
                    showValuesAs: 'percentOfGrandTotal',
                },
            ],
            rowData: [{ gold: 1 }, { gold: 3 }],
        }),
    });
    await expect(page.locator('.ag-column-drop-cell .ag-show-values-as-icon:not(.ag-hidden)')).toBeVisible();

    const { list, chip } = await readLayout(page);
    for (const { container, nameTruncated, fx, sva } of [list, chip]) {
        expect(nameTruncated).toBe(true);
        expectInside(fx, container);
        expectInside(sva, container);
    }
});

test('a custom column label keeps its full height beside the indicator icons', async ({ page }) => {
    await mountGrid(page, {
        enterprise: true,
        width: 1000,
        height: 600,
        options: () => ({
            calculatedColumns: true,
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columns',
                        toolPanel: 'agColumnsToolPanel',
                        toolPanelParams: {
                            columnLabelRenderer: (params: { displayName: string | null }) => {
                                const label = document.createElement('span');
                                label.className = 'tall-label';
                                label.style.cssText = 'display:inline-block;padding:4px 6px;border:1px solid';
                                label.textContent = params.displayName;
                                return label;
                            },
                        },
                    },
                ],
                defaultToolPanel: 'columns',
            },
            columnDefs: [
                { field: 'gold', aggFunc: 'sum' },
                {
                    colId: 'medals',
                    headerName: 'Medals',
                    calculatedExpression: '[gold] * 2',
                    aggFunc: 'sum',
                    showValuesAs: 'percentOfGrandTotal',
                },
            ],
            rowData: [{ gold: 1 }, { gold: 3 }],
        }),
    });
    const label = page.locator('.ag-column-select-column:has(.ag-calculated-column-icon) .tall-label');
    await expect(label).toBeVisible();

    const clipped = await label.evaluate((el) => {
        const own = el.getBoundingClientRect();
        const clippers: string[] = [];
        for (
            let node = el.parentElement;
            node && !node.classList.contains('ag-column-select-column');
            node = node.parentElement
        ) {
            const clip = node.getBoundingClientRect();
            if (getComputedStyle(node).overflow !== 'visible' && (own.top < clip.top || own.bottom > clip.bottom)) {
                clippers.push(node.className);
            }
        }
        return clippers;
    });
    expect(clipped).toEqual([]);
});
