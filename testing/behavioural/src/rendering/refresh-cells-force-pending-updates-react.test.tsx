import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import React from 'react';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, RenderApiModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

/** The parts of React's internal fiber tree this test reads. Not public API, so a React major may need it adjusted. */
interface Fiber {
    /** A component function, a memo wrapper holding one in `type`, or a host tag string. */
    type: ComponentType | null;
    memoizedState: Hook | null;
    child: Fiber | null;
    sibling: Fiber | null;
}
interface ComponentType {
    name?: string;
    type?: ComponentType;
}
interface Hook {
    queue?: { pending?: Update | null; interleaved?: Update | null } | null;
    next: Hook | null;
}
interface Update {
    next: Update;
}

/** Counts the CellComp fibers found and the updates queued on their hooks. */
function inspectCellComps(container: HTMLElement): { cellComps: number; pendingUpdates: number } {
    const rootKey = Object.keys(container).find((k) => k.startsWith('__reactContainer$'));
    if (!rootKey) {
        throw new Error('No React root found on the container');
    }
    const root = (container as unknown as Record<string, { stateNode: { current: Fiber } }>)[rootKey];
    const stack: Fiber[] = [root.stateNode.current];
    let cellComps = 0;
    let pendingUpdates = 0;
    while (stack.length) {
        const fiber = stack.pop()!;
        const type = fiber.type?.type ?? fiber.type;
        if (type?.name === 'CellComp') {
            cellComps++;
            for (let hook = fiber.memoizedState; hook; hook = hook.next) {
                // React 18 parks bailed-out updates on `interleaved` until the next render moves them to `pending`.
                for (const last of [hook.queue?.pending, hook.queue?.interleaved]) {
                    if (!last) {
                        continue;
                    }
                    let update = last;
                    do {
                        pendingUpdates++;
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
    return { cellComps, pendingUpdates };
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

        // Finding every cell guards against a rename making the count vacuously zero.
        expect(inspectCellComps(container)).toEqual({ cellComps: 15, pendingUpdates: 0 });
    });
});
