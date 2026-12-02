import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test('column selection keeps sibling positions when virtualised rows are recreated', async ({ page }) => {
    const { grid } = await mountGrid(page, {
        enterprise: true,
        height: 350,
        options: () => ({
            columnDefs: [
                {
                    headerName: 'Grouped columns',
                    children: Array.from({ length: 60 }, (_, index) => ({
                        field: `column${index}`,
                        headerName: `Column ${String(index).padStart(2, '0')}`,
                    })),
                },
                { field: 'sport' },
            ],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columns',
                        toolPanel: 'agColumnsToolPanel',
                        toolPanelParams: {
                            suppressRowGroups: true,
                            suppressValues: true,
                            suppressPivots: true,
                            suppressPivotMode: true,
                        },
                    },
                ],
                defaultToolPanel: 'columns',
            },
            rowData: [],
        }),
    });
    const rows = grid.locator('.ag-column-select-list').getByRole('treeitem');
    const group = rows.filter({ has: page.getByText('Grouped columns', { exact: true }) });
    const firstColumn = rows.filter({ has: page.getByText('Column 00', { exact: true }) });
    const lastColumn = rows.filter({ has: page.getByText('Column 59', { exact: true }) });
    const sport = rows.filter({ has: page.getByText('Sport', { exact: true }) });

    await expect(firstColumn).toHaveAttribute('aria-posinset', '1');
    await expect(firstColumn).toHaveAttribute('aria-setsize', '60');
    await expect(lastColumn).toHaveCount(0);

    await group.focus();
    await group.press('End');
    await expect(sport).toBeFocused();
    await expect(sport).toHaveAttribute('aria-level', '1');
    await expect(sport).toHaveAttribute('aria-posinset', '2');
    await expect(sport).toHaveAttribute('aria-setsize', '2');
    await sport.press('ArrowUp');
    await expect(lastColumn).toBeFocused();
    await expect(lastColumn).toHaveAttribute('aria-level', '2');
    await expect(lastColumn).toHaveAttribute('aria-posinset', '60');
    await expect(lastColumn).toHaveAttribute('aria-setsize', '60');
    await expect(firstColumn).toHaveCount(0);

    await lastColumn.press('Home');
    await expect(group).toBeFocused();
    await expect(firstColumn).toHaveAttribute('aria-posinset', '1');
    await expect(firstColumn).toHaveAttribute('aria-setsize', '60');
});
