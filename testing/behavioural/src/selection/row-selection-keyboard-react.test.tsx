import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, RowSelectionModule, getGridElement } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

import { holdSpaceKey, pressSpaceKey, releaseSpaceKey } from './utils';

describe('Row Selection with Keyboard (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, RowSelectionModule]);
    });

    afterEach(() => {
        cleanup();
    });

    test('holding SPACE on a cell selects the row once, when SPACE is released', async () => {
        let api: GridApi | undefined;
        render(
            <React.StrictMode>
                <AgGridReact
                    rowData={[{ sport: 'tennis' }, { sport: 'golf' }]}
                    columnDefs={[{ field: 'sport' }]}
                    rowSelection={{ mode: 'multiRow' }}
                    onGridReady={(event) => {
                        api = event.api;
                    }}
                />
            </React.StrictMode>
        );
        const getCell = () =>
            getGridElement(api!)?.querySelector<HTMLElement>(
                '.ag-row[row-index="1"] .ag-cell[col-id="ag-Grid-SelectionColumn"]'
            );
        await waitFor(() => expect(getCell()).toBeTruthy());
        const cell = getCell()!;
        const selectedIds = () => api!.getSelectedNodes().map((node) => node.id);

        act(() => holdSpaceKey(cell));
        expect(selectedIds()).toEqual([]);

        act(() => releaseSpaceKey(cell));
        expect(selectedIds()).toEqual(['1']);
    });

    test('CTRL+Space on a cell adds the row to the selection when click selection is enabled', async () => {
        let api: GridApi | undefined;
        render(
            <React.StrictMode>
                <AgGridReact
                    rowData={[{ sport: 'tennis' }, { sport: 'golf' }]}
                    columnDefs={[{ field: 'sport' }]}
                    rowSelection={{ mode: 'multiRow', enableClickSelection: true }}
                    onGridReady={(event) => {
                        api = event.api;
                    }}
                />
            </React.StrictMode>
        );
        const getCell = (rowIndex: number) =>
            getGridElement(api!)?.querySelector<HTMLElement>(
                `.ag-row[row-index="${rowIndex}"] .ag-cell[col-id="sport"]`
            );
        await waitFor(() => expect(getCell(1)).toBeTruthy());
        const selectedIds = () => api!.getSelectedNodes().map((node) => node.id);

        act(() => pressSpaceKey(getCell(0)!));
        act(() => pressSpaceKey(getCell(1)!, { ctrlKey: true }));
        expect(selectedIds()).toEqual(['0', '1']);
    });
});
