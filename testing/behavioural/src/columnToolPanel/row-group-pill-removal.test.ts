import { findByRole, fireEvent, getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('removing a row group from the drop-zone pill', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => gridMgr.reset());

    const pillTexts = (api: GridApi): (string | null)[] =>
        Array.from(
            getGridElement(api)!.querySelectorAll('.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell-text')
        ).map((el) => el.textContent);

    const removeViaChipMenu = async (api: GridApi, index: number): Promise<void> => {
        const chip = getGridElement(api)!.querySelectorAll<HTMLElement>(
            '.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell'
        )[index];
        if (!chip) {
            throw new Error(`no chip at index ${index}`);
        }
        chip.focus();
        fireEvent.contextMenu(chip);
        const menu = await findByRole(getGridElement(api) as HTMLElement, 'menu');
        await userEvent.click(getByRole(menu, 'menuitem', { name: 'Remove Field' }));
    };

    test('a groupHierarchy date part is removed by Remove Field in its chip menu', async () => {
        const api = await gridMgr.createGridAndWait('hierarchy-pill-removal', {
            columnDefs: [
                { field: 'date', rowGroup: true, enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                { field: 'country' },
                { field: 'total', aggFunc: 'sum' },
            ],
            rowGroupPanelShow: 'always',
            rowData: [
                { date: '2008-08-24', country: 'United States', total: 8 },
                { date: '2004-08-29', country: 'United States', total: 8 },
                { date: '2000-10-01', country: 'Romania', total: 6 },
            ],
        });
        await waitFor(() => expect(pillTexts(api)).toEqual(['Date (Year)', 'Date (Month)', 'Date']));

        await removeViaChipMenu(api, 0);

        await waitFor(() => expect(pillTexts(api)).toEqual(['Date (Month)', 'Date']));
        expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);
    });

    test('DELETE on a chip removes it without sorting', async () => {
        const api = await gridMgr.createGridAndWait('delete-pill-removal', {
            columnDefs: [
                { field: 'country', rowGroup: true, enableRowGroup: true },
                { field: 'year', rowGroup: true, enableRowGroup: true },
                { field: 'total', aggFunc: 'sum' },
            ],
            rowGroupPanelShow: 'always',
            rowData: [{ country: 'United States', year: 2008, total: 8 }],
        });
        await waitFor(() => expect(pillTexts(api)).toEqual(['Country', 'Year']));

        const chip = getGridElement(api)!.querySelector<HTMLElement>(
            '.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell'
        )!;
        chip.focus();
        await userEvent.keyboard('{Delete}');

        await waitFor(() => expect(pillTexts(api)).toEqual(['Year']));
        expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['year']);
        expect(api.getColumnState().find((state) => state.colId === 'country')?.sort ?? null).toBeNull();
    });

    test('Remove Field never falls through to a sort, even when a column callback throws', async () => {
        // The removed group column becomes visible again; its valueFormatter throws when it is drawn.
        const errors: (string | undefined)[] = [];
        let formatterThrows = false;
        const swallowError = (event: ErrorEvent) => {
            errors.push(event.error?.message ?? event.message);
            event.preventDefault();
        };
        window.addEventListener('error', swallowError);
        try {
            const api = await gridMgr.createGridAndWait('object-data-pill-removal', {
                columnDefs: [
                    {
                        field: 'athlete',
                        rowGroup: true,
                        hide: true,
                        keyCreator: (params) => params.value.id,
                        valueFormatter: (params) => {
                            if (formatterThrows) {
                                throw new Error('formatter failed');
                            }
                            return params.value.name;
                        },
                    },
                    { field: 'country' },
                    { field: 'year' },
                ],
                rowGroupPanelShow: 'always',
                rowData: [
                    { athlete: { id: 1, name: 'Michael Phelps' }, country: 'United States', year: 2008 },
                    { athlete: { id: 2, name: 'Julian Weber' }, country: 'Romania', year: 2000 },
                ],
            });
            await waitFor(() => expect(pillTexts(api)).toEqual(['Athlete']));
            expect(errors).toEqual([]);

            formatterThrows = true;
            try {
                await removeViaChipMenu(api, 0);
            } catch (error) {
                // happy-dom rethrows a listener's exception straight out of dispatchEvent, where jsdom
                // reports it as a window 'error' event instead. Record it the same way either way.
                errors.push((error as Error).message);
            }

            // The formatter must actually have thrown, or the test would pass without exercising the fix.
            await waitFor(() => expect(errors).toContain('formatter failed'));
            expect(api.getColumnState().find((state) => state.colId === 'athlete')?.sort ?? null).toBeNull();
            expect(api.getRowGroupColumns()).toEqual([]);
            expect(pillTexts(api)).toEqual([]);
        } finally {
            window.removeEventListener('error', swallowError);
        }
    });
});
