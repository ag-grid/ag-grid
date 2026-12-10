import { waitFor } from '@testing-library/dom';
import {
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    mockGridLayout,
    nextAnimationFrame,
    triggerResizeObservers,
} from 'ag-test-utils';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';

import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnAutoSizeModule,
    GridStateModule,
    KeyCode,
    getGridElement,
} from 'ag-grid-community';

describe('Column Flex', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnApiModule] });
    afterEach(() => gridsManager.reset());

    test('flex columns have flex property set', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 2 },
            ],
        });
        expect(api.getColumn('a')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getFlex()).toBe(2);
        await new GridColumns(api, 'flex columns').checkColumns(`
            CENTER
            ├── a width:333 flex:1
            └── b width:667 flex:2
        `);
    });

    test('two flex cols 1:1 split remaining space equally', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(500);
        expect(api.getColumn('b')!.getActualWidth()).toBe(500);
        await new GridColumns(api, 'two flex 1:1').checkColumns(`
            CENTER
            ├── a width:500 flex:1
            └── b width:500 flex:1
        `);
    });

    test('two flex cols 1:2 split remaining space in 1:2 ratio', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 2 },
            ],
        });
        const a = api.getColumn('a')!.getActualWidth();
        const b = api.getColumn('b')!.getActualWidth();
        expect(a + b).toBe(1000);
        expect(b).toBeGreaterThan(a);
        expect(b / a).toBeGreaterThanOrEqual(1.9);
        await new GridColumns(api, 'two flex 1:2').checkColumns(`
            CENTER
            ├── a width:333 flex:1
            └── b width:667 flex:2
        `);
    });

    test('three flex cols 1:1:1 split equally', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 1 },
                { colId: 'c', flex: 1 },
            ],
        });
        const widths = ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getActualWidth());
        expect(widths.reduce((s, w) => s + w, 0)).toBe(1000);
        expect(Math.abs(widths[0] - widths[1])).toBeLessThanOrEqual(1);
        await new GridColumns(api, 'three flex 1:1:1').checkColumns(`
            CENTER
            ├── a width:333 flex:1
            ├── b width:334 flex:1
            └── c width:333 flex:1
        `);
    });

    test('fixed-width cols keep width, flex cols share the remainder', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', width: 200 },
                { colId: 'b', flex: 1 },
                { colId: 'c', width: 100 },
                { colId: 'd', flex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(200);
        expect(api.getColumn('c')!.getActualWidth()).toBe(100);
        const b = api.getColumn('b')!.getActualWidth();
        const d = api.getColumn('d')!.getActualWidth();
        expect(b + d).toBe(700);
        expect(Math.abs(b - d)).toBeLessThanOrEqual(1);
        await new GridColumns(api, 'fixed + flex mixed').checkColumns(`
            CENTER
            ├── a width:200
            ├── b width:350 flex:1
            ├── c width:100
            └── d width:350 flex:1
        `);
    });

    test('single flex col takes all remaining space after fixed cols', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', width: 300 },
                { colId: 'b', flex: 1 },
                { colId: 'c', width: 200 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(300);
        expect(api.getColumn('b')!.getActualWidth()).toBe(500);
        expect(api.getColumn('c')!.getActualWidth()).toBe(200);
        await new GridColumns(api, 'single flex with fixed').checkColumns(`
            CENTER
            ├── a width:300
            ├── b width:500 flex:1
            └── c width:200
        `);
    });

    test('flex with minWidth is respected', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1, minWidth: 300 },
                { colId: 'b', flex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBeGreaterThanOrEqual(300);
        await new GridColumns(api, 'flex with minWidth').checkColumns(`
            CENTER
            ├── a width:500 flex:1
            └── b width:500 flex:1
        `);
    });

    test('flex with maxWidth clamps the col', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1, maxWidth: 200 },
                { colId: 'b', flex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(200);
        expect(api.getColumn('b')!.getActualWidth()).toBe(800);
        await new GridColumns(api, 'flex with maxWidth').checkColumns(`
            CENTER
            ├── a width:200 flex:1
            └── b width:800 flex:1
        `);
    });

    test('flex respects both minWidth and maxWidth on the same col', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1, minWidth: 100, maxWidth: 300 },
                { colId: 'b', flex: 10 },
            ],
        });
        const a = api.getColumn('a')!.getActualWidth();
        expect(a).toBeGreaterThanOrEqual(100);
        expect(a).toBeLessThanOrEqual(300);
        await new GridColumns(api, 'flex with both min/max').checkColumns(`
            CENTER
            ├── a width:100 flex:1
            └── b width:900 flex:10
        `);
    });

    test('minWidth extends a flex col whose natural share would be smaller', async () => {
        // Natural distribution: a gets 1/10 of 1000 = 100. minWidth bumps it to 300.
        // Remaining 700 distributed across the other 9 flex cols.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1, minWidth: 300 },
                ...Array.from({ length: 9 }, (_, i) => ({ colId: `b${i}`, flex: 1 })),
            ],
        });
        await new GridColumns(api, `minWidth extends a flex col whose natural share would be smaller setup`)
            .checkColumns(`
                CENTER
                ├── a width:300 flex:1
                ├── b0 width:78 flex:1
                ├── b1 width:78 flex:1
                ├── b2 width:77 flex:1
                ├── b3 width:78 flex:1
                ├── b4 width:78 flex:1
                ├── b5 width:78 flex:1
                ├── b6 width:77 flex:1
                ├── b7 width:78 flex:1
                └── b8 width:78 flex:1
            `);
        await new GridRows(api, `minWidth extends a flex col whose natural share would be smaller setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getActualWidth()).toBe(300);
        const others = Array.from({ length: 9 }, (_, i) => api.getColumn(`b${i}`)!.getActualWidth());
        expect(others.reduce((s, w) => s + w, 0)).toBe(700);
        expect(Math.abs(others[0] - 700 / 9)).toBeLessThanOrEqual(1);
        await new GridRows(api, `minWidth extends a flex col whose natural share would be smaller final state`).check(
            `
                ROOT id:ROOT_NODE_ID
            `
        );
    });

    test('maxWidth below an inherited minWidth caps at maxWidth and still fills the viewport', async () => {
        // defaultColDef.minWidth (150) exceeds the per-col maxWidth on b/c, an incoherent config.
        // maxWidth must win and the freed space must flow to the unconstrained flex cols (no gap).
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 1, maxWidth: 120 },
                { colId: 'c', flex: 1, maxWidth: 100 },
                { colId: 'd', flex: 1 },
            ],
            defaultColDef: { flex: 1, minWidth: 150 },
        });
        // GridColumns snapshot is skipped: its validator (correctly) rejects the incoherent min>max config.
        const widths = ['a', 'b', 'c', 'd'].map((id) => api.getColumn(id)!.getActualWidth());
        expect(widths.reduce((s, w) => s + w, 0)).toBe(1000);
        expect(api.getColumn('b')!.getActualWidth()).toBe(120);
        expect(api.getColumn('c')!.getActualWidth()).toBe(100);
        expect(api.getColumn('a')!.getActualWidth()).toBe(390);
        expect(api.getColumn('d')!.getActualWidth()).toBe(390);
    });

    test('all flex cols hit maxWidth: total stays under viewport', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1, maxWidth: 200 },
                { colId: 'b', flex: 1, maxWidth: 200 },
                { colId: 'c', flex: 1, maxWidth: 200 },
            ],
        });
        // Each capped at 200; total = 600 even though viewport is 1000.
        expect(api.getColumn('a')!.getActualWidth()).toBe(200);
        expect(api.getColumn('b')!.getActualWidth()).toBe(200);
        expect(api.getColumn('c')!.getActualWidth()).toBe(200);
        await new GridColumns(api, 'all hit maxWidth').checkColumns(`
            CENTER
            ├── a width:200 flex:1
            ├── b width:200 flex:1
            └── c width:200 flex:1
        `);
    });

    test('manually resizing a flex col disables its flex', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 1 },
            ],
        });
        await new GridColumns(api, `manually resizing a flex col disables its flex setup`).checkColumns(`
            CENTER
            ├── a width:500 flex:1
            └── b width:500 flex:1
        `);
        await new GridRows(api, `manually resizing a flex col disables its flex setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getFlex()).toBe(1);

        api.setColumnWidths([{ key: 'a', newWidth: 300 }]);
        await new GridColumns(api, `manually resizing a flex col disables its flex after setColumnWidths`).checkColumns(
            `
                CENTER
                ├── a width:300
                └── b width:700 flex:1
            `
        );

        expect(api.getColumn('a')!.getActualWidth()).toBe(300);
        expect(api.getColumn('a')!.getFlex()).toBeNull();
        expect(api.getColumn('b')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getActualWidth()).toBe(700);
    });

    test('a shift resize disables flex on the column it takes from too', async () => {
        const api = gridsManager.createGrid('myGrid', {
            colResizeDefault: 'shift',
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 1 },
                { colId: 'c', flex: 1 },
            ],
        });

        api.setColumnWidths([{ key: 'a', newWidth: 383 }]);

        await new GridColumns(api, 'a shift resize disables flex on the column it takes from too').checkColumns(`
            CENTER
            ├── a width:383
            ├── b width:284
            └── c width:333 flex:1
        `);
    });

    test('unpinning the last pinned col re-flexes the centre to the whole width', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'p', width: 200, pinned: 'left' },
                { colId: 'a', flex: 1 },
            ],
        });
        await new GridColumns(api, 'before unpinning').checkColumns(`
            LEFT
            └── p width:200
            CENTER
            └── a width:800 flex:1
        `);

        api.setGridOption('columnDefs', [
            { colId: 'p', width: 200, pinned: null },
            { colId: 'a', flex: 1 },
        ]);

        await new GridColumns(api, 'after unpinning').checkColumns(`
            CENTER
            ├── p width:200
            └── a width:800 flex:1
        `);
    });

    test('resizing a col re-flexes only the flex cols after it', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 1 },
                { colId: 'c', flex: 1 },
            ],
        });
        await new GridColumns(api, 'before resizing the middle col').checkColumns(`
            CENTER
            ├── a width:333 flex:1
            ├── b width:334 flex:1
            └── c width:333 flex:1
        `);

        const resized: { columns: string[]; flexColumns: string[] }[] = [];
        api.addEventListener('columnResized', (event) => {
            resized.push({
                columns: event.columns!.map((col) => col.getColId()),
                flexColumns: event.flexColumns!.map((col) => col.getColId()),
            });
        });

        api.setColumnWidths([{ key: 'b', newWidth: 200 }]);

        await new GridColumns(api, 'after resizing the middle col').checkColumns(`
            CENTER
            ├── a width:333 flex:1
            ├── b width:200
            └── c width:467 flex:1
        `);
        // the event names the cols the resize re-flexed with the one it resized
        await waitFor(() => expect(resized).toEqual([{ columns: ['b', 'c'], flexColumns: ['c'] }]));
    });

    test.each([
        ['column state change', 700, (api: GridApi) => api.applyColumnState({ state: [{ colId: 'a', width: 300 }] })],
        ['auto-size', 880, (api: GridApi) => api.autoSizeColumns(['a'])],
    ])('a %s lists the flex columns it re-flexed with the column it resized', async (_change, expectedB, resize) => {
        const api = gridsManager.createGrid(
            'myGrid',
            {
                columnDefs: [
                    { colId: 'a', field: 'a', width: 200, minWidth: 120 },
                    { colId: 'b', flex: 1 },
                ],
                rowData: [{ a: 'x' }],
            },
            { modules: [ColumnAutoSizeModule] }
        );
        const resized: { columns: string[]; flexColumns: string[] | null }[] = [];
        api.addEventListener('columnResized', (event) => {
            resized.push({
                columns: event.columns!.map((col) => col.getColId()),
                flexColumns: event.flexColumns?.map((col) => col.getColId()) ?? null,
            });
        });

        resize(api);

        // every flex col re-flexed, so they are listed in `columns` and `flexColumns` is null
        await waitFor(() => expect(resized).toEqual([{ columns: ['a', 'b'], flexColumns: null }]));
        expect(api.getColumn('b')!.getActualWidth()).toBe(expectedB);
    });

    test.each([false, true])(
        'with enableRtl %s and pinned cols on both sides, resizing a centre col re-flexes only the flex cols after it',
        (enableRtl) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'l1', width: 100, pinned: 'left' },
                    { colId: 'l2', width: 100, pinned: 'left' },
                    { colId: 'r', width: 100, pinned: 'right' },
                    ...['a', 'b', 'c'].map((colId) => ({ colId, flex: 1 })),
                ],
                enableRtl,
            });

            api.setColumnWidths([{ key: 'b', newWidth: 200 }]);

            expect(
                ['a', 'b', 'c'].map(
                    (id) => `${id}:${api.getColumn(id)!.getActualWidth()}:${api.getColumn(id)!.getFlex()}`
                )
            ).toEqual(['a:233:1', 'b:200:null', 'c:267:1']);
        }
    );

    test('a flex given by applyColumnState or new colDefs is re-flexed by the next resize', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', width: 100 },
                { colId: 'b', width: 100 },
            ],
        });

        api.applyColumnState({ state: [{ colId: 'b', flex: 1 }] });
        api.setColumnWidths([{ key: 'a', newWidth: 300 }]);
        await new GridColumns(api, 'flex from column state').checkColumns(`
            CENTER
            ├── a width:300
            └── b width:700 flex:1
        `);

        api.setGridOption('columnDefs', [
            { colId: 'a', width: 100 },
            { colId: 'c', flex: 1 },
        ]);
        api.setColumnWidths([{ key: 'a', newWidth: 400 }]);
        await new GridColumns(api, 'flex from new colDefs').checkColumns(`
            CENTER
            ├── a width:400
            └── c width:600 flex:1
        `);
    });

    test('flex defined on defaultColDef applies to all cols', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            defaultColDef: { flex: 1 },
        });
        await new GridColumns(api, `flex defined on defaultColDef applies to all cols setup`).checkColumns(`
            CENTER
            ├── a width:333 flex:1
            ├── b width:334 flex:1
            └── c width:333 flex:1
        `);
        await new GridRows(api, `flex defined on defaultColDef applies to all cols setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getFlex()).toBe(1);
        expect(api.getColumn('c')!.getFlex()).toBe(1);
        // All three split 1000 evenly.
        const widths = ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getActualWidth());
        expect(widths.reduce((s, w) => s + w, 0)).toBe(1000);
        await new GridRows(api, `flex defined on defaultColDef applies to all cols final state`).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('per-col flex overrides defaultColDef flex', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a' }, // inherits flex:1 from default
                { colId: 'b', flex: 3 }, // overrides to 3
            ],
            defaultColDef: { flex: 1 },
        });
        await new GridColumns(api, `per-col flex overrides defaultColDef flex setup`).checkColumns(`
            CENTER
            ├── a width:250 flex:1
            └── b width:750 flex:3
        `);
        await new GridRows(api, `per-col flex overrides defaultColDef flex setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getFlex()).toBe(3);
        // 1000 split 1:3 → 250 + 750.
        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
        expect(api.getColumn('b')!.getActualWidth()).toBe(750);
        await new GridRows(api, `per-col flex overrides defaultColDef flex final state`).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('initialFlex applies when flex is not set', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', initialFlex: 1 },
                { colId: 'b', initialFlex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getFlex()).toBe(1);
        await new GridColumns(api, 'initialFlex applied').checkColumns(`
            CENTER
            ├── a width:500 flex:1
            └── b width:500 flex:1
        `);
    });

    test('flex overrides initialFlex when both set', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a', flex: 3, initialFlex: 1 }],
        });
        expect(api.getColumn('a')!.getFlex()).toBe(3);
        await new GridColumns(api, 'flex overrides initialFlex').checkColumns(`
            CENTER
            └── a width:1000 flex:3
        `);
    });

    test('pinned cols are not flexed (only center cols participate)', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', pinned: 'left', width: 150, flex: 1 },
                { colId: 'b', flex: 1 },
                { colId: 'c', flex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(150);
        expect(api.getColumn('b')!.getActualWidth() + api.getColumn('c')!.getActualWidth()).toBe(850);
        await new GridColumns(api, 'pinned not flexed').checkColumns(`
            LEFT
            └── a width:150 flex:1
            CENTER
            ├── b width:425 flex:1
            └── c width:425 flex:1
        `);
    });

    test('resizing a pinned col, or a centre col past the pinned ones, re-flexes the centre cols', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'athlete', pinned: 'left', width: 150 },
                { colId: 'age', flex: 1 },
                { colId: 'country', flex: 1 },
                { colId: 'total', pinned: 'right', width: 150 },
            ],
        });
        await new GridColumns(api, 'before pinned resize').checkColumns(`
            LEFT
            └── athlete width:150
            CENTER
            ├── age width:350 flex:1
            └── country width:350 flex:1
            RIGHT
            └── total width:150
        `);

        api.setColumnWidths([{ key: 'athlete', newWidth: 100 }]);

        await new GridColumns(api, 'after left-pinned resize').checkColumns(`
            LEFT
            └── athlete width:100
            CENTER
            ├── age width:375 flex:1
            └── country width:375 flex:1
            RIGHT
            └── total width:150
        `);

        api.setColumnWidths([{ key: 'total', newWidth: 100 }]);

        await new GridColumns(api, 'after right-pinned resize').checkColumns(`
            LEFT
            └── athlete width:100
            CENTER
            ├── age width:400 flex:1
            └── country width:400 flex:1
            RIGHT
            └── total width:100
        `);

        api.setColumnWidths([{ key: 'age', newWidth: 300 }]);

        await new GridColumns(api, 'after centre resize').checkColumns(`
            LEFT
            └── athlete width:100
            CENTER
            ├── age width:300
            └── country width:500 flex:1
            RIGHT
            └── total width:100
        `);
    });

    test('a viewport resize back to the previously reported centre width still re-flexes', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'athlete', pinned: 'left', width: 200 },
                    { colId: 'age', flex: 1 },
                    { colId: 'country', flex: 1 },
                ],
            });
            const centreWidth = () =>
                api.getColumn('age')!.getActualWidth() + api.getColumn('country')!.getActualWidth();
            expect(centreWidth()).toBe(800);

            mockGridLayout.gridWidth = 1100;
            triggerResizeObservers();
            await waitFor(() => expect(centreWidth()).toBe(900));

            api.setColumnWidths([{ key: 'athlete', newWidth: 150 }]);
            expect(centreWidth()).toBe(950);

            // The same centre width, 900, is reachable from two different pinned widths, so an equality
            // memo only holds if it is the one the flex pass itself owns.
            mockGridLayout.gridWidth = 1050;
            triggerResizeObservers();
            await waitFor(() => expect(centreWidth()).toBe(900));
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('a viewport resize leaves flex columns held at their maxWidth as they are, and reports no resize', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', flex: 1, maxWidth: 200 },
                    { colId: 'b', flex: 1, maxWidth: 200 },
                ],
            });
            await waitFor(() => expect(api.getColumn('b')!.getActualWidth()).toBe(200));
            const resized: string[] = [];
            api.addEventListener('columnResized', (e) => resized.push(e.source));

            mockGridLayout.gridWidth = 1100;
            triggerResizeObservers();
            await asyncSetTimeout(0);

            expect([api.getAllDisplayedColumns().map((col) => col.getActualWidth()), resized]).toEqual([
                [200, 200],
                [],
            ]);
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('a viewport resize tells a flexed column its width once every flexed column is laid out', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', flex: 1 },
                    { colId: 'b', flex: 1 },
                ],
            });
            const b = api.getColumn('b')!;
            const seen: (number | null)[] = [];
            api.getColumn('a')!.addEventListener('widthChanged', () => seen.push(b.getLeft()));

            mockGridLayout.gridWidth = 1100;
            triggerResizeObservers();
            await waitFor(() => expect(b.getActualWidth()).toBe(550));

            expect(seen).toEqual([550]);
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('pinned col with flex does not flex centre cols (lastFlexIndex counts only centre)', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', pinned: 'left', width: 150, flex: 1 },
                { colId: 'b', width: 200 },
                { colId: 'c', width: 300 },
            ],
        });

        expect(api.getColumn('a')!.getActualWidth()).toBe(150);
        expect(api.getColumn('b')!.getActualWidth()).toBe(200);
        expect(api.getColumn('c')!.getActualWidth()).toBe(300);
        await new GridColumns(api, 'pinned flex does not flex centre').checkColumns(`
            LEFT
            └── a width:150 flex:1
            CENTER
            ├── b width:200
            └── c width:300
        `);
    });

    test('a grid with no centre columns keeps its pinned flex column at its width and flex', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', pinned: 'left', width: 150, flex: 1 },
                { colId: 'b', pinned: 'right', width: 120 },
            ],
        });

        expect(api.getColumnState().map(({ colId, width, flex, pinned }) => ({ colId, width, flex, pinned }))).toEqual([
            { colId: 'a', width: 150, flex: 1, pinned: 'left' },
            { colId: 'b', width: 120, flex: null, pinned: 'right' },
        ]);
    });

    test('hidden col with flex is excluded from sizing', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1, hide: true },
                { colId: 'b', flex: 1 },
                { colId: 'c', flex: 1 },
            ],
        });
        expect(api.getColumn('b')!.getActualWidth() + api.getColumn('c')!.getActualWidth()).toBe(1000);
        await new GridColumns(api, 'hidden flex excluded').checkColumns(`
            CENTER
            ├── b width:500 flex:1
            └── c width:500 flex:1
        `);
    });

    test('flex: 0 is treated as no flex', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 0, width: 100 },
                { colId: 'b', flex: 1 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(100);
        expect(api.getColumn('b')!.getActualWidth()).toBe(900);
        await new GridColumns(api, 'flex 0 = no flex').checkColumns(`
            CENTER
            ├── a width:100
            └── b width:900 flex:1
        `);
    });

    test('grid with no flex cols leaves widths untouched', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', width: 100 },
                { colId: 'b', width: 200 },
            ],
        });
        expect(api.getColumn('a')!.getActualWidth()).toBe(100);
        expect(api.getColumn('b')!.getActualWidth()).toBe(200);
        await new GridColumns(api, 'no flex cols').checkColumns(`
            CENTER
            ├── a width:100
            └── b width:200
        `);
    });

    test('adding flex via setColumnDefs activates flex sizing', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', width: 100 },
                { colId: 'b', width: 100 },
            ],
        });
        expect(api.getColumn('a')!.getFlex()).toBeNull();

        api.setGridOption('columnDefs', [
            { colId: 'a', flex: 1 },
            { colId: 'b', flex: 2 },
        ]);

        expect(api.getColumn('a')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getFlex()).toBe(2);
        await new GridColumns(api, 'flex added').checkColumns(`
            CENTER
            ├── a width:333 flex:1
            └── b width:667 flex:2
        `);
    });

    test('clearing flex with explicit null via setColumnDefs deactivates flex sizing', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 2 },
            ],
        });
        expect(api.getColumn('a')!.getFlex()).toBe(1);

        api.setGridOption('columnDefs', [
            { colId: 'a', flex: null as any, width: 100 },
            { colId: 'b', flex: null as any, width: 100 },
        ]);

        expect(api.getColumn('a')!.getFlex()).toBeNull();
        expect(api.getColumn('b')!.getFlex()).toBeNull();
        await new GridColumns(api, 'flex cleared').checkColumns(`
            CENTER
            ├── a width:100
            └── b width:100
        `);
    });

    test('switching from flex to fixed via setColumnDefs preserves the new width', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a', flex: 1 }],
        });
        await new GridColumns(api, `switching from flex to fixed via setColumnDefs preserves the new width setup`)
            .checkColumns(`
                CENTER
                └── a width:1000 flex:1
            `);
        await new GridRows(api, `switching from flex to fixed via setColumnDefs preserves the new width setup`).check(
            `
                ROOT id:ROOT_NODE_ID
            `
        );
        expect(api.getColumn('a')!.getActualWidth()).toBe(1000);

        api.setGridOption('columnDefs', [{ colId: 'a', flex: null as any, width: 250 }]);
        await new GridColumns(
            api,
            `switching from flex to fixed via setColumnDefs preserves the new width after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            └── a width:250
        `);
        await new GridRows(
            api,
            `switching from flex to fixed via setColumnDefs preserves the new width after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
    });

    test('mutating flex in place on the same colDef ref is picked up', async () => {
        const cols: ColDef[] = [{ colId: 'a', flex: 1 }];
        const api = gridsManager.createGrid('myGrid', { columnDefs: cols });

        expect(api.getColumn('a')!.getFlex()).toBe(1);

        cols[0].flex = 4;
        api.setGridOption('columnDefs', cols);

        expect(api.getColumn('a')!.getFlex()).toBe(4);
        await new GridColumns(api, 'flex mutated in place').checkColumns(`
            CENTER
            └── a width:1000 flex:4
        `);
    });

    test('flex cols inside a column group are flexed individually (groups have no width)', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    groupId: 'g1',
                    children: [
                        { colId: 'a', flex: 1 },
                        { colId: 'b', flex: 1 },
                    ],
                },
            ],
        });
        // 1000px split 1:1 across the two children inside the group.
        expect(api.getColumn('a')!.getActualWidth()).toBe(500);
        expect(api.getColumn('b')!.getActualWidth()).toBe(500);
        await new GridColumns(api, 'flex inside group').checkColumns(`
            CENTER
            └─┬ GROUP
              ├── a width:500 flex:1
              └── b width:500 flex:1
        `);
    });

    test('mixed flex + fixed across two groups respects group boundaries (flex sees centre row only)', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    groupId: 'g1',
                    children: [
                        { colId: 'a', width: 150 },
                        { colId: 'b', flex: 1 },
                    ],
                },
                {
                    groupId: 'g2',
                    children: [
                        { colId: 'c', flex: 2 },
                        { colId: 'd', width: 100 },
                    ],
                },
            ],
        });
        // Fixed cols: a=150, d=100 → 250 consumed. Remaining 750 split 1:2 → b≈250, c≈500.
        expect(api.getColumn('a')!.getActualWidth()).toBe(150);
        expect(api.getColumn('d')!.getActualWidth()).toBe(100);
        const b = api.getColumn('b')!.getActualWidth();
        const c = api.getColumn('c')!.getActualWidth();
        expect(b + c).toBe(750);
        expect(c).toBeGreaterThan(b);
        await new GridColumns(api, 'flex across groups').checkColumns(`
            CENTER
            ├─┬ GROUP
            │ ├── a width:150
            │ └── b width:250 flex:1
            └─┬ GROUP
              ├── c width:500 flex:2
              └── d width:100
        `);
    });

    test('flex with nested column groups', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    groupId: 'outer',
                    children: [
                        { colId: 'a', flex: 1 },
                        {
                            groupId: 'inner',
                            children: [
                                { colId: 'b', flex: 1 },
                                { colId: 'c', flex: 2 },
                            ],
                        },
                    ],
                },
            ],
        });
        // All three leaves participate: a (1), b (1), c (2). Sum 4 → a=250, b=250, c=500.
        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
        expect(api.getColumn('b')!.getActualWidth()).toBe(250);
        expect(api.getColumn('c')!.getActualWidth()).toBe(500);
        await new GridColumns(api, 'flex nested groups').checkColumns(`
            CENTER
            └─┬ GROUP
              ├── a width:250 flex:1
              └─┬ GROUP
                ├── b width:250 flex:1
                └── c width:500 flex:2
        `);
    });

    test('20 flex cols (1:1:...:1) split equally', async () => {
        const cols: ColDef[] = Array.from({ length: 20 }, (_, i) => ({ colId: `c${i}`, flex: 1 }));
        const api = gridsManager.createGrid('myGrid', { columnDefs: cols });
        await new GridColumns(api, `20 flex cols (1:1:...:1) split equally setup`).checkColumns(`
            CENTER
            ├── c0 width:50 flex:1
            ├── c1 width:50 flex:1
            ├── c2 width:50 flex:1
            ├── c3 width:50 flex:1
            ├── c4 width:50 flex:1
            ├── c5 width:50 flex:1
            ├── c6 width:50 flex:1
            ├── c7 width:50 flex:1
            ├── c8 width:50 flex:1
            ├── c9 width:50 flex:1
            ├── c10 width:50 flex:1
            ├── c11 width:50 flex:1
            ├── c12 width:50 flex:1
            ├── c13 width:50 flex:1
            ├── c14 width:50 flex:1
            ├── c15 width:50 flex:1
            ├── c16 width:50 flex:1
            ├── c17 width:50 flex:1
            ├── c18 width:50 flex:1
            └── c19 width:50 flex:1
        `);
        await new GridRows(api, `20 flex cols (1:1:...:1) split equally setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);

        const widths = cols.map((c) => api.getColumn(c.colId!)!.getActualWidth());
        expect(widths.reduce((s, w) => s + w, 0)).toBe(1000);
        // 1000 / 20 = 50; rounding errors absorbed by last.
        expect(Math.abs(widths[0] - 50)).toBeLessThanOrEqual(1);
        await new GridRows(api, `20 flex cols (1:1:...:1) split equally final state`).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('mixed 10 flex + 10 fixed cols distribute correctly', async () => {
        const cols: ColDef[] = [];
        for (let i = 0; i < 10; ++i) {
            cols.push({ colId: `f${i}`, width: 40 });
        }
        for (let i = 0; i < 10; ++i) {
            cols.push({ colId: `x${i}`, flex: 1 });
        }
        const api = gridsManager.createGrid('myGrid', { columnDefs: cols });
        await new GridColumns(api, `mixed 10 flex + 10 fixed cols distribute correctly setup`).checkColumns(`
            CENTER
            ├── f0 width:40
            ├── f1 width:40
            ├── f2 width:40
            ├── f3 width:40
            ├── f4 width:40
            ├── f5 width:40
            ├── f6 width:40
            ├── f7 width:40
            ├── f8 width:40
            ├── f9 width:40
            ├── x0 width:60 flex:1
            ├── x1 width:60 flex:1
            ├── x2 width:60 flex:1
            ├── x3 width:60 flex:1
            ├── x4 width:60 flex:1
            ├── x5 width:60 flex:1
            ├── x6 width:60 flex:1
            ├── x7 width:60 flex:1
            ├── x8 width:60 flex:1
            └── x9 width:60 flex:1
        `);
        await new GridRows(api, `mixed 10 flex + 10 fixed cols distribute correctly setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);

        // Fixed 10 × 40 = 400. Flex shares remaining 600 / 10 = 60 each.
        for (let i = 0; i < 10; ++i) {
            expect(api.getColumn(`f${i}`)!.getActualWidth()).toBe(40);
        }
        const flexWidths = Array.from({ length: 10 }, (_, i) => api.getColumn(`x${i}`)!.getActualWidth());
        expect(flexWidths.reduce((s, w) => s + w, 0)).toBe(600);
        expect(Math.abs(flexWidths[0] - 60)).toBeLessThanOrEqual(1);
        await new GridRows(api, `mixed 10 flex + 10 fixed cols distribute correctly final state`).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('flex columns fill a fractional viewport width without overflowing it, on creation, a viewport resize and a column resize', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            mockGridLayout.gridWidth = 1000.5;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', flex: 1 },
                    { colId: 'b', flex: 1 },
                    { colId: 'c', flex: 1 },
                ],
            });
            const widths = () => ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getActualWidth());
            expect(widths()).toEqual([333, 334, 333]);

            mockGridLayout.gridWidth = 1100.5;
            triggerResizeObservers();
            await waitFor(() => expect(widths()).toEqual([367, 366, 367]));

            api.setColumnWidths([{ key: 'a', newWidth: 300 }]);
            expect(widths()).toEqual([300, 400, 400]);
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('tabbing across flex columns in a fractional viewport width does not scroll horizontally', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            mockGridLayout.gridWidth = 1000.5;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', flex: 1 },
                    { colId: 'b', flex: 1 },
                    { colId: 'c', flex: 1 },
                ],
                rowData: [{}, {}],
            });
            const viewport = getGridElement(api)!.querySelector<HTMLElement>('.ag-grid-viewport')!;
            const tab = () =>
                document.activeElement!.dispatchEvent(
                    new KeyboardEvent('keydown', { key: KeyCode.TAB, bubbles: true, cancelable: true })
                );
            const focusAndScroll = () => {
                const cell = api.getFocusedCell();
                return { row: cell?.rowIndex, col: cell?.column.getColId(), scrollLeft: viewport.scrollLeft };
            };

            api.setFocusedCell(0, 'b');
            tab();
            expect(focusAndScroll()).toEqual({ row: 0, col: 'c', scrollLeft: 0 });
            tab();
            expect(focusAndScroll()).toEqual({ row: 1, col: 'a', scrollLeft: 0 });
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('fractional flex values (0.5 + 0.5) split equally', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 0.5 },
                { colId: 'b', flex: 0.5 },
            ],
        });
        await new GridColumns(api, `fractional flex values (0.5 + 0.5) split equally setup`).checkColumns(`
            CENTER
            ├── a width:500 flex:0.5
            └── b width:500 flex:0.5
        `);
        await new GridRows(api, `fractional flex values (0.5 + 0.5) split equally setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getActualWidth()).toBe(500);
        expect(api.getColumn('b')!.getActualWidth()).toBe(500);
        await new GridRows(api, `fractional flex values (0.5 + 0.5) split equally final state`).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('flex factors summing below 1 fill only that fraction of the space, as CSS flex does', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 0.25 },
                { colId: 'b', flex: 0.25 },
            ],
        });
        expect(['a', 'b'].map((id) => api.getColumn(id)!.getActualWidth())).toEqual([250, 250]);
    });

    test('very large flex value still respects total viewport (with explicit minWidth: 0)', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1000, minWidth: 0 },
                { colId: 'b', flex: 1, minWidth: 0 },
            ],
        });
        await new GridColumns(
            api,
            `very large flex value still respects total viewport (with explicit minWidth: 0) setup`
        ).checkColumns(`
            CENTER
            ├── a width:999 flex:1000
            └── b width:1 flex:1
        `);
        await new GridRows(api, `very large flex value still respects total viewport (with explicit minWidth: 0) setup`)
            .check(`
                ROOT id:ROOT_NODE_ID
            `);
        const a = api.getColumn('a')!.getActualWidth();
        const b = api.getColumn('b')!.getActualWidth();
        expect(a + b).toBe(1000);
        expect(a).toBeGreaterThan(990);
        expect(b).toBeLessThan(10);
        await new GridRows(
            api,
            `very large flex value still respects total viewport (with explicit minWidth: 0) final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('default minWidth clamps a very small flex share to the default min', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1000 },
                { colId: 'b', flex: 1 },
            ],
        });
        await new GridColumns(api, `default minWidth clamps a very small flex share to the default min setup`)
            .checkColumns(`
                CENTER
                ├── a width:964 flex:1000
                └── b width:36 flex:1
            `);
        await new GridRows(api, `default minWidth clamps a very small flex share to the default min setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getActualWidth() + api.getColumn('b')!.getActualWidth()).toBe(1000);
        expect(api.getColumn('b')!.getActualWidth()).toBeGreaterThan(10);
        await new GridRows(api, `default minWidth clamps a very small flex share to the default min final state`).check(
            `
                ROOT id:ROOT_NODE_ID
            `
        );
    });

    test('flex widths persist across rowData updates', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', flex: 1 },
                { colId: 'b', flex: 3 },
            ],
        });
        await new GridColumns(api, `flex widths persist across rowData updates setup`).checkColumns(`
            CENTER
            ├── a width:250 flex:1
            └── b width:750 flex:3
        `);
        await new GridRows(api, `flex widths persist across rowData updates setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
        expect(api.getColumn('b')!.getActualWidth()).toBe(750);

        api.setGridOption('rowData', [{ x: 1 }, { x: 2 }]);
        await new GridRows(api, `flex widths persist across rowData updates after setGridOption rowData`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0
            └── LEAF id:1
        `);

        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
        expect(api.getColumn('b')!.getActualWidth()).toBe(750);
    });

    test('flex inherited via columnTypes', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', type: 'flexed' },
                { colId: 'b', type: 'flexed' },
            ],
            columnTypes: {
                flexed: { flex: 1 },
            },
        });
        await new GridColumns(api, `flex inherited via columnTypes setup`).checkColumns(`
            CENTER
            ├── a width:500 flex:1
            └── b width:500 flex:1
        `);
        await new GridRows(api, `flex inherited via columnTypes setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);
        expect(api.getColumn('a')!.getFlex()).toBe(1);
        expect(api.getColumn('b')!.getFlex()).toBe(1);
        expect(api.getColumn('a')!.getActualWidth()).toBe(500);
        expect(api.getColumn('b')!.getActualWidth()).toBe(500);
        await new GridRows(api, `flex inherited via columnTypes final state`).check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('refreshing with the same defs does not change widths', async () => {
        const cols: ColDef[] = [
            { colId: 'a', flex: 1 },
            { colId: 'b', flex: 2 },
        ];
        const api = gridsManager.createGrid('myGrid', { columnDefs: cols });
        await new GridColumns(api, `refreshing with the same defs does not change widths setup`).checkColumns(`
            CENTER
            ├── a width:333 flex:1
            └── b width:667 flex:2
        `);
        await new GridRows(api, `refreshing with the same defs does not change widths setup`).check(`
            ROOT id:ROOT_NODE_ID
        `);

        const a1 = api.getColumn('a')!.getActualWidth();
        const b1 = api.getColumn('b')!.getActualWidth();

        api.setGridOption('columnDefs', cols);
        await new GridColumns(
            api,
            `refreshing with the same defs does not change widths after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── a width:333 flex:1
            └── b width:667 flex:2
        `);
        await new GridRows(api, `refreshing with the same defs does not change widths after setGridOption columnDefs`)
            .check(`
                ROOT id:ROOT_NODE_ID
            `);

        expect(api.getColumn('a')!.getActualWidth()).toBe(a1);
        expect(api.getColumn('b')!.getActualWidth()).toBe(b1);
    });

    test('a viewport re-flex reports only the columns with a positive flex as flexing', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', flex: 1 },
                    { colId: 'b', flex: -1, width: 100 },
                ],
            });
            const flexing: string[][] = [];
            api.addEventListener('columnResized', (event) => {
                if (event.source === 'flex') {
                    flexing.push((event.flexColumns ?? []).map((col) => col.getColId()));
                }
            });

            mockGridLayout.gridWidth = 1200;
            triggerResizeObservers();

            await waitFor(() => expect(flexing).toEqual([['a']]), { interval: 5 });
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('initialState sizing one column keeps the flexed widths of the others, created with the columns or given them later', async () => {
        const stateGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnApiModule, GridStateModule],
        });
        onTestFinished(() => stateGridsManager.reset());
        const columnDefs: ColDef[] = [{ field: 'id' }, { field: 'c' }, { field: 'b' }];
        const rowData = [
            { id: '7', c: 5, b: 'q' },
            { id: '8', c: 6, b: 'r' },
        ];
        const initialState = { columnSizing: { columnSizingModel: [{ colId: 'c', width: 222 }] } };
        const expected = [
            { colId: 'id', width: 333, flex: null },
            { colId: 'c', width: 222, flex: null },
            { colId: 'b', width: 333, flex: null },
        ];
        const read = (api: GridApi) => api.getColumnState().map(({ colId, width, flex }) => ({ colId, width, flex }));

        const created = stateGridsManager.createGrid('created', {
            columnDefs,
            defaultColDef: { flex: 1 },
            initialState,
            rowData,
        });
        await waitFor(() => expect(read(created)).toEqual(expected), { timeout: 1000 });
        await asyncSetTimeout(0);
        expect(read(created)).toEqual(expected);

        const updated = stateGridsManager.createGrid('updated', { rowData: [], initialState });
        await asyncSetTimeout(0);
        updated.updateGridOptions({ defaultColDef: { flex: 1 }, columnDefs, rowData });
        await waitFor(() => expect(read(updated)).toEqual(expected), { timeout: 1000 });
        await asyncSetTimeout(0);
        expect(read(updated)).toEqual(expected);
    });
});

describe('Column Flex with animateColumnResizing', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnApiModule] });
    afterEach(() => gridsManager.reset());

    const columnDefs: (ColDef | ColGroupDef)[] = [
        { groupId: 'g', children: [{ colId: 'a' }, { colId: 'b', columnGroupShow: 'open' }] },
        { colId: 'c' },
    ];
    const isAnimating = (api: GridApi) => api.getGridElement()!.querySelector('.ag-animate-autosize') !== null;

    test.each<[string, (api: GridApi) => void]>([
        ['setColumnsVisible', (api) => api.setColumnsVisible(['c'], false)],
        ['applyColumnState', (api) => api.applyColumnState({ state: [{ colId: 'c', hide: true }] })],
        ['setColumnGroupOpened', (api) => api.setColumnGroupOpened('g', true)],
        ['setGridOption columnDefs', (api) => api.setGridOption('columnDefs', [{ colId: 'a' }])],
    ])('%s animates the flex width change, even with suppressColumnMoveAnimation', async (_, change) => {
        const animated = gridsManager.createGrid('animated', {
            columnDefs,
            defaultColDef: { flex: 1 },
            animateColumnResizing: true,
            suppressColumnMoveAnimation: true,
        });
        const plain = gridsManager.createGrid('plain', { columnDefs, defaultColDef: { flex: 1 } });
        const widthBefore = animated.getColumn('a')!.getActualWidth();
        vi.useFakeTimers();
        onTestFinished(() => {
            vi.useRealTimers();
        });

        change(animated);
        change(plain);

        expect(isAnimating(animated)).toBe(true);
        expect(isAnimating(plain)).toBe(false);
        expect(animated.getColumn('a')!.getActualWidth()).not.toBe(widthBefore);
        expect(animated.getColumn('a')!.getActualWidth()).toBe(plain.getColumn('a')!.getActualWidth());
        await vi.advanceTimersByTimeAsync(250);
        expect(isAnimating(animated)).toBe(false);
    });

    test.each<[string, (api: GridApi) => void, string[]]>([
        [
            'applyColumnState',
            (api) => api.applyColumnState({ state: [{ colId: 'a' }, { colId: 'b' }], applyOrder: true }),
            ['a', 'b'],
        ],
        ['resetColumnState', (api) => api.resetColumnState(), ['a', 'b', 'c']],
        [
            'setGridOption columnDefs',
            (api) => api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }]),
            ['a', 'b'],
        ],
        ['moveColumns', (api) => api.moveColumns(['a'], 0), ['a', 'b']],
    ])('a reordering %s does not animate when suppressColumnMoveAnimation is set', (_, reorder, expectedOrder) => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            defaultColDef: { flex: 1 },
            animateColumnResizing: true,
            suppressColumnMoveAnimation: true,
        });
        api.applyColumnState({ state: [{ colId: 'c' }, { colId: 'b' }, { colId: 'a' }], applyOrder: true });
        expect(isAnimating(api)).toBe(false);

        // a lingering window from an earlier animated change must not carry over into the reorder
        api.setColumnsVisible(['c'], false);
        expect(isAnimating(api)).toBe(true);

        reorder(api);

        expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(expectedOrder);
        expect(isAnimating(api)).toBe(false);
    });

    test('a viewport resize straight after an animated change re-flexes without animation, and one keeping the centre width keeps it', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                defaultColDef: { flex: 1 },
                animateColumnResizing: true,
            });

            api.setColumnsVisible(['c'], false);
            expect(api.getColumn('a')!.getActualWidth()).toBe(1000);
            expect(isAnimating(api)).toBe(true);

            // one that leaves the centre width as it was keeps the animation
            triggerResizeObservers();
            await nextAnimationFrame();
            expect(isAnimating(api)).toBe(true);

            // as does one within the same whole pixel, which flex fills the same
            mockGridLayout.gridWidth = 1000.7;
            triggerResizeObservers();
            await nextAnimationFrame();
            expect({ a: api.getColumn('a')!.getActualWidth(), animating: isAnimating(api) }).toEqual({
                a: 1000,
                animating: true,
            });

            mockGridLayout.gridWidth = 1200;
            triggerResizeObservers();

            await waitFor(() => expect(api.getColumn('a')!.getActualWidth()).toBe(1200));
            expect(isAnimating(api)).toBe(false);
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('a viewport resize with no flex column to re-flex keeps a running width animation', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', width: 100 }, { colId: 'b' }],
                animateColumnResizing: true,
            });

            // a flex grid the same resize re-flexes shows it reached the grids' viewports
            const control = gridsManager.createGrid('control', { columnDefs: [{ colId: 'x', flex: 1 }] });
            expect(control.getColumn('x')!.getActualWidth()).toBe(1000);
            api.applyColumnState({ state: [{ colId: 'a', width: 300 }] });
            expect(isAnimating(api)).toBe(true);

            mockGridLayout.gridWidth = 1200;
            triggerResizeObservers();
            await nextAnimationFrame();

            expect({ controlWidth: control.getColumn('x')!.getActualWidth(), animating: isAnimating(api) }).toEqual({
                controlWidth: 1200,
                animating: true,
            });
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });

    test('a viewport resize that unpins the pinned columns it has no room for applies at once, ending a running width animation', async () => {
        const originalGridWidth = mockGridLayout.gridWidth;
        try {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', width: 600, pinned: 'left' }, { colId: 'b', width: 100 }, { colId: 'c' }],
                animateColumnResizing: true,
            });
            expect(api.getColumn('a')!.getPinned()).toBe('left');

            api.applyColumnState({ state: [{ colId: 'b', width: 300 }] });
            expect(isAnimating(api)).toBe(true);

            mockGridLayout.gridWidth = 500;
            triggerResizeObservers();
            await nextAnimationFrame();

            expect(api.getColumn('a')!.getPinned()).toBeNull();
            expect(isAnimating(api)).toBe(false);
        } finally {
            mockGridLayout.gridWidth = originalGridWidth;
        }
    });
    test('a reorder drops the width animation even when a layout listener begins a change of its own', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            defaultColDef: { flex: 1 },
            animateColumnResizing: true,
            suppressColumnMoveAnimation: true,
        });
        api.setColumnsVisible(['c'], false);
        expect(isAnimating(api)).toBe(true);
        // told once the move's update has ended, so its change is a new outermost update
        api.getColumn('b')!.addEventListener('leftChanged', () => api.setColumnsVisible([], true));

        api.moveColumns(['b'], 0);

        expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'a']);
        expect(isAnimating(api)).toBe(false);
    });

    test('a resize by hand straight after an animated change applies at once, through the API, the keyboard on a column header or on a group header', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a' },
                { colId: 'b' },
                { colId: 'c' },
                { groupId: 'g', children: [{ colId: 'd' }, { colId: 'e' }] },
            ],
            defaultColDef: { width: 200, resizable: true },
            animateColumnResizing: true,
        });

        api.setColumnsVisible(['c'], false);
        expect(isAnimating(api)).toBe(true);
        api.setColumnWidths([{ key: 'a', newWidth: 250 }]);
        expect(isAnimating(api)).toBe(false);

        api.setColumnsVisible(['c'], true);
        expect(isAnimating(api)).toBe(true);
        const header = api.getGridElement()!.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
        header.focus();
        header.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
        expect(api.getColumn('b')!.getActualWidth()).toBeGreaterThan(200);
        expect(isAnimating(api)).toBe(false);

        const groupWidth = () => api.getColumn('d')!.getActualWidth() + api.getColumn('e')!.getActualWidth();
        api.setColumnsVisible(['c'], false);
        expect(isAnimating(api)).toBe(true);
        const groupWidthBefore = groupWidth();
        const groupHeader = api.getGridElement()!.querySelector<HTMLElement>('.ag-header-group-cell')!;
        groupHeader.focus();
        groupHeader.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
        expect(groupWidth()).toBeGreaterThan(groupWidthBefore);
        expect(isAnimating(api)).toBe(false);
    });

    test('a resize by the keyboard on a column header or on a group header straight after an animated change applies', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a' },
                { colId: 'b' },
                { colId: 'c' },
                { groupId: 'g', children: [{ colId: 'd' }, { colId: 'e' }] },
            ],
            defaultColDef: { width: 200, resizable: true },
            animateColumnResizing: true,
        });

        api.setColumnsVisible(['c'], false);
        expect(isAnimating(api)).toBe(true);
        api.setColumnWidths([{ key: 'a', newWidth: 250 }]);

        api.setColumnsVisible(['c'], true);
        expect(isAnimating(api)).toBe(true);
        const header = api.getGridElement()!.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
        header.focus();
        header.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
        expect(api.getColumn('b')!.getActualWidth()).toBeGreaterThan(200);

        const groupWidth = () => api.getColumn('d')!.getActualWidth() + api.getColumn('e')!.getActualWidth();
        api.setColumnsVisible(['c'], false);
        expect(isAnimating(api)).toBe(true);
        const groupWidthBefore = groupWidth();
        const groupHeader = api.getGridElement()!.querySelector<HTMLElement>('.ag-header-group-cell')!;
        groupHeader.focus();
        groupHeader.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
        expect(groupWidth()).toBeGreaterThan(groupWidthBefore);
    });

    describe('restoring a state', () => {
        const stateGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnApiModule, GridStateModule],
        });
        afterEach(() => stateGridsManager.reset());

        test('neither animates the widths it sets nor slides the columns it moves', async () => {
            const api = stateGridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                defaultColDef: { width: 200 },
                animateColumnResizing: true,
            });
            // past the restore of the initial state, which suppresses animation until its own timer
            await asyncSetTimeout(0);
            // nor in the windows earlier changes still animate
            api.applyColumnState({ state: [{ colId: 'b', width: 250 }] });
            api.moveColumns(['a'], 1);
            expect([isAnimating(api), api.getGridElement()!.querySelector('.ag-column-moving') !== null]).toEqual([
                true,
                true,
            ]);

            api.setState({
                columnSizing: { columnSizingModel: [{ colId: 'a', width: 300 }] },
                columnOrder: { orderedColIds: ['a', 'b'] },
            });

            expect(api.getAllDisplayedColumns().map((col) => `${col.getColId()}:${col.getActualWidth()}`)).toEqual([
                'a:300',
                'b:250',
            ]);
            expect(isAnimating(api)).toBe(false);
            expect(api.getGridElement()!.querySelector('.ag-column-moving')).toBeNull();
        });

        test.each<[string, (api: GridApi) => void, string[]]>([
            [
                'a state restore',
                (api) => api.setState({ columnOrder: { orderedColIds: ['b', 'a', 'd', 'c'] } }),
                ['b', 'd', 'c', 'a'],
            ],
            [
                'suppressColumnMoveAnimation set then unset',
                (api) => {
                    api.setGridOption('suppressColumnMoveAnimation', true);
                    api.setGridOption('suppressColumnMoveAnimation', false);
                },
                ['b', 'c', 'd', 'a'],
            ],
        ])(
            'a move slides for its own 200 ms after %s ended the slide of an earlier move',
            async (_, interruption, finalOrder) => {
                const api = stateGridsManager.createGrid('myGrid', {
                    columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }],
                    defaultColDef: { width: 100 },
                });
                const moving = () => api.getGridElement()!.querySelector('.ag-column-moving') !== null;
                // past the restore of the initial state, which suppresses animation until its own timer
                await asyncSetTimeout(0);
                vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
                onTestFinished(() => {
                    vi.useRealTimers();
                });

                api.moveColumns(['a'], 1);
                expect(moving()).toBe(true);
                await vi.advanceTimersByTimeAsync(50);
                interruption(api);
                await vi.advanceTimersByTimeAsync(50);
                api.moveColumns(['a'], 3);
                const afterSecondMove = moving();
                // the second move began at 100 ms and slides until 300 ms
                await vi.advanceTimersByTimeAsync(150);
                const at250 = moving();
                await vi.advanceTimersByTimeAsync(70);

                expect({
                    order: api.getAllDisplayedColumns().map((col) => col.getColId()),
                    afterSecondMove,
                    at250,
                    at320: moving(),
                }).toEqual({ order: finalOrder, afterSecondMove: true, at250: true, at320: false });
            }
        );

        test('the first row data, which restores the initial state, leaves a running width animation', async () => {
            const api = stateGridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                defaultColDef: { width: 200 },
                animateColumnResizing: true,
            });
            await asyncSetTimeout(0);
            api.applyColumnState({ state: [{ colId: 'b', width: 250 }] });

            api.setGridOption('rowData', [{}]);

            expect(isAnimating(api)).toBe(true);
        });

        test('sets its widths and column order while earlier changes still animate', async () => {
            const api = stateGridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                defaultColDef: { width: 200 },
                animateColumnResizing: true,
            });
            // past the restore of the initial state, which suppresses animation until its own timer
            await asyncSetTimeout(0);
            // while earlier changes still animate
            api.applyColumnState({ state: [{ colId: 'b', width: 250 }] });
            api.moveColumns(['a'], 1);
            expect([isAnimating(api), api.getGridElement()!.querySelector('.ag-column-moving') !== null]).toEqual([
                true,
                true,
            ]);

            api.setState({
                columnSizing: { columnSizingModel: [{ colId: 'a', width: 300 }] },
                columnOrder: { orderedColIds: ['a', 'b'] },
            });

            expect(api.getAllDisplayedColumns().map((col) => `${col.getColId()}:${col.getActualWidth()}`)).toEqual([
                'a:300',
                'b:250',
            ]);
        });
    });
});
