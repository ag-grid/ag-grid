import { cleanup, render, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { asyncSetTimeout } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React, { StrictMode, useState } from 'react';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import {
    CellApiModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    EventApiModule,
    ModuleRegistry,
    RowApiModule,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('columnDefs and rowData changed in one React render', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([
            ClientSideRowModelModule,
            RowApiModule,
            CellApiModule,
            ColumnApiModule,
            EventApiModule,
        ]);
        // There is no TestGridsManager to install the layout mock the grid needs to become ready.
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    test('one click setting both props, in either prop order, adds a column reading the new rows and refreshes the rows once', async () => {
        const withoutNc: string[] = [];
        const apis: Record<'columnDefs first' | 'rowData first', GridApi | undefined> = {
            'columnDefs first': undefined,
            'rowData first': undefined,
        };

        const GridExample = () => {
            const [columnDefs, setColumnDefs] = useState<ColDef[]>([{ field: 'name' }]);
            const [rowData, setRowData] = useState<Record<string, any>[]>([{ id: 1, name: 'Some name' }]);

            const addColumn = () => {
                setRowData((rows) => rows.map((row) => ({ ...row, nc: { p: 'v' } })));
                setColumnDefs((columns) => [
                    ...columns,
                    {
                        colId: 'nc',
                        valueGetter: (params) => {
                            if (!params.data.nc) {
                                withoutNc.push(JSON.stringify(params.data));
                            }
                            return params.data.nc?.p;
                        },
                    },
                ]);
            };

            return (
                <>
                    <button type="button" onClick={addColumn}>
                        Add column
                    </button>
                    <AgGridReact
                        columnDefs={columnDefs}
                        rowData={rowData}
                        getRowId={(params) => String(params.data.id)}
                        onGridReady={(event) => (apis['columnDefs first'] = event.api)}
                    />
                    <AgGridReact
                        rowData={rowData}
                        columnDefs={columnDefs}
                        getRowId={(params) => String(params.data.id)}
                        onGridReady={(event) => (apis['rowData first'] = event.api)}
                    />
                </>
            );
        };

        const view = render(
            <StrictMode>
                <GridExample />
            </StrictMode>
        );

        await waitFor(() => expect(Object.values(apis).map((api) => api?.getDisplayedRowCount())).toEqual([1, 1]), {
            timeout: 2000,
        });
        await asyncSetTimeout(0);
        const heard: Record<string, string[]> = { 'columnDefs first': [], 'rowData first': [] };
        for (const [order, api] of Object.entries(apis)) {
            api!.addEventListener('modelUpdated', () => heard[order].push('modelUpdated'));
        }

        await userEvent.click(view.getByText('Add column'));
        await waitFor(
            () =>
                expect(Object.values(apis).map((api) => api!.getAllGridColumns().map((col) => col.getColId()))).toEqual(
                    [
                        ['name', 'nc'],
                        ['name', 'nc'],
                    ]
                ),
            { timeout: 2000 }
        );
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);

        const valuesOf = (api: GridApi) => {
            const values: unknown[] = [];
            api.forEachNode((rowNode) => values.push(api.getCellValue({ rowNode, colKey: 'nc' })));
            return values;
        };
        expect({
            withoutNc,
            values: Object.values(apis).map((api) => valuesOf(api!)),
            heard,
        }).toEqual({
            withoutNc: [],
            values: [['v'], ['v']],
            heard: { 'columnDefs first': ['modelUpdated'], 'rowData first': ['modelUpdated'] },
        });
    });

    test.each(['the columnDefs prop', 'setGridOption'] as const)(
        'a hidden column shown by setColumnsVisible and redefined by %s in the same click draws its new values',
        async (redefinedBy) => {
            const rowData = [
                { athlete: 'Michael Phelps', country: 'United States', year: 2008 },
                { athlete: 'Usain Bolt', country: 'Jamaica', year: 2008 },
            ];
            const initialDefs: ColDef[] = [
                { field: 'athlete' },
                { colId: 'country', hide: true, valueGetter: (params) => params.data.country },
                { colId: 'year', valueGetter: (params) => params.data.year },
            ];
            const redefinedDefs: ColDef[] = [
                { field: 'athlete' },
                { colId: 'country', hide: false, valueGetter: (params) => params.data.country.toUpperCase() },
                { colId: 'year', valueGetter: (params) => `in ${params.data.year}` },
            ];
            let api: GridApi | undefined;

            const GridExample = () => {
                const [columnDefs, setColumnDefs] = useState<ColDef[]>(initialDefs);
                const showAndRedefine = () => {
                    api!.setColumnsVisible(['country'], true);
                    if (redefinedBy === 'setGridOption') {
                        api!.setGridOption('columnDefs', redefinedDefs);
                    } else {
                        setColumnDefs(redefinedDefs);
                    }
                };

                return (
                    <>
                        <button type="button" onClick={showAndRedefine}>
                            Show and redefine
                        </button>
                        <AgGridReact
                            columnDefs={columnDefs}
                            rowData={rowData}
                            onGridReady={(event) => (api = event.api)}
                        />
                    </>
                );
            };
            const view = render(
                <StrictMode>
                    <GridExample />
                </StrictMode>
            );
            const cells = (colId: string) =>
                Array.from(
                    view.container.querySelectorAll(`.ag-row[row-id] .ag-cell[col-id="${colId}"]`),
                    (cell) => cell.textContent
                );
            await waitFor(() => expect(cells('year')).toEqual(['2008', '2008']));
            expect(cells('country')).toEqual([]);

            await userEvent.click(view.getByText('Show and redefine'));

            await waitFor(() =>
                expect({ country: cells('country'), year: cells('year') }).toEqual({
                    country: ['UNITED STATES', 'JAMAICA'],
                    year: ['in 2008', 'in 2008'],
                })
            );
        }
    );
});
