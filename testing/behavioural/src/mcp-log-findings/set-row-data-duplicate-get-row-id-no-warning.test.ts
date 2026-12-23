/*
 * Issue: With the Client-Side Row Model and `getRowId`, if rowData is replaced after the initial load
 * (the delta / immutable update path) and two rows return the same id, the grid logged no duplicate id
 * warning. The two rows were silently merged into one node, so one row was dropped without any feedback.
 *
 * Setup: ClientSideRowModelModule, `getRowId` returning `data.id`, initial rowData with unique ids, then
 * `api.setGridOption('rowData', ...)` with a new array in which the id 'a' appears twice.
 *
 * Expected: warning #2 "Duplicate node id `a` detected from `getRowId` callback, this could cause issues in
 * your grid." (the getRowId docs say ids must be unique, and warning #2 exists to report duplicates, as it
 * does for duplicates on the initial load and in transaction adds).
 *
 * Reported: no warning was logged; the existing node was looked up by id and updated for each duplicate.
 *
 * Reported on: react 34.2.0.
 *
 * Source: AG Grid docs MCP search log analysis (AG-18665). A coding agent on React 34.2.0 (August 2026)
 * searched "duplicate node id getRowId same id rows ignored".
 */
import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { TreeDataModule } from 'ag-grid-enterprise';

describe('CSRM setting rowData with a duplicate getRowId id', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, TreeDataModule] });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test('warns about a duplicate node id when rowData is replaced', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api = gridsManager.createGrid(null, {
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'a' }],
        });

        // In the test environment grid warnings are thrown as errors, so capture either form.
        const messages: string[] = [];
        try {
            api.setGridOption('rowData', [{ id: 'a' }, { id: 'a' }]);
        } catch (e) {
            messages.push(String((e as Error).message));
        }
        messages.push(...warn.mock.calls.map((args) => args.join(' ')));

        expect(messages.some((m) => /Duplicate node id `a` detected from `getRowId`/.test(m))).toBe(true);
    });

    test('warns when an id new to the grid is repeated in one update', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [2] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api = gridsManager.createGrid(null, {
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'x' }],
        });
        expect(warn).not.toHaveBeenCalled();

        api.setGridOption('rowData', [{ id: 'x' }, { id: 'new' }, { id: 'new' }]);

        expect(warn.mock.calls.map((args) => args[1])).toEqual([
            expect.stringContaining('Duplicate node id `new` detected from `getRowId`'),
        ]);
    });

    test('warns when tree data children under different parents share an id', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [2] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api = gridsManager.createGrid(null, {
            columnDefs: [{ field: 'id' }],
            treeData: true,
            treeDataChildrenField: 'children',
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'p1', children: [{ id: 'child' }] }, { id: 'p2' }],
        });
        expect(warn).not.toHaveBeenCalled();

        api.setGridOption('rowData', [
            { id: 'p1', children: [{ id: 'child' }] },
            { id: 'p2', children: [{ id: 'child' }] },
        ]);

        expect(warn.mock.calls.map((args) => args[1])).toEqual([
            expect.stringContaining('Duplicate node id `child` detected from `getRowId`'),
        ]);
    });

    test('does not warn when a tree data row moves to another parent', () => {
        const api = gridsManager.createGrid(null, {
            columnDefs: [{ field: 'id' }],
            treeData: true,
            treeDataChildrenField: 'children',
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'p1', children: [{ id: 'moved' }] }, { id: 'p2' }],
        });

        api.setGridOption('rowData', [{ id: 'p1' }, { id: 'p2', children: [{ id: 'moved' }] }]);

        expect(api.getRowNode('moved')!.parent!.id).toBe('p2');
    });
});
