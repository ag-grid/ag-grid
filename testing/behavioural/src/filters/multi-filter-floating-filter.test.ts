import { findByTestId, waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, GridRows, LEGACY_FILTER_WARNING_IDS, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { ColDef, GridApi, GridOptions, IMultiFilterDef } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    EventApiModule,
    NumberFilterModule,
    TextFilterModule,
    agTestIdFor,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { ColumnMenuModule, MultiFilterModule, SetFilterModule } from 'ag-grid-enterprise';

/** Asserts AG Grid logged warning `#id`, its message containing `phrase`, to the silenced `console.warn`. */
const expectWarned = (warnSpy: MockInstance, id: number, phrase: string): void =>
    expect(warnSpy).toHaveBeenCalledWith(
        `AG Grid: warning #${id}`,
        expect.stringContaining(phrase),
        expect.any(String)
    );

interface Row {
    name?: string;
    age?: number;
}

const ROW_DATA: Row[] = [{ name: 'michael' }, { name: 'michelle' }, { name: 'bob' }, { name: 'alice' }];
const NUMBER_ROW_DATA: Row[] = [{ age: 5 }, { age: 58 }, { age: 100 }];

describe('Multi Filter floating filter keystroke race', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            EventApiModule,
            MultiFilterModule,
            NumberFilterModule,
            SetFilterModule,
            TextFilterModule,
            ColumnMenuModule,
        ],
    });

    beforeAll(() => setupAgTestIds());
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    async function createGrid(overrides?: Partial<GridOptions<Row>>): Promise<GridApi<Row>> {
        return gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'name',
                    filter: 'agMultiColumnFilter',
                    filterParams: {
                        filters: [
                            { filter: 'agTextColumnFilter', filterParams: { debounceMs: 1 } },
                            { filter: 'agSetColumnFilter', filterParams: { debounceMs: 1 } },
                        ],
                    },
                    floatingFilter: true,
                },
            ],
            rowData: ROW_DATA,
            ...overrides,
        });
    }

    async function getFloatingFilterInput(api: GridApi<Row>): Promise<HTMLInputElement> {
        const gridDiv = getGridElement(api)! as HTMLElement;
        return findByTestId<HTMLInputElement>(
            gridDiv,
            agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'name', index: 0 })
        );
    }

    async function getTextFloatingFilterInput(api: GridApi<Row>, colId: string): Promise<HTMLInputElement> {
        const gridDiv = getGridElement(api)! as HTMLElement;
        return findByTestId<HTMLInputElement>(
            gridDiv,
            agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId })
        );
    }

    async function getNumberFloatingFilterInput(api: GridApi<Row>, colId: string): Promise<HTMLInputElement> {
        const gridDiv = getGridElement(api)! as HTMLElement;
        return findByTestId<HTMLInputElement>(
            gridDiv,
            agTestIdFor.numberFilterInstanceInput({ source: 'floating-filter', colId })
        );
    }

    describe.each([false, true])('enableFilterHandlers: %s', (enableFilterHandlers) => {
        let warnSpy: MockInstance | undefined;

        beforeEach(() => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
            // Every test here builds a grid with the deprecated `enableFilterHandlers: false`, so each warns #348.
            warnSpy = enableFilterHandlers ? undefined : vi.spyOn(console, 'warn').mockImplementation(() => {});
        });

        afterEach(() => {
            if (warnSpy) {
                expectWarned(warnSpy, 348, '`enableFilterHandlers: false` is deprecated');
            }
        });

        test('typed character is not clobbered by an interleaving non-floating filter-changed cycle', async () => {
            const api = await createGrid({ enableFilterHandlers });
            const input = await getFloatingFilterInput(api);

            // Type and apply `u` so the parent filter model becomes `u`.
            input.focus();
            input.value = 'u';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            // No name contains 'u', so the applied `u` model empties the grid.
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(0));
            await new GridRows(api, "text 'u' applied empties grid").check(`
                ROOT id:ROOT_NODE_ID
            `);

            // User continues typing: the live input is now `u8` while still focused, but the new
            // keystroke has not yet flushed through the debounce into the filter model.
            input.value = 'u8';
            input.dispatchEvent(new Event('input', { bubbles: true }));

            // An interleaving, non-floating filter-changed cycle re-runs the model writeback over the
            // focused input with the still-stale `u` model — the keystroke-clobber trigger.
            api.onFilterChanged();

            // The applied filter model must converge on the live keystroke, not the stale `u`.
            await waitFor(() =>
                expect(
                    api.getColumnFilterModel<{ filterModels: ({ filter?: string } | null)[] }>('name')
                        ?.filterModels?.[0]?.filter
                ).toBe('u8')
            );

            // The live keystroke must survive: the input must still read `u8`, not revert to `u`.
            expect(input.value).toBe('u8');
            // Converged `u8` model matches no name, so the grid stays empty (not reverted to a different set).
            expect(api.getDisplayedRowCount()).toBe(0);
            await new GridRows(api, "converged 'u8' model empties grid").check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('external model writeback still updates the input when it is not focused', async () => {
            const api = await createGrid({ enableFilterHandlers });
            const input = await getFloatingFilterInput(api);

            input.blur();

            await api.setColumnFilterModel('name', {
                filterType: 'multi',
                filterModels: [{ filterType: 'text', type: 'contains', filter: 'bob' }, null],
            });
            await api.onFilterChanged();

            await waitFor(() => expect(input.value).toBe('bob'));
            // The programmatic `contains bob` model filters down to the single matching row.
            expect(api.getDisplayedRowCount()).toBe(1);
            await new GridRows(api, "writeback 'bob' filters to one row (blurred)").check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:2 name:"bob"
            `);
        });

        test('external model writeback updates a focused input when no keystroke is pending', async () => {
            const api = await createGrid({ enableFilterHandlers });
            const input = await getFloatingFilterInput(api);

            // Input is focused but the user has not typed anything, so there is no pending edit to protect.
            input.focus();

            await api.setColumnFilterModel('name', {
                filterType: 'multi',
                filterModels: [{ filterType: 'text', type: 'contains', filter: 'bob' }, null],
            });
            await api.onFilterChanged();

            await waitFor(() => expect(input.value).toBe('bob'));
            // Same programmatic model applied while focused still filters to the single matching row.
            expect(api.getDisplayedRowCount()).toBe(1);
            await new GridRows(api, "writeback 'bob' filters to one row (focused)").check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:2 name:"bob"
            `);
        });

        test('number floating filter keystroke is not clobbered by an interleaving filter-changed cycle', async () => {
            const api = await createGrid({
                enableFilterHandlers,
                columnDefs: [
                    {
                        field: 'age',
                        filter: 'agNumberColumnFilter',
                        filterParams: { debounceMs: 1 },
                        floatingFilter: true,
                    },
                ],
                rowData: NUMBER_ROW_DATA,
            });
            const input = await getNumberFloatingFilterInput(api, 'age');

            // Type and apply `5` so the parent filter model becomes `5`.
            input.focus();
            input.value = '5';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            await waitFor(() => expect(api.getColumnFilterModel<{ filter?: number }>('age')?.filter).toBe(5));

            // Continue typing `58` while focused, before the keystroke flushes into the model.
            input.value = '58';
            input.dispatchEvent(new Event('input', { bubbles: true }));

            api.onFilterChanged();

            // The model must converge on the live keystroke, not the stale `5`.
            await waitFor(() => expect(api.getColumnFilterModel<{ filter?: number }>('age')?.filter).toBe(58));

            expect(input.value).toBe('58');
            // Converged `58` equals-model keeps only the age-58 row, not the stale age-5 result.
            expect(api.getDisplayedRowCount()).toBe(1);
            await new GridRows(api, "converged age '58' keeps one row").check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 age:58
            `);
        });

        test('typed character survives an interleaving cycle when an apply button is configured', async () => {
            const api = await createGrid({
                enableFilterHandlers,
                columnDefs: [
                    {
                        field: 'name',
                        filter: 'agTextColumnFilter',
                        filterParams: { buttons: ['apply'] },
                        floatingFilter: true,
                    },
                ],
                rowData: ROW_DATA,
            });
            const input = await getTextFloatingFilterInput(api, 'name');

            input.focus();
            input.value = 'mich';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            // Nothing to poll for: the apply button gates the model, so the only effect of the
            // keystroke is the synchronously-recorded pending edit. Just yield a tick.
            await asyncSetTimeout(0);

            // With an apply button the keystroke is held until applied, so `pendingEdit` stays set.
            api.onFilterChanged();
            await asyncSetTimeout(0);

            expect(input.value).toBe('mich');
            // Nothing was applied: the apply button still gates the model.
            expect(api.getColumnFilterModel('name')).toBeNull();
            // Gated keystroke never reaches the model, so no rows are filtered out.
            expect(api.getDisplayedRowCount()).toBe(4);
            await new GridRows(api, "gated 'mich' keystroke leaves all rows").check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 name:"michael"
                ├── LEAF id:1 name:"michelle"
                ├── LEAF id:2 name:"bob"
                └── LEAF id:3 name:"alice"
            `);
        });
    });

    test('before rows load, an input in a floating filter showing none of a held model keeps all of it', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const onFilterModified = vi.fn();
        const api = gridsManager.createGrid('grid1', {
            columnDefs: [
                {
                    field: 'name',
                    filter: 'agMultiColumnFilter',
                    floatingFilter: true,
                    filterParams: {
                        filters: [
                            { filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                            { filter: 'agSetColumnFilter' },
                        ],
                    },
                },
            ],
            rowData: [],
            onFilterModified,
        });
        const held = {
            filterType: 'multi',
            filterModels: [
                { filterType: 'text', type: 'contains', filter: 'mic' },
                { filterType: 'set', values: ['michael'] },
            ],
        };
        api.setFilterModel({ name: held });
        const input = await getFloatingFilterInput(api);
        expect(input.value).toBe('');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await waitFor(() => expect(onFilterModified).toHaveBeenCalled());
        expect(api.getFilterModel()).toEqual({ name: held });
        expectWarned(warnSpy, 345, 'The `filterModified` event is listened to without `enableFilterHandlers` set');
    });

    test('a floating filter input that leaves the text unchanged applies nothing', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const onFilterChanged = vi.fn();
        const onFilterModified = vi.fn();
        const api = await createGrid({ onFilterChanged, onFilterModified });
        const input = await getFloatingFilterInput(api);
        const type = async (value: string) => {
            const modified = onFilterModified.mock.calls.length;
            input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            await waitFor(() => expect(onFilterModified.mock.calls.length).toBeGreaterThan(modified));
        };

        await type('mic');
        await type('mic');
        await type('mich');

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        expect(onFilterChanged).toHaveBeenCalledTimes(2);
        expectWarned(warnSpy, 345, 'The `filterModified` event is listened to without `enableFilterHandlers` set');
    });
});

describe("Multi Filter floating filter — a child's params", () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnMenuModule, MultiFilterModule, NumberFilterModule, TextFilterModule],
    });

    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    test("reach the child's floating filter whether given as an object or a function, and only that child's", async () => {
        const multi = (colId: string, filters: IMultiFilterDef[]): ColDef => ({
            colId,
            field: 'name',
            filter: 'agMultiColumnFilter',
            floatingFilter: true,
            filterParams: { filters },
        });
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                multi('object', [{ filter: 'agTextColumnFilter', filterParams: { readOnly: true } }]),
                multi('function', [{ filter: 'agTextColumnFilter', filterParams: () => ({ readOnly: true }) }]),
                multi('sibling', [
                    { filter: 'agTextColumnFilter' },
                    { filter: 'agNumberColumnFilter', filterParams: { readOnly: true } },
                ]),
            ],
            rowData: ROW_DATA,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        // The first child's floating filter is the one shown, before any child is active.
        const disabled = (colId: string) =>
            gridDiv.querySelector<HTMLInputElement>(`.ag-header-cell.ag-floating-filter[col-id="${colId}"] input`)!
                .disabled;

        expect([disabled('object'), disabled('function'), disabled('sibling')]).toEqual([true, true, false]);
    });
});
