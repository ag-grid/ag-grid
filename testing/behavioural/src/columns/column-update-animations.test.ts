import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, ColGroupDef, GridApi, GridOptions } from 'ag-grid-community';
import {
    AlignedGridsModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnAutoSizeModule,
    GridStateModule,
    getGridElement,
} from 'ag-grid-community';
import { PivotModule } from 'ag-grid-enterprise';

describe('the header a column rebuild draws', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnApiModule, PivotModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a column that stops spanning the header height through new columnDefs draws its padding group', async () => {
        const defs = (suppressSpanHeaderHeight: boolean): (ColDef | ColGroupDef)[] => [
            { groupId: 'g', headerName: 'G', children: [{ colId: 'a' }] },
            { colId: 'b', suppressSpanHeaderHeight },
        ];
        const api = gridsManager.createGrid('myGrid', { columnDefs: defs(false), rowData: [{}] });
        await asyncSetTimeout(0);
        const groupRow = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-row-group .ag-header-group-cell'), (cell) =>
                cell.getAttribute('col-id')
            ).join();
        expect(groupRow()).toBe('g_0');

        api.setGridOption('columnDefs', defs(true));
        await asyncSetTimeout(0);

        expect(groupRow()).toBe('g_0,0_0');
    });

    test('hiding the column whose header has the focus removes its header', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', headerName: 'A' },
                { colId: 'b', headerName: 'B' },
            ],
            rowData: [{}],
        });
        await asyncSetTimeout(0);
        const headers = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell'), (cell) =>
                cell.getAttribute('col-id')
            ).join();
        api.setFocusedHeader('b');
        const focused = document.activeElement?.closest('.ag-header-cell')?.getAttribute('col-id');

        api.setColumnsVisible(['b'], false);
        await asyncSetTimeout(0);

        expect({ focused, headers: headers() }).toEqual({ focused: 'b', headers: 'a' });
    });

    test('a group of a column scrolled out of view is drawn once the column, or the group, sizes its header row', async () => {
        const defs = (sizedBy: 'column' | 'group' | null): (ColDef | ColGroupDef)[] => [
            { colId: 'a', width: 3000 },
            {
                groupId: 'g',
                headerName: 'G',
                autoHeaderHeight: sizedBy === 'group',
                children: [{ colId: 'x', autoHeaderHeight: sizedBy === 'column' }],
            },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs(null),
            rowData: [{}],
            suppressColumnVirtualisation: false,
        });
        await asyncSetTimeout(0);
        const groupDrawn = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-group-text')).some(
                (text) => text.textContent === 'G'
            );
        const seen = [groupDrawn()];
        for (const sizedBy of ['column', null, 'group'] as const) {
            api.setGridOption('columnDefs', defs(sizedBy));
            await asyncSetTimeout(0);
            seen.push(groupDrawn());
        }

        expect(seen).toEqual([false, true, false, true]);
    });

    test.each<[string, (api: GridApi, pivotMode: boolean) => void]>([
        ['setGridOption', (api, pivotMode) => api.setGridOption('pivotMode', pivotMode)],
        ['columnDefs: undefined', (api, pivotMode) => api.updateGridOptions({ pivotMode, columnDefs: undefined })],
    ])(
        'pivot mode switched on with nothing to pivot draws none of the columns it hides, and switched off draws them all again (%s)',
        async (_, setPivotMode) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                rowData: [{ a: 1, b: 2 }],
                suppressColumnVirtualisation: false,
            });
            const drawn = () => {
                const ids = (selector: string) =>
                    Array.from(getGridElement(api)!.querySelectorAll(selector), (el) =>
                        el.getAttribute('col-id')
                    ).join();
                return { headers: ids('.ag-header-cell'), cells: ids('.ag-row[row-index="0"] .ag-cell') };
            };
            await waitFor(() => expect(drawn()).toEqual({ headers: 'a,b', cells: 'a,b' }));

            setPivotMode(api, true);
            await asyncSetTimeout(0);
            const pivoted = { displayed: api.getAllDisplayedColumns().length, ...drawn() };
            setPivotMode(api, false);
            await asyncSetTimeout(0);

            expect([pivoted, drawn()]).toEqual([
                { displayed: 0, headers: '', cells: '' },
                { headers: 'a,b', cells: 'a,b' },
            ]);
        }
    );
});

describe('the column animations a column call leaves on', () => {
    const createFittingGrid = () =>
        gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            defaultColDef: { width: 300 },
            animateColumnResizing: true,
            rowData: [{}],
        });

    /** Narrows column a, the next column change after the call under test. */
    const narrowA = (api: GridApi) => {
        api.setColumnWidths([{ key: 'a', newWidth: 250 }]);
        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
    };

    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, ColumnAutoSizeModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const hasClass = (api: GridApi, cssClass: string) => {
        const grid = getGridElement(api)!;
        return grid.classList.contains(cssClass) || grid.querySelector(`.${cssClass}`) !== null;
    };
    const resizeAnimating = (api: GridApi) => hasClass(api, 'ag-animate-autosize');
    const moving = (api: GridApi) => hasClass(api, 'ag-column-moving');
    const cellLeft = (api: GridApi, colId: string) =>
        getGridElement(api)!.querySelector<HTMLElement>(`.ag-cell[col-id="${colId}"]`)!.style.left;
    const order = (api: GridApi) =>
        api
            .getAllDisplayedColumns()
            .map((column) => column.getColId())
            .join();

    const createGroupGrid = async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    groupId: 'g',
                    headerName: 'Group',
                    children: [{ colId: 'a' }, { colId: 'b', columnGroupShow: 'open' }],
                },
                { colId: 'c' },
                { colId: 'd' },
            ],
            defaultColDef: { width: 100 },
            rowData: [{}],
        });
        await waitFor(() => expect(moving(api)).toBe(false));
        return api;
    };

    /** Widens the group's first column, the next column change after the call under test. */
    const widenFirstGroupColumn = (api: GridApi, newWidth = 150) => {
        api.setColumnWidths([{ key: 'a', newWidth }]);
        expect(api.getColumn('a')!.getActualWidth()).toBe(newWidth);
    };

    test('setting the group state the groups are in, closing a closed group or resetting groups at their default leaves the next column change jumping', async () => {
        const api = await createGroupGrid();
        expect(order(api)).toBe('a,c,d');

        api.setColumnGroupState(api.getColumnGroupState());
        widenFirstGroupColumn(api, 150);
        expect(moving(api)).toBe(false);

        api.setColumnGroupOpened('g', false);
        widenFirstGroupColumn(api, 175);
        expect(moving(api)).toBe(false);

        api.resetColumnGroupState();
        widenFirstGroupColumn(api, 200);
        expect(moving(api)).toBe(false);
    });

    test('opening a group makes the next column change slide', async () => {
        const api = await createGroupGrid();

        api.setColumnGroupOpened('g', true);
        expect(order(api)).toBe('a,b,c,d');
        expect(cellLeft(api, 'c')).toBe('200px');

        widenFirstGroupColumn(api);
        expect({ moving: moving(api), cLeft: cellLeft(api, 'c') }).toEqual({ moving: true, cLeft: '250px' });
    });

    const createLockedGrid = async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'year', lockPosition: 'left' },
                { colId: 'athlete' },
                { colId: 'country' },
                { colId: 'sport' },
            ],
            defaultColDef: { width: 100 },
            rowData: [{}],
        });
        await waitFor(() => expect(moving(api)).toBe(false));
        return api;
    };

    /** Widens athlete, the next column change after the call under test. */
    const widenAthlete = (api: GridApi, newWidth = 150) => {
        api.setColumnWidths([{ key: 'athlete', newWidth }]);
        expect(api.getColumn('athlete')!.getActualWidth()).toBe(newWidth);
    };

    test('moving a column before a locked column, by moveColumns or moveColumnByIndex, or to the index it is already at changes nothing and leaves the next column change jumping', async () => {
        const api = await createLockedGrid();

        api.moveColumns(['athlete'], 0);
        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api, 150);
        expect(moving(api)).toBe(false);

        api.moveColumns(['athlete'], 1);
        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api, 200);
        expect(moving(api)).toBe(false);

        api.moveColumnByIndex(1, 0);
        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api, 250);
        expect(moving(api)).toBe(false);
    });

    test('moving a column that is allowed to move makes the next column change slide', async () => {
        const api = await createLockedGrid();

        api.moveColumns(['sport'], 1);

        expect(order(api)).toBe('year,sport,athlete,country');
        expect(cellLeft(api, 'country')).toBe('300px');
        widenAthlete(api);
        expect({ moving: moving(api), countryLeft: cellLeft(api, 'country') }).toEqual({
            moving: true,
            countryLeft: '350px',
        });
    });

    test('a call made while a column move is still sliding does not cut the slide short when it changes nothing', async () => {
        const api = await createLockedGrid();

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        api.moveColumns(['sport'], 1);
        // A move slides for 200 ms; the no-op lands halfway, after the move's next-turn work.
        await vi.advanceTimersByTimeAsync(100);
        expect(moving(api)).toBe(true);

        api.applyColumnState({ state: api.getColumnState() });
        await vi.advanceTimersByTimeAsync(99);
        const justBeforeEnd = moving(api);
        await vi.advanceTimersByTimeAsync(1);

        expect({ order: order(api), justBeforeEnd, atEnd: moving(api) }).toEqual({
            order: 'year,sport,athlete,country',
            justBeforeEnd: true,
            atEnd: false,
        });
    });

    const createAnimatedGrid = async (columnDefs: ColDef[] = [{ colId: 'a' }, { colId: 'b' }]) => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            defaultColDef: { width: 300 },
            animateColumnResizing: true,
            rowData: [{}],
        });
        await waitFor(() => expect(moving(api)).toBe(false));
        return api;
    };

    test('column calls that change nothing, however many in a row (the column state as it is, a fit to the width filled, a reset at the definitions, equal columnDefs), leave both animations off and the next column change jumping', async () => {
        const api = await createAnimatedGrid();
        const animations = () => ({ resizeAnimating: resizeAnimating(api), moving: moving(api) });
        const off = { resizeAnimating: false, moving: false };
        expect(animations()).toEqual(off);

        // a width change and its undo, each jumping, leave the columns at their definitions for the next call
        const jumps = (width: number) =>
            [width, 300].map((newWidth) => {
                api.setColumnWidths([{ key: 'a', newWidth }]);
                return { ...animations(), bLeft: cellLeft(api, 'b') };
            });
        const jumped = (width: number) => [
            { ...off, bLeft: `${width}px` },
            { ...off, bLeft: '300px' },
        ];

        api.resetColumnState();
        expect(animations()).toEqual(off);
        expect(jumps(250)).toEqual(jumped(250));

        api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }]);
        expect(animations()).toEqual(off);
        expect(jumps(260)).toEqual(jumped(260));

        api.applyColumnState({ state: api.getColumnState() });
        expect(animations()).toEqual(off);
        expect(jumps(270)).toEqual(jumped(270));

        api.applyColumnState({ state: api.getColumnState() });
        expect(animations()).toEqual(off);
        expect(jumps(280)).toEqual(jumped(280));

        api.sizeColumnsToFit(600);
        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([300, 300]);
        expect(animations()).toEqual(off);
        await asyncSetTimeout(0);
        expect(animations()).toEqual(off);
        expect(jumps(290)).toEqual(jumped(290));
    });

    test('a fit when every column is at its maximum width leaves the next column change jumping', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            defaultColDef: { width: 100, maxWidth: 100 },
            animateColumnResizing: true,
            rowData: [{}],
        });
        await waitFor(() => expect(moving(api)).toBe(false));

        api.sizeColumnsToFit(600);

        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([100, 100]);
        expect(resizeAnimating(api)).toBe(false);
        api.setColumnWidths([{ key: 'a', newWidth: 80 }]);
        expect(api.getColumn('a')!.getActualWidth()).toBe(80);
        expect({ resizeAnimating: resizeAnimating(api), moving: moving(api), bLeft: cellLeft(api, 'b') }).toEqual({
            resizeAnimating: false,
            moving: false,
            bLeft: '80px',
        });
    });

    test('trading width between two columns at an unchanged total animates the column that moved', async () => {
        const api = await createAnimatedGrid([{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }]);
        expect({ resizeAnimating: resizeAnimating(api), bLeft: cellLeft(api, 'b'), cLeft: cellLeft(api, 'c') }).toEqual(
            {
                resizeAnimating: false,
                bLeft: '300px',
                cLeft: '600px',
            }
        );

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        api.applyColumnState({
            state: [
                { colId: 'a', width: 400 },
                { colId: 'b', width: 200 },
            ],
        });

        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([400, 200, 300]);
        expect({ resizeAnimating: resizeAnimating(api), bLeft: cellLeft(api, 'b'), cLeft: cellLeft(api, 'c') }).toEqual(
            {
                resizeAnimating: true,
                bLeft: '400px',
                cLeft: '600px',
            }
        );
        // a width change animates for 250 ms
        await vi.advanceTimersByTimeAsync(250);
        expect(resizeAnimating(api)).toBe(false);
    });

    test('a fit whose column limits trade width at the total the columns already fill animates the column that moved', async () => {
        // sizeColumnsToFit(params) fits the grid's width, which the layout mock sets to 1000
        const api = await createAnimatedGrid([
            { colId: 'a', width: 600 },
            { colId: 'b', width: 400 },
        ]);
        expect({ resizeAnimating: resizeAnimating(api), bLeft: cellLeft(api, 'b') }).toEqual({
            resizeAnimating: false,
            bLeft: '600px',
        });

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        api.sizeColumnsToFit({ columnLimits: [{ key: 'a', maxWidth: 500 }] });

        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([500, 500]);
        expect({ resizeAnimating: resizeAnimating(api), bLeft: cellLeft(api, 'b') }).toEqual({
            resizeAnimating: true,
            bLeft: '500px',
        });
        // a width change animates for 250 ms
        await vi.advanceTimersByTimeAsync(250);
        expect(resizeAnimating(api)).toBe(false);
    });

    test('a fit to the width filled, the column state as it is, or a column move, applied while a width change animates leaves the animation to end 250 ms after the width change', async () => {
        const api = await createAnimatedGrid();

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        api.applyColumnState({ state: [{ colId: 'a', width: 400 }] });
        expect(resizeAnimating(api)).toBe(true);
        await vi.advanceTimersByTimeAsync(100);
        expect(resizeAnimating(api)).toBe(true);

        api.sizeColumnsToFit(700);
        const afterFit = resizeAnimating(api);
        api.applyColumnState({ state: api.getColumnState() });
        const afterNoOp = resizeAnimating(api);
        api.moveColumns(['b'], 0);
        const afterMove = resizeAnimating(api);
        // 249 ms after the width change, 149 ms after the calls that changed no width
        await vi.advanceTimersByTimeAsync(149);
        const justBeforeEnd = resizeAnimating(api);
        await vi.advanceTimersByTimeAsync(1);

        expect({
            widths: api.getAllDisplayedColumns().map((column) => column.getActualWidth()),
            afterFit,
            afterNoOp,
            afterMove,
            justBeforeEnd,
            atEnd: resizeAnimating(api),
        }).toEqual({
            widths: [300, 400],
            afterFit: true,
            afterNoOp: true,
            afterMove: true,
            justBeforeEnd: true,
            atEnd: false,
        });
    });

    test.each<[string, (api: GridApi) => void]>([
        [
            'applyColumnState with the state the columns are in',
            (api) => api.applyColumnState({ state: api.getColumnState() }),
        ],
        ['autoSizeColumns on a column already at its autosized width', (api) => api.autoSizeColumns(['b'])],
    ])(
        '%s, made from a listener of the column update that changed the width, leaves the width animation on',
        async (_, noOp) => {
            const api = await createAnimatedGrid();
            // happy-dom measures no content: b settles on its autosized width, so the call in the listener changes nothing
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
            onTestFinished(() => {
                vi.useRealTimers();
            });
            api.autoSizeColumns(['b']);
            await vi.advanceTimersByTimeAsync(250);
            expect(resizeAnimating(api)).toBe(false);
            const bWidth = api.getColumn('b')!.getActualWidth();
            let listenerCalls = 0;
            api.getColumn('a')!.addEventListener('widthChanged', () => {
                ++listenerCalls;
                noOp(api);
            });

            api.applyColumnState({ state: [{ colId: 'a', width: 400 }] });

            expect({
                listenerCalls,
                widths: api.getAllDisplayedColumns().map((column) => column.getActualWidth()),
                resizeAnimating: resizeAnimating(api),
            }).toEqual({ listenerCalls: 1, widths: [400, bWidth], resizeAnimating: true });
        }
    );

    test('a call that changes nothing, made from a columnResized listener, leaves the width animation on', async () => {
        const api = await createAnimatedGrid();
        let resized = 0;
        let animatingInListener: boolean | undefined;
        api.addEventListener('columnResized', () => {
            ++resized;
            api.applyColumnState({ state: api.getColumnState() });
            animatingInListener = resizeAnimating(api);
        });

        api.applyColumnState({ state: [{ colId: 'a', width: 400 }] });
        await waitFor(() => expect(resized).toBeGreaterThan(0), { timeout: 1000 });

        expect({ animatingInListener, animatingAfter: resizeAnimating(api) }).toEqual({
            animatingInListener: true,
            animatingAfter: true,
        });
    });

    test('a fit to the width the columns already fill keeps the column widths', async () => {
        const api = createFittingGrid();
        expect(resizeAnimating(api)).toBe(false);

        api.sizeColumnsToFit(600);

        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([300, 300]);
        await asyncSetTimeout(0);
    });

    test('a fit to the width the columns already fill does not cut short the animation of the width change before it', async () => {
        const api = createFittingGrid();

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        api.applyColumnState({ state: [{ colId: 'a', width: 400 }] });
        expect(resizeAnimating(api)).toBe(true);

        api.sizeColumnsToFit(700);

        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([400, 300]);
        expect(resizeAnimating(api)).toBe(true);
        // a width change animates for 250 ms
        await vi.advanceTimersByTimeAsync(250);
        expect(resizeAnimating(api)).toBe(false);
    });

    test('setting the group state the groups are already in leaves the next column change jumping', async () => {
        const api = await createGroupGrid();
        expect(order(api)).toBe('a,c,d');

        api.setColumnGroupState(api.getColumnGroupState());

        widenFirstGroupColumn(api);
        expect(moving(api)).toBe(false);
    });

    test('moving a column by moveColumns before a locked column or to the index it is already at leaves the column order unchanged', async () => {
        const api = await createLockedGrid();

        api.moveColumns(['athlete'], 0);

        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api);

        api.moveColumns(['athlete'], 1);

        expect(order(api)).toBe('year,athlete,country,sport');
        api.setColumnWidths([{ key: 'athlete', newWidth: 200 }]);
    });

    test('moving a column before a locked column by moveColumns changes nothing', async () => {
        const api = await createLockedGrid();

        api.moveColumns(['athlete'], 0);

        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api);
    });

    test('moving a column before a locked column by moveColumnByIndex changes nothing', async () => {
        const api = await createLockedGrid();

        api.moveColumnByIndex(1, 0);

        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api);
    });

    test('moving a column to the index it is already at keeps the column order', async () => {
        const api = await createLockedGrid();

        api.moveColumns(['athlete'], 1);

        expect(order(api)).toBe('year,athlete,country,sport');
        widenAthlete(api);
    });

    test('column calls that change nothing, however many in a row, keep the column widths', async () => {
        const api = await createAnimatedGrid();
        const animations = () => ({ resizeAnimating: resizeAnimating(api), moving: moving(api) });
        const off = { resizeAnimating: false, moving: false };
        expect(animations()).toEqual(off);

        api.applyColumnState({ state: api.getColumnState() });

        api.applyColumnState({ state: api.getColumnState() });

        api.sizeColumnsToFit(600);
        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([300, 300]);
    });

    test('a fit when every column is at its maximum width keeps every column at its maximum width', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            defaultColDef: { width: 100, maxWidth: 100 },
            animateColumnResizing: true,
            rowData: [{}],
        });
        await waitFor(() => expect(moving(api)).toBe(false));

        api.sizeColumnsToFit(600);

        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([100, 100]);
        api.setColumnWidths([{ key: 'a', newWidth: 80 }]);
        expect(api.getColumn('a')!.getActualWidth()).toBe(80);
    });

    test('setting column definitions equal to the current ones leaves the next column change jumping', async () => {
        const api = await createAnimatedGrid([{ colId: 'a' }, { colId: 'b' }]);

        api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }]);
        narrowA(api);
        expect({ moving: moving(api), bLeft: cellLeft(api, 'b') }).toEqual({ moving: false, bLeft: '250px' });
    });

    test('setColumnWidths from a widthChanged listener ends the width animation of the call, and a call changing nothing next animates nothing', async () => {
        const api = await createAnimatedGrid();
        let calls = 0;
        api.getColumn('a')!.addEventListener('widthChanged', () => {
            if (++calls === 1) {
                api.setColumnWidths([{ key: 'b', newWidth: 200 }]);
            }
        });

        api.applyColumnState({ state: [{ colId: 'a', width: 400 }] });
        const animatingAfterResize = resizeAnimating(api);
        api.applyColumnState({ state: api.getColumnState() });

        expect({
            widths: api.getAllDisplayedColumns().map((column) => column.getActualWidth()),
            animatingAfterResize,
            animatingAfterNoOp: resizeAnimating(api),
        }).toEqual({ widths: [400, 200], animatingAfterResize: false, animatingAfterNoOp: false });
    });

    describe('with the grid state and aligned grids', () => {
        const stateGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnApiModule, GridStateModule, AlignedGridsModule],
        });

        afterEach(() => {
            stateGridsManager.reset();
        });

        const createGrid = async (id: string, options: GridOptions = {}) => {
            const api = stateGridsManager.createGrid(id, {
                columnDefs: [
                    { colId: 'a', width: 100 },
                    { colId: 'b', width: 100 },
                ],
                animateColumnResizing: true,
                rowData: [{}],
                ...options,
            });
            await waitFor(() => expect(moving(api)).toBe(false));
            // the grid state applies its initial state a turn later, its widths unanimated
            await asyncSetTimeout(0);
            return api;
        };

        test('column state a column listener sets inside a column definitions update applies its widths at once', async () => {
            const api = await createGrid('myGrid');
            let animatingInListener: boolean | undefined;
            api.getColumn('a')!.addEventListener('widthChanged', () => {
                api.setState({ columnSizing: { columnSizingModel: [{ colId: 'b', width: 300 }] } });
                animatingInListener = resizeAnimating(api);
            });

            api.setGridOption('columnDefs', [
                { colId: 'a', width: 200 },
                { colId: 'b', width: 100 },
            ]);

            expect({
                animatingInListener,
                animatingAfter: resizeAnimating(api),
                widths: api.getAllDisplayedColumns().map((column) => column.getActualWidth()),
            }).toEqual({ animatingInListener: false, animatingAfter: false, widths: [200, 300] });
        });

        test('widths an aligned grid copies apply at once, during a width animation of its own', async () => {
            const target = await createGrid('target');
            const source = await createGrid('source', { alignedGrids: () => [target] });
            target.applyColumnState({ state: [{ colId: 'a', width: 150 }] });
            const targetAnimatingBefore = resizeAnimating(target);

            source.setColumnWidths([{ key: 'b', newWidth: 250 }]);

            expect({
                targetAnimatingBefore,
                sourceAnimating: resizeAnimating(source),
                targetAnimating: resizeAnimating(target),
                targetWidths: target.getAllDisplayedColumns().map((column) => column.getActualWidth()),
            }).toEqual({
                targetAnimatingBefore: true,
                sourceAnimating: false,
                targetAnimating: false,
                targetWidths: [150, 250],
            });
        });
    });
});
