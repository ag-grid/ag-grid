import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import React from 'react';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, RowApiModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('rows a scroll brings into view (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, RowApiModule]);
    });

    afterEach(async () => {
        await act(async () => {
            await asyncSetTimeout(0);
            cleanup();
        });
    });

    test('are in the DOM by the time the scroll event returns', async () => {
        let api: GridApi | undefined;
        const rendered = render(
            <AgGridReact
                suppressAnimationFrame
                columnDefs={[{ field: 'v' }]}
                rowData={Array.from({ length: 500 }, (_, v) => ({ v }))}
                onGridReady={(e) => (api = e.api)}
            />
        );
        const domRowIndexes = () =>
            Array.from(rendered.container.querySelectorAll('.ag-grid-scrolling-container .ag-row'), (row) =>
                Number(row.getAttribute('row-index'))
            ).sort((a, b) => a - b);
        const renderedRowIndexes = () => api!.getRenderedNodes().map((node) => node.rowIndex!);
        await waitFor(() => expect(renderedRowIndexes()[0]).toBe(0));
        await waitFor(() => expect(domRowIndexes()).toEqual(renderedRowIndexes()));

        const viewport = rendered.container.querySelector<HTMLElement>('.ag-grid-viewport')!;
        // outside act, so only the grid's own synchronous commit can put the rows in the DOM
        const actEnvironment = Reflect.get(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
        Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
        let afterScroll: number[];
        try {
            viewport.scrollTop = 5000;
            viewport.dispatchEvent(new Event('scroll'));
            afterScroll = domRowIndexes();
        } finally {
            Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', actEnvironment);
        }

        expect(renderedRowIndexes()[0]).toBeGreaterThan(50);
        expect(afterScroll).toEqual(renderedRowIndexes());
    });
});
