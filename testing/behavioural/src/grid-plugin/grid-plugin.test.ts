import { TestGridsManager } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import { ModuleRegistry, _BryntumStoreModule, enableDevValidations } from 'ag-grid-community';

import { FakeBryntumStore } from './fakeBryntumStore';
import type { TestRecord } from './fakeBryntumStore';

describe('BryntumStoreModule (per-grid plugin module)', () => {
    const gridsManager = new TestGridsManager({ modules: [] });
    let errorSpy: MockInstance;
    let warnSpy: MockInstance;

    const newStore = () =>
        new FakeBryntumStore([
            { id: 1, name: 'one' },
            { id: 2, name: 'two' },
        ]);

    const rowNames = (api: GridApi<TestRecord>) => {
        const names: string[] = [];
        api.forEachNode((node) => names.push(node.data!.name));
        return names;
    };

    beforeEach(() => {
        enableDevValidations({ throwOn: [] });
        gridsManager.reset();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        gridsManager.reset();
        errorSpy.mockRestore();
        warnSpy.mockRestore();
    });

    test('sets rowData and a default getRowId from the plugin', () => {
        const api = gridsManager.createGrid<TestRecord>(
            'g',
            { columnDefs: [{ field: 'name' }] },
            { modules: [_BryntumStoreModule.with(newStore())] }
        );
        expect(rowNames(api)).toEqual(['one', 'two']);
        expect(api.getRowNode('2')?.data?.name).toBe('two');
    });

    test('keeps the application getRowId', () => {
        const api = gridsManager.createGrid<TestRecord>(
            'g',
            { columnDefs: [{ field: 'name' }], getRowId: ({ data }) => `row-${data.id}` },
            { modules: [_BryntumStoreModule.with(newStore())] }
        );
        expect(api.getRowNode('row-2')?.data?.name).toBe('two');
    });

    test('follows store changes while the grid is alive', () => {
        const store = newStore();
        const api = gridsManager.createGrid<TestRecord>(
            'g',
            { columnDefs: [{ field: 'name' }] },
            { modules: [_BryntumStoreModule.with(store)] }
        );

        store.add({ id: 3, name: 'three' });
        expect(rowNames(api)).toEqual(['one', 'two', 'three']);
        store.rename(1, 'uno');
        expect(rowNames(api)).toEqual(['uno', 'two', 'three']);
        store.remove(2);
        expect(rowNames(api)).toEqual(['uno', 'three']);
    });

    test('detaches from the store when the grid is destroyed', () => {
        const store = newStore();
        const api = gridsManager.createGrid<TestRecord>(
            'g',
            { columnDefs: [{ field: 'name' }] },
            { modules: [_BryntumStoreModule.with(store)] }
        );
        expect(store.listenerCount).toBe(1);
        api.destroy();
        expect(store.listenerCount).toBe(0);
    });

    test('plugins are per grid', () => {
        const first = newStore();
        const second = new FakeBryntumStore([{ id: 9, name: 'nine' }]);
        const apiA = gridsManager.createGrid<TestRecord>(
            'a',
            { columnDefs: [{ field: 'name' }] },
            { modules: [_BryntumStoreModule.with(first)] }
        );
        const apiB = gridsManager.createGrid<TestRecord>(
            'b',
            { columnDefs: [{ field: 'name' }] },
            { modules: [_BryntumStoreModule.with(second)] }
        );
        expect(rowNames(apiA)).toEqual(['one', 'two']);
        expect(rowNames(apiB)).toEqual(['nine']);
    });

    test('warns once when the application also sets a managed option', () => {
        const rowData = [{ id: 5, name: 'mine' }];
        const api = gridsManager.createGrid<TestRecord>(
            'g',
            { columnDefs: [{ field: 'name' }], rowData },
            { modules: [_BryntumStoreModule.with(newStore())] }
        );
        const output = warnSpy.mock.calls.flat().join(' ');
        expect(output).toContain('rowData');
        expect(output).toContain('BryntumStore');
        expect(rowNames(api)).toEqual(['one', 'two']);
    });

    test('rejects global registration', () => {
        ModuleRegistry.registerModules([_BryntumStoreModule.with(newStore())]);
        expect(errorSpy.mock.calls.flat().join(' ')).toContain('per-grid module');
        const api = gridsManager.createGrid<TestRecord>('g', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ id: 1, name: 'x' }],
        });
        expect(rowNames(api)).toEqual(['x']);
    });
});
