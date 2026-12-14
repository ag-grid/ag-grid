import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import path from 'node:path';
import type * as React from 'react';
import type * as ReactDOM from 'react-dom/client';

import type * as AgGrid from 'ag-grid-community';
import type { GridOptions } from 'ag-grid-community';

import { mountGrid } from '../src/mountGrid';

declare global {
    interface Window {
        React: typeof React;
        ReactDOM: typeof ReactDOM;
        AgGridReact: { AgGridReact: React.ComponentType<GridOptions> };
        'ag-grid-community': typeof AgGrid;
    }
}

const root = path.join(__dirname, '../../..');
const options = (): GridOptions => ({
    defaultColDef: { width: 150, editable: true },
    stopEditingWhenCellsLoseFocus: true,
    columnDefs: [
        { groupId: 'nc', headerName: 'Name & Country', children: [{ field: 'athlete' }, { field: 'country' }] },
        {
            groupId: 'sr',
            headerName: 'Sports Results',
            children: [
                { field: 'total', columnGroupShow: 'closed' },
                { field: 'gold', columnGroupShow: 'open' },
                { field: 'silver', columnGroupShow: 'open' },
                { field: 'bronze', columnGroupShow: 'open' },
            ],
        },
    ],
    rowData: [{ athlete: 'Athlete', country: 'Country', total: 6, gold: 1, silver: 2, bronze: 3 }],
});

async function mount(page: Page, react: boolean, shadowDom: boolean) {
    await mountGrid(page, { options, shadowDom });
    if (react) {
        await page.evaluate(() => window.gridApi.destroy());
        if (process.env.AG_GRID_REACT_TEST_BUNDLE) {
            await page.addScriptTag({ path: process.env.AG_GRID_REACT_TEST_BUNDLE });
        } else {
            await page.addScriptTag({ path: path.join(root, 'node_modules/react/umd/react.development.js') });
            await page.addScriptTag({ path: path.join(root, 'node_modules/react-dom/umd/react-dom.development.js') });
        }
        await page.evaluate(() => {
            window['ag-grid-community'] = window.agGrid;
        });
        await page.addScriptTag({ path: path.join(root, 'packages/ag-grid-react/dist/umd/ag-grid-react.js') });
        await page.evaluate(
            ({ source, shadowDom }) => {
                const container = shadowDom ? document.querySelector('#shadow-host')!.shadowRoot! : document;
                window.ReactDOM.createRoot(container.querySelector('#myGrid')!).render(
                    window.React.createElement(
                        window.React.StrictMode,
                        null,
                        window.React.createElement(window.AgGridReact.AgGridReact, {
                            ...new Function(`return (${source})()`)(),
                            onGridReady: (e: { api: typeof window.gridApi }) => {
                                window.gridApi = e.api;
                            },
                        })
                    )
                );
            },
            { source: options.toString(), shadowDom }
        );
    }
    await expect(page.locator('.ag-header-cell[col-id="total"]')).toBeVisible();
}

const sports = (page: Page) => page.locator('.ag-header-group-cell', { hasText: 'Sports Results' });

async function dragSportsFirst(page: Page) {
    const from = (await sports(page).boundingBox())!;
    const to = (await page.locator('.ag-header-group-cell', { hasText: 'Name & Country' }).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 15 });
    await page.mouse.up();
    await expect
        .poll(() => page.evaluate(() => window.gridApi.getAllDisplayedColumns().map((col) => col.getColId())))
        .toEqual(['total', 'athlete', 'country']);
}

async function associations(page: Page) {
    return page.locator('.ag-header').evaluate((header) => {
        const cells = (selector: string) =>
            Array.from(header.querySelectorAll(`${selector} [role="columnheader"]`)).filter(
                (cell) => !cell.closest('[aria-hidden="true"], .ag-hidden')
            );
        const groups = cells('.ag-header-row-group');
        return Object.fromEntries(
            cells('.ag-header-row-column').map((column, i) => [
                column.getAttribute('col-id'),
                groups[i]?.textContent?.trim(),
            ])
        );
    });
}

for (const react of [false, true]) {
    for (const shadowDom of [false, true]) {
        test.describe(`${react ? 'React StrictMode' : 'vanilla'} ${shadowDom ? 'shadow root' : 'document'}`, () => {
            test.beforeEach(async ({ page }) => {
                await mount(page, react, shadowDom);
            });

            test('collapsed moved group keeps Total associated with Sports Results', async ({ page }) => {
                await dragSportsFirst(page);
                await expect
                    .poll(() => associations(page))
                    .toEqual({
                        athlete: 'Name & Country',
                        country: 'Name & Country',
                        total: 'Sports Results',
                    });
            });

            test('expanding a moved group keeps every medal associated with Sports Results and retains header focus', async ({
                page,
            }) => {
                await dragSportsFirst(page);
                await sports(page).click();
                await expect(sports(page)).toBeFocused();
                await sports(page).locator('.ag-header-expand-icon-collapsed').click();
                await expect(page.locator('.ag-header-cell[col-id="bronze"]')).toBeVisible();
                await expect
                    .poll(() => associations(page))
                    .toEqual({
                        gold: 'Sports Results',
                        silver: 'Sports Results',
                        bronze: 'Sports Results',
                        athlete: 'Name & Country',
                        country: 'Name & Country',
                    });
                await expect(sports(page)).toBeFocused();
                await page.keyboard.press('ArrowDown');
                await expect(page.locator('.ag-header-cell[col-id="gold"]')).toBeFocused();
            });

            test('expanding a moved group retains focus in the neighbouring group', async ({ page }) => {
                await dragSportsFirst(page);
                const neighbour = page.locator('.ag-header-group-cell', { hasText: 'Name & Country' });
                await neighbour.click();
                await page.evaluate(() => window.gridApi.setColumnGroupOpened('sr', true));
                await expect(page.locator('.ag-header-cell[col-id="bronze"]')).toBeVisible();
                await expect(neighbour).toBeFocused();
            });

            test('moving a group leaves the active body editor and its draft intact', async ({ page }) => {
                await page.evaluate(() => window.gridApi.startEditingCell({ rowIndex: 0, colKey: 'athlete' }));
                const input = page.locator('.ag-row [col-id="athlete"] input');
                await input.fill('Unsaved');
                const original = await input.elementHandle();
                await page.evaluate(() => window.gridApi.moveColumns(['total', 'gold', 'silver', 'bronze'], 0));
                await expect
                    .poll(() => associations(page))
                    .toEqual({
                        athlete: 'Name & Country',
                        country: 'Name & Country',
                        total: 'Sports Results',
                    });
                await expect(input).toBeFocused();
                await expect(input).toHaveValue('Unsaved');
                expect(await input.evaluate((element, before) => element === before, original)).toBe(true);
                expect(await page.evaluate(() => window.gridApi.getEditingCells())).toHaveLength(1);
            });
        });
    }
}
