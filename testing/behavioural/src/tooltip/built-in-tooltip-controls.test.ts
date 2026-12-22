import { getByRole, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import {
    TestGridsManager,
    getVisibleTooltips,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';
import { expect } from 'vitest';

import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('Control tooltip scope', () => {
    const grids = new TestGridsManager({ modules: [AllEnterpriseModule] });

    beforeAll(() => installFilterLayoutMock());
    afterAll(() => uninstallFilterLayoutMock());

    afterEach(() => {
        grids.reset();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    test.each([false, true])(
        'pagination preserves additional hint content independently of its name (browser=%s)',
        async (enableBrowserTooltips) => {
            const api = await grids.createGridAndWait('pagination-labels', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 1 }, { value: 2 }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                enableControlTooltips: true,
                enableBrowserTooltips,
                tooltipShowDelay: 0,
                localeText: { nextPage: 'Next page name', tooltipNextPage: 'Next page action' },
            });
            const grid = getGridElement(api)! as HTMLElement;
            const next = getByRole(grid, 'button', { name: 'Next page name' });
            if (enableBrowserTooltips) {
                expect(next).toHaveAttribute('title', 'Next page action');
            } else {
                vi.useFakeTimers();
                next.dispatchEvent(new MouseEvent('mouseenter'));
                await vi.advanceTimersByTimeAsync(0);
                expect(getVisibleTooltips()[0]).toHaveTextContent('Next page action');
                expect(next).toHaveAccessibleName('Next page name');
                expect(next).toHaveAccessibleDescription('Next page action');
            }
            expect(getByRole(grid, 'spinbutton').closest('[title]')).toBeNull();
        }
    );

    test.each([false, true])(
        'Columns panel controls have no hints, including deferred pivot state (%s)',
        async (deferred) => {
            const api = await grids.createGridAndWait('column-controls', {
                columnDefs: [
                    {
                        headerName: 'Group',
                        children: [
                            { field: 'country', rowGroup: true },
                            { field: 'value', enableValue: true, aggFunc: 'sum' },
                        ],
                    },
                ],
                rowData: [{ country: 'Ireland', value: 1 }],
                sideBar: {
                    defaultToolPanel: 'columns',
                    toolPanels: [
                        {
                            id: 'columns',
                            labelDefault: 'Columns',
                            labelKey: 'columns',
                            iconKey: 'columns',
                            toolPanel: 'agColumnsToolPanel',
                            toolPanelParams: deferred ? { buttons: ['apply', 'cancel'] } : undefined,
                        },
                    ],
                },
                enableControlTooltips: true,
                enableBrowserTooltips: true,
                pivotMode: true,
            });
            const grid = getGridElement(api)! as HTMLElement;
            await waitFor(() => expect(grid.querySelector('.ag-column-select-column')).not.toBeNull());
            for (const selector of [
                '.ag-side-button-button',
                '.ag-pivot-mode-select',
                '.ag-column-select-header-checkbox',
                '.ag-column-select-column .ag-checkbox',
                '.ag-column-group-icons',
                '.ag-column-select-column-drag-handle',
            ]) {
                const controls = grid.querySelectorAll<HTMLElement>(selector);
                expect(controls.length, selector).toBeGreaterThan(0);
                for (const control of controls) {
                    expect(control).not.toHaveAttribute('title');
                }
            }
            expect(getVisibleTooltips()).toEqual([]);
        }
    );

    test('row selection, group chevrons, drag handles and resize handles have no control hints', async () => {
        const api = await grids.createGridAndWait('row-controls', {
            columnDefs: [
                { field: 'group', rowGroup: true, hide: true },
                { field: 'value', rowDrag: true },
            ],
            rowData: [
                { group: 'One', value: 1 },
                { group: 'One', value: 2 },
            ],
            groupDefaultExpanded: -1,
            rowSelection: { mode: 'multiRow' },
            enableControlTooltips: true,
            enableBrowserTooltips: true,
        });
        const grid = getGridElement(api)! as HTMLElement;
        for (const selector of [
            '.ag-selection-checkbox',
            '.ag-group-expanded',
            '.ag-row-drag',
            '.ag-header-cell-resize',
        ]) {
            const controls = grid.querySelectorAll<HTMLElement>(selector);
            expect(controls.length).toBeGreaterThan(0);
            for (const control of controls) {
                expect(control).not.toHaveAttribute('title');
            }
        }
    });

    test('a selection change keeping what select-all does keeps its open tooltip', async () => {
        const api = await grids.createGridAndWait('select-all-kept', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 1 }, { value: 2 }, { value: 3 }],
            rowSelection: { mode: 'multiRow' },
            enableControlTooltips: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const source = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-select-all')!;
        vi.useFakeTimers();
        source.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(0);
        const shown = getVisibleTooltips();
        expect(shown.map((element) => element.textContent)).toEqual(['Select all rows']);

        api.getDisplayedRowAtIndex(0)!.setSelected(true);
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips().map((element) => element === shown[0])).toEqual([true]);

        api.selectAll();
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips().map((element) => element.textContent)).toEqual(['Deselect all rows']);
    });

    test.each(['filtered', 'currentPage'] as const)(
        'select-all shows its %s scope and refreshes while hovered',
        async (selectAll) => {
            const api = await grids.createGridAndWait('select-all', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 1 }, { value: 2 }],
                rowSelection: { mode: 'multiRow', selectAll },
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                enableControlTooltips: true,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const source = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-select-all')!;
            const scope = selectAll === 'filtered' ? 'all filtered rows' : 'all rows on this page';
            vi.useFakeTimers();
            source.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent(`Select ${scope}`);
            api.selectAll(selectAll);
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent(`Deselect ${scope}`);
            api.deselectAll(selectAll);
            await vi.advanceTimersByTimeAsync(0);
            expect(getVisibleTooltips()[0]).toHaveTextContent(`Select ${scope}`);
        }
    );
});
