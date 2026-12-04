import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout, clickMenuOption } from 'ag-test-utils';
import { vi } from 'vitest';

import type {
    ColDef,
    DuplicateUserColumnState,
    GridApi,
    GridOptions,
    ProcessDuplicateColDefParams,
} from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

const rowData = [{ id: 'r1', gold: 1, silver: 2 }];

const duplicate = (colId: string, sourceColId: string): DuplicateUserColumnState => ({
    colId,
    type: 'duplicate',
    created: true,
    sourceColId,
    parentGroupId: null,
});

const createGrid = (id: string, opts: Partial<GridOptions>): GridApi =>
    gridsManager.createGrid(id, { getRowId: (params) => params.data.id, rowData, ...opts });

const order = (api: GridApi): string[] => api.getAllGridColumns().map((col) => col.getColId());

const header = (api: GridApi, colId: string): string | null =>
    api.getDisplayNameForColumn(api.getColumn(colId)!, 'header');

/** The distinct copies the callback saw, each with the column it was told the copy came from. */
const seenCopies = (calls: ProcessDuplicateColDefParams[]): { colId: string | undefined; source: string | null }[] => {
    const seen = new Map<string, { colId: string | undefined; source: string | null }>();
    for (const { colDef, sourceColumn } of calls) {
        const entry = { colId: colDef.colId, source: sourceColumn?.getColId() ?? null };
        seen.set(JSON.stringify(entry), entry);
    }
    return [...seen.values()];
};

describe('duplicate columns - processDuplicateColDef', () => {
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test('a copy made from the menu takes the definition the callback returns, a copy of a copy naming the original', async () => {
        const calls: ProcessDuplicateColDefParams[] = [];
        const api = createGrid('process-dup-menu', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }],
            processDuplicateColDef: (params) => {
                calls.push(params);
                return { ...params.colDef, headerName: `${params.sourceColumn!.getColId()} copy` };
            },
        });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'duplicate_2', 'silver']));

        expect([header(api, 'duplicate_1'), header(api, 'duplicate_2'), header(api, 'gold')]).toEqual([
            'gold copy',
            'gold copy',
            'Gold',
        ]);
        expect(seenCopies(calls)).toEqual([
            { colId: 'duplicate_1', source: 'gold' },
            { colId: 'duplicate_2', source: 'gold' },
        ]);
    });

    test.each([
        ['its own', { calculatedExpression: '[gold] * 2' }],
        ['a column type', { type: 'twice' }],
    ])(
        'a copy stays a copy when the callback gives it a calculated expression by %s, through refresh and a state round trip',
        (_form, given) => {
            const api = createGrid('process-dup-calculated', {
                columnDefs: [{ field: 'gold', enableDuplicate: true }],
                columnTypes: { twice: { calculatedExpression: '[gold] * 2' } },
                calculatedColumns: { getValidationErrors: () => ({ calculatedExpression: ['Not allowed'] }) },
                initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
                // the expression replaces the copy's field as its value source
                processDuplicateColDef: (params) => ({ ...params.colDef, field: undefined, ...given }),
            });
            const read = () => ({
                value: api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'duplicate_1' }),
                userColumns: api.getState().userColumns,
            });
            const before = read();
            api.refreshCalculatedColumns();
            const refreshed = read();
            api.setState(api.getState());

            expect({ before, refreshed, restored: read() }).toEqual({
                before: { value: undefined, userColumns: [duplicate('duplicate_1', 'gold')] },
                refreshed: { value: undefined, userColumns: [duplicate('duplicate_1', 'gold')] },
                restored: { value: undefined, userColumns: [duplicate('duplicate_1', 'gold')] },
            });
        }
    );

    test('returning nothing keeps the plain copy, even when the callback changed the colDef it was given', async () => {
        const api = createGrid('process-dup-undefined', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => {
                params.colDef.headerName = 'Changed';
                return undefined;
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1']));
        expect(header(api, 'duplicate_1')).toBe('Gold');
    });

    test('copies restored from grid state are processed, a copy whose source is missing with no source column', async () => {
        const calls: ProcessDuplicateColDefParams[] = [];
        const api = createGrid('process-dup-restore', {
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { colId: 'twice', calculatedExpression: '[gold] * 2' },
            ],
            initialState: {
                userColumns: [
                    duplicate('duplicate_1', 'gold'),
                    duplicate('duplicate_2', 'gone'),
                    duplicate('duplicate_3', 'twice'),
                ],
            },
            processDuplicateColDef: (params) => {
                calls.push(params);
                return { ...params.colDef, headerName: `copy of ${params.sourceColumn?.getColId() ?? 'nothing'}` };
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'twice', 'duplicate_3', 'duplicate_2']));
        expect(['duplicate_1', 'duplicate_2', 'duplicate_3'].map((colId) => header(api, colId))).toEqual([
            'copy of gold',
            'copy of nothing',
            'copy of nothing',
        ]);
        expect(seenCopies(calls)).toEqual([
            { colId: 'duplicate_1', source: 'gold' },
            { colId: 'duplicate_2', source: null },
            { colId: 'duplicate_3', source: null },
        ]);
    });

    test('a later build processes the copy again and keeps the width and visibility the user gave it', async () => {
        const columnDefs = (): ColDef[] => [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }];
        let suffix = 'first';
        const api = createGrid('process-dup-rebuild', {
            columnDefs: columnDefs(),
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => ({ ...params.colDef, headerName: suffix, width: 120, hide: false }),
        });
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('first'));
        expect(api.getColumn('duplicate_1')!.getActualWidth()).toBe(120);
        api.applyColumnState({ state: [{ colId: 'duplicate_1', width: 333, hide: true }] });

        suffix = 'second';
        api.setGridOption('columnDefs', columnDefs());

        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('second'));
        const copy = api.getColumn('duplicate_1')!;
        expect({ width: copy.getActualWidth(), visible: copy.isVisible() }).toEqual({ width: 333, visible: false });
    });

    test('replacing the callback rebuilds the copies with its definitions, every column keeping the state the user gave it', async () => {
        const api = createGrid('process-dup-replace', {
            columnDefs: [
                { field: 'gold', enableDuplicate: true, width: 100 },
                { field: 'silver', sort: 'asc' },
            ],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => ({ ...params.colDef, headerName: 'Before' }),
        });
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('Before'));
        api.applyColumnState({
            state: [
                { colId: 'gold', width: 300, pinned: 'left' },
                { colId: 'silver', sort: 'desc', hide: true },
                { colId: 'duplicate_1', width: 222 },
            ],
        });
        const userState = () =>
            api.getColumnState().map(({ colId, width, pinned, sort, hide }) => ({ colId, width, pinned, sort, hide }));
        const before = userState();

        api.setGridOption('processDuplicateColDef', (params) => ({ ...params.colDef, headerName: 'After' }));
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('After'));
        expect(userState()).toEqual(before);

        api.setGridOption('processDuplicateColDef', undefined);
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('Gold'));
        expect(userState()).toEqual(before);
    });

    test('replacing the callback keeps the Show Values As mode the user chose on a copy', async () => {
        const api = gridsManager.createGrid('process-dup-show-values-as', {
            getRowId: (params) => params.data.id,
            rowData: [
                { id: 'r1', country: 'IT', gold: 1 },
                { id: 'r2', country: 'UK', gold: 3 },
            ],
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true, showValuesAs: 'percentOfGrandTotal' },
            ],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => ({ ...params.colDef, headerName: 'First' }),
        });
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('First'));
        const mode = (colId: string) =>
            api.getColumnState().find((state) => state.colId === colId)?.showValuesAs ?? null;
        const made = mode('duplicate_1');
        api.applyColumnState({ state: [{ colId: 'duplicate_1', showValuesAs: 'percentOfParentRowTotal' }] });
        api.setGridOption('processDuplicateColDef', (params) => ({ ...params.colDef, headerName: 'Second' }));
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('Second'));
        expect({ made, copy: mode('duplicate_1'), source: mode('gold') }).toEqual({
            made: 'percentOfGrandTotal',
            copy: 'percentOfParentRowTotal',
            source: 'percentOfGrandTotal',
        });
    });

    test('setting the callback builds the columns again only when the grid has copies', async () => {
        const columnDefs = () => [{ field: 'gold', enableDuplicate: true }, { field: 'silver' }];
        const loads = (api: GridApi): string[] => {
            const sources: string[] = [];
            api.addEventListener('newColumnsLoaded', (event) => sources.push(event.source));
            return sources;
        };
        const withoutCopies = createGrid('process-dup-no-copies', { columnDefs: columnDefs() });
        const withCopies = createGrid('process-dup-copies', {
            columnDefs: columnDefs(),
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
        });
        await waitFor(() => expect(order(withCopies)).toEqual(['gold', 'duplicate_1', 'silver']));
        const loadsWithout = loads(withoutCopies);
        const loadsWith = loads(withCopies);
        for (const api of [withoutCopies, withCopies]) {
            api.setGridOption('processDuplicateColDef', (params) => ({ ...params.colDef }));
            api.setGridOption('processDuplicateColDef', (params) => ({ ...params.colDef }));
            // the definitions' own build: a load each grid reports after the callback's, if any
            api.setGridOption('columnDefs', columnDefs());
        }
        await waitFor(() => expect([loadsWithout.at(-1), loadsWith.at(-1)]).toEqual(['api', 'api']));
        expect({ without: loadsWithout, with: loadsWith }).toEqual({
            without: ['api'],
            with: ['gridOptionsChanged', 'gridOptionsChanged', 'api'],
        });
    });

    test('a copy of a calculated column is a calculated column, not processed by this callback', async () => {
        const calls: ProcessDuplicateColDefParams[] = [];
        const api = createGrid('process-dup-calculated', {
            calculatedColumns: true,
            columnDefs: [
                { field: 'gold', enableDuplicate: true },
                { colId: 'twice', headerName: 'Twice', calculatedExpression: '[gold] * 2', enableDuplicate: true },
            ],
            processDuplicateColDef: (params) => {
                calls.push(params);
                return undefined;
            },
        });
        api.showColumnMenu('twice');
        await clickMenuOption('Duplicate Calculated Column');
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'twice', 'calculated_1']));
        expect(seenCopies(calls)).toEqual([{ colId: 'duplicate_1', source: 'gold' }]);
    });

    test('a restored copy gives the callback the definition its source declares, a menu copy that definition with the aggregation it starts with', async () => {
        const seen = new Map<string, ColDef>();
        const api = createGrid('process-dup-declared', {
            columnDefs: [{ field: 'gold', enableDuplicate: true, width: 200 }, { field: 'silver' }],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => {
                const { colId, width, pinned, hide, aggFunc } = params.colDef;
                seen.set(colId!, { width, pinned, hide, aggFunc });
                return undefined;
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1', 'silver']));
        api.applyColumnState({ state: [{ colId: 'gold', width: 150, pinned: 'left', aggFunc: 'max' }] });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        const copy = api.getColumn('duplicate_2')!;
        const declared = { width: 200, pinned: undefined, hide: undefined, aggFunc: undefined };
        expect({
            seen: Object.fromEntries(seen),
            copy: { width: copy.getActualWidth(), pinned: copy.getPinned(), aggFunc: copy.getAggFunc() },
        }).toEqual({
            seen: { duplicate_1: declared, duplicate_2: { ...declared, aggFunc: 'max' } },
            copy: { width: 150, pinned: 'left', aggFunc: 'max' },
        });
    });

    test('a callback spreading the definition it is given keeps the aggregation and Show Values As the user gave the source', async () => {
        const api = gridsManager.createGrid('process-dup-menu-spread', {
            getRowId: (params) => params.data.id,
            rowData: [
                { id: 'r1', country: 'IT', gold: 1 },
                { id: 'r2', country: 'UK', gold: 3 },
            ],
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal', enableDuplicate: true },
            ],
            processDuplicateColDef: (params) => ({ ...params.colDef, headerName: 'Copy' }),
        });
        api.applyColumnState({ state: [{ colId: 'gold', aggFunc: 'max', showValuesAs: 'percentOfParentRowTotal' }] });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        const { aggFunc, showValuesAs } = api.getColumnState().find((state) => state.colId === 'duplicate_1')!;
        expect({ aggFunc, showValuesAs, headerName: api.getColumn('duplicate_1')!.getColDef().headerName }).toEqual({
            aggFunc: 'max',
            showValuesAs: 'percentOfParentRowTotal',
            headerName: 'Copy',
        });
    });

    test('a menu copy starts with the aggregation and Show Values As the callback returns, else with those of its source', async () => {
        const api = gridsManager.createGrid('process-dup-menu-aggregation', {
            getRowId: (params) => params.data.id,
            rowData: [
                { id: 'r1', country: 'IT', gold: 1 },
                { id: 'r2', country: 'UK', gold: 3 },
            ],
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum', enableDuplicate: true },
            ],
            processDuplicateColDef: (params) => {
                const colId = params.colDef.colId;
                if (colId === 'duplicate_1') {
                    return { ...params.colDef, aggFunc: 'avg', showValuesAs: 'percentOfGrandTotal' };
                }
                return colId === 'duplicate_2'
                    ? { field: params.colDef.field, headerName: 'Plain' }
                    : { ...params.colDef, aggFunc: null, showValuesAs: null };
            },
        });
        api.applyColumnState({ state: [{ colId: 'gold', aggFunc: 'max', showValuesAs: 'percentOfParentRowTotal' }] });
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        api.showColumnMenu('gold');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_3')).not.toBeNull());
        const aggregation = (colId: string) => {
            const { aggFunc, showValuesAs } = api.getColumnState().find((state) => state.colId === colId)!;
            return { aggFunc, showValuesAs };
        };
        expect({
            returned: aggregation('duplicate_1'),
            unset: aggregation('duplicate_2'),
            none: aggregation('duplicate_3'),
        }).toEqual({
            returned: { aggFunc: 'avg', showValuesAs: 'percentOfGrandTotal' },
            unset: { aggFunc: 'max', showValuesAs: 'percentOfParentRowTotal' },
            none: { aggFunc: null, showValuesAs: null },
        });
    });

    test('the definition the callback returns gives a copy no sort, grouping, pivot or drag, and its aggregation only as the copy is made', async () => {
        const columnDefs = (): ColDef[] => [
            { field: 'silver', enableRowGroup: true, enablePivot: true },
            { field: 'gold', enableDuplicate: true, enableValue: true },
        ];
        const api = createGrid('process-dup-returned-state', {
            columnDefs: columnDefs(),
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => ({
                ...params.colDef,
                sort: 'asc',
                rowGroup: true,
                pivot: true,
                rowDrag: true,
                aggFunc: 'sum',
            }),
        });
        await waitFor(() => expect(order(api)).toEqual(['silver', 'gold', 'duplicate_1']));
        const read = () => {
            const { sort, rowGroup, pivot, aggFunc } = api.getColumnState().find((col) => col.colId === 'duplicate_1')!;
            return { sort, rowGroup, pivot, aggFunc, rowDrag: api.getColumn('duplicate_1')!.getColDef().rowDrag };
        };
        const made = read();
        api.setGridOption('processDuplicateColDef', (params) => ({ ...params.colDef, aggFunc: 'avg' }));
        api.setGridOption('columnDefs', columnDefs());

        const asMade = { sort: null, rowGroup: false, pivot: false, aggFunc: 'sum', rowDrag: undefined };
        expect({ made, later: read() }).toEqual({ made: asMade, later: asMade });
    });

    test('grid state bringing a copy the callback gives a calculated column type brings a copy, raising no calculatedColumnCreated', async () => {
        const created: string[] = [];
        const api = createGrid('process-dup-calculated-by-type', {
            calculatedColumns: true,
            columnTypes: { twice: { calculatedExpression: '[gold] * 2' } },
            columnDefs: [{ field: 'gold', enableDuplicate: true }],
            processDuplicateColDef: (params) => ({ ...params.colDef, field: undefined, type: 'twice' }),
        });
        api.addEventListener('calculatedColumnCreated', (event) => created.push(event.column.getColId()));
        api.setState({
            ...api.getState(),
            userColumns: [
                duplicate('duplicate_1', 'gold'),
                {
                    colId: 'calculated_1',
                    type: 'calculated',
                    created: true,
                    properties: [{ property: 'calculatedExpression', value: '[gold] + 1' }],
                },
            ],
        });
        await waitFor(() => expect(api.getColumn('calculated_1')).not.toBeNull());
        await asyncSetTimeout(0);
        const copy = api.getColumn('duplicate_1')!;
        expect({ calculated: copy.isCalculated(), duplicate: copy.isDuplicate(), created }).toEqual({
            calculated: false,
            duplicate: true,
            created: [],
        });
    });

    test('the copy keeps its own colId whatever colId the callback returns', async () => {
        const api = createGrid('process-dup-colid', {
            columnDefs: [{ field: 'gold', enableDuplicate: true }],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: (params) => ({ ...params.colDef, colId: 'mine', headerName: 'Mine' }),
        });
        await waitFor(() => expect(order(api)).toEqual(['gold', 'duplicate_1']));
        const copy = api.getColumn('duplicate_1')!;
        expect({ header: header(api, 'duplicate_1'), colId: copy.getColDef().colId }).toEqual({
            header: 'Mine',
            colId: 'duplicate_1',
        });
    });

    test('the copies take a new callback set together with any other column option', async () => {
        const named =
            (headerName: string): GridOptions['processDuplicateColDef'] =>
            (params) => ({ ...params.colDef, headerName });
        const api = createGrid('process-dup-combined', {
            rowData: [{ id: 'r1', country: 'Italy', gold: 1, silver: 2 }],
            calculatedColumns: true,
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', enableDuplicate: true },
            ],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold')] },
            processDuplicateColDef: named('Start'),
        });
        await waitFor(() => expect(header(api, 'duplicate_1')).toBe('Start'));

        api.updateGridOptions({
            processDuplicateColDef: named('WithDefs'),
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', enableDuplicate: true },
                { field: 'silver' },
            ],
        });
        expect({ copy: header(api, 'duplicate_1'), silver: api.getColumn('silver') != null }).toEqual({
            copy: 'WithDefs',
            silver: true,
        });

        api.updateGridOptions({
            processDuplicateColDef: named('WithDefault'),
            defaultColDef: { headerTooltip: 'tip' },
        });
        expect({
            copy: header(api, 'duplicate_1'),
            tooltip: api.getColumn('silver')!.getColDef().headerTooltip,
        }).toEqual({
            copy: 'WithDefault',
            tooltip: 'tip',
        });

        api.updateGridOptions({ processDuplicateColDef: named('WithCalculated'), calculatedColumns: false });
        expect(header(api, 'duplicate_1')).toBe('WithCalculated');

        api.updateGridOptions({ processDuplicateColDef: named('WithRefresh'), groupDisplayType: 'multipleColumns' });
        expect({ copy: header(api, 'duplicate_1'), order: order(api) }).toEqual({
            copy: 'WithRefresh',
            order: ['ag-Grid-AutoColumn-country', 'country', 'gold', 'duplicate_1', 'silver'],
        });
    });
    test('a build the callback interrupts as it resolves #REF! copies leaves them #REF!, at the width the user gave them, until a build resolves them', async () => {
        const armed = { calls: 0 };
        const api = createGrid('process-dup-resolve-interrupted', {
            columnDefs: [{ field: 'silver' }],
            initialState: { userColumns: [duplicate('duplicate_1', 'gold'), duplicate('duplicate_2', 'gold')] },
            processDuplicateColDef: (params) => {
                // the second copy's callback in the first build with the source throws, the first copy resolved
                if (armed.calls > 0 && --armed.calls === 0) {
                    throw new Error('callback failed');
                }
                return params.colDef;
            },
        });
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        api.applyColumnState({ state: [{ colId: 'duplicate_1', width: 300 }] });
        const copies = () =>
            ['duplicate_1', 'duplicate_2'].map((colId) => {
                const value = api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: colId });
                return [header(api, colId), value, api.getColumn(colId)!.getActualWidth()];
            });
        const defs = (): ColDef[] => [{ field: 'silver' }, { field: 'gold', headerName: 'Gold' }];
        armed.calls = 2;

        expect(() => api.setGridOption('columnDefs', defs())).toThrow('callback failed');
        const interrupted = { order: order(api), copies: copies() };
        api.setGridOption('columnDefs', [{ field: 'silver' }]);
        const rebuilt = copies();
        api.setGridOption('columnDefs', defs());

        expect({ interrupted, rebuilt, resolved: { order: order(api), copies: copies() } }).toEqual({
            interrupted: {
                order: ['silver', 'duplicate_1', 'duplicate_2'],
                copies: [
                    ['gold', '#REF!', 300],
                    ['gold', '#REF!', 200],
                ],
            },
            rebuilt: [
                ['gold', '#REF!', 300],
                ['gold', '#REF!', 200],
            ],
            resolved: {
                order: ['silver', 'gold', 'duplicate_2', 'duplicate_1'],
                copies: [
                    ['Gold', 1, 200],
                    ['Gold', 1, 200],
                ],
            },
        });
    });
});

describe('duplicate columns - processDuplicateColDef without DuplicateColumnsModule', () => {
    const noModuleManager = new TestGridsManager({ modules: [ClientSideRowModelModule] });

    afterEach(() => {
        noModuleManager.reset();
        vi.restoreAllMocks();
    });

    test('setting it reports the missing module', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [200] });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        noModuleManager.createGrid('process-dup-no-module', {
            rowData,
            columnDefs: [{ field: 'gold' }],
            processDuplicateColDef: () => undefined,
        });
        await waitFor(() =>
            expect(errorSpy).toHaveBeenCalledWith(
                'AG Grid: error #200',
                expect.stringContaining('`processDuplicateColDef` as `DuplicateColumnsModule` is not registered'),
                expect.anything()
            )
        );
    });

    test('replacing it builds no columns', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [200] });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const api = noModuleManager.createGrid('process-dup-no-module-rebuild', {
            rowData,
            columnDefs: [{ field: 'gold' }],
            processDuplicateColDef: () => undefined,
        });
        const loaded = vi.fn();
        api.addEventListener('newColumnsLoaded', loaded);

        api.setGridOption('processDuplicateColDef', () => undefined);
        api.setGridOption('columnDefs', [{ field: 'gold' }, { field: 'silver' }]);
        await waitFor(() => expect(api.getColumn('silver')).not.toBeNull());
        await waitFor(() => expect(loaded).toHaveBeenCalledTimes(1));
    });
});
