import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout, isAgHtmlElementVisible } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import {
    CellSpanModule,
    CellStyleModule,
    ClientSideRowModelModule,
    ExternalFilterModule,
    GridStateModule,
    QuickFilterModule,
    RenderApiModule,
    RowAutoHeightModule,
    RowStyleModule,
    TextFilterModule,
    enableDevValidations,
} from 'ag-grid-community';

describe('CSRM loading rows', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            CellSpanModule,
            CellStyleModule,
            GridStateModule,
            QuickFilterModule,
            RenderApiModule,
            RowAutoHeightModule,
            RowStyleModule,
            TextFilterModule,
        ],
    });
    const columnDefs = [{ field: 'athlete' }, { field: 'country' }];

    afterEach(() => gridsManager.reset());

    function hasLoadingOverlay(): boolean {
        return isAgHtmlElementVisible(document.querySelector('.ag-overlay-loading-center'));
    }

    test.each([false, undefined])('loadingRows does not start loading when loading=%s', async (loading) => {
        const rowData = [{ athlete: 'Michael Phelps', country: 'United States' }];
        const api = gridsManager.createGrid('myGrid', { columnDefs, rowData, loading, loadingRows: true });

        api.setGridOption('loadingRows', { rowCount: 4 });
        expect(api.getDisplayedRowCount()).toBe(1);
        expect(api.getDisplayedRowAtIndex(0)?.data).toBe(rowData[0]);
        expect(hasLoadingOverlay()).toBe(false);

        api.setGridOption('loading', true);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(4));
        expect(api.getDisplayedRowAtIndex(0)?.stub).toBe(true);
        expect(hasLoadingOverlay()).toBe(false);

        api.setGridOption('loading', false);
        await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.data).toBe(rowData[0]));
        api.setGridOption('loading', true);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(4));
        expect(api.getDisplayedRowAtIndex(0)?.stub).toBe(true);
    });

    test('loadingRows preserves the automatic initial overlay until loading is explicitly enabled', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs, loadingRows: true });

        expect(hasLoadingOverlay()).toBe(true);
        expect(api.getDisplayedRowCount()).toBe(0);
        api.setGridOption('loading', true);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));
        expect(hasLoadingOverlay()).toBe(false);
    });

    test('loadingRows switches the overlay before asynchronous columns start the row model', async () => {
        const api = gridsManager.createGrid('myGrid', { loading: true });
        expect(hasLoadingOverlay()).toBe(true);

        api.setGridOption('loadingRows', { rowCount: 3 });
        expect(hasLoadingOverlay()).toBe(false);
        api.setGridOption('loadingRows', false);
        expect(hasLoadingOverlay()).toBe(true);
        api.setGridOption('loadingRows', true);
        expect(hasLoadingOverlay()).toBe(false);

        api.setGridOption('columnDefs', columnDefs);
        await waitFor(() => expect(document.querySelectorAll('.ag-row-loading')).toHaveLength(10));
    });

    test('batched loading and loadingRows updates apply together', async () => {
        const rowData = [{ athlete: 'Usain Bolt', country: 'Jamaica' }];
        const api = gridsManager.createGrid('myGrid', { columnDefs, rowData, loading: false });

        api.updateGridOptions({ loading: true, loadingRows: { rowCount: 3 } });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
        expect(api.getDisplayedRowAtIndex(0)?.stub).toBe(true);
        expect(hasLoadingOverlay()).toBe(false);

        api.updateGridOptions({ loading: false, loadingRows: { rowCount: 5 } });
        await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.data).toBe(rowData[0]));
        expect(hasLoadingOverlay()).toBe(false);
        api.setGridOption('loading', true);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(5));
    });

    test('loading and rowHeight set in one call lay the rows out at the new height', async () => {
        const rowData = [
            { athlete: 'Michael Phelps', country: 'United States' },
            { athlete: 'Usain Bolt', country: 'Jamaica' },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData,
            loading: false,
            loadingRows: { rowCount: 3 },
        });
        // each displayed row as loading or its athlete, with its top and height
        const layout = (): string[] => {
            const rows: string[] = [];
            for (let i = 0, count = api.getDisplayedRowCount(); i < count; ++i) {
                const node = api.getDisplayedRowAtIndex(i)!;
                rows.push(`${node.data?.athlete ?? 'loading'} ${node.rowTop}/${node.rowHeight}`);
            }
            return rows;
        };

        api.updateGridOptions({ loading: true, rowHeight: 50 });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
        expect(layout()).toEqual(['loading 0/50', 'loading 50/50', 'loading 100/50']);

        api.updateGridOptions({ loading: false, rowHeight: 40 });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        expect(layout()).toEqual(['Michael Phelps 0/40', 'Usain Bolt 40/40']);
    });

    test('loading rows display ten skeleton rows instead of the loading overlay by default', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            loading: true,
            loadingRows: true,
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));

        expect(hasLoadingOverlay()).toBe(false);
        for (let i = 0; i < 10; ++i) {
            const row = api.getDisplayedRowAtIndex(i)!;
            expect(row.stub).toBe(true);
            expect(row.data).toBeUndefined();
            expect(row.selectable).toBe(false);
        }
        expect(document.querySelector('.ag-row-loading')).not.toBeNull();
        await waitFor(() => expect(document.querySelector('.ag-skeleton-effect')).not.toBeNull());
    });

    test('rowCount configures the number of loading rows', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            loading: true,
            loadingRows: { rowCount: 3 },
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
        expect(api.getDisplayedRowAtIndex(2)?.stub).toBe(true);
        expect(api.getDisplayedRowAtIndex(3)).toBeUndefined();
    });

    test('real rows are retained while loading and restored when loading finishes', async () => {
        const rowData = [
            { athlete: 'Michael Phelps', country: 'United States' },
            { athlete: 'Usain Bolt', country: 'Jamaica' },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData,
            loading: true,
            loadingRows: { rowCount: 3 },
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
        const visited: unknown[] = [];
        api.forEachNode((node) => visited.push(node.data));
        expect(visited).toEqual(rowData);

        api.setGridOption('loading', false);

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        expect(api.getDisplayedRowAtIndex(0)?.data).toBe(rowData[0]);
        expect(api.getDisplayedRowAtIndex(1)?.data).toBe(rowData[1]);
        expect(document.querySelector('.ag-row-loading')).toBeNull();
    });

    test('loading options update the row count and switch to the overlay', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            loading: true,
            loadingRows: { rowCount: 2 },
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));

        api.setGridOption('loadingRows', { rowCount: 4 });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(4));

        api.setGridOption('loadingRows', false);
        await waitFor(() => expect(hasLoadingOverlay()).toBe(true));
        expect(api.getDisplayedRowCount()).toBe(0);

        api.setGridOption('loadingRows', true);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));
        expect(hasLoadingOverlay()).toBe(false);
        api.setGridOption('loadingRows', {});
        expect(api.getDisplayedRowCount()).toBe(10);
        api.setGridOption('loadingRows', { rowCount: 1 });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));
        api.setGridOption('loadingRows', undefined);
        await waitFor(() => expect(hasLoadingOverlay()).toBe(true));
        expect(api.getDisplayedRowCount()).toBe(0);
    });

    test('loading=true continues to display the loading overlay', () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs, loading: true });

        expect(api.getDisplayedRowCount()).toBe(0);
        expect(hasLoadingOverlay()).toBe(true);
    });

    test('loading rows use the configured loading cell renderer', async () => {
        gridsManager.createGrid('myGrid', {
            columnDefs,
            loading: true,
            loadingRows: { rowCount: 2 },
            defaultColDef: {
                loadingCellRenderer: () => 'Waiting for data',
            },
        });

        await waitFor(() =>
            expect(
                [...document.querySelectorAll('.ag-cell')].some((cell) => cell.textContent === 'Waiting for data')
            ).toBe(true)
        );
        expect(document.querySelector('.ag-skeleton-effect')).toBeNull();
    });

    test('loading rows do not fire firstDataRendered or invoke getRowHeight with missing data', async () => {
        const rowData = [{ athlete: 'Michael Phelps', country: 'United States' }];
        const rowHeightData: unknown[] = [];
        let firstDataRenderedCount = 0;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            loading: true,
            loadingRows: true,
            getRowHeight: (params) => {
                rowHeightData.push(params.data);
                return 30;
            },
            onFirstDataRendered: () => ++firstDataRenderedCount,
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));
        expect(firstDataRenderedCount).toBe(0);
        expect(rowHeightData).toEqual([]);

        api.updateGridOptions({ rowData, loading: false });

        await waitFor(() => expect(firstDataRenderedCount).toBe(1));
        expect(rowHeightData.length).toBeGreaterThan(0);
        expect(rowHeightData.every((data) => data === rowData[0])).toBe(true);
    });

    test('loading rows do not invoke regular value or row callbacks with missing data', async () => {
        const callsWithMissingData = {
            valueGetter: 0,
            valueFormatter: 0,
            cellStyle: 0,
            cellClass: 0,
            cellClassRules: 0,
            getRowStyle: 0,
            getRowClass: 0,
            rowClassRules: 0,
            isFullWidthRow: 0,
            processRowPostCreate: 0,
            getBusinessKeyForNode: 0,
        };
        const noCallsWithMissingData = { ...callsWithMissingData };
        const makeCallbackColumnDefs = (): ColDef[] => [
            {
                colId: 'total',
                valueGetter: (params) => {
                    if (!params.data) {
                        callsWithMissingData.valueGetter++;
                        return undefined;
                    }
                    return params.data.price * params.data.quantity;
                },
                valueFormatter: (params) => {
                    if (!params.data) {
                        callsWithMissingData.valueFormatter++;
                    }
                    return String(params.value);
                },
                cellStyle: (params) => {
                    if (!params.data) {
                        callsWithMissingData.cellStyle++;
                    }
                    return undefined;
                },
                cellClass: (params) => {
                    if (!params.data) {
                        callsWithMissingData.cellClass++;
                    }
                    return undefined;
                },
                cellClassRules: {
                    error: (params) => {
                        if (!params.data) {
                            callsWithMissingData.cellClassRules++;
                        }
                        return false;
                    },
                },
            },
        ];
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: { rowCount: 2 },
            columnDefs: makeCallbackColumnDefs(),
            getRowStyle: (params) => {
                if (!params.data) {
                    callsWithMissingData.getRowStyle++;
                }
                return undefined;
            },
            getRowClass: (params) => {
                if (!params.data) {
                    callsWithMissingData.getRowClass++;
                }
                return undefined;
            },
            rowClassRules: {
                error: (params) => {
                    if (!params.data) {
                        callsWithMissingData.rowClassRules++;
                    }
                    return false;
                },
            },
            isFullWidthRow: (params) => {
                if (!params.rowNode.data) {
                    callsWithMissingData.isFullWidthRow++;
                }
                return false;
            },
            processRowPostCreate: (params) => {
                if (!params.node.data) {
                    callsWithMissingData.processRowPostCreate++;
                }
            },
            getBusinessKeyForNode: (node) => {
                if (!node.data) {
                    callsWithMissingData.getBusinessKeyForNode++;
                }
                return node.data?.id;
            },
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        expect(callsWithMissingData).toEqual(noCallsWithMissingData);

        api.refreshCells({ force: true });
        expect(callsWithMissingData).toEqual(noCallsWithMissingData);

        api.setGridOption('columnDefs', makeCallbackColumnDefs());
        await asyncSetTimeout(0);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        expect(callsWithMissingData).toEqual(noCallsWithMissingData);
    });

    test('loading rows cannot be converted into full-width application rows', async () => {
        let fullWidthRendererCalls = 0;
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: { rowCount: 2 },
            columnDefs,
            isFullWidthRow: (params) => params.rowNode.data == null,
            fullWidthCellRenderer: () => {
                fullWidthRendererCalls++;
                return 'Application full-width row';
            },
        });

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        expect(fullWidthRendererCalls).toBe(0);
        await waitFor(() => expect(document.querySelector('.ag-skeleton-effect')).not.toBeNull());
    });

    test('the first rowData update uses the initial-data path and fires rowCountReady', async () => {
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: true,
            columnDefs,
            getRowId: ({ data }) => data.id,
        });
        let rowCountReady = 0;
        api.addEventListener('rowCountReady' as any, () => rowCountReady++);

        api.setGridOption('rowData', [{ id: 'michael-phelps', athlete: 'Michael Phelps' }]);

        await waitFor(() => expect(rowCountReady).toBe(1));
        api.setGridOption('loading', false);
        await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.data?.athlete).toBe('Michael Phelps'));
    });

    test('loading rows use the configured numeric row height', async () => {
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: { rowCount: 2 },
            columnDefs,
            rowHeight: 60,
        });

        await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.rowHeight).toBe(60));

        api.setGridOption('rowHeight', 72);
        await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.rowHeight).toBe(72));
    });

    test('loading rows wait for asynchronous column definitions without showing the no-rows overlay', async () => {
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: true,
        });

        expect(isAgHtmlElementVisible(document.querySelector('.ag-overlay-no-rows-center'))).toBe(false);

        api.setGridOption('columnDefs', columnDefs);
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));
        expect(document.querySelector('.ag-row-loading')).not.toBeNull();
    });

    test('imperative overlay calls do not stack a loading overlay over loading rows', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [99, 308] });
        const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const api = gridsManager.createGrid('myGrid', {
                loading: true,
                loadingRows: { rowCount: 2 },
                columnDefs,
            });
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));

            api.showLoadingOverlay();
            expect(hasLoadingOverlay()).toBe(false);

            api.hideOverlay();
            expect(consoleWarnSpy).toHaveBeenCalledWith(
                'AG Grid: warning #99',
                'Since v32, `api.hideOverlay()` does not hide the loading UI when the `loading` grid option is set. Set `loading=false` instead.',
                expect.any(String)
            );
            expect(hasLoadingOverlay()).toBe(false);
            expect(api.getDisplayedRowCount()).toBe(2);
        } finally {
            consoleWarnSpy.mockRestore();
        }
    });

    test('auto-height cells do not measure loading rows or call getRowHeight with missing data', async () => {
        let getRowHeightCallsWithMissingData = 0;
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: { rowCount: 2 },
            columnDefs: [{ field: 'athlete', autoHeight: true }],
            getRowHeight: (params) => {
                if (!params.data) {
                    getRowHeightCallsWithMissingData++;
                }
                return 60;
            },
        });

        await waitFor(() => expect(document.querySelector('.ag-skeleton-effect')).not.toBeNull());
        for (let i = 0; i < 6; ++i) {
            await asyncSetTimeout(0);
        }

        expect(getRowHeightCallsWithMissingData).toBe(0);
        expect(api.getDisplayedRowCount()).toBe(2);
    });

    test('row spanning does not merge or evaluate loading rows', async () => {
        const api = gridsManager.createGrid('myGrid', {
            loading: true,
            loadingRows: { rowCount: 3 },
            enableCellSpan: true,
            columnDefs: [{ field: 'athlete', spanRows: true }],
        });

        await waitFor(() =>
            expect(document.querySelectorAll('.ag-cell[col-id="athlete"] .ag-skeleton-effect')).toHaveLength(3)
        );
        expect(api.getDisplayedRowCount()).toBe(3);
    });

    describe('loading and rowData set in one call, in either key order', () => {
        const rowData = [
            { athlete: 'Usain Bolt', country: 'Jamaica' },
            { athlete: 'Michael Phelps', country: 'United States' },
        ];
        const shown = (api: GridApi) => ({
            count: api.getDisplayedRowCount(),
            stub: !!api.getDisplayedRowAtIndex(0)?.stub,
            first: api.getDisplayedRowAtIndex(0)?.data?.athlete,
            overlay: hasLoadingOverlay(),
        });

        test.each([true, false])(
            'loading rows replaced by the rows loaded with them (rowData first: %s)',
            async (rowDataFirst) => {
                const api = gridsManager.createGrid('myGrid', { columnDefs, loading: true, loadingRows: true });
                await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));

                api.updateGridOptions(rowDataFirst ? { rowData, loading: false } : { loading: false, rowData });
                await asyncSetTimeout(0);

                expect(shown(api)).toEqual({ count: 2, stub: false, first: 'Usain Bolt', overlay: false });
            }
        );

        test.each([true, false])(
            'loading rows shown over rows loaded with them, then the rows (rowData first: %s)',
            async (rowDataFirst) => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    rowData: [{ athlete: 'A', country: 'B' }],
                });
                await asyncSetTimeout(0);

                const loading = { loading: true, loadingRows: { rowCount: 3 } };
                api.updateGridOptions(rowDataFirst ? { rowData, ...loading } : { ...loading, rowData });
                await asyncSetTimeout(0);
                const whileLoading = shown(api);
                api.setGridOption('loading', false);
                await asyncSetTimeout(0);

                expect({ whileLoading, loaded: shown(api) }).toEqual({
                    whileLoading: { count: 3, stub: true, first: undefined, overlay: false },
                    loaded: { count: 2, stub: false, first: 'Usain Bolt', overlay: false },
                });
            }
        );

        test.each([true, false])(
            'loading changed in one call with rowData by id raises one modelUpdated, neither kept nor animated (rowData first: %s)',
            async (rowDataFirst) => {
                const updates: string[] = [];
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    rowData,
                    getRowId: (p) => p.data.athlete,
                    animateRows: true,
                    ensureDomOrder: false, // the harness default, which would turn the animation off
                    onModelUpdated: ({ animate, keepRenderedRows }) =>
                        updates.push(`animate:${!!animate} keep:${!!keepRenderedRows}`),
                });
                await asyncSetTimeout(0);

                const results: Record<string, string[]> = {};
                const changed = (suffix: string) => rowData.map((r) => ({ ...r, country: r.country + suffix }));
                const cases: Record<string, GridOptions> = {
                    'rows only': { rowData: changed('1') },
                    'loading on': { loading: true, loadingRows: { rowCount: 3 }, rowData: changed('2') },
                    'loading off': { loading: false, rowData: changed('3') },
                };
                for (const [name, options] of Object.entries(cases)) {
                    updates.length = 0;
                    const entries = Object.entries(options);
                    api.updateGridOptions(Object.fromEntries(rowDataFirst ? entries : entries.reverse()));
                    await asyncSetTimeout(0);
                    results[name] = [...updates];
                }

                // rows updated by id alone are kept and animated; loading shown or hidden with them is neither
                const unkept = ['animate:false keep:false'];
                expect(results).toEqual({
                    'rows only': ['animate:true keep:true'],
                    'loading on': unkept,
                    'loading off': unkept,
                });
            }
        );

        test.each([
            ['on', false, { count: 3, stub: true, first: undefined, overlay: false }],
            ['off', true, { count: 2, stub: false, first: 'Usain Bolt', overlay: false }],
        ])(
            'loading turned %s with rowData in one call made while the rows refresh takes effect as that refresh ends',
            async (_, loadingBefore, expected) => {
                let armed = false;
                const api: GridApi = gridsManager.createGrid(
                    'myGrid',
                    {
                        columnDefs,
                        rowData: [{ athlete: 'A', country: 'B' }],
                        loading: loadingBefore,
                        loadingRows: { rowCount: 3 },
                        isExternalFilterPresent: () => true,
                        doesExternalFilterPass: () => {
                            if (armed) {
                                armed = false;
                                api.updateGridOptions({ loading: !loadingBefore, rowData });
                            }
                            return true;
                        },
                    },
                    { modules: [ExternalFilterModule] }
                );
                await asyncSetTimeout(0);
                armed = true;

                api.onFilterChanged();
                expect(shown(api)).toEqual(expected);
                await asyncSetTimeout(0);

                expect(shown(api)).toEqual(expected);
                api.setGridOption('loading', false);
                await asyncSetTimeout(0);
                expect(shown(api)).toEqual({ count: 2, stub: false, first: 'Usain Bolt', overlay: false });
            }
        );

        test('loading turned off, then rowData updated by id, in two calls made while the rows refresh load once as it ends, neither keeping nor animating the rows', async () => {
            let armed = false;
            const updates: string[] = [];
            const byId = (suffix: string) =>
                rowData.map((row, i) => ({ ...row, id: String(i), country: row.country + suffix }));
            const api: GridApi = gridsManager.createGrid(
                'myGrid',
                {
                    columnDefs,
                    rowData: byId(''),
                    getRowId: (params) => params.data.id,
                    loading: true,
                    loadingRows: { rowCount: 3 },
                    isExternalFilterPresent: () => true,
                    doesExternalFilterPass: () => {
                        if (armed) {
                            armed = false;
                            api.updateGridOptions({ loading: false, rowData: byId('1') });
                            api.setGridOption('rowData', byId('2'));
                        }
                        return true;
                    },
                    onModelUpdated: ({ animate, keepRenderedRows }) =>
                        updates.push(`animate:${!!animate} keep:${!!keepRenderedRows}`),
                },
                { modules: [ExternalFilterModule] }
            );
            await asyncSetTimeout(0);
            updates.length = 0;
            api.onFilterChanged();
            await asyncSetTimeout(0);
            const filterAlone = [...updates];
            expect(filterAlone.length).toBe(1);

            updates.length = 0;
            armed = true;
            api.onFilterChanged();
            await asyncSetTimeout(0);

            expect(updates).toEqual([...filterAlone, 'animate:false keep:false']);
            expect(api.getDisplayedRowAtIndex(0)?.data.country).toBe(rowData[0].country + '2');
        });

        test('a sort option with the same rows by id, then rowData again, in two calls made while the rows refresh both apply as it ends', async () => {
            let armed = false;
            const rows = ['a', 'b', 'c'].map((id) => ({ id, athlete: id, country: 'X' }));
            const api: GridApi = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [...rows],
                getRowId: (params) => params.data.id,
                // runs in the sort stage, so the calls' new sort applies only by the load they owe
                postSortRows: () => {
                    if (armed) {
                        armed = false;
                        api.updateGridOptions({ rowData: [...rows], postSortRows: (params) => params.nodes.reverse() });
                        api.setGridOption('rowData', [...rows]);
                    }
                },
            });
            await asyncSetTimeout(0);
            armed = true;
            api.refreshClientSideRowModel('sort');
            await asyncSetTimeout(0);

            const ids: (string | undefined)[] = [];
            api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id));
            expect(ids).toEqual(['c', 'b', 'a']);
        });

        test('loadingRows changed while not loading raises no modelUpdated and keeps every rendered row', async () => {
            let updates = 0;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                loading: false,
                loadingRows: true,
                onModelUpdated: () => ++updates,
            });
            await asyncSetTimeout(0);
            const rowsBefore = [...document.querySelectorAll('.ag-row')];
            updates = 0;
            api.setGridOption('loadingRows', { rowCount: 4 });
            await asyncSetTimeout(0);
            const rowsAfter = [...document.querySelectorAll('.ag-row')];

            expect({
                updates,
                kept: rowsAfter.map((row, i) => row === rowsBefore[i]),
                count: rowsAfter.length,
            }).toEqual({
                updates: 0,
                kept: [true, true],
                count: 2,
            });
        });

        test.each([true, false])(
            'the rows loaded as loading ends are filtered by the filter state given at creation (rowData first: %s)',
            async (rowDataFirst) => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [{ field: 'athlete', filter: 'agTextColumnFilter' }, { field: 'country' }],
                    loading: true,
                    loadingRows: true,
                    initialState: {
                        filter: { filterModel: { athlete: { filterType: 'text', type: 'contains', filter: 'Usain' } } },
                    },
                });
                await waitFor(() => expect(api.getDisplayedRowCount()).toBe(10));
                api.updateGridOptions(rowDataFirst ? { rowData, loading: false } : { loading: false, rowData });
                await asyncSetTimeout(0);

                expect(shown(api)).toEqual({ count: 1, stub: false, first: 'Usain Bolt', overlay: false });
            }
        );

        test.each([true, false])(
            'the loading overlay over rows loaded with it, then the rows (rowData first: %s)',
            async (rowDataFirst) => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    rowData: [{ athlete: 'A', country: 'B' }],
                });
                await asyncSetTimeout(0);

                api.updateGridOptions(rowDataFirst ? { rowData, loading: true } : { loading: true, rowData });
                await asyncSetTimeout(0);
                const whileLoading = shown(api);
                api.setGridOption('loading', false);
                await asyncSetTimeout(0);

                expect({ whileLoading, loaded: shown(api) }).toEqual({
                    whileLoading: { count: 2, stub: false, first: 'Usain Bolt', overlay: true },
                    loaded: { count: 2, stub: false, first: 'Usain Bolt', overlay: false },
                });
            }
        );
    });
});
