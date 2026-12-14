import { GridRows, TestGridsManager } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ValidationModule, enableDevValidations } from 'ag-grid-community';
import { TreeDataModule } from 'ag-grid-enterprise';

const PROTO_IDS = ['__proto__', 'constructor', 'toString', 'hasOwnProperty'];

const ownKeys = (target: object) => Reflect.ownKeys(target).map(String);

describe('ag-grid parentId tree data with Object.prototype-name parent ids', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TreeDataModule, ValidationModule],
    });

    let consoleWarnSpy: MockInstance<typeof console.warn>;
    let objectPrototypeKeys: string[];

    const gridOptions: GridOptions = {
        columnDefs: [{ field: 'x' }],
        autoGroupColumnDef: { headerName: 'Hierarchy' },
        treeData: true,
        animateRows: false,
        groupDefaultExpanded: -1,
        getRowId: (params) => params.data.id,
        treeDataParentIdField: 'parentId',
    };

    const warnedMissingParents = () =>
        consoleWarnSpy.mock.calls.map((args) => args.join(' ')).filter((msg) => msg.includes('warning #271'));

    beforeEach(() => {
        // Warning #271 is triggered on purpose here, so validations must not throw.
        enableDevValidations({ throwOn: [] });
        gridsManager.reset();
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        objectPrototypeKeys = ownKeys(Object.prototype);
    });

    afterEach(() => {
        gridsManager.reset();
        consoleWarnSpy.mockRestore();
        expect(ownKeys(Object.prototype)).toEqual(objectPrototypeKeys);
    });

    test.each(PROTO_IDS)('getRowNode(%s) returns undefined before any row data is loaded', (id) => {
        const api = gridsManager.createGrid('myGrid', { ...gridOptions });

        expect(api.getRowNode(id)).toBeUndefined();
    });

    test.each(PROTO_IDS)('parent id %s in initial row data is treated as missing', async (parentId) => {
        const api = gridsManager.createGrid('myGrid', {
            ...gridOptions,
            rowData: [
                { id: 'a', x: 'a' },
                { id: 'b', x: 'b', parentId },
            ],
        });

        expect(api.getRowNode(parentId)).toBeUndefined();
        expect(warnedMissingParents()).toHaveLength(1);
        await new GridRows(api, 'rowData').check(`
            ROOT id:ROOT_NODE_ID
            ├── a LEAF id:a ag-Grid-AutoColumn:"a" x:"a"
            └── b LEAF id:b ag-Grid-AutoColumn:"b" x:"b"
        `);
    });

    test.each(PROTO_IDS)(
        'parent id %s added by transaction before any row data is treated as missing',
        async (parentId) => {
            const api = gridsManager.createGrid('myGrid', { ...gridOptions });

            api.applyTransaction({
                add: [
                    { id: 'a', x: 'a' },
                    { id: 'b', x: 'b', parentId },
                ],
            });

            expect(api.getRowNode(parentId)).toBeUndefined();
            expect(warnedMissingParents()).toHaveLength(1);
            await new GridRows(api, 'transaction').check(`
            ROOT id:ROOT_NODE_ID
            ├── a LEAF id:a ag-Grid-AutoColumn:"a" x:"a"
            └── b LEAF id:b ag-Grid-AutoColumn:"b" x:"b"
        `);
        }
    );

    test.each(PROTO_IDS)('a row with id %s added by transaction is a normal parent', async (id) => {
        const api = gridsManager.createGrid('myGrid', { ...gridOptions });

        api.applyTransaction({
            add: [
                { id, x: 'p' },
                { id: 'c', x: 'c', parentId: id },
            ],
        });

        expect(api.getRowNode(id)?.data.x).toBe('p');
        expect(api.getRowNode('c')?.parent?.id).toBe(id);
        expect(api.getRowNode('missing')).toBeUndefined();
        expect(warnedMissingParents()).toHaveLength(0);
    });
});
