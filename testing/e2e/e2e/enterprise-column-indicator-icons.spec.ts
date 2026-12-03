import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountThemedGrid } from '../src/mountThemedGrid';

declare global {
    interface Window {
        indicatorTestRtl: boolean;
        indicatorTestTheme: 'quartz' | 'balham';
    }
}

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

/** The design's gap between an indicator icon and the column name in the list and chips, in every theme. */
const ICON_GAP = 4;

/** Browsers lay out on sub-pixels, so edges that meet can be a rounding error apart. */
const ROUNDING = 0.5;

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
            const nameTruncated = name.scrollWidth > name.clientWidth;
            return {
                container: box(host),
                // the rendered text, as the element itself can be wider; a truncated text's range can overrun the element
                name: box(nameTruncated ? name : nameText),
                nameTruncated,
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

/** The distance from the ƒx icon to the name in the calculated column's chip in the row group panel. */
function readRowGroupChipFxGap(page: Page, rtl: boolean): Promise<number> {
    return page.locator('.ag-column-drop-horizontal .ag-column-drop-cell').evaluate((chip, rtl) => {
        const fx = chip.querySelector('.ag-calculated-column-icon')!.getBoundingClientRect();
        const nameText = document.createRange();
        nameText.selectNodeContents(chip.querySelector('.ag-column-indicator-name')!);
        const name = nameText.getBoundingClientRect();
        return rtl ? fx.left - name.right : name.left - fx.right;
    }, rtl);
}

function expectInside(inner: Box, outer: Box): void {
    expect(inner.left).toBeGreaterThanOrEqual(outer.left - ROUNDING);
    expect(inner.right).toBeLessThanOrEqual(outer.right + ROUNDING);
}

for (const legacy of [false, true]) {
    test.describe(legacy ? 'legacy theme' : 'Theming API', () => {
        for (const themeName of ['quartz', 'balham'] as const) {
            for (const enableRtl of [false, true]) {
                test(`in ${themeName} (RTL ${enableRtl}) the icons sit ${ICON_GAP}px from the name in the list and chips, and beside it in the header`, async ({
                    page,
                }) => {
                    await page.evaluate(
                        ({ rtl, theme }) => {
                            window.indicatorTestRtl = rtl;
                            window.indicatorTestTheme = theme;
                        },
                        { rtl: enableRtl, theme: themeName }
                    );
                    await mountThemedGrid(
                        page,
                        legacy,
                        {
                            enterprise: true,
                            width: 1000,
                            height: 600,
                            options: () => ({
                                theme: window.legacyTheme
                                    ? 'legacy'
                                    : window.indicatorTestTheme === 'balham'
                                      ? window.agGrid.themeBalham
                                      : undefined,
                                enableRtl: window.indicatorTestRtl,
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
                                    {
                                        colId: 'period',
                                        headerName: 'Period',
                                        calculatedExpression: '[gold]',
                                        rowGroup: true,
                                    },
                                ],
                                rowData: [{ gold: 1 }, { gold: 3 }],
                            }),
                        },
                        themeName
                    );
                    await expect(
                        page.locator('.ag-column-drop-cell .ag-show-values-as-icon:not(.ag-hidden)')
                    ).toBeVisible();

                    const layout = await readLayout(page);
                    for (const [host, { fx, name, sva }] of Object.entries(layout)) {
                        const fxGap = enableRtl ? fx.left - name.right : name.left - fx.right;
                        const svaGap = enableRtl ? name.left - sva.right : sva.left - name.right;
                        for (const gap of [fxGap, svaGap]) {
                            if (host === 'header') {
                                expect(gap).toBeGreaterThanOrEqual(-ROUNDING);
                                expect(gap).toBeLessThan(BESIDE);
                            } else {
                                expect(gap).toBeCloseTo(ICON_GAP, 0);
                            }
                        }
                    }
                    expect(await readRowGroupChipFxGap(page, enableRtl)).toBeCloseTo(ICON_GAP, 0);
                });
            }
        }

        test('a long name truncates while both icons stay visible in the list and Values chip', async ({ page }) => {
            await mountThemedGrid(page, legacy, {
                enterprise: true,
                width: 1000,
                height: 600,
                options: () => ({
                    theme: window.legacyTheme ? 'legacy' : undefined,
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

        for (const enableRtl of [false, true]) {
            test(`in a chip too narrow for its icons, the icons stay off the menu button (RTL ${enableRtl})`, async ({
                page,
            }) => {
                await page.evaluate((rtl) => (window.indicatorTestRtl = rtl), enableRtl);
                await mountThemedGrid(page, legacy, {
                    enterprise: true,
                    width: 1000,
                    height: 600,
                    options: () => ({
                        theme: window.legacyTheme ? 'legacy' : undefined,
                        enableRtl: window.indicatorTestRtl,
                        calculatedColumns: true,
                        sideBar: {
                            toolPanels: [
                                {
                                    id: 'columns',
                                    labelDefault: 'Columns',
                                    labelKey: 'columns',
                                    iconKey: 'columns',
                                    toolPanel: 'agColumnsToolPanel',
                                    width: 100,
                                    minWidth: 100,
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
                const chip = page.locator('.ag-column-drop-cell:has(.ag-show-values-as-icon:not(.ag-hidden))');
                await expect(chip).toBeVisible();

                // how far the icons paint towards the menu button, after the wrapper's clipping, against where it starts
                const { painted, button } = await chip.evaluate((el) => {
                    const rtl = getComputedStyle(el).direction === 'rtl';
                    const wrapper = el.querySelector('.ag-column-indicator-label')!;
                    const clips = getComputedStyle(wrapper).overflowX !== 'visible';
                    const wrapperBox = wrapper.getBoundingClientRect();
                    const icons = [
                        ...wrapper.querySelectorAll('.ag-calculated-column-icon, .ag-show-values-as-icon'),
                    ].map((icon) => icon.getBoundingClientRect());
                    const buttonBox = el.querySelector('.ag-column-drop-cell-menu-button')!.getBoundingClientRect();
                    if (rtl) {
                        const iconsLeft = Math.min(...icons.map((icon) => icon.left));
                        return {
                            painted: -Math.max(iconsLeft, clips ? wrapperBox.left : -Infinity),
                            button: -buttonBox.right,
                        };
                    }
                    const iconsRight = Math.max(...icons.map((icon) => icon.right));
                    return {
                        painted: Math.min(iconsRight, clips ? wrapperBox.right : Infinity),
                        button: buttonBox.left,
                    };
                });
                expect(painted).toBeLessThanOrEqual(button + ROUNDING);
            });
        }

        test('in a read-only list row the indicator icons are as faint as the name', async ({ page }) => {
            await mountThemedGrid(page, legacy, {
                enterprise: true,
                width: 1000,
                height: 600,
                options: () => ({
                    theme: window.legacyTheme ? 'legacy' : undefined,
                    calculatedColumns: true,
                    // pivot mode makes the list rows of columns without enable* flags read-only
                    pivotMode: true,
                    sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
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
            const row = page.locator('.ag-column-select-column:has(.ag-show-values-as-icon:not(.ag-hidden))');
            await expect(row).toHaveClass(/ag-column-select-column-readonly/);

            // how faint each element renders: its colour's alpha times its own and every ancestor's opacity, as the
            // Theming API fades a read-only row with opacity and the legacy themes with a translucent colour
            const { name, fx, sva } = await row.evaluate((el) => {
                const faintness = (start: Element): number => {
                    const alpha = /(?:rgba\(.*,|\/)\s*([\d.]+)\)$/.exec(getComputedStyle(start).color);
                    let result = alpha ? Number(alpha[1]) : 1;
                    for (let node: Element | null = start; node; node = node.parentElement) {
                        result *= Number(getComputedStyle(node).opacity);
                    }
                    return result;
                };
                return {
                    name: faintness(el.querySelector('.ag-column-indicator-name')!),
                    fx: faintness(el.querySelector('.ag-calculated-column-icon .ag-icon')!),
                    sva: faintness(el.querySelector('.ag-show-values-as-icon .ag-icon')!),
                };
            });
            expect(fx).toBeCloseTo(name, 2);
            expect(sva).toBeCloseTo(name, 2);
        });

        test('a custom column label keeps its full height beside the indicator icons', async ({ page }) => {
            await mountThemedGrid(page, legacy, {
                enterprise: true,
                width: 1000,
                height: 600,
                options: () => ({
                    theme: window.legacyTheme ? 'legacy' : undefined,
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
                    if (
                        getComputedStyle(node).overflowY !== 'visible' &&
                        (own.top < clip.top || own.bottom > clip.bottom)
                    ) {
                        clippers.push(node.className);
                    }
                }
                return clippers;
            });
            expect(clipped).toEqual([]);
        });
    });
}
