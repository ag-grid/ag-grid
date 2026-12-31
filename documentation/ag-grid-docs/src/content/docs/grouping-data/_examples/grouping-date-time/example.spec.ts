import { dragOverTo, expect, gridApiHandle, test } from '@utils/grid/test-utils';

import { GROUP_AUTO_COLUMN_ID, GROUP_HIERARCHY_COLUMN_ID_PREFIX as vcolPrefix } from 'ag-grid-community';

test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ agIdFor }) => {
        const level0GroupRowId = `row-group-${vcolPrefix}-date-year-2008`;
        const level1GroupRowId = `${level0GroupRowId}-${vcolPrefix}-date-month-08`;
        const level2GroupRowId = `${level1GroupRowId}-date-2008-08-24`;

        // Assert has grouped by date parts
        await expect(agIdFor.autoGroupCell(level0GroupRowId)).toContainText('2008 (5)', { useInnerText: true });

        // Expanding year group shows month group
        await agIdFor.groupContracted(level0GroupRowId, GROUP_AUTO_COLUMN_ID).click();
        await expect(agIdFor.autoGroupCell(level1GroupRowId)).toHaveText('08 (5)', {
            useInnerText: true,
        });

        // Expanding month group shows original group
        await agIdFor.groupContracted(level1GroupRowId, GROUP_AUTO_COLUMN_ID).click();
        await expect(agIdFor.autoGroupCell(level2GroupRowId)).toHaveText('2008-08-24 (5)', { useInnerText: true });

        // Enable pivot mode and pivot by Year
        await agIdFor.pivotModeSelect().click();
        agIdFor
            .columnSelectListItemDragHandle('Date (Year) Column')
            .dragTo(agIdFor.columnDropArea('toolbar', 'Column Labels'));

        await expect(agIdFor.headerGroupCell(`pivotGroup_${vcolPrefix}-date-year_2000_0`)).toBeVisible();

        // Then pivot by Year / Month
        agIdFor
            .columnSelectListItemDragHandle('Date (Month) Column')
            .dragTo(agIdFor.columnDropArea('toolbar', 'Column Labels'));
        const headerGroupCell = agIdFor.headerGroupCell(
            `pivotGroup_${vcolPrefix}-date-year-${vcolPrefix}-date-month_2000_0`
        );
        await expect(headerGroupCell).toBeVisible();

        // Expand column group to verify
        await headerGroupCell.locator('.ag-header-expand-icon-collapsed').click();
        await expect(
            agIdFor.headerGroupCell(`pivotGroup_${vcolPrefix}-date-year-${vcolPrefix}-date-month_2000-10_0`)
        ).toBeVisible();

        // Uncheck all columns
        await agIdFor.columnSelectListItemCheckbox('Date (Year) Column').click();
        await agIdFor.columnSelectListItemCheckbox('Date (Month) Column').click();
        await agIdFor.columnSelectListItemCheckbox('Date Column').click();

        await expect(agIdFor.columnDropArea('toolbar', 'Row Groups').locator('.ag-column-drop-cell')).toHaveCount(0);

        // Recheck all columns
        // ...in reverse order this time, checking Date should make Month/Year appear immediately, and the other checks are idempotent
        await agIdFor.columnSelectListItemCheckbox('Date Column').click();
        await expect(agIdFor.columnDropArea('toolbar', 'Row Groups').locator('.ag-column-drop-cell')).toHaveCount(3);
        await expect(agIdFor.columnSelectListItemCheckbox('Date (Month) Column')).toBeChecked();
        await expect(agIdFor.columnSelectListItemCheckbox('Date (Year) Column')).toBeChecked();
    });

    test.eachFramework('Example reordering date-part chips in the row group panel', async ({ agIdFor }) => {
        const yearTopRowId = `row-group-${vcolPrefix}-date-year-2008`;
        const monthTopRowId = `row-group-${vcolPrefix}-date-month-08`;

        // Initially grouped year -> month, so the top-level group is a year
        await expect(agIdFor.autoGroupCell(yearTopRowId)).toContainText('2008 (5)', { useInnerText: true });

        // Drag the Month chip ahead of the Year chip within the Row Groups panel
        await dragOverTo(
            agIdFor.columnDropCellDragHandle('panel', 'Row Groups', 'Date (Month)'),
            agIdFor.columnDropArea('panel', 'Row Groups').locator('.ag-column-drop-cell').first()
        );

        // The top-level group is now a month, confirming the chips are reorderable
        await expect(agIdFor.autoGroupCell(monthTopRowId)).toContainText('08', { useInnerText: true });
    });

    test.eachFramework('Example with formatted months', async ({ agIdFor, page }) => {
        const level0GroupRowId = `row-group-${vcolPrefix}-date-year-2008`;

        // Assert grid has rendered and grouped by year
        await expect(agIdFor.autoGroupCell(level0GroupRowId)).toContainText('2008 (5)', { useInnerText: true });

        // Switch to formatted month groups
        await page.locator('#formatted-month-checkbox').click();

        // Assert there are still only 3 columns being grouped on (2 virtual, one real)
        await expect(agIdFor.columnDropArea('panel', 'Row Groups').locator('.ag-column-drop-cell')).toHaveCount(3);

        // Let rows re-render
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Re-expanding year group shows _formatted_ month group this time
        await agIdFor.groupContracted(level0GroupRowId, GROUP_AUTO_COLUMN_ID).click();
        await expect(agIdFor.autoGroupCell(`${level0GroupRowId}-${vcolPrefix}-date-formattedMonth-August`)).toHaveText(
            'August (5)',
            { useInnerText: true }
        );
    });

    test.eachFramework('Example with dragging from Column List', async ({ agIdFor, page }) => {
        const level0GroupRowId = `row-group-${vcolPrefix}-date-year-2008`;

        const api = await gridApiHandle(page, '1');

        await api.evaluate((api) =>
            api.setGridOption('columnDefs', [
                {
                    field: 'date',
                    enableRowGroup: true,
                    enablePivot: true,
                    groupHierarchy: ['year', 'month'],
                },
                { field: 'country' },
                { field: 'sport' },
                { field: 'total', aggFunc: 'sum' },
            ])
        );

        const dateHandle = agIdFor.columnSelectListItemDragHandle('Date Column');
        await dragOverTo(dateHandle, agIdFor.columnDropArea('toolbar', 'Row Groups'));

        // Assert has grouped by date parts
        await expect(agIdFor.autoGroupCell(level0GroupRowId)).toContainText('2008 (5)', { useInnerText: true });
    });

    test.eachFramework('Example with rowGroupIndex', async ({ page, agIdFor }) => {
        const level0GroupRowId = `row-group-${vcolPrefix}-date-year-2008`;
        const level1GroupRowId = `${level0GroupRowId}-${vcolPrefix}-date-month-08`;
        const level2GroupRowId = `${level1GroupRowId}-date-2008-08-24`;

        const api = await gridApiHandle(page, '1');

        await api.evaluate((api) =>
            api.setGridOption('columnDefs', [
                {
                    field: 'date',
                    rowGroupIndex: 0,
                    groupHierarchy: ['year', 'month'],
                },
                { field: 'country' },
                { field: 'sport' },
                { field: 'total', aggFunc: 'sum' },
            ])
        );

        // Assert has grouped by date parts
        await expect(agIdFor.autoGroupCell(level0GroupRowId)).toContainText('2008 (5)', { useInnerText: true });

        // Expanding year group shows month group
        await agIdFor.groupContracted(level0GroupRowId, GROUP_AUTO_COLUMN_ID).click();
        await expect(agIdFor.autoGroupCell(level1GroupRowId)).toHaveText('08 (5)', {
            useInnerText: true,
        });

        // Expanding month group shows original group
        await agIdFor.groupContracted(level1GroupRowId, GROUP_AUTO_COLUMN_ID).click();
        await expect(agIdFor.autoGroupCell(level2GroupRowId)).toHaveText('2008-08-24 (5)', { useInnerText: true });
    });
});
