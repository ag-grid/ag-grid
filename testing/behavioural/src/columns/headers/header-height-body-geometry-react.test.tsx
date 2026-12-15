import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';

import type { ColDef, ColGroupDef } from 'ag-grid-community';
import { ClientSideRowModelModule, PinnedRowModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

const flat: ColDef[] = [{ field: 'a' }, { field: 'b' }];
const grouped: ColGroupDef[] = [{ headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }];

const px = (value: string | undefined): number => parseFloat(value || '0');

/** Where the pinned rows and the scrollbar start, against the header's bottom. */
function bodyGeometry(root: HTMLElement) {
    return {
        headerBottom: px(root.querySelector<HTMLElement>('.ag-header')?.style.height),
        pinnedTopTop: px(root.querySelector<HTMLElement>('.ag-grid-pinned-top-rows-container')?.style.top),
        scrollbarStart: px(root.querySelector<HTMLElement>('.ag-body-vertical-scroll-start-spacer')?.style.height),
    };
}

// React mounts the header and the body in its own order, and StrictMode re-creates their controls.
describe('the body follows the header height (React)', () => {
    beforeAll(() => mockGridLayout.init());

    afterEach(() => cleanup());

    test('pinned rows and the scrollbar start below the header at mount and as a header row comes and goes, under StrictMode', async () => {
        const grid = (columnDefs: (ColDef | ColGroupDef)[]) => (
            <React.StrictMode>
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={[{ a: 'a0', b: 'b0' }]}
                    pinnedTopRowData={[{ a: 'top' }]}
                    modules={[ClientSideRowModelModule, PinnedRowModule]}
                />
            </React.StrictMode>
        );
        const { container, rerender } = render(grid(flat));
        const belowHeader = async (): Promise<number> => {
            let headerBottom = 0;
            await waitFor(() => {
                const geometry = bodyGeometry(container);
                expect(geometry.headerBottom).toBeGreaterThan(0);
                expect({ pinnedTopTop: geometry.pinnedTopTop, scrollbarStart: geometry.scrollbarStart }).toEqual({
                    pinnedTopTop: geometry.headerBottom,
                    scrollbarStart: geometry.headerBottom,
                });
                headerBottom = geometry.headerBottom;
            });
            return headerBottom;
        };
        const flatHeight = await belowHeader();

        await act(async () => {
            rerender(grid(grouped));
            await asyncSetTimeout(0);
        });
        await waitFor(() => expect(bodyGeometry(container).headerBottom).toBeGreaterThan(flatHeight));
        const groupedHeight = await belowHeader();
        expect(groupedHeight).toBeGreaterThan(flatHeight);

        await act(async () => {
            rerender(grid(flat));
            await asyncSetTimeout(0);
        });
        await waitFor(() => expect(bodyGeometry(container).headerBottom).toBe(flatHeight));
        expect(await belowHeader()).toBe(flatHeight);
    });
});
