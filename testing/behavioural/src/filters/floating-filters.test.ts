import { fireEvent, getByTestId, waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, FloatingFilterHarness, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type {
    ColDef,
    ColGroupDef,
    FilterHandler,
    FloatingFilterDisplayParams,
    GridApi,
    IDoesFilterPassParams,
    IFilterComp,
    IFilterParams,
    IFloatingFilterComp,
    IFloatingFilterParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    CustomFilterModule,
    DateFilterModule,
    NumberFilterModule,
    RenderApiModule,
    RowApiModule,
    TextFilterModule,
    agTestIdFor,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';

/** Silences `console.warn` for the running test, restored after it; reads each warning printed, as one line. */
function captureWarnings(): () => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return () => warnSpy.mock.calls.map((args) => args.join(' '));
}

/** Deprecation #348: legacy filter mode, chosen with `enableFilterHandlers: false`. */
const LEGACY_FILTER_MODE_DEPRECATED = expect.stringMatching(/warning #348 `enableFilterHandlers: false` is deprecated/);

/** Warning #343: a custom filter component without `enableFilterHandlers` set runs in legacy filter mode. */
const CUSTOM_FILTER_IN_LEGACY_MODE = expect.stringMatching(
    /warning #343 A custom filter component is used without `enableFilterHandlers` set/
);

/** Warning #344: a custom floating filter component without `enableFilterHandlers` set runs in legacy filter mode. */
const CUSTOM_FLOATING_FILTER_IN_LEGACY_MODE = expect.stringMatching(
    /warning #344 A custom floating filter component is used without `enableFilterHandlers` set/
);

/** Sets a floating-filter input's value and fires the `input` event the widget listens for. */
function typeIntoFloatingFilter(input: HTMLInputElement, value: string): void {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Floating Filters', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            TextFilterModule,
            NumberFilterModule,
            DateFilterModule,
            RenderApiModule,
            RowApiModule,
            CustomFilterModule,
        ],
    });

    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    describe('apply filtering as you type', () => {
        test('typing in a floating text filter filters the grid, and clearing restores every row', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
                defaultColDef: { floatingFilter: true },
                rowData: [{ country: 'Ireland' }, { country: 'Ireland' }, { country: 'Italy' }],
            });
            await asyncSetTimeout(0);

            const gridDiv = getGridElement(api)! as HTMLElement;
            const input = getByTestId(
                gridDiv,
                agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' })
            ) as HTMLInputElement;
            expect(input.type).toBe('text');
            expect(input.autocomplete).toBe('off');
            const clearButton = input.parentElement!.querySelector<HTMLButtonElement>('.ag-input-field-clear-button')!;
            expect(clearButton.classList.contains('ag-hidden')).toBe(true);

            // Type into the floating filter → default 'contains' applies and the grid filters live.
            typeIntoFloatingFilter(input, 'Italy');
            await waitFor(() =>
                expect(api.getColumnFilterModel('country')).toEqual({
                    filterType: 'text',
                    type: 'contains',
                    filter: 'Italy',
                })
            );
            expect(clearButton.classList.contains('ag-hidden')).toBe(false);
            expect(api.getColumnFilterModel('country')).toEqual({
                filterType: 'text',
                type: 'contains',
                filter: 'Italy',
            });
            await new GridRows(api, 'floating text filter — contains Italy').check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:2 country:"Italy"
            `);

            // Clearing the floating input removes the filter and restores all rows.
            input.focus();
            fireEvent.mouseDown(clearButton);
            fireEvent.click(clearButton);
            await asyncSetTimeout(0);
            expect(input.value).toBe('');
            expect(document.activeElement).toBe(input);
            expect(clearButton.isConnected).toBe(true);
            expect(clearButton.classList.contains('ag-hidden')).toBe(true);
            expect(api.getColumnFilterModel('country')).toBeNull();
            await new GridRows(api, 'floating text filter — cleared').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 country:"Ireland"
                ├── LEAF id:1 country:"Ireland"
                └── LEAF id:2 country:"Italy"
            `);
        });

        test('global input options control autocomplete and the clear button', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
                defaultColDef: { floatingFilter: true },
                rowData: [{ country: 'Ireland' }, { country: 'Italy' }],
                suppressInputClearButton: true,
                enableInputAutoComplete: true,
            });
            await asyncSetTimeout(0);

            const gridDiv = getGridElement(api)! as HTMLElement;
            const input = getByTestId(
                gridDiv,
                agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' })
            ) as HTMLInputElement;
            expect(input.getAttribute('autocomplete')).toBeNull();

            typeIntoFloatingFilter(input, 'Italy');
            await asyncSetTimeout(0);
            const clearButton = input.parentElement!.querySelector<HTMLButtonElement>('.ag-input-field-clear-button')!;
            expect(clearButton.classList.contains('ag-hidden')).toBe(true);

            api.setGridOption('suppressInputClearButton', false);
            expect(clearButton.classList.contains('ag-hidden')).toBe(false);

            api.setGridOption('enableInputAutoComplete', false);
            expect(input.autocomplete).toBe('off');
        });

        test('floating filter autocomplete overrides the global input option', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'country',
                        filter: 'agTextColumnFilter',
                        floatingFilter: true,
                        floatingFilterComponentParams: { browserAutoComplete: false },
                    },
                ],
                rowData: [{ country: 'Ireland' }],
                enableInputAutoComplete: true,
            });
            await asyncSetTimeout(0);

            const input = getByTestId(
                getGridElement(api)! as HTMLElement,
                agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' })
            ) as HTMLInputElement;
            expect(input.autocomplete).toBe('off');

            api.setGridOption('columnDefs', [
                {
                    field: 'country',
                    filter: 'agTextColumnFilter',
                    floatingFilter: true,
                },
            ]);
            await asyncSetTimeout(0);

            const refreshedInput = getByTestId(
                getGridElement(api)! as HTMLElement,
                agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' })
            ) as HTMLInputElement;
            expect(refreshedInput.getAttribute('autocomplete')).toBeNull();
        });

        test('clearing during a pending debounce applies immediately, exactly once', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', filterParams: { debounceMs: 20 } }],
                defaultColDef: { floatingFilter: true },
                rowData: [{ country: 'Ireland' }, { country: 'Italy' }],
            });
            await asyncSetTimeout(0);

            const input = getByTestId(
                getGridElement(api)! as HTMLElement,
                agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' })
            ) as HTMLInputElement;

            typeIntoFloatingFilter(input, 'Italy');
            await waitFor(() =>
                expect(api.getColumnFilterModel('country')).toEqual({
                    filterType: 'text',
                    type: 'contains',
                    filter: 'Italy',
                })
            );

            // type again, then clear while the 20ms sync debounce is still pending
            typeIntoFloatingFilter(input, 'Irel');
            let filterChangedCount = 0;
            api.addEventListener('filterChanged', () => ++filterChangedCount);
            const clearButton = input.parentElement!.querySelector<HTMLButtonElement>('.ag-input-field-clear-button')!;
            fireEvent.mouseDown(clearButton);
            fireEvent.click(clearButton);
            await asyncSetTimeout(0);

            // the clear applied without waiting out the debounce, with a single event
            expect(input.value).toBe('');
            expect(api.getColumnFilterModel('country')).toBeNull();
            expect(filterChangedCount).toBe(1);

            // eslint-disable-next-line no-restricted-syntax -- negative assertion: samples past the 20ms sync debounce so an uncancelled 'Irel' timer would already have fired
            await asyncSetTimeout(40);
            expect(api.getColumnFilterModel('country')).toBeNull();
            expect(filterChangedCount).toBe(1);
        });

        test('typing in a floating number filter filters the grid by equals', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [{ field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } }],
                defaultColDef: { floatingFilter: true },
                rowData: [{ age: 23 }, { age: 25 }, { age: 25 }],
            });
            await asyncSetTimeout(0);

            const gridDiv = getGridElement(api)! as HTMLElement;
            const input = getByTestId(
                gridDiv,
                agTestIdFor.numberFilterInstanceInput({ source: 'floating-filter', colId: 'age' })
            ) as HTMLInputElement;
            const clearButton = input.parentElement!.querySelector<HTMLButtonElement>('.ag-input-field-clear-button')!;
            expect(clearButton.classList.contains('ag-hidden')).toBe(true);

            typeIntoFloatingFilter(input, '25');
            await asyncSetTimeout(0);
            expect(clearButton.classList.contains('ag-hidden')).toBe(false);
            expect(api.getColumnFilterModel('age')).toEqual({ filterType: 'number', type: 'equals', filter: 25 });
            await new GridRows(api, 'floating number filter — equals 25').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 age:25
                └── LEAF id:2 age:25
            `);

            fireEvent.mouseDown(clearButton);
            fireEvent.click(clearButton);
            await asyncSetTimeout(0);

            expect(input.value).toBe('');
            expect(document.activeElement).toBe(input);
            expect(clearButton.classList.contains('ag-hidden')).toBe(true);
            expect(api.getColumnFilterModel('age')).toBeNull();
            await new GridRows(api, 'floating number filter — cleared').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 age:23
                ├── LEAF id:1 age:25
                └── LEAF id:2 age:25
            `);
        });
    });

    describe.each(['agTextColumnFilter', 'agNumberColumnFilter'])('Placeholders for `%s` filters', (filter) => {
        test(`Floating ${filter} has no placeholder by default`, async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'country',
                        filter,
                    },
                ],
                defaultColDef: {
                    floatingFilter: true,
                },
                rowData: [
                    { id: '1', country: 'Ireland', athlete: 'I1' },
                    { id: '2', country: 'Ireland', athlete: 'I2' },
                    { id: '3', country: 'Italy', athlete: 'It1' },
                ],
            });

            const gridDiv = getGridElement(api)! as HTMLElement;

            // Wait for next tick, filters are async
            await asyncSetTimeout(0);

            const getTestId =
                filter === 'agNumberColumnFilter'
                    ? agTestIdFor.numberFilterInstanceInput
                    : agTestIdFor.textFilterInstanceInput;

            const textFilter = getByTestId(gridDiv, getTestId({ source: 'floating-filter', colId: 'country' }));

            expect(textFilter.getAttribute('placeholder')).toBeNull();

            // A floating filter with no value applied leaves every row displayed (filtering is
            // exercised by the 'apply filtering as you type' tests above).
            expect(api.getDisplayedRowCount()).toBe(3);
        });

        test(`Can set custom placeholder for floating ${filter}`, async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'country',
                        filter,
                    },
                ],
                defaultColDef: {
                    floatingFilter: true,
                    floatingFilterComponentParams: {
                        filterPlaceholder: 'type here',
                    },
                },
                rowData: [
                    { id: '1', country: 'Ireland', athlete: 'I1' },
                    { id: '2', country: 'Ireland', athlete: 'I2' },
                    { id: '3', country: 'Italy', athlete: 'It1' },
                ],
            });

            const gridDiv = getGridElement(api)! as HTMLElement;

            // Wait for next tick, filters are async
            await asyncSetTimeout(0);

            const getTestId =
                filter === 'agNumberColumnFilter'
                    ? agTestIdFor.numberFilterInstanceInput
                    : agTestIdFor.textFilterInstanceInput;

            const textFilter = getByTestId(gridDiv, getTestId({ source: 'floating-filter', colId: 'country' }));

            expect(textFilter.getAttribute('placeholder')).toBe('type here');
            expect(textFilter.closest('.ag-input-field')!.classList.contains('ag-input-field-search')).toBe(true);
            expect(textFilter.closest('.ag-floating-filter-search-icon')).toBeNull();

            // the magnifying glass comes from the active icon set, not a bespoke inline SVG
            const searchIcon = textFilter.closest('.ag-input-field')!.querySelector('.ag-icon.ag-icon-search')!;
            expect(searchIcon).not.toBeNull();
            expect(searchIcon.closest('.ag-input-field-search-icon')!.getAttribute('aria-hidden')).toBe('true');

            // Custom placeholder is presentational only — it applies no filter, so all rows remain.
            expect(api.getDisplayedRowCount()).toBe(3);
        });

        test(`Can inherit placeholder from parent filter for floating ${filter}`, async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'country',
                        filter,
                    },
                ],
                defaultColDef: {
                    floatingFilter: true,
                    floatingFilterComponentParams: {
                        filterPlaceholder: true,
                    },
                },
                rowData: [
                    { id: '1', country: 'Ireland', athlete: 'I1' },
                    { id: '2', country: 'Ireland', athlete: 'I2' },
                    { id: '3', country: 'Italy', athlete: 'It1' },
                ],
            });

            const gridDiv = getGridElement(api)! as HTMLElement;

            // Wait for next tick, filters are async
            await asyncSetTimeout(0);

            const getTestId =
                filter === 'agNumberColumnFilter'
                    ? agTestIdFor.numberFilterInstanceInput
                    : agTestIdFor.textFilterInstanceInput;

            const textFilter = getByTestId(gridDiv, getTestId({ source: 'floating-filter', colId: 'country' }));

            expect(textFilter.getAttribute('placeholder')).toBe('Filter...');

            // Inherited placeholder is presentational only — it applies no filter, so all rows remain.
            expect(api.getDisplayedRowCount()).toBe(3);
        });
    });

    // `refreshHeader` rebuilds the header rows, so a floating filter is a new component rather than an
    // existing one shown again: text still inside the debounce window belongs to the component that held it.
    test('refreshHeader discards floating filter text that has not reached the model', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', filterParams: { debounceMs: 10_000 } }],
            defaultColDef: { floatingFilter: true },
            rowData: [{ country: 'Ireland' }, { country: 'Italy' }],
        });
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const inputId = agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' });
        typeIntoFloatingFilter(getByTestId(gridDiv, inputId) as HTMLInputElement, 'Ire');

        // Held by the input alone: the debounce has not run, so the model has nothing to rebuild it from.
        expect((getByTestId(gridDiv, inputId) as HTMLInputElement).value).toBe('Ire');
        expect(api.getColumnFilterModel('country')).toBe(null);

        api.refreshHeader();

        // The rebuilt input is a different element, so poll for it rather than reading the destroyed one.
        await waitFor(() => expect((getByTestId(gridDiv, inputId) as HTMLInputElement).value).toBe(''));
        expect(api.getColumnFilterModel('country')).toBe(null);
    });

    // The rebuilt input re-reads the model, so the text returns — the caret into it does not, being a
    // property of the element that held it.
    test('refreshHeader re-reads a committed value but keeps none of the caret into it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
            defaultColDef: { floatingFilter: true },
            rowData: [{ country: 'Ireland' }, { country: 'Italy' }],
        });
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const inputId = agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' });
        const input = getByTestId(gridDiv, inputId) as HTMLInputElement;
        typeIntoFloatingFilter(input, 'Ireland');
        await asyncSetTimeout(0);

        expect(api.getColumnFilterModel('country')).toEqual({
            filterType: 'text',
            type: 'contains',
            filter: 'Ireland',
        });
        input.focus();
        input.setSelectionRange(3, 3);
        expect(input.selectionStart).toBe(3); // the caret is real here, so its absence below means something

        api.refreshHeader();

        const rebuilt = () => getByTestId(gridDiv, inputId) as HTMLInputElement;
        await waitFor(() => expect(rebuilt().value).toBe('Ireland'));
        expect(rebuilt().selectionStart).toBe('Ireland'.length);
    });

    // Focus is restored to the header position, not to the element that held it: the input is a new node,
    // so what the user was typing into is gone even though the grid still considers the header focused.
    test('refreshHeader moves focus from the floating filter input out to its header cell', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
            defaultColDef: { floatingFilter: true },
            rowData: [{ country: 'Ireland' }, { country: 'Italy' }],
        });
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const inputId = agTestIdFor.textFilterInstanceInput({ source: 'floating-filter', colId: 'country' });
        const input = getByTestId(gridDiv, inputId) as HTMLInputElement;
        input.focus();
        expect(document.activeElement).toBe(input);

        api.refreshHeader();

        const rebuilt = () => getByTestId(gridDiv, inputId) as HTMLInputElement;
        await waitFor(() => expect(rebuilt()).not.toBe(input));
        expect(document.activeElement).toBe(rebuilt().closest('.ag-header-cell'));
    });

    describe.each([false, true])(
        'a custom filter giving its model as a string, with enableFilterHandlers %s',
        (enableFilterHandlers) => {
            beforeEach(() => {
                enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
            });

            const describeModel = (model: number | null) => (model == null ? '' : `>${model}`);
            const passes = (value: number | null | undefined, model: number | null | undefined) =>
                model == null || (value != null && value > model);

            class LegacyFilter implements IFilterComp {
                private model: number | null = null;
                private params!: IFilterParams;
                public init(params: IFilterParams): void {
                    this.params = params;
                }
                public getGui(): HTMLElement {
                    return document.createElement('div');
                }
                public isFilterActive(): boolean {
                    return this.model != null;
                }
                public doesFilterPass({ node }: IDoesFilterPassParams): boolean {
                    return passes(this.params.getValue(node), this.model);
                }
                public getModel(): number | null {
                    return this.model;
                }
                public setModel(model: number | null): void {
                    this.model = model;
                }
                public getModelAsString(model: number | null): string {
                    return describeModel(model);
                }
            }
            class DisplayComp {
                public getGui(): HTMLElement {
                    return document.createElement('div');
                }
            }
            const handler = (): FilterHandler<any, any, number> => ({
                doesFilterPass: ({ node, model, handlerParams }) => passes(handlerParams.getValue(node), model),
                getModelAsString: describeModel,
            });

            test('its floating filter is a read-only input showing that string, cleared by its clear button', async () => {
                const warnings = captureWarnings();
                const api = await gridsManager.createGridAndWait('grid1', {
                    columnDefs: [
                        {
                            field: 'gold',
                            floatingFilter: true,
                            filter: enableFilterHandlers ? { component: DisplayComp, handler } : LegacyFilter,
                        },
                    ],
                    enableFilterHandlers,
                    rowData: [{ gold: 1 }, { gold: 5 }, { gold: 8 }],
                });
                const input = () =>
                    getGridElement(api)!.querySelector<HTMLInputElement>('.ag-floating-filter[col-id="gold"] input')!;
                const clearButton = () => FloatingFilterHarness.get(api, 'gold').clearButton();
                expect({ value: input().value, readOnly: input().readOnly, disabled: input().disabled }).toEqual({
                    value: '',
                    readOnly: true,
                    disabled: false,
                });
                expect(clearButton()).toBeNull();

                api.setFilterModel({ gold: 4 });
                await waitFor(() => expect(input().value).toBe('>4'));
                expect(api.getDisplayedRowCount()).toBe(2);

                api.setFilterModel(null);
                await waitFor(() => expect(input().value).toBe(''));
                expect(api.getDisplayedRowCount()).toBe(3);

                api.setFilterModel({ gold: 4 });
                await waitFor(() => expect(clearButton()).not.toBeNull());
                clearButton()!.click();
                await waitFor(() => expect(api.getColumnFilterModel('gold')).toBeNull());
                expect(input().value).toBe('');
                expect(clearButton()).toBeNull();
                expect(api.getDisplayedRowCount()).toBe(3);
                expect(warnings()).toEqual(enableFilterHandlers ? [] : [LEGACY_FILTER_MODE_DEPRECATED]);
            });
        }
    );

    test.each([false, true])(
        'with enableFilterHandlers %s, a floating filter replaced by another component shows the model set before',
        async (enableFilterHandlers) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
            const warnings = captureWarnings();
            class ModelFloatingFilter implements IFloatingFilterComp {
                private readonly eGui = document.createElement('input');
                public init(): void {
                    this.eGui.className = 'model-floating-filter';
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public onParentModelChanged(model: { filter?: string } | null): void {
                    this.eGui.value = model?.filter ?? '';
                }
                public refresh(params: IFloatingFilterParams | FloatingFilterDisplayParams): void {
                    this.eGui.value = 'model' in params ? (params.model?.filter ?? '') : '';
                }
            }
            const withComponent = (floatingFilterComponent?: typeof ModelFloatingFilter): ColDef[] => [
                { field: 'athlete', filter: 'agTextColumnFilter', floatingFilter: true, floatingFilterComponent },
            ];
            const api = await gridsManager.createGridAndWait('grid1', {
                enableFilterHandlers,
                columnDefs: withComponent(),
                rowData: [{ athlete: 'Ian Thorpe' }, { athlete: 'Mark Spitz' }],
            });
            await api.setColumnFilterModel('athlete', { filterType: 'text', type: 'contains', filter: 'Thorpe' });
            api.onFilterChanged();

            api.setGridOption('columnDefs', withComponent(ModelFloatingFilter));

            await waitFor(() =>
                expect(getGridElement(api)!.querySelector<HTMLInputElement>('.model-floating-filter')?.value).toBe(
                    'Thorpe'
                )
            );
            expect(api.getDisplayedRowCount()).toBe(1);
            expect(warnings()).toEqual(enableFilterHandlers ? [] : [LEGACY_FILTER_MODE_DEPRECATED]);
        }
    );

    describe('headerClass on floating filter cells', () => {
        const createGrid = (columnDefs: (ColDef | ColGroupDef)[]) =>
            gridsManager.createGridAndWait('grid1', {
                columnDefs,
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [{ x: 'x1', y: 'y1' }],
            });

        const cells = (api: GridApi, colId: string) => {
            const root = getGridElement(api)! as HTMLElement;
            return {
                header: root.querySelector<HTMLElement>(`.ag-header-cell:not(.ag-floating-filter)[col-id="${colId}"]`)!,
                floatingFilter: root.querySelector<HTMLElement>(`.ag-floating-filter[col-id="${colId}"]`)!,
            };
        };

        const userClasses = (element: HTMLElement) =>
            Array.from(element.classList).filter((name) => /^(a|b|c|hdr|ff|grp)$/.test(name));

        test('a string headerClass applies to the header and the floating filter', async () => {
            const api = await createGrid([{ field: 'x', headerClass: 'a' }]);
            const { header, floatingFilter } = cells(api, 'x');

            expect(userClasses(header)).toEqual(['a']);
            expect(userClasses(floatingFilter)).toEqual(['a']);
        });

        test('an array headerClass applies every class to the header and the floating filter', async () => {
            const api = await createGrid([{ field: 'x', headerClass: ['a', 'b'] }]);
            const { header, floatingFilter } = cells(api, 'x');

            expect(userClasses(header).sort()).toEqual(['a', 'b']);
            expect(userClasses(floatingFilter).sort()).toEqual(['a', 'b']);
        });

        test('a headerClass callback receives floatingFilter and can target each cell', async () => {
            const seen = new Set<boolean | undefined>();
            const api = await createGrid([
                {
                    field: 'x',
                    headerClass: (params) => {
                        seen.add(params.floatingFilter);
                        return params.floatingFilter ? 'ff' : 'hdr';
                    },
                },
            ]);
            const { header, floatingFilter } = cells(api, 'x');

            expect(userClasses(header)).toEqual(['hdr']);
            expect(userClasses(floatingFilter)).toEqual(['ff']);
            expect(seen).toEqual(new Set([true, false]));
        });

        test('updating headerClass through columnDefs updates the floating filter classes', async () => {
            const api = await createGrid([{ field: 'x', headerClass: 'a' }]);

            api.setGridOption('columnDefs', [{ field: 'x', headerClass: 'b' }]);
            await waitFor(() => expect(userClasses(cells(api, 'x').floatingFilter)).toEqual(['b']));
            expect(userClasses(cells(api, 'x').header)).toEqual(['b']);

            api.setGridOption('columnDefs', [{ field: 'x' }]);
            await waitFor(() => expect(userClasses(cells(api, 'x').floatingFilter)).toEqual([]));
            expect(userClasses(cells(api, 'x').header)).toEqual([]);
        });

        test('a column group headerClass applies to the group header only', async () => {
            const groupCalls: (boolean | undefined)[] = [];
            const api = await createGrid([
                {
                    groupId: 'g',
                    headerClass: (params) => {
                        groupCalls.push(params.floatingFilter);
                        return 'grp';
                    },
                    children: [{ field: 'x' }, { field: 'y' }],
                },
            ]);
            const root = getGridElement(api)! as HTMLElement;

            expect(userClasses(root.querySelector<HTMLElement>('.ag-header-group-cell')!)).toEqual(['grp']);
            expect(groupCalls.length).toBeGreaterThan(0);
            expect(groupCalls.every((floatingFilter) => floatingFilter === false)).toBe(true);
            expect(userClasses(cells(api, 'x').floatingFilter)).toEqual([]);
            expect(userClasses(cells(api, 'y').floatingFilter)).toEqual([]);
        });

        test('updating headerStyle through columnDefs updates the floating filter style', async () => {
            const api = await createGrid([{ field: 'x', headerStyle: { '--ff-test': 'one' } }]);
            expect(cells(api, 'x').floatingFilter.style.getPropertyValue('--ff-test')).toBe('one');

            api.setGridOption('columnDefs', [{ field: 'x', headerStyle: { '--ff-test': 'two' } }]);
            await waitFor(() => expect(cells(api, 'x').floatingFilter.style.getPropertyValue('--ff-test')).toBe('two'));
        });
    });

    describe('filter params carry no rowModel', () => {
        const rowData = [{ x: 'a' }];

        beforeEach(() => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [343, 344] });
        });

        test('legacy filter component init params', async () => {
            const warnings = captureWarnings();
            let captured: IFilterParams | undefined;
            class CapturingFilter implements IFilterComp {
                private readonly eGui = document.createElement('div');
                public init(params: IFilterParams): void {
                    captured = params;
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public isFilterActive(): boolean {
                    return false;
                }
                public doesFilterPass(): boolean {
                    return true;
                }
                public getModel(): null {
                    return null;
                }
                public setModel(): void {}
            }
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [{ field: 'x', filter: CapturingFilter }],
                rowData,
            });
            await api.getColumnFilterInstance('x');

            expect(captured!.column).toBeDefined();
            expect('rowModel' in captured!).toBe(false);
            expect(warnings()).toEqual([CUSTOM_FILTER_IN_LEGACY_MODE]);
        });

        test('filterParams function argument', async () => {
            let captured: IFilterParams | undefined;
            const api = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'x',
                        filter: 'agTextColumnFilter',
                        filterParams: (p: IFilterParams) => {
                            captured = p;
                            return {};
                        },
                    },
                ],
                rowData,
            });
            await api.getColumnFilterInstance('x');

            expect(captured!.column).toBeDefined();
            expect('rowModel' in captured!).toBe(false);
        });

        test('floating filter component filterParams', async () => {
            const warnings = captureWarnings();
            let captured: IFloatingFilterParams | undefined;
            class CapturingFloatingFilter implements IFloatingFilterComp {
                private readonly eGui = document.createElement('div');
                public init(params: IFloatingFilterParams): void {
                    captured = params;
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public onParentModelChanged(): void {}
            }
            await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'x',
                        filter: 'agTextColumnFilter',
                        floatingFilter: true,
                        floatingFilterComponent: CapturingFloatingFilter,
                    },
                ],
                rowData,
            });
            await waitFor(() => expect(captured).toBeDefined());

            expect(captured!.filterParams.column).toBeDefined();
            expect('rowModel' in captured!.filterParams).toBe(false);
            expect(warnings()).toEqual([CUSTOM_FLOATING_FILTER_IN_LEGACY_MODE]);
        });
    });
});
