import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { FullWidthNotesDataSource, GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ModuleRegistry,
    ROW_NUMBERS_COLUMN_ID,
    getGridElement,
} from 'ag-grid-community';
import { NotesModule, RowNumbersModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

describe('Cell decorations (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, ColumnApiModule, NotesModule, RowNumbersModule]);
    });

    afterEach(() => {
        cleanup();
    });

    test('row number cells keep their row resizer when a sort changes their numbers', async () => {
        let api: GridApi | undefined;
        render(
            <AgGridReact
                rowData={[{ v: 3 }, { v: 1 }, { v: 2 }]}
                columnDefs={[{ field: 'v' }]}
                getRowId={(params) => String(params.data.v)}
                rowNumbers={{ enableRowResizer: true }}
                onGridReady={(event) => {
                    api = event.api;
                }}
            />
        );
        const rowNumberCells = () =>
            [...getGridElement(api!)!.querySelectorAll(`.ag-cell[col-id="${ROW_NUMBERS_COLUMN_ID}"]`)]
                .map((cell) => [
                    cell.closest('.ag-row')!.getAttribute('row-id'),
                    cell.textContent,
                    !!cell.querySelector('.ag-row-numbers-resizer'),
                ])
                .sort();
        await waitFor(() =>
            expect(rowNumberCells()).toEqual([
                ['1', '2', true],
                ['2', '3', true],
                ['3', '1', true],
            ])
        );

        act(() => {
            api!.applyColumnState({ state: [{ colId: 'v', sort: 'asc' }] });
        });

        await waitFor(() =>
            expect(rowNumberCells()).toEqual([
                ['1', '1', true],
                ['2', '2', true],
                ['3', '3', true],
            ])
        );
    });

    test.each([false, true])(
        'a full-width row draws its note marker beside the content React renders, with embedFullWidthRows %s',
        async (embedFullWidthRows) => {
            const notesDataSource: FullWidthNotesDataSource = {
                supportsFullWidthRows: true,
                getNote: (params) => (params.location === 'fullWidthRow' ? { text: 'note' } : undefined),
                setNote: () => {},
            };
            const { container } = render(
                <AgGridReact
                    rowData={[{ v: 1 }]}
                    columnDefs={[{ field: 'v' }]}
                    getRowId={(params) => String(params.data.v)}
                    isFullWidthRow={() => true}
                    fullWidthCellRenderer={() => <span>full width</span>}
                    embedFullWidthRows={embedFullWidthRows}
                    notesDataSource={notesDataSource}
                />
            );
            const parent = embedFullWidthRows ? '.ag-full-width-row > .ag-grid-scrolling-cells' : '.ag-full-width-row';
            await waitFor(() =>
                expect(
                    container.querySelector(`${parent}.ag-has-cell-notes > .ag-has-cell-notes-marker`)
                ).not.toBeNull()
            );
            expect(container.querySelector(parent)!.textContent).toBe('full width');
        }
    );
});
