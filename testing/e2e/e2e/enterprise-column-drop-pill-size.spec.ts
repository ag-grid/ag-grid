import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountThemedGrid } from '../src/mountThemedGrid';

interface PillSize {
    width: number;
    height: number;
    clipped: boolean;
}

function pillSizes(pills: Locator): Promise<PillSize[]> {
    return pills.evaluateAll((elements) =>
        elements.map((el) => {
            const { width, height } = el.getBoundingClientRect();
            return {
                width,
                height,
                clipped: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
            };
        })
    );
}

function scrollsVertically(list: Locator): Promise<boolean> {
    return list.evaluate((el) => el.scrollHeight > el.clientHeight);
}

for (const legacy of [false, true]) {
    test.describe(legacy ? 'legacy Quartz theme' : 'Theming API', () => {
        test('a crowded Values zone scrolls while its pills keep their full height', async ({ page }) => {
            const { grid } = await mountThemedGrid(page, legacy, {
                enterprise: true,
                height: 400,
                options: () => ({
                    theme: window.legacyTheme ? 'legacy' : undefined,
                    sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
                    columnDefs: [
                        { field: 'country', rowGroup: true },
                        ...['gold', 'silver', 'bronze', 'total', 'points', 'medals', 'entries', 'finals'].map(
                            (field) => ({ field, aggFunc: 'sum' })
                        ),
                    ],
                    rowData: [],
                }),
            });
            const zones = grid.locator('.ag-column-drop-vertical');
            const rowGroups = zones.filter({ hasText: 'Row Groups' });
            const values = zones.filter({ hasText: 'Values' });
            await expect(values.locator('.ag-column-drop-cell')).toHaveCount(8);

            const [uncrowded] = await pillSizes(rowGroups.locator('.ag-column-drop-cell'));
            expect(await scrollsVertically(values.locator('.ag-column-drop-vertical-list'))).toBe(true);
            for (const pill of await pillSizes(values.locator('.ag-column-drop-cell'))) {
                expect(pill.clipped).toBe(false);
                expect(pill.height).toBeCloseTo(uncrowded.height, 0);
            }
        });

        test('pills clip their contents to the rounded border without shrinking', async ({ page }) => {
            const { grid } = await mountThemedGrid(page, legacy, {
                enterprise: true,
                options: () => ({
                    theme: window.legacyTheme ? 'legacy' : undefined,
                    rowGroupPanelShow: 'always',
                    columnDefs: [{ field: 'country', rowGroup: true }],
                    rowData: [],
                }),
            });
            const pill = grid.locator('.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell');
            await expect(pill).toBeVisible();

            const style = await pill.evaluate((el) => {
                const { overflow, flexShrink } = getComputedStyle(el);
                return { overflow, flexShrink };
            });
            expect(style).toEqual({ overflow: 'hidden', flexShrink: '0' });
        });
    });
}
