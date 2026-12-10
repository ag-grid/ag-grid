import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import React from 'react';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, RenderApiModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

/** Counts updates queued on CellComp's hooks. Reads React fiber internals, so a React major may need it adjusted. */
function countCellCompPendingUpdates(container: HTMLElement): number {
    const rootKey = Object.keys(container).find((k) => k.startsWith('__reactContainer$'))!;
    const stack: any[] = [(container as any)[rootKey].stateNode.current];
    let count = 0;
    while (stack.length) {
        const fiber = stack.pop();
        const type = fiber.type?.type ?? fiber.type;
        if (type?.name === 'CellComp') {
            for (let hook = fiber.memoizedState; hook; hook = hook.next) {
                // React 18 parks bailed-out updates on `interleaved` until the next render moves them to `pending`.
                for (const last of [hook.queue?.pending, hook.queue?.interleaved]) {
                    if (!last) {
                        continue;
                    }
                    let update = last;
                    do {
                        count++;
                        update = update.next;
                    } while (update !== last);
                }
            }
        }
        if (fiber.child) {
            stack.push(fiber.child);
        }
        if (fiber.sibling) {
            stack.push(fiber.sibling);
        }
    }
    return count;
}

// React only drains a hook's update queue when the component renders, and an unchanged cell never does,
// so a setter called with an unchanged value leaves an update behind (React 19 adds one per call).
describe('refreshCells({ force: true }) on unchanged cells (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, RenderApiModule]);
    });

    afterEach(async () => {
        await act(async () => {
            await asyncSetTimeout(0);
            cleanup();
        });
    });

    test('does not accumulate pending state updates (no cellStyle)', async () => {
        const columnDefs: ColDef[] = [{ field: 'a' }, { field: 'b' }, { field: 'c' }];
        const rowData = Array.from({ length: 5 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}` }));
        let api: GridApi | undefined;

        const { container } = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact rowData={rowData} columnDefs={columnDefs} onGridReady={(params) => (api = params.api)} />
            </div>
        );
        await waitFor(() => expect(container.querySelectorAll('.ag-cell')).toHaveLength(15));

        for (let i = 0; i < 10; i++) {
            await act(async () => {
                api!.refreshCells({ force: true });
                await asyncSetTimeout(0);
            });
        }

        expect(countCellCompPendingUpdates(container)).toBe(0);
    });
});
