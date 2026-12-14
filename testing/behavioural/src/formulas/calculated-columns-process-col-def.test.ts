import { waitFor, within } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    LEGACY_FILTER_WARNING_IDS,
    asyncSetTimeout,
    clickMenuOption,
} from 'ag-test-utils';
import { vi } from 'vitest';

import type {
    CalculatedColumnProcessColDefParams,
    CalculatedColumnsOptions,
    ColDef,
    ColGroupDef,
    GridApi,
    GridOptions,
    GridState,
    IDoesFilterPassParams,
    IFilterComp,
    IFilterParams,
} from 'ag-grid-community';
import { CustomFilterModule, ModuleRegistry, enableDevValidations } from 'ag-grid-community';

import type { ProcessColDef } from './calculatedColumnsProcessColDefHarness';
import {
    ROW_DATA,
    columnDefs,
    gridWithUserColumn,
    userColumnsState,
    waitForColumn,
} from './calculatedColumnsProcessColDefHarness';
import { calculatedEntryOf } from './calculatedColumnsState';
import {
    addViaDialog,
    cellValue,
    clickDialogButton,
    createGrid,
    getCalculatedColumnDialog,
    propertiesOf,
    selectDataType,
    setExpression,
    setTitle,
    setupCalculatedColumnsStateSuite,
} from './calculatedColumnsStateHarness';

function headerOf(api: GridApi, colId: string): string | null {
    return api.getDisplayNameForColumn(api.getColumn(colId)!, 'header');
}

type WarnSpy = { mock: { calls: unknown[][] }; mockRestore(): void };

function warningsWith(spy: WarnSpy, id: number): unknown[][] {
    return spy.mock.calls.filter((args) => args.some((arg) => String(arg).includes(`warning #${id}`)));
}

function layoutOf(api: GridApi, label: string) {
    return {
        columns: new GridColumns(api, label).makeDiagram(true),
        rows: new GridRows(api, label).makeDiagram(true),
    };
}

describe('calculated columns - calculatedColumns.processColDef', () => {
    setupCalculatedColumnsStateSuite();

    let warnSpy: WarnSpy;
    beforeEach(() => {
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
        warnSpy.mockRestore();
    });

    test('the callback receives a dialog-created column and its result applies', async () => {
        const processColDef = vi.fn<ProcessColDef>((params) => ({
            ...params.colDef,
            filter: true,
            headerClass: 'b1-header',
        }));
        const api = createGrid('pcd-b1', {
            rowData: ROW_DATA,
            columnDefs: [
                { field: 'a', filter: false },
                { field: 'b', filter: false },
            ],
            calculatedColumns: { processColDef },
        });

        const calcId = await addViaDialog(api, 'a', '[a] * 2');

        expect(processColDef).toHaveBeenCalled();
        const lastParams = processColDef.mock.calls.at(-1)![0];
        expect(lastParams.colDef.calculatedExpression).toBe('[a] * 2');
        expect(lastParams.api).toBe(api);
        const column = api.getColumn(calcId)!;
        expect(column.getColDef().filter).toBe(true);
        expect(column.getColDef().headerClass).toBe('b1-header');
        expect(column.isFilterAllowed()).toBe(true);
        expect(cellValue(api, calcId)).toBe(20);
    });

    test.each<[string, string, CalculatedColumnProcessColDefParams['expressionValidation']]>([
        ['a valid expression', '[a] + [b]', { valid: true }],
        ['an empty expression', '', { valid: true }],
        ['a reference to a missing column', '[missing] * 2', { valid: false, reason: 'unknownReference' }],
        ['an expression that fails to parse', '[a] +', { valid: false, reason: 'invalidExpression' }],
    ])('expressionValidation is correct for a restored column with %s', async (name, expression, expected) => {
        const processColDef = vi.fn<ProcessColDef>((params) => params.colDef);
        const api = gridWithUserColumn(`pcd-valid-${name}`, 'calc', expression, processColDef);
        await waitForColumn(api, 'calc');

        expect(processColDef).toHaveBeenCalled();
        for (const [params] of processColDef.mock.calls) {
            expect(params.expressionValidation).toEqual(expected);
        }
    });

    test('expressionValidation follows the expression while typing in the dialog', async () => {
        const processColDef = vi.fn<ProcessColDef>((params) => params.colDef);
        const api = createGrid('pcd-valid-dialog', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: { processColDef },
        });
        api.showColumnMenu('a');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        const lastState = () => processColDef.mock.calls.at(-1)![0].expressionValidation;

        setExpression('[a] +');
        await waitFor(() => expect(lastState()).toEqual({ valid: false, reason: 'invalidExpression' }));
        setExpression('[a] + [b]');
        await waitFor(() => expect(lastState()).toEqual({ valid: true }));
    });

    test.each(['customValidation', 'restrictedReference'] as const)(
        'expressionValidation includes %s rejections and restores them without rerunning dialog callbacks',
        async (reason) => {
            const processColDef = vi.fn<ProcessColDef>((params) => params.colDef);
            const changed = vi.fn();
            const getValidationErrors = vi.fn<NonNullable<CalculatedColumnsOptions['getValidationErrors']>>(
                ({ referencedColumns }) =>
                    reason === 'customValidation' && referencedColumns.some((col) => col.getColId() === 'b')
                        ? { calculatedExpression: ['Not allowed'] }
                        : null
            );
            const isColumnReferenceable = vi.fn<NonNullable<CalculatedColumnsOptions['isColumnReferenceable']>>(
                ({ column }) => reason !== 'restrictedReference' || column.getColId() !== 'b'
            );
            const calculatedColumns = { processColDef, getValidationErrors, isColumnReferenceable };
            const api = createGrid(`pcd-rejection-${reason}`, {
                rowData: ROW_DATA,
                columnDefs: columnDefs(),
                calculatedColumns,
                onCalculatedColumnChanged: changed,
            });
            const calcId = await addViaDialog(api, 'a', '[b] * 2');
            const expected = { valid: false, reason };

            await waitFor(() =>
                expect(changed).toHaveBeenCalledWith(expect.objectContaining({ expressionValidation: expected }))
            );
            expect(processColDef.mock.calls.at(-1)![0].expressionValidation).toEqual(expected);
            expect(cellValue(api, calcId)).toBe(reason === 'customValidation' ? '#ERROR!' : '#REF!');

            const state = api.getState();
            getValidationErrors.mockClear();
            isColumnReferenceable.mockClear();
            processColDef.mockClear();
            const restored = createGrid(`pcd-rejection-restored-${reason}`, {
                rowData: ROW_DATA,
                columnDefs: columnDefs(),
                calculatedColumns,
                initialState: state,
            });
            await waitForColumn(restored, calcId);
            expect(processColDef.mock.calls.at(-1)![0].expressionValidation).toEqual(expected);
            expect(getValidationErrors).not.toHaveBeenCalled();
            expect(isColumnReferenceable).not.toHaveBeenCalled();

            api.showColumnMenu(calcId);
            await clickMenuOption('Edit Calculated Column');
            await waitFor(() => getCalculatedColumnDialog());
            setExpression('[a] * 2');
            await waitFor(() => expect(cellValue(api, calcId)).toBe(20));
            expect(processColDef.mock.calls.at(-1)![0].expressionValidation).toEqual({ valid: true });
            await waitFor(() => expect(changed.mock.calls.at(-1)![0].expressionValidation).toEqual({ valid: true }));
        }
    );

    test('returning params.colDef is the same as having no callback', async () => {
        const plain = gridWithUserColumn('pcd-b2-plain', 'calc', '[a] * 2', undefined);
        const passthrough = gridWithUserColumn('pcd-b2-pass', 'calc', '[a] * 2', (params) => params.colDef);
        await waitForColumn(plain, 'calc');
        await waitForColumn(passthrough, 'calc');

        expect(passthrough.getColumn('calc')!.getColDef()).toEqual(plain.getColumn('calc')!.getColDef());
        expect(layoutOf(passthrough, 'b2')).toEqual(layoutOf(plain, 'b2'));
        expect(passthrough.getState().userColumns).toEqual(plain.getState().userColumns);
        expect(warningsWith(warnSpy, 336)).toHaveLength(0);
    });

    test.each([
        ['undefined', () => undefined],
        ['null', () => null as unknown as undefined],
    ])('returning %s is the same as having no callback', async (name, processColDef) => {
        const plain = gridWithUserColumn(`pcd-b3-plain-${name}`, 'calc', '[a] * 2', undefined);
        const other = gridWithUserColumn(`pcd-b3-${name}`, 'calc', '[a] * 2', processColDef);
        await waitForColumn(plain, 'calc');
        await waitForColumn(other, 'calc');

        expect(other.getColumn('calc')!.getColDef()).toEqual(plain.getColumn('calc')!.getColDef());
        expect(layoutOf(other, 'b3')).toEqual(layoutOf(plain, 'b3'));
    });

    test('a returned property beats defaultColDef and a column type for the same property', async () => {
        const api = gridWithUserColumn(
            'pcd-b4',
            'calc',
            '[a] * 2',
            (params) => ({ ...params.colDef, type: 'custom', headerClass: 'from-callback', filter: true }),
            {
                defaultColDef: { headerClass: 'from-default', filter: false },
                columnTypes: { custom: { headerClass: 'from-type', filter: false, width: 123 } },
            }
        );
        await waitForColumn(api, 'calc');

        const column = api.getColumn('calc')!;
        expect(column.getColDef().headerClass).toBe('from-callback');
        expect(column.getColDef().filter).toBe(true);
        // The column type still contributes what the callback leaves alone.
        expect(column.getActualWidth()).toBe(123);
        // A plain column keeps the default.
        expect(api.getColumn('a')!.getColDef().headerClass).toBe('from-default');
    });

    test('editing the column in the dialog re-runs the callback', async () => {
        const processColDef = vi.fn<ProcessColDef>((params) => ({
            ...params.colDef,
            enableValue: params.colDef.cellDataType === 'number',
        }));
        const api = createGrid('pcd-b5', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: { processColDef },
        });
        const calcId = await addViaDialog(api, 'a', '[a] * 2');
        await selectDataType('Number');
        clickDialogButton('Apply');
        await waitFor(() => expect(api.getColumn(calcId)!.getColDef().enableValue).toBe(true));

        const callsBefore = processColDef.mock.calls.length;
        await selectDataType('Text');
        clickDialogButton('Apply');
        await waitFor(() => expect(api.getColumn(calcId)!.getColDef().cellDataType).toBe('text'));
        expect(api.getColumn(calcId)!.getColDef().enableValue).toBe(false);
        expect(processColDef.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    test.each<[string, ColDef, unknown]>([
        ['editable', { editable: true }, false],
        ['suppressPaste', { suppressPaste: false }, true],
        ['field', { field: 'a' }, undefined],
        ['valueGetter', { valueGetter: () => 999 }, undefined],
        ['valueSetter', { valueSetter: () => true }, undefined],
        ['cellEditor', { cellEditor: 'agTextCellEditor' }, undefined],
        ['cellEditorSelector', { cellEditorSelector: () => undefined }, undefined],
    ])('a callback setting protected %s has no effect and warns', async (property, override, forced) => {
        // Suppress only the diagnostic this test asserts on; any other diagnostic still throws.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [336] });
        const colId = `calc_${property}`;
        const api = gridWithUserColumn(`pcd-b6-${property}`, colId, '[a] * 2', (params) => ({
            ...params.colDef,
            ...override,
        }));
        await waitForColumn(api, colId);

        expect((api.getColumn(colId)!.getColDef() as Record<string, unknown>)[property]).toBe(forced);
        expect(cellValue(api, colId)).toBe(20);
        const warnings = warningsWith(warnSpy, 336);
        expect(warnings.length).toBeGreaterThan(0);
        expect(warnings[0].join(' ')).toContain(`\`${property}\``);
        expect(warnings[0].join(' ')).toContain(colId);
    });

    test('a callback changing colId has no effect and warns', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [336] });
        const api = gridWithUserColumn('pcd-colid', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            colId: 'renamed',
        }));
        await waitForColumn(api, 'calc');

        expect(api.getColumn('renamed')).toBeNull();
        expect(cellValue(api, 'calc')).toBe(20);
        const warnings = warningsWith(warnSpy, 336);
        expect(warnings.length).toBeGreaterThan(0);
        expect(warnings[0].join(' ')).toContain('`colId`');
    });

    test('a callback returning the same colId does not warn', async () => {
        const api = gridWithUserColumn('pcd-colid-same', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            colId: 'calc',
        }));
        await waitForColumn(api, 'calc');

        expect(warningsWith(warnSpy, 336)).toHaveLength(0);
    });

    test('a callback that drops calculatedExpression keeps the column calculated', async () => {
        const api = gridWithUserColumn('pcd-guard', 'calc', '[a] * 2', () => ({ filter: true }));
        await waitForColumn(api, 'calc');

        const colDef = api.getColumn('calc')!.getColDef();
        expect(colDef.calculatedExpression).toBe('[a] * 2');
        expect(colDef.filter).toBe(true);
        expect(cellValue(api, 'calc')).toBe(20);

        api.showColumnMenu('calc');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        // The dialog shows references by header name.
        expect(getCalculatedColumnDialog().querySelector('textarea')!.value).toBe('[A] * 2');
    });

    test('callback changes to headerName, cellDataType, calculatedExpression and columnGroupShow apply', async () => {
        const api = gridWithUserColumn('pcd-b7', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            headerName: 'Custom',
            cellDataType: 'text',
            calculatedExpression: '[a] + 1',
            columnGroupShow: 'open',
        }));
        await waitForColumn(api, 'calc');

        const colDef = api.getColumn('calc')!.getColDef();
        expect(headerOf(api, 'calc')).toBe('Custom');
        expect(colDef.cellDataType).toBe('text');
        expect(colDef.columnGroupShow).toBe('open');
        expect(Number(cellValue(api, 'calc'))).toBe(11);
    });

    test.each<[string, ColDef['columnGroupShow'], string]>([
        ['an open', 'open', 'open'],
        ['a closed', 'closed', 'closed'],
    ])('the callback receives the columnGroupShow of %s anchor column', async (_, anchorShow, expected) => {
        const processColDef = vi.fn<ProcessColDef>();
        const api = createGrid(`pcd-group-show-${expected}`, {
            rowData: ROW_DATA,
            columnDefs: [
                {
                    groupId: 'money',
                    openByDefault: anchorShow === 'open',
                    children: [{ field: 'a', columnGroupShow: anchorShow }, { field: 'b' }],
                } as ColGroupDef,
            ],
            calculatedColumns: { processColDef },
        });

        await addViaDialog(api, 'a', '[a] * 2');

        expect(processColDef).toHaveBeenCalled();
        for (const [params] of processColDef.mock.calls) {
            expect(params.colDef.columnGroupShow).toBe(expected);
        }
    });

    test('the callback receives no columnGroupShow when the anchor column has none', async () => {
        const processColDef = vi.fn<ProcessColDef>();
        const api = createGrid('pcd-group-show-none', {
            rowData: ROW_DATA,
            columnDefs: [
                {
                    groupId: 'money',
                    children: [{ field: 'a' }, { field: 'b', columnGroupShow: 'open' }],
                } as ColGroupDef,
            ],
            calculatedColumns: { processColDef },
        });

        await addViaDialog(api, 'a', '[a] * 2');

        expect(processColDef).toHaveBeenCalled();
        for (const [params] of processColDef.mock.calls) {
            expect(params.colDef.columnGroupShow).toBeUndefined();
        }
    });

    test('the callback receives the column the calculated column was added from as sourceColumn', async () => {
        const processColDef = vi.fn<ProcessColDef>();
        const api = createGrid('pcd-source-column', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: { processColDef },
        });

        await addViaDialog(api, 'b', '[a] * 2');

        expect(processColDef).toHaveBeenCalled();
        for (const [params] of processColDef.mock.calls) {
            expect(params.sourceColumn).toBe(api.getColumn('b'));
        }
    });

    test('sourceColumn is null for a restored column that is not in a group', async () => {
        const processColDef = vi.fn<ProcessColDef>();
        const api = gridWithUserColumn('pcd-source-column-restored', 'calc', '[a] * 2', processColDef);
        await waitForColumn(api, 'calc');

        expect(processColDef).toHaveBeenCalled();
        expect(processColDef.mock.calls.at(-1)![0].sourceColumn).toBeNull();
    });

    test.each(['initialState', 'setState', 'turning calculated columns on'] as const)(
        'sourceColumn is the last column of its group for a column restored into that group through %s',
        async (restoredBy) => {
            const processColDef = vi.fn<ProcessColDef>();
            const state: GridState = {
                userColumns: [
                    {
                        colId: 'calc',
                        created: true,
                        parentGroupId: 'grp',
                        properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
                    },
                ],
            };
            const api = createGrid(`pcd-source-column-restored-in-group-${restoredBy.replace(/ /g, '-')}`, {
                rowData: ROW_DATA,
                columnDefs: [{ groupId: 'grp', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'g' }],
                calculatedColumns: restoredBy === 'turning calculated columns on' ? false : { processColDef },
                initialState: restoredBy === 'initialState' ? state : undefined,
            });
            if (restoredBy !== 'initialState') {
                api.setState(state);
            }
            if (restoredBy === 'turning calculated columns on') {
                api.setGridOption('calculatedColumns', { processColDef });
            }
            await waitForColumn(api, 'calc');

            expect(api.getColumn('calc')!.getOriginalParent()?.getGroupId()).toBe('grp');
            expect(processColDef).toHaveBeenCalled();
            for (const [params] of processColDef.mock.calls) {
                expect(params.sourceColumn).toBe(api.getColumn('b'));
            }
        }
    );

    test('a callback suffixing headerName never compounds through dialog edits', async () => {
        const api = createGrid('pcd-b8', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                processColDef: (params) => ({ ...params.colDef, headerName: `${params.colDef.headerName} (custom)` }),
            },
            initialState: {
                userColumns: userColumnsState('calc', '[a] * 2', [{ property: 'headerName', value: 'Profit' }]),
            },
        });
        await waitForColumn(api, 'calc');
        expect(headerOf(api, 'calc')).toBe('Profit (custom)');

        for (const multiplier of [3, 4, 5]) {
            api.showColumnMenu('calc');
            await clickMenuOption('Edit Calculated Column');
            await waitFor(() => getCalculatedColumnDialog());
            expect(getCalculatedColumnDialog().querySelector<HTMLInputElement>('input')!.value).toBe('Profit');
            setExpression(`[a] * ${multiplier}`);
            clickDialogButton('Apply');
            await waitFor(() => expect(cellValue(api, 'calc')).toBe(10 * multiplier));
        }

        expect(headerOf(api, 'calc')).toBe('Profit (custom)');
        expect(propertiesOf(api.getState(), 'calc')?.headerName).toBe('Profit');
    });

    test('a dialog data-type edit is saved when the callback overrides cellDataType', async () => {
        const api = createGrid('pcd-b8-type', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: { processColDef: (params) => ({ ...params.colDef, cellDataType: 'text' }) },
            initialState: {
                userColumns: userColumnsState('calc', '[a] * 2', [{ property: 'cellDataType', value: 'number' }]),
            },
        });
        await waitForColumn(api, 'calc');
        const openEditDialog = async () => {
            api.showColumnMenu('calc');
            await clickMenuOption('Edit Calculated Column');
            await waitFor(() => getCalculatedColumnDialog());
        };
        const shownDataType = () =>
            getCalculatedColumnDialog().querySelector('.ag-select .ag-picker-field-display')!.textContent;

        await openEditDialog();
        expect(shownDataType()).toBe('Number');
        await selectDataType('Text');
        clickDialogButton('Apply');
        await waitFor(() => expect(propertiesOf(api.getState(), 'calc')?.cellDataType).toBe('text'));

        await openEditDialog();
        expect(shownDataType()).toBe('Text');
    });

    test('mutating params.colDef and returning nothing has no effect', async () => {
        const api = gridWithUserColumn('pcd-b9', 'calc', '[a] * 2', (params) => {
            params.colDef.headerClass = 'mutated';
            params.colDef.filter = true;
            params.colDef.calculatedExpression = '[a] + 1';
            return undefined;
        });
        await waitForColumn(api, 'calc');

        const colDef = api.getColumn('calc')!.getColDef();
        expect(colDef.headerClass).toBeUndefined();
        expect(colDef.filter).not.toBe(true);
        expect(cellValue(api, 'calc')).toBe(20);
        expect(propertiesOf(api.getState(), 'calc')).toEqual({ calculatedExpression: '[a] * 2' });
    });

    test('a columnDefs-declared calculated column is never passed to the callback', async () => {
        const processColDef = vi.fn<ProcessColDef>((params) => ({ ...params.colDef, headerClass: 'processed' }));
        const api = createGrid('pcd-b10', {
            rowData: ROW_DATA,
            columnDefs: [{ field: 'a' }, { field: 'b' }, { colId: 'declared', calculatedExpression: '[a] + [b]' }],
            calculatedColumns: { processColDef },
            initialState: { userColumns: userColumnsState('calc', '[a] * 2') },
        });
        await waitForColumn(api, 'calc');
        await waitFor(() => expect(cellValue(api, 'declared')).toBe(13));

        expect(processColDef).toHaveBeenCalled();
        for (const [params] of processColDef.mock.calls) {
            expect(params.colDef.calculatedExpression).toBe('[a] * 2');
        }
        expect(api.getColumn('declared')!.getColDef().headerClass).toBeUndefined();
        expect(api.getColumn('calc')!.getColDef().headerClass).toBe('processed');
    });

    test('a callback enabling values lets the column aggregate in group rows', async () => {
        const api = createGrid('pcd-b11', {
            rowData: ROW_DATA,
            columnDefs: [{ field: 'g', rowGroup: true, hide: true }, { field: 'a' }, { field: 'b' }],
            calculatedColumns: { processColDef: (params) => ({ ...params.colDef, enableValue: true }) },
            initialState: {
                userColumns: userColumnsState('calc', '[a] * 2', [{ property: 'cellDataType', value: 'number' }]),
            },
        });
        await waitForColumn(api, 'calc');
        expect(api.getColumn('calc')!.getColDef().enableValue).toBe(true);

        api.applyColumnState({ state: [{ colId: 'calc', aggFunc: 'sum' }] });

        await waitFor(() => {
            const groupRow = api.getDisplayedRowAtIndex(0)!;
            expect(groupRow.group).toBe(true);
            expect(api.getCellValue({ rowNode: groupRow, colKey: 'calc' })).toBe(30);
        });
    });

    test('a column restored via initialState or api.setState has the callback applied', async () => {
        const processColDef: ProcessColDef = (params) => ({ ...params.colDef, headerClass: 'restored' });
        const viaInitialState = gridWithUserColumn('pcd-e1-initial', 'calc', '[a] * 2', processColDef);
        await waitForColumn(viaInitialState, 'calc');
        expect(viaInitialState.getColumn('calc')!.getColDef().headerClass).toBe('restored');

        const viaSetState = createGrid('pcd-e1-set-state', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: { processColDef },
        });
        viaSetState.setState({ userColumns: userColumnsState('calc', '[a] * 2') });
        await waitForColumn(viaSetState, 'calc');
        expect(viaSetState.getColumn('calc')!.getColDef().headerClass).toBe('restored');
        expect(cellValue(viaSetState, 'calc')).toBe(20);
    });

    test('grid-state column state wins over initial* properties from the callback', async () => {
        const processColDef: ProcessColDef = (params) => ({
            ...params.colDef,
            initialWidth: 321,
            initialSort: 'desc',
            initialAggFunc: 'sum',
        });
        const gridOptions = (): Partial<GridOptions> => ({
            columnDefs: [{ field: 'g', rowGroup: true, hide: true }, { field: 'a' }, { field: 'b' }],
        });

        const control = gridWithUserColumn('pcd-e2-control', 'calc', '[a] * 2', processColDef, gridOptions());
        await waitForColumn(control, 'calc');
        const controlColumn = control.getColumn('calc')!;
        expect(controlColumn.getActualWidth()).toBe(321);
        expect(controlColumn.getSort()).toBe('desc');
        expect(controlColumn.getAggFunc()).toBe('sum');

        const withState = gridWithUserColumn('pcd-e2-state', 'calc', '[a] * 2', processColDef, {
            ...gridOptions(),
            initialState: {
                userColumns: userColumnsState('calc', '[a] * 2'),
                columnSizing: { columnSizingModel: [{ colId: 'calc', width: 150 }] },
                sort: { sortModel: [{ colId: 'calc', sort: 'asc' }] },
                aggregation: { aggregationModel: [{ colId: 'calc', aggFunc: 'max' }] },
            },
        });
        await waitForColumn(withState, 'calc');
        const column = withState.getColumn('calc')!;
        expect(column.getActualWidth()).toBe(150);
        expect(column.getSort()).toBe('asc');
        expect(column.getAggFunc()).toBe('max');
    });

    test('resetColumnState then applyColumnState re-adds the column with the callback applied', async () => {
        const api = gridWithUserColumn('pcd-e3', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            headerClass: 'e3',
        }));
        await waitForColumn(api, 'calc');
        const columnState = api.getColumnState();

        api.resetColumnState();
        await waitFor(() => expect(api.getColumn('calc')).toBeNull());

        api.applyColumnState({ state: columnState, applyOrder: true });
        await waitForColumn(api, 'calc');
        expect(api.getColumn('calc')!.getColDef().headerClass).toBe('e3');
        expect(cellValue(api, 'calc')).toBe(20);
    });

    test.each([true, false])('equivalent options do not rebuild columns (callback: %s)', async (withCallback) => {
        const processColDef = vi.fn<ProcessColDef>((params) => params.colDef);
        const columnsLoaded = vi.fn();
        const callback = withCallback ? processColDef : undefined;
        const api = gridWithUserColumn('pcd-equivalent-options', 'calc', '[a] * 2', callback, {
            onNewColumnsLoaded: columnsLoaded,
        });
        await asyncSetTimeout(0);
        processColDef.mockClear();
        columnsLoaded.mockClear();

        api.setGridOption('calculatedColumns', { processColDef: callback });
        api.setGridOption('calculatedColumns', { processColDef: callback });
        await asyncSetTimeout(0);

        expect(processColDef).not.toHaveBeenCalled();
        expect(columnsLoaded).not.toHaveBeenCalled();
        expect(cellValue(api, 'calc')).toBe(20);
    });

    test('dialog settings update without rebuilding columns or re-running the callback', async () => {
        const processColDef = vi.fn<ProcessColDef>((params) => params.colDef);
        const columnsLoaded = vi.fn();
        const api = gridWithUserColumn('pcd-dialog-options', 'calc', '[a] * 2', processColDef, {
            onNewColumnsLoaded: columnsLoaded,
        });
        await asyncSetTimeout(0);
        processColDef.mockClear();
        columnsLoaded.mockClear();

        api.setGridOption('calculatedColumns', {
            processColDef,
            applyMode: 'deferred',
            expressionPickers: [],
        });
        await asyncSetTimeout(0);
        expect(processColDef).not.toHaveBeenCalled();
        expect(columnsLoaded).not.toHaveBeenCalled();

        api.showColumnMenu('calc');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        const dialog = within(getCalculatedColumnDialog());
        expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Apply' }).disabled).toBe(false);
        expect(dialog.queryByRole('button', { name: /^(Columns|Functions|Operators)$/ })).toBeNull();
    });

    test.each([true, {}] as const)('removing the callback restores authored settings (%j)', async (options) => {
        const processColDef = vi.fn<ProcessColDef>((params) => ({ ...params.colDef, headerClass: 'processed' }));
        const api = gridWithUserColumn('pcd-remove-callback', 'calc', '[a] * 2', processColDef);
        await waitForColumn(api, 'calc');
        expect(api.getColumn('calc')!.getColDef().headerClass).toBe('processed');
        processColDef.mockClear();

        api.setGridOption('calculatedColumns', options);

        expect(api.getColumn('calc')!.getColDef().headerClass).toBeUndefined();
        expect(processColDef).not.toHaveBeenCalled();
        expect(cellValue(api, 'calc')).toBe(20);
    });

    test('changing the callback via setGridOption re-applies it to existing columns', async () => {
        const api = gridWithUserColumn('pcd-e4', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            headerClass: 'one',
        }));
        await waitForColumn(api, 'calc');
        expect(api.getColumn('calc')!.getColDef().headerClass).toBe('one');

        api.setGridOption('calculatedColumns', {
            processColDef: (params) => ({ ...params.colDef, headerClass: 'two', filter: true }),
        });
        await waitFor(() => expect(api.getColumn('calc')!.getColDef().headerClass).toBe('two'));
        expect(api.getColumn('calc')!.getColDef().filter).toBe(true);

        api.setGridOption('calculatedColumns', {
            processColDef: (params) => ({ ...params.colDef, calculatedExpression: '[a] + 100' }),
        });
        await waitFor(() => expect(cellValue(api, 'calc')).toBe(110));
        // The rendered cell refreshes too, not only the value read through the API.
        await waitFor(() =>
            expect(document.querySelector('.ag-row[row-id="r1"] .ag-cell[col-id="calc"]')?.textContent).toBe('110')
        );
        expect(api.getDisplayedRowAtIndex(0)!.data).toEqual(ROW_DATA[0]);
    });

    test('callback-only properties are absent from getState().userColumns', async () => {
        const api = gridWithUserColumn('pcd-e5', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            filter: true,
            headerClass: 'e5',
            enableValue: true,
            valueFormatter: (p) => `#${p.value}`,
        }));
        await waitForColumn(api, 'calc');

        expect(propertiesOf(api.getState(), 'calc')).toEqual({ calculatedExpression: '[a] * 2' });
    });

    test('callback-only properties raise no calculated column events', async () => {
        const created = vi.fn();
        const changed = vi.fn();
        const api = createGrid('pcd-e6', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                applyMode: 'deferred',
                processColDef: (params) => ({
                    ...params.colDef,
                    calculatedExpression: '[a] + 1',
                    valueFormatter: (p) => `#${p.value}`,
                }),
            },
            initialState: { userColumns: userColumnsState('calc', '[a] * 2') },
            onCalculatedColumnCreated: created,
            onCalculatedColumnChanged: changed,
        });
        await waitFor(() => expect(Number(cellValue(api, 'calc'))).toBe(11));
        created.mockClear();
        changed.mockClear();

        // Re-applying the callback (a fresh inline formatter and the rewritten expression again) rebuilds the column.
        api.setGridOption('calculatedColumns', {
            applyMode: 'deferred',
            processColDef: (params) => ({
                ...params.colDef,
                calculatedExpression: '[a] + 1',
                valueFormatter: (p) => `#${p.value}`,
                headerClass: 'rebuilt',
            }),
        });
        await waitFor(() => expect(api.getColumn('calc')!.getColDef().headerClass).toBe('rebuilt'));
        expect(Number(cellValue(api, 'calc'))).toBe(11);

        // A no-op deferred Apply.
        api.showColumnMenu('calc');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        clickDialogButton('Apply');
        await asyncSetTimeout(0);

        expect(created).not.toHaveBeenCalled();
        expect(changed).not.toHaveBeenCalled();
    });

    test('with callback-only properties, real changes still raise the calculated column events', async () => {
        const created = vi.fn();
        const changed = vi.fn();
        const api = createGrid('pcd-e6-control', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                processColDef: (params) => ({ ...params.colDef, valueFormatter: (p) => `#${p.value}` }),
            },
            onCalculatedColumnCreated: created,
            onCalculatedColumnChanged: changed,
        });

        const calcId = await addViaDialog(api, 'a', '[a] * 2');
        await waitFor(() => expect(created).toHaveBeenCalledTimes(1), { interval: 5 });
        changed.mockClear();

        api.showColumnMenu(calcId);
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setExpression('[a] * 3');
        clickDialogButton('Apply');
        await waitFor(
            () =>
                expect(changed).toHaveBeenCalledWith(
                    expect.objectContaining({
                        changes: { calculatedExpression: { oldValue: '[a] * 2', newValue: '[a] * 3' } },
                    })
                ),
            { interval: 5 }
        );
        expect(cellValue(api, calcId)).toBe(30);
        expect(created).toHaveBeenCalledTimes(1);
    });

    test('a user title edit raises calculatedColumnChanged when the callback fixes headerName', async () => {
        const changed = vi.fn();
        const api = createGrid('pcd-e-header', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                applyMode: 'deferred',
                processColDef: (params) => ({ ...params.colDef, headerName: 'Report' }),
            },
            initialState: {
                userColumns: userColumnsState('calc', '[a] * 2', [{ property: 'headerName', value: 'Profit' }]),
            },
            onCalculatedColumnChanged: changed,
        });
        await waitForColumn(api, 'calc');

        api.showColumnMenu('calc');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setTitle('Margin');
        clickDialogButton('Apply');

        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].changes).toEqual({ headerName: { oldValue: 'Profit', newValue: 'Margin' } });
        expect(propertiesOf(api.getState(), 'calc')?.headerName).toBe('Margin');
        expect(headerOf(api, 'calc')).toBe('Report');
    });

    test('an empty expression returned by the callback gives blank values', async () => {
        const api = gridWithUserColumn('pcd-empty-expression', 'calc', '[a] * 2', (params) => ({
            ...params.colDef,
            calculatedExpression: '',
        }));
        await waitForColumn(api, 'calc');

        expect(api.getColumn('calc')!.getColDef().calculatedExpression).toBe('');
        expect(cellValue(api, 'calc')).toBe('');
    });

    test('a saved validation error still blocks a column whose expression the callback rewrites', async () => {
        const api = createGrid('pcd-saved-error', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                processColDef: (params) => ({
                    ...params.colDef,
                    calculatedExpression: `(${params.colDef.calculatedExpression})`,
                }),
            },
            initialState: {
                userColumns: [
                    {
                        ...calculatedEntryOf({ userColumns: userColumnsState('calc', '[a] * 2') })!,
                        calculatedExpressionError: {
                            expression: '[a] * 2',
                            reason: 'customValidation',
                            messages: ['Not allowed'],
                        },
                    },
                ],
            },
        });
        await waitForColumn(api, 'calc');

        expect(api.getColumn('calc')!.getColDef().calculatedExpression).toBe('([a] * 2)');
        expect(cellValue(api, 'calc')).toBe('#ERROR!');
    });

    test('the validation state event follows the expression the callback rewrites', async () => {
        const validity = vi.fn();
        const api = createGrid('pcd-validation-effective', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                processColDef: (params) =>
                    params.colDef.colId === 'calc'
                        ? { ...params.colDef, calculatedExpression: '[ref] + 1' }
                        : params.colDef,
            },
            initialState: {
                userColumns: [...userColumnsState('ref', '[a]')!, ...userColumnsState('calc', '[a] * 2')!],
            },
            onCalculatedColumnValidationStateChanged: validity,
        });
        await waitFor(() => expect(cellValue(api, 'calc')).toBe(11));
        expect(validity).not.toHaveBeenCalled();

        api.showColumnMenu('ref');
        await clickMenuOption('Remove Column');

        await waitFor(() =>
            expect(validity).toHaveBeenCalledWith(
                expect.objectContaining({
                    column: api.getColumn('calc'),
                    expression: '[ref] + 1',
                    valid: false,
                    reason: 'unknownReference',
                })
            )
        );
    });

    test('the validation state event follows a callback replaced through setGridOption', async () => {
        const validity = vi.fn();
        const passthrough: ProcessColDef = (params) => params.colDef;
        const api = gridWithUserColumn('pcd-validation-option-change', 'calc', '[a] * 2', passthrough, {
            onCalculatedColumnValidationStateChanged: validity,
        });
        await waitFor(() => expect(cellValue(api, 'calc')).toBe(20));

        api.setGridOption('calculatedColumns', {
            processColDef: (params) => ({ ...params.colDef, calculatedExpression: '[missing]' }),
        });
        await waitFor(
            () =>
                expect(validity).toHaveBeenCalledWith(
                    expect.objectContaining({ expression: '[missing]', valid: false, reason: 'unknownReference' })
                ),
            { interval: 5 }
        );

        validity.mockClear();
        api.setGridOption('calculatedColumns', { processColDef: passthrough });
        await waitFor(
            () =>
                expect(validity).toHaveBeenCalledWith(expect.objectContaining({ expression: '[a] * 2', valid: true })),
            { interval: 5 }
        );
    });

    test('replacing the callback from inside the callback ends on the last callback, with one validation event', async () => {
        const passthrough: ProcessColDef = (params) => params.colDef;
        const api = gridWithUserColumn('pcd-nested-option-change', 'u', '[a] * 2', passthrough);
        await waitFor(() => expect(cellValue(api, 'u')).toBe(20));
        const events: { colId: string; valid: boolean; reason?: string }[] = [];
        api.addEventListener('calculatedColumnValidationStateChanged', (event) =>
            events.push({ colId: event.column.getColId(), valid: event.valid, reason: event.reason })
        );

        const breaking: ProcessColDef = (params) => ({ ...params.colDef, calculatedExpression: '[missing] * 2' });
        let calls = 0;
        let innerCallMade = false;
        const outer: ProcessColDef = (params) => {
            if (++calls === 1) {
                api.setGridOption('calculatedColumns', { processColDef: breaking });
                innerCallMade = true;
            }
            return params.colDef;
        };
        api.setGridOption('calculatedColumns', { processColDef: outer });

        await waitFor(() => expect(events).toHaveLength(1), { timeout: 1000 });
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);

        expect({ calls: calls > 0, innerCallMade }).toEqual({ calls: true, innerCallMade: true });
        expect(api.getColumn('u')!.getColDef().calculatedExpression).toBe('[missing] * 2');
        expect(cellValue(api, 'u')).toBe('#PARSE!');
        expect(events).toEqual([{ colId: 'u', valid: false, reason: 'unknownReference' }]);
    });

    test('replacing the callback from inside the callback during a columnTypes update raises the validation event', async () => {
        const breaking: ProcessColDef = (params) => ({ ...params.colDef, calculatedExpression: '[missing] * 2' });
        let replace = false;
        const outer: ProcessColDef = (params) => {
            if (replace) {
                replace = false;
                api.setGridOption('calculatedColumns', { processColDef: breaking });
            }
            return params.colDef;
        };
        const api = gridWithUserColumn('pcd-nested-option-change-column-types', 'u', '[a] * 2', outer, {
            columnDefs: [{ field: 'a', type: 'num' }, { field: 'b' }],
            columnTypes: { num: { width: 100 } },
        });
        await waitFor(() => expect(cellValue(api, 'u')).toBe(20));
        const events: { colId: string; valid: boolean; reason?: string }[] = [];
        api.addEventListener('calculatedColumnValidationStateChanged', (event) =>
            events.push({ colId: event.column.getColId(), valid: event.valid, reason: event.reason })
        );

        replace = true;
        api.setGridOption('columnTypes', { num: { width: 120 } });
        await asyncSetTimeout(0);

        expect(replace).toBe(false);
        expect(api.getColumn('u')!.getColDef().calculatedExpression).toBe('[missing] * 2');
        expect(events).toEqual([{ colId: 'u', valid: false, reason: 'unknownReference' }]);
    });

    test('a callback that breaks the column, then replaces itself with one that keeps it valid, during a columnTypes update raises no validation event', async () => {
        const passthrough: ProcessColDef = (params) => params.colDef;
        let replace = false;
        const outer: ProcessColDef = (params) => {
            if (!replace) {
                return params.colDef;
            }
            replace = false;
            api.setGridOption('calculatedColumns', { processColDef: passthrough });
            return { ...params.colDef, calculatedExpression: '[missing] * 2' };
        };
        const api = gridWithUserColumn('pcd-nested-option-change-column-types-valid', 'u', '[a] * 2', outer, {
            columnDefs: [{ field: 'a', type: 'num' }, { field: 'b' }],
            columnTypes: { num: { width: 100 } },
        });
        await waitFor(() => expect(cellValue(api, 'u')).toBe(20));
        const events: { colId: string; valid: boolean }[] = [];
        api.addEventListener('calculatedColumnValidationStateChanged', (event) =>
            events.push({ colId: event.column.getColId(), valid: event.valid })
        );

        replace = true;
        api.setGridOption('columnTypes', { num: { width: 120 } });
        await asyncSetTimeout(0);

        expect(replace).toBe(false);
        expect(api.getColumn('u')!.getColDef().calculatedExpression).toBe('[a] * 2');
        expect(events).toEqual([]);
    });

    test('an unchanged restricted expression can still be applied when the callback rewrites it', async () => {
        const changed = vi.fn();
        const api = createGrid('pcd-restricted-unchanged', {
            rowData: ROW_DATA,
            columnDefs: columnDefs(),
            calculatedColumns: {
                applyMode: 'deferred',
                isColumnReferenceable: ({ colDef }) => colDef.field !== 'b',
                processColDef: (params) => ({
                    ...params.colDef,
                    calculatedExpression: `(${params.colDef.calculatedExpression})`,
                }),
            },
            initialState: { userColumns: userColumnsState('calc', '[b] * 2') },
            onCalculatedColumnChanged: changed,
        });
        await waitForColumn(api, 'calc');

        api.showColumnMenu('calc');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setTitle('Doubled');
        clickDialogButton('Apply');

        await waitFor(() => expect(propertiesOf(api.getState(), 'calc')?.headerName).toBe('Doubled'));
        expect(propertiesOf(api.getState(), 'calc')?.calculatedExpression).toBe('[b] * 2');
        expect(cellValue(api, 'calc')).toBe(6);
    });

    test('expressionValidation is valid on restore and on every column rebuild for a reference to a calculated column declared after it', async () => {
        const processColDef = vi.fn<ProcessColDef>((params) => params.colDef);
        const api = createGrid('pcd-valid-forward-ref', {
            rowData: ROW_DATA,
            calculatedColumns: { processColDef },
            columnDefs: [{ field: 'a', type: 't' }, { field: 'b' }],
            columnTypes: { t: {} },
            initialState: {
                userColumns: [...userColumnsState('first', '[second] + 1')!, ...userColumnsState('second', '[a] * 2')!],
            },
        });
        await waitForColumn(api, 'first');
        await waitForColumn(api, 'second');
        const restoreCallsForFirst = processColDef.mock.calls.filter(([params]) => params.colDef.colId === 'first');
        expect(restoreCallsForFirst.length).toBeGreaterThan(0);
        for (const [params] of restoreCallsForFirst) {
            expect(params.expressionValidation).toEqual({ valid: true });
        }
        processColDef.mockClear();

        api.setGridOption('columnTypes', { t: { headerName: 'A' } });

        const callsForFirst = processColDef.mock.calls.filter(([params]) => params.colDef.colId === 'first');
        expect(callsForFirst.length).toBeGreaterThan(0);
        for (const [params] of callsForFirst) {
            expect(params.expressionValidation).toEqual({ valid: true });
        }
    });

    test('without a callback the dialog title of a restored column inherits defaultColDef.headerName', async () => {
        const api = gridWithUserColumn('pcd-default-header', 'calc', '[a] * 2', undefined, {
            defaultColDef: { headerName: 'Inherited' },
        });
        await waitForColumn(api, 'calc');

        api.showColumnMenu('calc');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());

        expect(getCalculatedColumnDialog().querySelector<HTMLInputElement>('input')!.value).toBe('Inherited');
    });

    test('a columnDefs update made from inside the callback refreshes the filter with the new filterParams and re-filters the rows', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        ModuleRegistry.registerModules([CustomFilterModule]);
        type MinParams = IFilterParams & { min: number };
        const refreshedWith: number[] = [];
        class MinFilter implements IFilterComp {
            private min = -1;
            public init(params: MinParams) {
                this.min = params.min;
            }
            public getGui() {
                return document.createElement('div');
            }
            public isFilterActive() {
                return true;
            }
            public doesFilterPass(params: IDoesFilterPassParams) {
                return params.data.a >= this.min;
            }
            public getModel() {
                return null;
            }
            public setModel() {}
            public refresh(newParams: MinParams) {
                refreshedWith.push(newParams.min);
                this.min = newParams.min;
                return true;
            }
        }
        const defs = (min: number): GridOptions['columnDefs'] => [
            { field: 'a', filter: MinFilter, filterParams: { min } },
            { field: 'b' },
        ];
        const displayedIds = (api: GridApi) => {
            const ids: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
            return ids;
        };
        const api = gridWithUserColumn('pcd-filter-params', 'calc', '[a] * 2', undefined, { columnDefs: defs(0) });
        await waitForColumn(api, 'calc');
        expect(await api.getColumnFilterInstance('a')).toBeInstanceOf(MinFilter);
        api.onFilterChanged(); // the filter's own params are its model: it is active once the grid is told
        await waitFor(() => expect(displayedIds(api)).toEqual(['r1', 'r2']));
        let innerCalls = 0;
        const processColDef: ProcessColDef = (params) => {
            if (++innerCalls === 1) {
                api.setGridOption('columnDefs', defs(8));
            }
            return params.colDef;
        };

        api.setGridOption('calculatedColumns', { processColDef });

        expect({ innerCalls: innerCalls > 0, refreshedWith }).toEqual({ innerCalls: true, refreshedWith: [8] });
        await waitFor(() => expect(displayedIds(api)).toEqual(['r1']), { timeout: 1000 });
    });
});
