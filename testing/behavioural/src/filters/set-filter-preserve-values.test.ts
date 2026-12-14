import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type {
    ColDef,
    GridApi,
    GridOptions,
    ISetFilterParams,
    SetFilterHandler,
    SetFilterValuesFuncParams,
} from 'ag-grid-community';
import { ClientSideRowModelModule, GridStateModule, enableDevValidations } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

interface Row {
    id: string;
    value: string | null;
}

describe('Set Filter preservePreviousValues', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, SetFilterModule, GridStateModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    let nextId = 0;
    const row = (value: string | null): Row => ({ id: String(nextId++), value });
    const rows = (...values: (string | null)[]): Row[] => values.map(row);

    function createGrid(
        rowData: Row[],
        filterParams: ISetFilterParams = {},
        colDef: Partial<ColDef<Row>> = {},
        options: GridOptions<Row> = {}
    ): GridApi<Row> {
        return gridsManager.createGrid<Row>('grid', {
            ...options,
            columnDefs: [
                {
                    field: 'value',
                    filter: 'agSetColumnFilter',
                    filterParams: { preservePreviousValues: true, ...filterParams },
                    ...colDef,
                },
            ],
            getRowId: ({ data }) => data.id,
            rowData,
        });
    }

    const handlerOf = (api: GridApi<Row>) => api.getColumnFilterHandler('value') as SetFilterHandler;
    const modelOf = (api: GridApi<Row>) => api.getColumnFilterModel<{ values: (string | null)[] }>('value');
    const shown = (api: GridApi<Row>) => {
        const values: (string | null)[] = [];
        api.forEachNodeAfterFilter((node) => values.push(node.data!.value));
        return values;
    };
    const setModel = async (api: GridApi<Row>, values: (string | null)[] | null) => {
        // Not awaited: the promise waits out cellDataType inference, which an empty grid never finishes.
        void api.setColumnFilterModel('value', values && { filterType: 'set', values });
        api.onFilterChanged();
        await asyncSetTimeout(0);
    };
    const setRowData = async (api: GridApi<Row>, rowData: Row[]) => {
        api.setGridOption('rowData', rowData);
        await asyncSetTimeout(0);
    };

    test('a checked value survives its rows leaving, and its rows pass again on return, with or without filter handlers', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        for (const enableFilterHandlers of [false, true]) {
            const api = createGrid(rows('A', 'B', 'C'), {}, {}, { enableFilterHandlers });
            await asyncSetTimeout(0);
            await setModel(api, ['B']);
            expect(shown(api)).toEqual(['B']);

            await setRowData(api, rows('A', 'C'));
            expect(modelOf(api)).toEqual({ filterType: 'set', values: ['B'] });
            expect(shown(api)).toEqual([]);
            expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B', 'C']);
            // Kept with its value, not re-created from the model as a key alone.
            expect(handlerOf(api).getFilterValues()[handlerOf(api).getFilterKeys().indexOf('B')]).toBe('B');

            await setRowData(api, rows('A', 'B', 'C'));
            expect(modelOf(api)).toEqual({ filterType: 'set', values: ['B'] });
            expect(shown(api)).toEqual(['B']);
            api.destroy();
        }
        expect(warnSpy).toHaveBeenCalledWith(
            'AG Grid: warning #348',
            expect.stringContaining('`enableFilterHandlers: false` is deprecated'),
            expect.any(String)
        );
    });

    test('an unchecked value that leaves stays excluded when it returns, and the model is not nulled', async () => {
        const api = createGrid(rows('A', 'B', 'C'));
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'B']);

        await setRowData(api, rows('A', 'B'));
        expect(modelOf(api)).toEqual({ filterType: 'set', values: ['A', 'B'] });
        expect(shown(api)).toEqual(['A', 'B']);

        await setRowData(api, rows('A', 'B', 'C'));
        expect(shown(api)).toEqual(['A', 'B']);
    });

    /** A model set on an empty grid, then the value's rows added, removed and added back by transaction. */
    async function expectTransactionsKeepValue(api: GridApi<Row>): Promise<void> {
        const one = row('one');
        api.applyTransaction({ add: [one, row('two')] });
        await asyncSetTimeout(0);
        expect(shown(api)).toEqual(['one']);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['one', 'two']);
        expect(modelOf(api)?.values).toEqual(['one']);

        api.applyTransaction({ remove: [one] });
        await asyncSetTimeout(0);
        expect(shown(api)).toEqual([]);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['one', 'two']);
        expect(modelOf(api)?.values).toEqual(['one']);

        await setModel(api, ['one']);
        expect(shown(api)).toEqual([]);
        expect(modelOf(api)?.values).toEqual(['one']);

        api.applyTransaction({ add: [row('one')] });
        await asyncSetTimeout(0);
        expect(shown(api)).toEqual(['one']);
        expect(modelOf(api)?.values).toEqual(['one']);
    }

    test('transactions keep a value whose rows are all removed, with a declared or an inferred data type', async () => {
        const colDefs: Partial<ColDef<Row>>[] = [{ cellDataType: 'text' }, {}];
        for (const colDef of colDefs) {
            // The filter is left to be created by the grid, once the data type is known.
            const api = createGrid([], {}, colDef);
            await asyncSetTimeout(0);
            await setModel(api, ['one']);
            await expectTransactionsKeepValue(api);
            gridsManager.reset();
        }
    });

    test('without the option, values leaving the data are still pruned from the model', async () => {
        const api = gridsManager.createGrid<Row>('grid', {
            columnDefs: [{ field: 'value', filter: 'agSetColumnFilter' }],
            getRowId: ({ data }) => data.id,
            rowData: rows('A', 'B', 'C'),
        });
        await asyncSetTimeout(0);
        await setModel(api, ['B']);

        await setRowData(api, rows('A', 'C'));
        expect(modelOf(api)).toEqual({ filterType: 'set', values: [] });
        expect(handlerOf(api).getFilterKeys()).toEqual(['A', 'C']);
    });

    test('a model from initial state, applied before any rows load, is kept until its rows arrive', async () => {
        const api = gridsManager.createGrid<Row>('grid', {
            columnDefs: [
                { field: 'value', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: true } },
            ],
            getRowId: ({ data }) => data.id,
            initialState: { filter: { filterModel: { value: { filterType: 'set', values: ['B'] } } } },
        });
        await asyncSetTimeout(0);

        await setRowData(api, rows('A', 'C'));
        expect(modelOf(api)?.values).toEqual(['B']);
        expect(shown(api)).toEqual([]);

        await setRowData(api, rows('A', 'B', 'C'));
        expect(shown(api)).toEqual(['B']);
    });

    test('grid state restores selected retained values, and unselected ones stay filtered out on return', async () => {
        const api = createGrid(rows('A', 'B', 'C', 'D'));
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'B']);
        await setRowData(api, rows('A', 'C'));
        const state = api.getState();

        const restored = gridsManager.createGrid<Row>('restored', {
            columnDefs: [
                { field: 'value', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: true } },
            ],
            getRowId: ({ data }) => data.id,
            rowData: rows('A', 'C'),
            initialState: state,
        });
        await asyncSetTimeout(0);
        expect(modelOf(restored)?.values).toEqual(['A', 'B']);
        expect((restored.getColumnFilterHandler('value') as SetFilterHandler).getFilterKeys().sort()).toEqual([
            'A',
            'B',
            'C',
        ]);

        await setRowData(restored, rows('A', 'B', 'C', 'D'));
        expect(shown(restored)).toEqual(['A', 'B']);
    });

    test('in Excel Mode an empty model is cleared, with or without the option', async () => {
        for (const preservePreviousValues of [true, false]) {
            const api = createGrid(rows('A', 'B'), { excelMode: 'windows', preservePreviousValues });
            await asyncSetTimeout(0);
            await setModel(api, []);
            expect(modelOf(api)).toBeNull();
            expect(shown(api)).toEqual(['A', 'B']);
            api.destroy();
        }
    });

    test('a selected blank that leaves the data stays selected, and its rows pass again on return', async () => {
        const api = createGrid(rows('A', null, ''));
        await asyncSetTimeout(0);
        await setModel(api, [null]);

        await setRowData(api, rows('A'));
        expect(modelOf(api)?.values).toEqual([null]);
        expect(handlerOf(api).getFilterKeys()).toEqual(['A', null]);

        await setRowData(api, rows('A', null, ''));
        expect(shown(api)).toEqual([null, '']);
    });

    test('a model naming every value is kept as set, so a new value arrives unchecked', async () => {
        const api = createGrid(rows('A', 'B', 'C'));
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'B', 'C']);
        expect(modelOf(api)?.values).toEqual(['A', 'B', 'C']);

        await setRowData(api, rows('A', 'B', 'C', 'D'));
        expect(shown(api)).toEqual(['A', 'B', 'C']);
    });

    test('a new value is excluded by an active model and passes with no model', async () => {
        const api = createGrid(rows('A', 'B'));
        await asyncSetTimeout(0);
        await setModel(api, ['A']);
        await setRowData(api, rows('A', 'B', 'D'));
        expect(shown(api)).toEqual(['A']);

        await setModel(api, null);
        await setRowData(api, rows('A', 'B', 'D', 'E'));
        expect(shown(api)).toEqual(['A', 'B', 'D', 'E']);
        expect(modelOf(api)).toBeNull();
    });

    test('a value re-added in another case keeps one entry, listed and modelled in its first case', async () => {
        const api = createGrid(rows('apple', 'pear'));
        await asyncSetTimeout(0);
        await setModel(api, ['apple']);

        await setRowData(api, rows('pear'));
        await setRowData(api, rows('APPLE', 'pear'));
        const handler = handlerOf(api);
        expect(handler.getFilterKeys().sort()).toEqual(['apple', 'pear']);
        expect(handler.getFilterValues()[handler.getFilterKeys().indexOf('apple')]).toBe('apple');
        expect(modelOf(api)?.values).toEqual(['apple']);
        expect(shown(api)).toEqual(['APPLE']);
    });

    test('model values never seen in the data are kept, and are never handed to user callbacks', async () => {
        const valueFormatter = vi.fn(({ value }) => `<${value}>`);
        const comparator = vi.fn((a: string | null, b: string | null) => (a ?? '').localeCompare(b ?? ''));
        const api = createGrid(rows('A', 'B'), { valueFormatter, comparator }, { floatingFilter: true });
        await asyncSetTimeout(0);

        await setModel(api, ['A', 'X']);
        expect(modelOf(api)?.values).toEqual(['A', 'X']);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B', 'X']);
        expect(handlerOf(api).getFilterValues()[handlerOf(api).getFilterKeys().indexOf('X')]).toBeNull();

        await setRowData(api, rows('A', 'B', 'C'));
        expect(modelOf(api)?.values).toEqual(['A', 'X']);
        expect(shown(api)).toEqual(['A']);

        const handed = new Set<string | null>();
        for (const [params] of valueFormatter.mock.calls) {
            handed.add(params.value);
        }
        for (const [a, b] of comparator.mock.calls) {
            handed.add(a).add(b);
        }
        expect(valueFormatter).toHaveBeenCalled();
        expect(comparator).toHaveBeenCalled();
        expect([...handed].sort()).toEqual(['A', 'B', 'C']);

        await setRowData(api, rows('A', 'X'));
        expect(shown(api)).toEqual(['A', 'X']);
        expect(handlerOf(api).getFilterValues()[handlerOf(api).getFilterKeys().indexOf('X')]).toBe('X');
    });

    test('provided values: a value dropped from the list is kept, and its state preserved', async () => {
        const api = createGrid(rows('A', 'B', 'C'), { values: ['A', 'B', 'C'] });
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'C']);

        handlerOf(api).setFilterValues(['A', 'B']);
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B', 'C']);
        expect(modelOf(api)?.values).toEqual(['A', 'C']);
        expect(shown(api)).toEqual(['A', 'C']);
    });

    test('provided values from a callback keep a value the callback stops returning', async () => {
        let source = ['A', 'B', 'C'];
        const values = vi.fn((params) => params.success(source));
        const api = createGrid(rows('A', 'B', 'C'), { values });
        await waitFor(() => expect(handlerOf(api).getFilterKeys()).toEqual(['A', 'B', 'C']));
        await setModel(api, ['B']);

        source = ['A', 'C'];
        handlerOf(api).refreshFilterValues();
        await waitFor(() => expect(values).toHaveBeenCalledTimes(2));
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B', 'C']);
        expect(modelOf(api)?.values).toEqual(['B']);
        expect(shown(api)).toEqual(['B']);
    });

    test('excel mode keeps a checked value whose rows all leave', async () => {
        const api = createGrid(rows('A', 'B'), { excelMode: 'windows' });
        await asyncSetTimeout(0);
        await setModel(api, ['B']);

        await setRowData(api, rows('A'));
        expect(modelOf(api)?.values).toEqual(['B']);

        await setRowData(api, rows('A', 'B'));
        expect(shown(api)).toEqual(['B']);
    });

    test('clearPreservedValues drops retained values and reconciles the model as without the option', async () => {
        const api = createGrid(rows('A', 'B', 'C'));
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'B']);
        await setRowData(api, rows('A', 'C'));
        expect(modelOf(api)?.values).toEqual(['A', 'B']);

        const filterChanged = vi.fn();
        api.addEventListener('filterChanged', filterChanged);
        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'C']);
        expect(modelOf(api)?.values).toEqual(['A']);
        expect(filterChanged).toHaveBeenCalledTimes(1);

        filterChanged.mockClear();
        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(filterChanged).not.toHaveBeenCalled();

        // A model value never seen in the data is discarded too, and a fully checked remainder nulls the model.
        await setModel(api, ['A', 'C', 'X']);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'C', 'X']);
        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'C']);
        expect(modelOf(api)).toBeNull();

        // With nothing retained, a model naming every value is still reconciled.
        await setModel(api, ['A', 'C']);
        expect(modelOf(api)?.values).toEqual(['A', 'C']);
        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(modelOf(api)).toBeNull();
    });

    test('clearPreservedValues during a pending values load discards a model value the load does not hold', async () => {
        const pending: ((values: string[]) => void)[] = [];
        const api = createGrid(rows('A'), {
            values: (params: SetFilterValuesFuncParams) => pending.push(params.success),
        });
        await waitFor(() => expect(pending).toHaveLength(1));

        await setModel(api, ['X']);
        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        pending[0](['A']);
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys()).toEqual(['A']);
        expect(modelOf(api)?.values ?? []).toEqual([]);
    });

    test('clearPreservedValues discards a selected value when no rows are left', async () => {
        const api = createGrid(rows('A', 'B'));
        await asyncSetTimeout(0);
        await setModel(api, ['A']);
        await setRowData(api, []);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B']);

        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys()).toEqual([]);
        expect(modelOf(api)).toBeNull();

        await setRowData(api, rows('B'));
        expect(handlerOf(api).getFilterKeys()).toEqual(['B']);
        expect(shown(api)).toEqual(['B']);

        // Also while a column definition update waits for rows to infer the type from.
        await setModel(api, ['B']);
        await setRowData(api, []);
        api.setGridOption('columnDefs', [
            {
                field: 'value',
                headerName: 'V',
                filter: 'agSetColumnFilter',
                filterParams: { preservePreviousValues: true },
            },
        ]);
        await asyncSetTimeout(0);
        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(modelOf(api)).toBeNull();
    });

    test('clearUnselectedPreservedValues discards only unselected retained values, leaving the model as set', async () => {
        const api = createGrid(rows('A', 'B', 'C', 'X'));
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'B', 'Y']);
        await setRowData(api, rows('A'));
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B', 'C', 'X', 'Y']);

        const filterChanged = vi.fn();
        api.addEventListener('filterChanged', filterChanged);
        api.doFilterAction({ colId: 'value', action: 'clearUnselectedPreservedValues' });
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'B', 'Y']);
        expect(modelOf(api)?.values).toEqual(['A', 'B', 'Y']);
        expect(filterChanged).not.toHaveBeenCalled();

        api.doFilterAction({ colId: 'value', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys()).toEqual(['A']);
        expect(modelOf(api)).toBeNull();
    });

    test('turning the option off at runtime discards retained values and reconciles the model', async () => {
        const api = createGrid(rows('A', 'B', 'C'));
        await asyncSetTimeout(0);
        await setModel(api, ['A', 'B']);
        await setRowData(api, rows('A', 'C'));

        api.setGridOption('columnDefs', [
            { field: 'value', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: false } },
        ]);
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'C']);
        expect(modelOf(api)?.values).toEqual(['A']);
    });

    test('turning the option off with no rows left drops the values that left from the model, as a clear does', async () => {
        const api = createGrid(rows('A', 'B'));
        await asyncSetTimeout(0);
        await setModel(api, ['A']);
        await setRowData(api, []);

        api.setGridOption('columnDefs', [
            { field: 'value', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: false } },
        ]);
        await asyncSetTimeout(0);
        expect(handlerOf(api).getFilterKeys()).toEqual([]);
        expect(modelOf(api)).toBeNull();

        await setRowData(api, rows('A', 'B'));
        expect(shown(api)).toEqual(['A', 'B']);
    });

    test('turning the option off with no rows left drops a model value never seen, even after the limit evicted every seen one', async () => {
        const api = createGrid(rows('A', 'B'), { preservePreviousValuesLimit: 0 });
        await asyncSetTimeout(0);
        await setModel(api, ['X']);
        await setRowData(api, []);
        expect(handlerOf(api).getFilterKeys()).toEqual(['X']);

        api.setGridOption('columnDefs', [
            { field: 'value', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: false } },
        ]);
        await asyncSetTimeout(0);
        expect(modelOf(api)).toBeNull();

        await setRowData(api, rows('A', 'B'));
        expect(shown(api)).toEqual(['A', 'B']);
    });

    test('clearing every column leaves a filter without the option alone, its model still waiting for rows', async () => {
        const api = createGrid([], { preservePreviousValues: false }, { cellDataType: 'text' });
        await asyncSetTimeout(0);
        await setModel(api, ['A']);

        api.doFilterAction({ action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(modelOf(api)?.values).toEqual(['A']);

        await setRowData(api, rows('A', 'B'));
        expect(shown(api)).toEqual(['A']);
    });

    test('turning the option off before any rows arrive keeps the model waiting for them', async () => {
        // No type to infer, so the model reaches the filter before the rows do.
        const api = createGrid([], {}, { cellDataType: 'text' });
        await asyncSetTimeout(0);
        await setModel(api, ['A']);
        expect(handlerOf(api).getFilterKeys()).toEqual(['A']);

        api.setGridOption('columnDefs', [
            {
                field: 'value',
                cellDataType: 'text',
                filter: 'agSetColumnFilter',
                filterParams: { preservePreviousValues: false },
            },
        ]);
        await asyncSetTimeout(0);
        expect(modelOf(api)?.values).toEqual(['A']);

        await setRowData(api, rows('A', 'B'));
        expect(shown(api)).toEqual(['A']);
    });

    test('a model value never seen that arrives in another case stays selected, the model taking the case the data brings', async () => {
        const api = createGrid(rows('A'));
        await asyncSetTimeout(0);
        await setModel(api, ['X']);

        await setRowData(api, rows('A', 'x'));
        expect(handlerOf(api).getFilterKeys().sort()).toEqual(['A', 'x']);
        expect(modelOf(api)?.values).toEqual(['x']);
        expect(shown(api)).toEqual(['x']);
    });

    describe('preservePreviousValuesLimit', () => {
        const churn = async (api: GridApi<Row>, ...values: string[]) => {
            for (const value of values) {
                await setRowData(api, rows('K', value));
            }
        };

        test('evicts the oldest unchecked retained value first, never a checked one', async () => {
            const api = createGrid(rows('K', 'C1'), { preservePreviousValuesLimit: 2 });
            await asyncSetTimeout(0);
            await setModel(api, ['K', 'C1']);

            await churn(api, 'u1', 'u2', 'u3', 'u4');
            expect(handlerOf(api).getFilterKeys().sort()).toEqual(['C1', 'K', 'u2', 'u3', 'u4']);
            expect(modelOf(api)?.values).toEqual(['K', 'C1']);
            expect(shown(api)).toEqual(['K']);

            await setRowData(api, rows('K', 'C1', 'u1'));
            expect(shown(api)).toEqual(['K', 'C1']);
        });

        test('with no model every retained value is evictable, and a value that returns and leaves again is the newest', async () => {
            const api = createGrid(rows('K', 'u1'), { preservePreviousValuesLimit: 1 });
            await asyncSetTimeout(0);

            await churn(api, 'u2', 'u1', 'u3');
            expect(handlerOf(api).getFilterKeys().sort()).toEqual(['K', 'u1', 'u3']);
        });

        test('a limit of zero keeps only selected values', async () => {
            const api = createGrid(rows('K', 'u1', 'C1'), { preservePreviousValuesLimit: 0 });
            await asyncSetTimeout(0);
            await setModel(api, ['K', 'C1']);

            await setRowData(api, rows('K'));
            expect(handlerOf(api).getFilterKeys().sort()).toEqual(['C1', 'K']);
        });

        test('defaults to 1000 unchecked retained values, and a new limit applies from the next reload', async () => {
            const api = createGrid(rows('K'));
            await asyncSetTimeout(0);
            await setModel(api, ['K']);
            const churnMany = async (prefix: string) => {
                await setRowData(api, rows('K', ...Array.from({ length: 1005 }, (_, i) => `${prefix}${i}`)));
                await setRowData(api, rows('K'));
            };

            await churnMany('u');
            expect(handlerOf(api).getFilterKeys()).toHaveLength(1001);

            api.setGridOption('columnDefs', [
                {
                    field: 'value',
                    filter: 'agSetColumnFilter',
                    filterParams: { preservePreviousValues: true, preservePreviousValuesLimit: -1 },
                },
            ]);
            await asyncSetTimeout(0);
            await churnMany('v');
            expect(handlerOf(api).getFilterKeys()).toHaveLength(2006);

            api.setGridOption('columnDefs', [
                {
                    field: 'value',
                    filter: 'agSetColumnFilter',
                    filterParams: { preservePreviousValues: true, preservePreviousValuesLimit: 10 },
                },
            ]);
            await asyncSetTimeout(0);
            expect(handlerOf(api).getFilterKeys()).toHaveLength(2006);
            await setRowData(api, rows('K'));
            expect(handlerOf(api).getFilterKeys()).toHaveLength(11);
        });
    });
});
