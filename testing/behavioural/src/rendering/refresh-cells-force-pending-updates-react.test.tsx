import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import React from 'react';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, ModuleRegistry, RenderApiModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';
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

/** Counts the fibers of the named component and the updates queued on their hooks. */
function inspectComps(container: HTMLElement, name: string): { comps: number; pendingUpdates: number } {
    const rootKey = Object.keys(container).find((k) => k.startsWith('__reactContainer$'));
    if (!rootKey) {
        throw new Error('No React root found on the container');
    }
    const root = (container as unknown as Record<string, { stateNode: { current: Fiber } }>)[rootKey];
    const stack: Fiber[] = [root.stateNode.current];
    let comps = 0;
    let pendingUpdates = 0;
    while (stack.length) {
        const fiber = stack.pop()!;
        const type = fiber.type?.type ?? fiber.type;
        if (type?.name === name) {
            comps++;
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
    return { comps, pendingUpdates };
}

/** Asserts that repeating the action, after one on/off cycle settles the grid, queues no more updates. */
async function expectNoGrowth(
    container: HTMLElement,
    name: string,
    comps: number,
    action: (i: number) => void
): Promise<void> {
    const runActions = async (from: number, to: number) => {
        for (let i = from; i < to; i++) {
            await act(async () => {
                action(i);
                await asyncSetTimeout(0);
            });
        }
    };
    await runActions(0, 2);
    const { pendingUpdates } = inspectComps(container, name);
    await runActions(2, 12);
    expect(inspectComps(container, name)).toEqual({ comps, pendingUpdates });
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

        // Finding every cell guards against a rename making the check vacuous.
        await expectNoGrowth(container, 'CellComp', 15, () => api!.refreshCells({ force: true }));
    });
});

describe('grid state changes that leave a component unchanged (React)', () => {
    afterEach(async () => {
        await act(async () => {
            await asyncSetTimeout(0);
            cleanup();
        });
    });

    async function renderGrid(options: GridOptions): Promise<{ container: HTMLElement; api: GridApi }> {
        let api: GridApi | undefined;
        const { container } = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    modules={[AllCommunityModule, RowGroupingModule]}
                    rowData={Array.from({ length: 4 }, (_, i) => ({ g: i % 2 ? 'x' : 'y', a: i, b: `b${i}` }))}
                    {...options}
                    onGridReady={(params) => (api = params.api)}
                />
            </div>
        );
        await waitFor(() => expect(api).toBeDefined());
        await act(async () => {
            await asyncSetTimeout(0);
        });
        return { container, api: api! };
    }

    test('refreshCells({ force: true }) with a static cellStyle does not accumulate CellComp updates', async () => {
        const cellStyle = { color: 'red' };
        const { container, api } = await renderGrid({
            columnDefs: [
                { field: 'a', cellStyle },
                { field: 'b', cellStyle },
            ],
        });

        await expectNoGrowth(container, 'CellComp', 8, () => api.refreshCells({ force: true }));
    });

    test('column width changes do not accumulate GridBodyComp updates', async () => {
        const { container, api } = await renderGrid({ columnDefs: [{ field: 'a' }, { field: 'b' }] });

        await expectNoGrowth(container, 'GridBodyComp', 1, (i) =>
            api.setColumnWidths([{ key: 'a', newWidth: 200 + (i % 2) * 20 }])
        );
    });

    test('editing in a grouped grid does not accumulate GridBodyComp updates', async () => {
        const { container, api } = await renderGrid({
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                { field: 'a', editable: true },
            ],
            groupDefaultExpanded: -1,
        });

        await expectNoGrowth(container, 'GridBodyComp', 1, (i) =>
            i % 2 ? api.stopEditing() : api.startEditingCell({ rowIndex: 1, colKey: 'a' })
        );
    });

    test('filter changes do not accumulate HeaderFilterCellComp updates', async () => {
        const { container, api } = await renderGrid({
            columnDefs: [
                { field: 'a', filter: 'agNumberColumnFilter', floatingFilter: true },
                { field: 'b', filter: 'agTextColumnFilter', floatingFilter: true },
            ],
        });

        await expectNoGrowth(container, 'HeaderFilterCellComp', 2, (i) =>
            api.setFilterModel(i % 2 ? { a: { filterType: 'number', type: 'greaterThan', filter: -1 } } : null)
        );
    });

    test('sorting with a pinned bottom row does not accumulate RowComp updates', async () => {
        const { container, api } = await renderGrid({
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            pinnedBottomRowData: [{ a: 99, b: 'pinned' }],
        });

        await expectNoGrowth(container, 'RowComp', 5, (i) =>
            api.applyColumnState({ state: [{ colId: 'a', sort: i % 2 ? 'desc' : null }] })
        );
    });
});
