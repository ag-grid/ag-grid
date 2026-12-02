import { act, cleanup, render, waitFor } from '@testing-library/react';
import { ALL_SEVERITIES, asyncSetTimeout } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React, { useEffect } from 'react';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import type { ColDef, ColGroupDef, IHeaderGroupParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    RowSelectionModule,
    SELECTION_COLUMN_ID,
    enableDevValidations,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('a column group without groupId kept by a columnDefs update (React)', () => {
    beforeAll(() => {
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    let mounts = 0;
    const CountedGroupHeader = (props: IHeaderGroupParams) => {
        useEffect(() => {
            ++mounts;
        }, []);
        return <span className="counted-group-header">{props.displayName}</span>;
    };

    // Each call builds fresh definition objects, as a re-render of a parent component does.
    const columnDefs = (extra: ColDef[] = []): (ColDef | ColGroupDef)[] => [
        { field: 'a' },
        {
            headerName: 'G',
            headerGroupComponent: CountedGroupHeader,
            children: [{ field: 'c' }, { field: 'd' }],
        },
        ...extra,
    ];
    const grid = (defs: (ColDef | ColGroupDef)[]) => (
        <React.StrictMode>
            <AgGridReact
                modules={[ClientSideRowModelModule]}
                suppressColumnVirtualisation
                columnDefs={defs}
                rowData={[{ a: 1, c: 3, d: 4, e: 5 }]}
            />
        </React.StrictMode>
    );
    const groupCells = () =>
        Array.from(document.querySelectorAll<HTMLElement>('.ag-header-group-cell:not(.ag-header-group-cell-no-group)'));
    const flush = () =>
        act(async () => {
            await asyncSetTimeout(0);
        });

    test('rerendering with equal fresh columnDefs does not remount its headerGroupComponent or replace its cell', async () => {
        mounts = 0;
        const view = render(grid(columnDefs()));
        await waitFor(() => expect(document.querySelectorAll('.counted-group-header').length).toBe(1));
        expect(mounts).toBeGreaterThan(0);
        const mountsBefore = mounts;
        const cellBefore = groupCells()[0];

        view.rerender(grid(columnDefs()));
        await flush();
        expect({ mounts: mounts - mountsBefore, sameCell: groupCells().map((cell) => cell === cellBefore) }).toEqual({
            mounts: 0,
            sameCell: [true],
        });

        // A column added after it is the signal the update reached the header: the group is still the same one.
        view.rerender(grid(columnDefs([{ field: 'e' }])));
        await waitFor(() => expect(document.querySelector('.ag-header-cell[col-id="e"]')).not.toBeNull());
        expect({ mounts: mounts - mountsBefore, sameCell: groupCells().map((cell) => cell === cellBefore) }).toEqual({
            mounts: 0,
            sameCell: [true],
        });
    });
});

describe('selection column turned on beside a user column given its id in React', () => {
    const modules = [ClientSideRowModelModule, ColumnApiModule, RowSelectionModule];

    beforeAll(() => {
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    test('leaves every rendered cell and header cell a col-id of its own: the user column keeps its id and the selection column added later takes a suffixed one', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
        const columnDefs: ColDef[] = [{ colId: SELECTION_COLUMN_ID, field: 'a' }, { field: 'x' }];
        const rowData = [
            { a: 'p', x: 1 },
            { a: 'q', x: 2 },
        ];
        const colIds = (parent: ParentNode, selector: string): string[] =>
            Array.from(parent.querySelectorAll(selector), (el) => el.getAttribute('col-id')!);
        const suffixedId = `${SELECTION_COLUMN_ID}_1`;
        const cellsOf = (colId: string) =>
            Array.from(view.container.querySelectorAll(`.ag-row .ag-cell[col-id="${colId}"]`));
        const view = render(<AgGridReact modules={modules} columnDefs={columnDefs} rowData={rowData} />);
        await waitFor(() => expect(view.container.querySelectorAll('.ag-row .ag-cell')).toHaveLength(4), {
            timeout: 2000,
        });
        expect(colIds(view.container, '.ag-header-cell[col-id]')).toEqual([SELECTION_COLUMN_ID, 'x']);
        expect(warn.mock.calls.flat().join(' ')).not.toContain('warning #273');

        view.rerender(
            <AgGridReact
                modules={modules}
                columnDefs={columnDefs}
                rowData={rowData}
                rowSelection={{ mode: 'multiRow' }}
            />
        );

        // the DOM order of cells is not the column order here: the ids compared as a set
        const sorted = (ids: string[]) => [...ids].sort();
        await waitFor(
            () => {
                expect(sorted(colIds(view.container, '.ag-header-cell[col-id]'))).toEqual(
                    sorted([SELECTION_COLUMN_ID, suffixedId, 'x'])
                );
                const rows = Array.from(view.container.querySelectorAll('.ag-row'));
                expect(rows).toHaveLength(2);
                for (const row of rows) {
                    expect(sorted(colIds(row, '.ag-cell[col-id]'))).toEqual(
                        sorted([SELECTION_COLUMN_ID, suffixedId, 'x'])
                    );
                }
                expect({
                    userHeader: view.container.querySelector(
                        `.ag-header-cell[col-id="${SELECTION_COLUMN_ID}"] .ag-header-cell-text`
                    )?.textContent,
                    userValues: cellsOf(SELECTION_COLUMN_ID)
                        .map((cell) => cell.textContent)
                        .sort(),
                    selectionCheckboxes: cellsOf(suffixedId).map(
                        (cell) => cell.querySelector('.ag-selection-checkbox') !== null
                    ),
                }).toEqual({ userHeader: 'A', userValues: ['p', 'q'], selectionCheckboxes: [true, true] });
            },
            { timeout: 2000 }
        );
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });
});
