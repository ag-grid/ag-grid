import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import type { ICellRendererParams } from 'ag-grid-community';

import { mountGrid } from '../src/mountGrid';

test.describe('shared sticky pinned columns', () => {
    // DOMTokenList in happy-dom accepts spaces in a token; browsers throw, so cover this here.
    for (const source of [
        'rowClass string',
        'rowClass array',
        'getRowClass string',
        'getRowClass array',
        'rowClassRules',
    ]) {
        test(`applies multiple classes to existing pinned sections from ${source}`, async ({ page }) => {
            const { grid } = await mountGrid(page, {
                options: () => ({
                    columnDefs: [
                        { field: 'left', pinned: 'left' },
                        { field: 'centre' },
                        { field: 'right', pinned: 'right' },
                    ],
                    rowData: [{ id: 'a', left: 'Left', centre: 'Centre', right: 'Right', active: true }],
                    rowClass: 'initial-row first-class',
                    getRowId: ({ data }) => data.id,
                }),
            });
            const rows = grid.locator('.ag-row');
            await expect(rows).toHaveCount(3);
            await expect(grid.locator('.ag-row.initial-row.first-class')).toHaveCount(3);
            await page.evaluate((source) => {
                const classes = ' first  second ';
                if (source.startsWith('rowClass ')) {
                    window.gridApi.setGridOption('rowClass', source.endsWith('array') ? [classes, ''] : classes);
                } else if (source.startsWith('getRowClass ')) {
                    window.gridApi.setGridOption('getRowClass', () =>
                        source.endsWith('array') ? [classes, ''] : classes
                    );
                } else {
                    window.gridApi.setGridOption('rowClassRules', {
                        [classes]: ({ data }) => data.active,
                        '': () => true,
                    });
                }
            }, source);
            await expect(grid.locator('.ag-row.first.second')).toHaveCount(3);
            if (source === 'rowClassRules') {
                for (const active of [false, true]) {
                    await page.evaluate((active) => {
                        const node = window.gridApi.getRowNode('a')!;
                        node.setData({ ...node.data, active });
                    }, active);
                    await expect(grid.locator('.ag-row.first')).toHaveCount(active ? 3 : 0);
                    await expect(grid.locator('.ag-row.second')).toHaveCount(active ? 3 : 0);
                }
            }
        });
    }

    for (const legacy of [false, true]) {
        test(`keeps pinned cells above a dragged centre row (${legacy ? 'legacy' : 'modern'})`, async ({ page }) => {
            const styles = path.join(__dirname, '../../../packages/ag-grid-community/styles');
            const css = legacy
                ? ['ag-grid.css', 'ag-theme-quartz.css']
                      .map((file) => fs.readFileSync(path.join(styles, file), 'utf8'))
                      .join('\n')
                : undefined;
            const { grid, cell } = await mountGrid(page, {
                css,
                className: legacy ? 'ag-theme-quartz' : '',
                options: () => ({
                    theme: document.querySelector('#myGrid')!.classList.contains('ag-theme-quartz')
                        ? 'legacy'
                        : undefined,
                    rowDragEntireRow: true,
                    animateRows: false,
                    columnDefs: [
                        { field: 'left', pinned: 'left', width: 120 },
                        { field: 'centre', width: 1600 },
                        { field: 'right', pinned: 'right', width: 120 },
                    ],
                    rowData: Array.from({ length: 3 }, (_, i) => ({ left: `L${i}`, centre: `C${i}`, right: `R${i}` })),
                }),
            });
            await grid.locator('.ag-grid-viewport').evaluate((el) => (el.scrollLeft = 300));
            const expectPinnedCellsOnTop = async () => {
                for (const side of ['left', 'right']) {
                    await expect
                        .poll(() =>
                            cell(0, side).evaluate((el) => {
                                const box = el.getBoundingClientRect();
                                return el.contains(
                                    document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
                                );
                            })
                        )
                        .toBe(true);
                }
            };
            await expectPinnedCellsOnTop();
            const box = (await grid.locator('.ag-grid-viewport').boundingBox())!;
            const rowBox = (await cell(0, 'centre').boundingBox())!;
            await page.mouse.move(box.x + box.width / 2, rowBox.y + rowBox.height / 2);
            await page.mouse.down();
            try {
                await page.mouse.move(box.x + box.width / 2 + 20, rowBox.y + rowBox.height / 2 + 5, { steps: 5 });
                await expect(grid.locator('.ag-row[role="row"][row-index="0"]')).toHaveClass(/ag-row-dragging/);
                await expectPinnedCellsOnTop();
            } finally {
                await page.mouse.up();
            }
            await expect(grid.locator('.ag-row[role="row"][row-index="0"]')).not.toHaveClass(/ag-row-dragging/);
            await expectPinnedCellsOnTop();
        });

        test(`keeps a dragged full-width row above pinned cells (${legacy ? 'legacy' : 'modern'})`, async ({
            page,
        }) => {
            const styles = path.join(__dirname, '../../../packages/ag-grid-community/styles');
            const { grid, cell } = await mountGrid(page, {
                css: legacy
                    ? ['ag-grid.css', 'ag-theme-quartz.css']
                          .map((file) => fs.readFileSync(path.join(styles, file), 'utf8'))
                          .join('\n')
                    : undefined,
                className: legacy ? 'ag-theme-quartz' : '',
                options: () => ({
                    theme: document.querySelector('#myGrid')!.classList.contains('ag-theme-quartz')
                        ? 'legacy'
                        : undefined,
                    rowHeight: 42,
                    animateRows: false,
                    columnDefs: [
                        { field: 'left', pinned: 'left', width: 120 },
                        { field: 'centre', width: 1600 },
                        { field: 'right', pinned: 'right', width: 120 },
                    ],
                    rowData: [{ fullWidth: true }, { left: 'Left', centre: 'Centre', right: 'Right' }],
                    isFullWidthRow: ({ rowNode }) => !!rowNode.data.fullWidth,
                    // Keep two rows overlapping so hit-testing exercises drag stacking without timing an animation.
                    getRowStyle: ({ data }) => (data.fullWidth ? { transform: 'translateY(21px)' } : undefined),
                    fullWidthCellRenderer: (params: ICellRendererParams) => {
                        const element = document.createElement('div');
                        element.textContent = 'Drag full-width row';
                        element.style.height = '100%';
                        params.registerRowDragger(element);
                        return element;
                    },
                }),
            });
            const row = grid.locator('.ag-full-width-row');
            const box = (await row.boundingBox())!;
            const expectFullWidthOnTop = async (onTop: boolean) => {
                for (const side of ['left', 'right']) {
                    const pinnedBox = (await cell(1, side).boundingBox())!;
                    expect(box.y + box.height).toBeGreaterThan(pinnedBox.y);
                    await expect
                        .poll(() =>
                            row.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), {
                                x: pinnedBox.x + pinnedBox.width / 2,
                                y: (pinnedBox.y + box.y + box.height) / 2,
                            })
                        )
                        .toBe(onTop);
                }
            };
            await expectFullWidthOnTop(false);
            await page.mouse.move(400, box.y + 5);
            await page.mouse.down();
            try {
                await page.mouse.move(420, box.y + 10, { steps: 5 });
                await expect(row).toHaveClass(/ag-row-dragging/);
                await expectFullWidthOnTop(true);
            } finally {
                await page.mouse.up();
            }
            await expect(row).not.toHaveClass(/ag-row-dragging/);
            await expectFullWidthOnTop(false);
        });
    }

    test('keeps legacy-theme pinned cells aligned with their headers in RTL', async ({ page }) => {
        const styles = path.join(__dirname, '../../../packages/ag-grid-community/styles');
        const css = ['ag-grid.css', 'ag-theme-quartz.css']
            .map((file) => fs.readFileSync(path.join(styles, file), 'utf8'))
            .join('\n');
        const { grid, cell, headerCell } = await mountGrid(page, {
            css,
            className: 'ag-theme-quartz',
            options: () => ({
                theme: 'legacy',
                enableRtl: true,
                columnDefs: [
                    { field: 'left', pinned: 'left', width: 120 },
                    { field: 'centre', width: 1600 },
                    { field: 'right', pinned: 'right', width: 120 },
                ],
                rowData: [{ left: 'Left', centre: 'Centre', right: 'Right' }],
            }),
        });
        await grid.locator('.ag-grid-viewport').evaluate((el) => {
            el.scrollLeft = -450;
        });
        await expect(async () => {
            for (const colId of ['left', 'right']) {
                const box = (await cell(0, colId).boundingBox())!;
                expect(box.x).toBeCloseTo((await headerCell(colId).boundingBox())!.x);
                expect(
                    await cell(0, colId).evaluate((el) => {
                        const bounds = el.getBoundingClientRect();
                        return el.contains(
                            document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
                        );
                    })
                ).toBe(true);
            }
        }).toPass();
    });

    for (const legacy of [false, true]) {
        for (const rtl of [false, true]) {
            test(`keeps centre cells aligned after resizing and repinning (${legacy ? 'legacy' : 'modern'}, ${rtl ? 'RTL' : 'LTR'})`, async ({
                page,
            }) => {
                const styles = path.join(__dirname, '../../../packages/ag-grid-community/styles');
                const css = legacy
                    ? ['ag-grid.css', 'ag-theme-quartz.css']
                          .map((file) => fs.readFileSync(path.join(styles, file), 'utf8'))
                          .join('\n')
                    : undefined;
                const { grid, cell, headerCell, withApi } = await mountGrid(page, {
                    css,
                    className: `${legacy ? 'ag-theme-quartz' : ''} ${rtl ? 'test-rtl' : ''}`,
                    options: () => ({
                        theme: document.querySelector('#myGrid')!.classList.contains('ag-theme-quartz')
                            ? 'legacy'
                            : undefined,
                        enableRtl: document.querySelector('#myGrid')!.classList.contains('test-rtl'),
                        animateRows: false,
                        rowBuffer: 0,
                        columnDefs: [
                            { field: 'left', pinned: 'left', width: 120 },
                            { field: 'centre', width: 1600 },
                            { field: 'right', pinned: 'right', width: 120 },
                        ],
                        rowData: Array.from({ length: 2000 }, (_, i) => ({
                            left: `L${i}`,
                            centre: `C${i}`,
                            right: `R${i}`,
                        })),
                    }),
                });
                for (const widths of [
                    [120, 120],
                    [180, 160],
                    [0, 0],
                    [140, 160],
                ]) {
                    await page.evaluate(([left, right]) => {
                        window.gridApi.applyColumnState({
                            state: [
                                { colId: 'left', pinned: left ? 'left' : null, ...(left && { width: left }) },
                                { colId: 'right', pinned: right ? 'right' : null, ...(right && { width: right }) },
                            ],
                        });
                    }, widths);
                    await withApi((api) => api.ensureIndexVisible(500, 'top'));
                    await expect(cell(500, 'centre')).toHaveText('C500');
                    await grid.locator('.ag-grid-viewport').evaluate((el, rtl) => {
                        el.scrollLeft = rtl ? -300 : 300;
                    }, rtl);
                    await expect(async () => {
                        const centre = (await cell(500, 'centre').boundingBox())!;
                        const header = (await headerCell('centre').boundingBox())!;
                        expect(centre.x).toBeCloseTo(header.x);
                        expect(centre.width).toBeCloseTo(header.width);
                    }).toPass();
                }
            });
        }
    }

    test('recycles pinned cells and keeps both sides aligned in RTL', async ({ page }) => {
        const { grid, cell, headerCell, withApi } = await mountGrid(page, {
            options: () => ({
                enableRtl: true,
                getRowId: ({ data }) => data.id,
                rowBuffer: 0,
                animateRows: false,
                columnDefs: [
                    { field: 'left', pinned: 'left', width: 120 },
                    { field: 'centre', width: 1600 },
                    { field: 'right', pinned: 'right', width: 120 },
                ],
                rowData: Array.from({ length: 2000 }, (_, i) => ({
                    id: `${i}`,
                    left: `L${i}`,
                    centre: `C${i}`,
                    right: `R${i}`,
                })),
                pinnedTopRowData: [{ id: 'top', left: 'Top left', centre: 'Top centre', right: 'Top right' }],
                pinnedBottomRowData: [
                    { id: 'bottom', left: 'Bottom left', centre: 'Bottom centre', right: 'Bottom right' },
                ],
            }),
        });
        const viewport = grid.locator('.ag-grid-viewport');
        const firstLeft = (await cell(0, 'left').boundingBox())!.x;
        const firstRight = (await cell(0, 'right').boundingBox())!.x;
        expect(firstLeft).toBeCloseTo((await headerCell('left').boundingBox())!.x);
        expect(firstRight).toBeCloseTo((await headerCell('right').boundingBox())!.x);
        for (const index of [500, 1200, 0]) {
            await page.evaluate((index) => window.gridApi.ensureIndexVisible(index, 'top'), index);
            await expect(cell(index, 'left')).toHaveText(`L${index}`);
            await expect(cell(index, 'right')).toHaveText(`R${index}`);
            await viewport.evaluate((el) => {
                el.scrollLeft = -450;
            });
            await expect(async () => {
                expect((await cell(index, 'left').boundingBox())!.x).toBeCloseTo(firstLeft);
                expect((await cell(index, 'right').boundingBox())!.x).toBeCloseTo(firstRight);
                expect((await cell(index, 'left').boundingBox())!.y).toBeCloseTo(
                    (await cell(index, 'centre').boundingBox())!.y
                );
            }).toPass();
            const rows = await withApi((api) => api.getRenderedNodes().length);
            await expect(grid.locator('.ag-grid-scrolling-container > .ag-pinned-left-rows > .ag-row')).toHaveCount(
                rows
            );
            await expect(grid.locator('.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row')).toHaveCount(
                rows
            );
        }
        await withApi((api) =>
            api.applyColumnState({
                state: [
                    { colId: 'left', pinned: null },
                    { colId: 'right', pinned: 'left' },
                ],
            })
        );
        await expect(grid.locator('.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row')).toHaveCount(0);
        await withApi((api) => api.ensureColumnVisible('left'));
        await expect(cell(0, 'left')).toHaveCount(1);
        await expect(cell(0, 'right')).toHaveCount(1);
        await expect(grid.locator('.ag-row[row-index="t-0"] .ag-cell[col-id="right"]')).toHaveText('Top right');
        await expect(grid.locator('.ag-row[row-index="b-0"] .ag-cell[col-id="right"]')).toHaveText('Bottom right');
    });

    test('stops row clicks when animated removal begins', async ({ page }) => {
        const { withApi } = await mountGrid(page, {
            options: () => ({
                animateRows: true,
                getRowId: ({ data }) => data.id,
                context: { clicked: [] as string[] },
                onRowClicked: ({ data, context }) => context.clicked.push(data.id),
                columnDefs: [
                    { field: 'left', pinned: 'left' },
                    { field: 'centre' },
                    { field: 'right', pinned: 'right' },
                ],
                rowData: ['a', 'b'].map((id) => ({ id, left: id, centre: id, right: id })),
            }),
        });
        const connected = await page.evaluate(() => {
            const removedCells = Array.from(document.querySelectorAll<HTMLElement>('.ag-row[row-id="a"] .ag-cell'));
            window.gridApi.applyTransaction({ remove: [window.gridApi.getRowNode('a')!.data] });
            window.gridApi.flushAllAnimationFrames();
            for (const cell of removedCells) {
                cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            }
            document
                .querySelector<HTMLElement>('.ag-row[row-id="b"] .ag-cell[col-id="centre"]')!
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            return removedCells.map((cell) => cell.isConnected);
        });
        expect(connected).toEqual([true, true, true]);
        await expect.poll(() => withApi((api) => api.getGridOption('context').clicked)).toEqual(['b']);
    });

    test('resizes rows from wrapped pinned content after a column resize', async ({ page }) => {
        const { cell, withApi } = await mountGrid(page, {
            options: () => ({
                animateRows: false,
                columnDefs: [
                    { field: 'left', pinned: 'left', width: 200, autoHeight: true, wrapText: true },
                    { field: 'centre', width: 1200 },
                    { field: 'right', pinned: 'right', width: 120 },
                ],
                rowData: [
                    { left: 'Wrapped pinned row content '.repeat(4), centre: 'First', right: 'First' },
                    { left: 'Next', centre: 'Next', right: 'Next' },
                ],
            }),
        });
        await expect(async () => {
            const first = (await cell(0, 'left').boundingBox())!;
            const next = (await cell(1, 'centre').boundingBox())!;
            expect(next.y).toBeGreaterThanOrEqual(first.y + first.height);
        }).toPass();
        const initialHeight = (await cell(0, 'left').boundingBox())!.height;
        await withApi((api) => api.setColumnWidths([{ key: 'left', newWidth: 100 }]));
        await expect(async () => {
            const first = (await cell(0, 'left').boundingBox())!;
            const centre = (await cell(0, 'centre').boundingBox())!;
            const next = (await cell(1, 'centre').boundingBox())!;
            expect(first.height).toBeGreaterThan(initialHeight);
            expect(first.y).toBeCloseTo(centre.y);
            expect(next.y).toBeGreaterThanOrEqual(first.y + first.height);
        }).toPass();
    });

    test('exposes one accessible row with left, centre and right cells after recycling', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'reads the browser accessibility tree through CDP');
        const { withApi } = await mountGrid(page, {
            options: () => ({
                ensureDomOrder: true,
                columnDefs: [
                    { field: 'left', pinned: 'left' },
                    { field: 'centre' },
                    { field: 'right', pinned: 'right' },
                ],
                rowData: Array.from({ length: 1000 }, (_, i) => ({ left: `L${i}`, centre: `C${i}`, right: `R${i}` })),
            }),
        });
        const cdp = await page.context().newCDPSession(page);
        for (const index of [0, 500]) {
            await page.evaluate((index) => window.gridApi.ensureIndexVisible(index, 'top'), index);
            await expect
                .poll(async () => {
                    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
                    const rows = nodes.filter(
                        (n) =>
                            !n.ignored && n.role?.value === 'row' && n.name?.value === `L${index} C${index} R${index}`
                    );
                    const cells = (id: string): string[] => {
                        const node = nodes.find((n) => n.nodeId === id);
                        if (node?.role?.value === 'gridcell') {
                            return [String(node.name?.value)];
                        }
                        return node?.childIds?.flatMap(cells) ?? [];
                    };
                    return rows.map((row) => cells(row.nodeId));
                })
                .toEqual([[`L${index}`, `C${index}`, `R${index}`]]);
        }
        await withApi((api) => api.applyColumnState({ state: [{ colId: 'left', pinned: null }] }));
        await expect
            .poll(async () => {
                const { nodes } = await cdp.send('Accessibility.getFullAXTree');
                return nodes.filter((n) => !n.ignored && n.role?.value === 'row' && n.name?.value === 'L500 C500 R500')
                    .length;
            })
            .toBe(1);
        await cdp.detach();
    });

    for (const fullRow of [false, true]) {
        test(`edits pinned cells and tabs across sections (full row ${fullRow})`, async ({ page }) => {
            const { cell, withApi } = await mountGrid(page, {
                options: () => ({
                    defaultColDef: { editable: true },
                    columnDefs: [
                        { field: 'left', pinned: 'left' },
                        { field: 'centre' },
                        { field: 'right', pinned: 'right' },
                    ],
                    rowData: [{ left: 'Left', centre: 'Centre', right: 'Right' }],
                }),
            });
            if (fullRow) {
                await withApi((api) => api.setGridOption('editType', 'fullRow'));
            }
            await cell(0, 'left').dblclick();
            await cell(0, 'left').locator('input').fill('Updated left');
            await page.keyboard.press('Tab');
            await expect(cell(0, 'centre').locator('input')).toBeFocused();
            await cell(0, 'centre').locator('input').fill('Updated centre');
            await page.keyboard.press('Tab');
            await expect(cell(0, 'right').locator('input')).toBeFocused();
            await cell(0, 'right').locator('input').fill('Updated right');
            await page.keyboard.press('Enter');
            expect(await withApi((api) => api.getDisplayedRowAtIndex(0)!.data)).toEqual({
                left: 'Updated left',
                centre: 'Updated centre',
                right: 'Updated right',
            });
        });
    }

    for (const legacy of [false, true]) {
        test(`keeps pinned row spans above scrolling cells (legacy ${legacy})`, async ({ page }) => {
            const { grid, withApi } = await mountGrid(page, {
                enterprise: true,
                options: () => ({
                    enableCellSpan: true,
                    suppressRowTransform: true,
                    columnDefs: [
                        { field: 'left', pinned: 'left', spanRows: true, width: 140 },
                        { field: 'centre', width: 600, colSpan: ({ node }) => (node?.rowIndex === 0 ? 2 : 1) },
                        { field: 'extra', width: 600 },
                        { field: 'right', pinned: 'right', spanRows: true, width: 140 },
                    ],
                    rowData: [
                        { left: 'Span', centre: 'One', extra: 'Extra', right: 'Span right' },
                        { left: 'Span', centre: 'Two', extra: 'Extra', right: 'Span right' },
                        { left: 'Last', centre: 'Three', extra: 'Extra', right: 'Last right' },
                    ],
                }),
            });
            if (legacy) {
                await withApi((api) =>
                    api.setGridOption('columnDefs', [
                        {
                            field: 'left',
                            pinned: 'left',
                            rowSpan: ({ node }) => (node?.rowIndex === 0 ? 2 : 1),
                            width: 140,
                        },
                        { field: 'centre', width: 1200 },
                        {
                            field: 'right',
                            pinned: 'right',
                            rowSpan: ({ node }) => (node?.rowIndex === 0 ? 2 : 1),
                            width: 140,
                        },
                    ])
                );
            }
            await grid.locator('.ag-grid-viewport').evaluate((el) => {
                el.scrollLeft = 400;
            });
            for (const column of ['left', 'right']) {
                const span = grid.locator(`[row-index="0"] .ag-cell[col-id="${column}"]`);
                await expect(span).toHaveCount(1);
                await expect(async () => {
                    const bounds = (await span.boundingBox())!;
                    const next = (await grid.locator('.ag-row[role="row"][row-index="1"]').boundingBox())!;
                    expect(bounds.y + bounds.height).toBeGreaterThanOrEqual(next.y + next.height - 1);
                    const hit = await span.evaluate((el) => {
                        const rect = el.getBoundingClientRect();
                        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.bottom - 5));
                    });
                    expect(hit).toBe(true);
                }).toPass();
                if (!legacy) {
                    const bounds = (await span.boundingBox())!;
                    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height - 5);
                    await expect(grid.locator('.ag-row-hover')).toHaveCount(0);
                }
            }
        });
    }

    test('rendered rows share pinned compositing layers', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Chrome exposes compositing layers through CDP');
        const cdp = await page.context().newCDPSession(page);
        let layerCount = 0;
        cdp.on('LayerTree.layerTreeDidChange', ({ layers }) => {
            layerCount = layers?.length ?? 0;
        });
        await cdp.send('LayerTree.enable');
        const { grid } = await mountGrid(page, {
            options: () => ({
                columnDefs: [
                    { field: 'left', pinned: 'left' },
                    { field: 'centre', width: 1500 },
                    { field: 'right', pinned: 'right' },
                ],
                rowData: Array.from({ length: 2000 }, (_, i) => ({ left: i, centre: i, right: i })),
            }),
        });
        await expect(grid.locator('.ag-row[role="row"]').first()).toBeVisible();
        await expect.poll(() => layerCount).toBeGreaterThan(0);
        await expect.poll(() => layerCount).toBeLessThan(25);
        await cdp.detach();
    });
});
