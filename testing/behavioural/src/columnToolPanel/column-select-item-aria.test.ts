import { fireEvent, getByText, waitFor } from '@testing-library/dom';
import { TestGridsManager, setNativeInputValue } from 'ag-test-utils';

import type { ColDef, ColGroupDef, GridApi, GridOptions } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

const COLUMN_DEFS: (ColDef | ColGroupDef)[] = [
    {
        headerName: 'Athlete Details',
        children: [{ field: 'athlete' }, { field: 'country', hide: true }],
    },
    {
        headerName: 'Medals',
        children: [{ field: 'gold' }, { field: 'silver' }],
    },
    {
        headerName: 'Hidden Group',
        children: [{ field: 'year', hide: true }],
    },
    { field: 'total', lockVisible: true },
];

describe('column select item ARIA', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    async function createGrid(
        options: GridOptions = {},
        toolPanelParams: Record<string, unknown> = {}
    ): Promise<{ api: GridApi; viewport: HTMLElement }> {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: COLUMN_DEFS,
            rowData: [{ athlete: 'Michael Phelps', country: 'USA', gold: 8, silver: 0, year: 2008, total: 8 }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columns',
                        toolPanel: 'agColumnsToolPanel',
                        toolPanelParams,
                    },
                ],
                defaultToolPanel: 'columns',
            },
            ...options,
        });
        const panel = await waitFor(() => {
            const el = getGridElement(api)!.querySelector<HTMLElement>('.ag-column-panel');
            expect(el).not.toBeNull();
            return el!;
        });
        return { api, viewport: await renderRows(panel) };
    }

    /** happy-dom needs a viewport height to render the virtual-list rows. */
    async function renderRows(container: Element): Promise<HTMLElement> {
        const viewport = container.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport')!;
        Object.defineProperty(viewport, 'offsetHeight', { value: 500, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));
        await waitFor(() => expect(viewport.querySelector('.ag-virtual-list-item')).not.toBeNull());
        return viewport;
    }

    /** Re-queried every time, as a refresh can replace the row elements. */
    function getRow(viewport: HTMLElement, label: string): HTMLElement {
        return getByText(viewport, label).closest<HTMLElement>('[role="treeitem"]')!;
    }

    function expectChecked(viewport: HTMLElement, expected: Record<string, string>): Promise<void> {
        return waitFor(() => {
            const actual: Record<string, string | null> = {};
            for (const label of Object.keys(expected)) {
                actual[label] = getRow(viewport, label).getAttribute('aria-checked');
            }
            expect(actual).toEqual(expected);
        });
    }

    function expectPositions(viewport: HTMLElement, expected: [string, number, number, number][]): Promise<void> {
        return waitFor(() => {
            const actual = Array.from(viewport.querySelectorAll('[role="treeitem"]'), (row) => [
                row.textContent?.trim(),
                Number(row.getAttribute('aria-level')),
                Number(row.getAttribute('aria-posinset')),
                Number(row.getAttribute('aria-setsize')),
            ]);
            expect(actual).toEqual(expected);
        });
    }

    test.each(['tool panel', 'column chooser'])('%s counts items within their parent group', async (surface) => {
        const { api, viewport: panelViewport } = await createGrid({
            columnDefs: [
                { headerName: 'Athlete', children: [{ field: 'athlete' }, { field: 'age' }, { field: 'country' }] },
                { headerName: 'Competition', children: [{ field: 'year' }, { field: 'date' }] },
                { field: 'sport' },
                {
                    headerName: 'Medals',
                    children: [{ field: 'gold' }, { field: 'silver' }, { field: 'bronze' }, { field: 'total' }],
                },
            ],
        });
        let viewport = panelViewport;
        if (surface === 'column chooser') {
            api.showColumnChooser();
            viewport = await renderRows(document.querySelector('.ag-dialog .ag-column-select')!);
        }

        await expectPositions(viewport, [
            ['Athlete', 1, 1, 4],
            ['Athlete', 2, 1, 3],
            ['Age', 2, 2, 3],
            ['Country', 2, 3, 3],
            ['Competition', 1, 2, 4],
            ['Year', 2, 1, 2],
            ['Date', 2, 2, 2],
            ['Sport', 1, 3, 4],
            ['Medals', 1, 4, 4],
            ['Gold', 2, 1, 4],
            ['Silver', 2, 2, 4],
            ['Bronze', 2, 3, 4],
            ['Total', 2, 4, 4],
        ]);
    });

    test('nested groups keep their sibling counts through collapse and expansion', async () => {
        const { api, viewport } = await createGrid({
            columnDefs: [
                {
                    headerName: 'Results',
                    groupId: 'results',
                    children: [
                        { field: 'athlete' },
                        { headerName: 'Medals', groupId: 'medals', children: [{ field: 'gold' }, { field: 'silver' }] },
                    ],
                },
                { headerName: 'Location', children: [{ field: 'country' }] },
                { field: 'total' },
            ],
        });
        const expanded: [string, number, number, number][] = [
            ['Results', 1, 1, 3],
            ['Athlete', 2, 1, 2],
            ['Medals', 2, 2, 2],
            ['Gold', 3, 1, 2],
            ['Silver', 3, 2, 2],
            ['Location', 1, 2, 3],
            ['Country', 2, 1, 1],
            ['Total', 1, 3, 3],
        ];
        await expectPositions(viewport, expanded);

        const panel = api.getToolPanelInstance('columns')!;
        panel.collapseColumnGroups(['medals']);
        await expectPositions(
            viewport,
            expanded.filter(([name]) => name !== 'Gold' && name !== 'Silver')
        );
        panel.collapseColumnGroups(['results']);
        await expectPositions(viewport, [
            ['Results', 1, 1, 3],
            ['Location', 1, 2, 3],
            ['Country', 2, 1, 1],
            ['Total', 1, 3, 3],
        ]);
        panel.expandColumnGroups();
        await expectPositions(viewport, expanded);
    });

    test('search counts matching siblings and restores counts when cleared', async () => {
        const { api, viewport } = await createGrid();
        const input = getGridElement(api)!.querySelector<HTMLInputElement>(
            '.ag-column-select-header-filter-wrapper input'
        )!;
        setNativeInputValue(input, 'gold');
        await expectPositions(viewport, [
            ['Medals', 1, 1, 1],
            ['Gold', 2, 1, 1],
        ]);
        setNativeInputValue(input, 'medals');
        await expectPositions(viewport, [
            ['Medals', 1, 1, 1],
            ['Gold', 2, 1, 2],
            ['Silver', 2, 2, 2],
        ]);
        setNativeInputValue(input, 'no match');
        await expectPositions(viewport, []);
        setNativeInputValue(input, '');
        await expectPositions(viewport, [
            ['Athlete Details', 1, 1, 4],
            ['Athlete', 2, 1, 2],
            ['Country', 2, 2, 2],
            ['Medals', 1, 2, 4],
            ['Gold', 2, 1, 2],
            ['Silver', 2, 2, 2],
            ['Hidden Group', 1, 3, 4],
            ['Year', 2, 1, 1],
            ['Total', 1, 4, 4],
        ]);
    });

    test('keyboard navigation follows flat row order while ARIA positions follow siblings', async () => {
        const { viewport } = await createGrid();
        getRow(viewport, 'Gold').focus();

        for (const [key, label] of [
            ['ArrowDown', 'Silver'],
            ['ArrowDown', 'Hidden Group'],
            ['ArrowUp', 'Silver'],
            ['Home', 'Athlete Details'],
            ['End', 'Total'],
            ['ArrowUp', 'Year'],
        ]) {
            fireEvent.keyDown(document.activeElement!, { key });
            await waitFor(() => expect(document.activeElement).toBe(getRow(viewport, label)));
        }
    });

    test('suppressed items are excluded but hidden columns still count', async () => {
        const { viewport } = await createGrid({
            columnDefs: [
                {
                    headerName: 'Details',
                    children: [
                        { field: 'athlete', hide: true },
                        { field: 'country', suppressColumnsToolPanel: true },
                        { field: 'age' },
                    ],
                },
                { headerName: 'Suppressed', suppressColumnsToolPanel: true, children: [{ field: 'gold' }] },
                { field: 'sport', suppressColumnsToolPanel: true },
                { field: 'total' },
            ],
        });
        await expectPositions(viewport, [
            ['Details', 1, 1, 2],
            ['Athlete', 2, 1, 2],
            ['Age', 2, 2, 2],
            ['Total', 1, 2, 2],
        ]);
    });

    test('positions follow reordering, new column definitions and custom layouts', async () => {
        const { api, viewport } = await createGrid({
            columnDefs: [{ field: 'athlete' }, { field: 'country' }, { field: 'total' }],
        });
        await expectPositions(viewport, [
            ['Athlete', 1, 1, 3],
            ['Country', 1, 2, 3],
            ['Total', 1, 3, 3],
        ]);
        api.moveColumns(['total'], 0);
        await expectPositions(viewport, [
            ['Total', 1, 1, 3],
            ['Athlete', 1, 2, 3],
            ['Country', 1, 3, 3],
        ]);
        api.setGridOption('columnDefs', [
            { field: 'athlete' },
            { field: 'country' },
            { field: 'total' },
            { field: 'gold' },
        ]);
        await expectPositions(viewport, [
            ['Athlete', 1, 1, 4],
            ['Country', 1, 2, 4],
            ['Total', 1, 3, 4],
            ['Gold', 1, 4, 4],
        ]);
        api.getToolPanelInstance('columns')!.setColumnLayout([
            { headerName: 'Custom', children: [{ colId: 'gold' }, { colId: 'athlete' }] },
            { colId: 'country' },
        ]);
        await expectPositions(viewport, [
            ['Custom', 1, 1, 2],
            ['Gold', 2, 1, 2],
            ['Athlete', 2, 2, 2],
            ['Country', 1, 2, 2],
        ]);
    });

    test('columns and groups expose checked, unchecked and mixed states', async () => {
        const { viewport } = await createGrid();

        await expectChecked(viewport, {
            Athlete: 'true',
            Country: 'false',
            'Athlete Details': 'mixed',
            Medals: 'true',
            'Hidden Group': 'false',
            Total: 'true',
        });
    });

    test('Space on the focused item updates its state and its group state', async () => {
        const { api, viewport } = await createGrid();

        const athlete = getRow(viewport, 'Athlete');
        athlete.focus();
        fireEvent.keyDown(athlete, { key: ' ' });
        fireEvent.keyUp(athlete, { key: ' ' });
        await expectChecked(viewport, { Athlete: 'false', 'Athlete Details': 'false' });
        expect(api.getColumn('athlete')!.isVisible()).toBe(false);

        const group = getRow(viewport, 'Athlete Details');
        group.focus();
        fireEvent.keyDown(group, { key: ' ' });
        fireEvent.keyUp(group, { key: ' ' });
        await expectChecked(viewport, { Athlete: 'true', Country: 'true', 'Athlete Details': 'true' });
    });

    test('checkbox and label clicks give the same state and leave focus on the item', async () => {
        const { viewport } = await createGrid();

        for (const label of ['Gold', 'Silver']) {
            const row = getRow(viewport, label);
            const mouseDown = fireEvent.mouseDown(row.querySelector('input')!);
            expect(mouseDown).toBe(false);
            expect(document.activeElement).toBe(row);
        }

        fireEvent.click(getRow(viewport, 'Gold').querySelector('input')!);
        fireEvent.click(getByText(viewport, 'Silver'));

        await expectChecked(viewport, { Gold: 'false', Silver: 'false', Medals: 'false' });
    });

    test('changes made outside the panel update the state, including locked columns', async () => {
        const { api, viewport } = await createGrid();

        api.setColumnsVisible(['gold', 'total'], false);

        await expectChecked(viewport, { Gold: 'false', Medals: 'mixed', Total: 'false' });
    });

    test('in pivot mode the state follows whether the column has a function', async () => {
        const { api, viewport } = await createGrid({
            defaultColDef: { enableRowGroup: true, enableValue: true, enablePivot: true },
        });
        api.setGridOption('pivotMode', true);

        await expectChecked(viewport, { Athlete: 'false', Gold: 'false' });

        api.setRowGroupColumns(['athlete']);

        await expectChecked(viewport, { Athlete: 'true', Gold: 'false' });
    });

    test('with an Apply button the state follows the staged change', async () => {
        const { api, viewport } = await createGrid({}, { buttons: ['apply', 'cancel'] });

        const athlete = getRow(viewport, 'Athlete');
        athlete.focus();
        fireEvent.keyDown(athlete, { key: ' ' });
        fireEvent.keyUp(athlete, { key: ' ' });

        await expectChecked(viewport, { Athlete: 'false' });
        expect(api.getColumn('athlete')!.isVisible()).toBe(true);
    });

    test('Choose Columns dialog items expose the same state', async () => {
        const { api } = await createGrid();
        api.showColumnChooser();

        const dialog = await waitFor(() => {
            const el = document.querySelector('.ag-dialog .ag-column-select');
            expect(el).not.toBeNull();
            return el!;
        });
        const viewport = await renderRows(dialog);

        await expectChecked(viewport, { Athlete: 'true', Country: 'false', 'Athlete Details': 'mixed' });
    });
});
