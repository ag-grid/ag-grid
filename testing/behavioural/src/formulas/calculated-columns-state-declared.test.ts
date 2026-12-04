import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, GridColumns, GridRows, asyncSetTimeout, clickMenuOption } from 'ag-test-utils';
import { onTestFinished, vi } from 'vitest';

import type { CalculatedUserColumnState, GridApi, GridOptions, GridState } from 'ag-grid-community';
import { AgProvidedColumnGroup, enableDevValidations } from 'ag-grid-community';

import { calculatedEntryOf } from './calculatedColumnsState';
import {
    STATIC_ROW_DATA,
    UNTYPED_PROPERTIES,
    addViaDialog,
    cellValue,
    clickDialogButton,
    createGrid,
    editViaDialog,
    entryOf,
    getCalculatedColumnDialog,
    order,
    propertiesOf,
    removeViaMenu,
    selectDataType,
    setExpression,
    setupCalculatedColumnsStateSuite,
    staticColumnDefs,
} from './calculatedColumnsStateHarness';

describe('calculated columns - grid state persistence - overrides of columnDefs-declared calc cols', () => {
    setupCalculatedColumnsStateSuite();

    // === deferred apply mode: only committed columns reach the state ==============================
    test('under deferred apply mode a calc col reaches getState only once Apply is clicked', async () => {
        const api = createGrid('state-deferred-apply', {
            calculatedColumns: { applyMode: 'deferred' },
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        api.showColumnMenu('a');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setExpression('[A] * 2');
        // Typing does not commit under deferred mode, so nothing is persisted yet.
        expect(order(api)).toEqual(['a', 'b']);
        expect(api.getState().userColumns).toBeUndefined();

        clickDialogButton('Apply');
        await waitFor(() =>
            expect(propertiesOf(api.getState(), 'calculated_1')).toMatchObject({ calculatedExpression: '[a] * 2' })
        );
    });

    test('under deferred apply mode a cancelled dialog leaves the state untouched', async () => {
        const api = createGrid('state-deferred-cancel', {
            calculatedColumns: { applyMode: 'deferred' },
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        api.showColumnMenu('a');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setExpression('[A] * 2');
        clickDialogButton('Cancel');

        // Gate on the cancellation completing (the dialog closing), not on the pre-cancel column order —
        // that already held, so polling it would let a delayed erroneous commit slip through.
        await waitFor(() => expect(document.querySelectorAll('.ag-calculated-column-form')).toHaveLength(0));
        expect(order(api)).toEqual(['a', 'b']);
        expect(api.getState().userColumns).toBeUndefined();
    });

    test('under deferred apply mode a cancelled edit keeps the previously applied definition in the state', async () => {
        const api = createGrid('state-deferred-cancel-edit', {
            calculatedColumns: { applyMode: 'deferred' },
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        api.showColumnMenu('a');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setExpression('[A] * 2');
        clickDialogButton('Apply');
        await waitFor(() => expect(api.getColumn('calculated_1')).toBeTruthy());

        api.showColumnMenu('calculated_1');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setExpression('[A] * 3');
        clickDialogButton('Cancel');

        expect(propertiesOf(api.getState(), 'calculated_1')).toMatchObject({ calculatedExpression: '[a] * 2' });
    });

    // === removal through the dialog: the user's own way of dropping a calc col ====================
    test('removing a dynamic calc col through its header menu drops it from getState', async () => {
        const api = createGrid('state-remove-via-menu', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const calcId = await addViaDialog(api, 'a', '[A] * 2');
        const calcId2 = await addViaDialog(api, 'b', '[B] * 3');
        expect(api.getState().userColumns).toHaveLength(2);

        await removeViaMenu(api, calcId);
        expect(api.getColumn(calcId)).toBeNull();
        // Only the removed descriptor goes; the other calc col is untouched.
        expect(api.getState().userColumns!.map((entry) => entry.colId)).toEqual([calcId2]);

        await removeViaMenu(api, calcId2);
        expect(api.getState().userColumns).toBeUndefined();
        await new GridRows(api, 'calc cols removed via header menu - rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 a:5 b:2
        `);
    });

    // === cellDataType chosen in the dialog survives the round-trip ================================
    test('a calc col typed as Number in the dialog is restored as a number column, not as text', async () => {
        const rowData = [{ id: 'r1', a: 5, b: 2 }];
        const columnDefs = [{ field: 'a' }, { field: 'b' }];
        const api = createGrid('state-datatype-source', { rowData, columnDefs });
        const calcId = await addViaDialog(api, 'a', '[A] + [B]');
        await editViaDialog(api, calcId, {});
        await selectDataType('Number');
        clickDialogButton('Apply');
        await waitFor(() => expect(api.getColumn(calcId)!.getColDef().cellDataType).toBe('number'));

        const savedState = api.getState();
        expect(propertiesOf(savedState, calcId)).toMatchObject({ cellDataType: 'number' });

        const api2 = createGrid('state-datatype-target', { rowData, columnDefs, initialState: savedState });
        await waitFor(() => expect(order(api2)).toContain(calcId));
        expect(api2.getColumn(calcId)!.getColDef().cellDataType).toBe('number');
        // A number-typed column produces a numeric value, so the restored type is not merely cosmetic.
        expect(api2.getCellValue({ rowNode: api2.getDisplayedRowAtIndex(0)!, colKey: calcId })).toBe(7);
    });

    // === empty and no-op state applications =======================================================
    test('an empty userColumns array removes existing calc cols, exactly as an absent section does', async () => {
        const api = createGrid('state-empty-array', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const calcId = await addViaDialog(api, 'a', '[A] * 2');
        const savedState = api.getState();

        api.setState({ ...savedState, userColumns: [] });
        await waitFor(() => expect(api.getColumn(calcId)).toBeNull());
        expect(order(api)).toEqual(['a', 'b']);
        expect(api.getState().userColumns).toBeUndefined();
    });

    test('re-applying an unchanged state leaves the calc col colDef untouched, but a changed definition re-applies it', async () => {
        const api = createGrid('state-idempotent', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const calcId = await addViaDialog(api, 'a', '[A] * 2');
        const savedState = api.getState();
        const colDefBefore = api.getColumn(calcId)!.getColDef();

        api.setState(savedState);
        await asyncSetTimeout(0);
        api.setState(savedState);
        await asyncSetTimeout(0);
        // The persisted definition matched what is already there, so the colDef was never re-applied.
        expect(api.getColumn(calcId)!.getColDef()).toBe(colDefBefore);
        expect(order(api)).toEqual(['a', calcId, 'b']);
        expect(api.getState().userColumns).toEqual(savedState.userColumns);

        // A changed expression must re-apply, otherwise the guard would be swallowing real updates.
        const entry = calculatedEntryOf(savedState)!;
        api.setState({
            ...savedState,
            userColumns: [
                {
                    ...entry,
                    properties: entry.properties!.map((property) =>
                        property.property === 'calculatedExpression' ? { ...property, value: '[a] * 3' } : property
                    ),
                },
            ],
        });
        await waitFor(() => expect(api.getColumn(calcId)!.getColDef().calculatedExpression).toBe('[a] * 3'));
        expect(api.getColumn(calcId)!.getColDef()).not.toBe(colDefBefore);
    });

    test('an untouched columnDefs-declared calc col is not reported in userColumns', async () => {
        const api = createGrid('state-declared-untouched', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(api, 'declared')).toBe(13));
        // Nothing user-changed, so nothing to persist: the column is the developer's to declare, and a
        // state entry would let saved state resurrect or suppress it behind their back.
        expect(api.getState().userColumns).toBeUndefined();
    });

    test('an edit to a columnDefs-declared calc col is persisted and re-applied on restore', async () => {
        const source = createGrid('state-declared-edit-source', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(source, 'declared')).toBe(13));
        await editViaDialog(source, 'declared', { expression: '[a] * [b]' });
        expect(cellValue(source, 'declared')).toBe(30);

        const savedState = source.getState();
        // An override records only the properties the user changed, against the declared column's colId.
        expect(propertiesOf(savedState, 'declared')).toMatchObject({ calculatedExpression: '[a] * [b]' });
        expect(entryOf(savedState, 'declared').parentGroupId).toBeUndefined();

        const target = createGrid('state-declared-edit-target', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
            initialState: savedState,
        });
        await waitFor(() => expect(cellValue(target, 'declared')).toBe(30));
        // The override merges over the declared colDef, so untouched properties survive.
        expect(target.getColumn('declared')!.getColDef().headerName).toBe('Declared');
        expect(target.getState().userColumns).toEqual(savedState.userColumns);
    });

    test('an edit to a declared calc col with no colId is not applied, and cannot be misapplied to another column', async () => {
        // Without a `colId` (warned, #319) identity falls back to positional ids no saved `userColumns` entry can
        // match, so nothing the user does through the dialog takes effect.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [319] });
        // Suppression stops the throw but not the log, by design, so hold the console and assert #319 fires.
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());
        const anonymousColumnDefs = (): GridOptions['columnDefs'] => [
            { field: 'a' },
            { field: 'b' },
            { headerName: 'Sum', calculatedExpression: '[a] + [b]' },
            { headerName: 'Product', calculatedExpression: '[a] * [b]' },
        ];
        const headerNames = (api: GridApi): (string | undefined)[] =>
            order(api).map((colId) => api.getColumn(colId)!.getColDef().headerName);

        const source = createGrid('state-declared-anonymous-source', {
            rowData: STATIC_ROW_DATA,
            columnDefs: anonymousColumnDefs(),
        });
        // With neither colId nor field to key on, both calc cols land on positional ids.
        await waitFor(() => expect(order(source)).toEqual(['a', 'b', '0', '1']));
        expect(warn.mock.calls.flat().join(' ')).toContain('#319');
        warn.mockRestore();

        await editViaDialog(source, '0', { title: 'Renamed Sum' });
        // The rename is dropped by the rebuild the edit triggers: the entry it wrote is keyed by the
        // positional id, which the build never looks up for a column with no declared key.
        expect(headerNames(source)).toEqual([undefined, undefined, 'Sum', 'Product']);
        expect(entryOf(source.getState(), '0').colId).toBe('0');

        // A later `columnDefs` set clears the unmatched entry, so the edit is gone for good.
        source.setGridOption('columnDefs', anonymousColumnDefs());
        await asyncSetTimeout(0);
        expect(source.getState().userColumns).toBeUndefined();

        const savedState = source.getState();
        const target = createGrid('state-declared-anonymous-target', {
            rowData: STATIC_ROW_DATA,
            // Declared in the opposite order, so a positional match would rename the wrong column.
            columnDefs: [
                { field: 'a' },
                { field: 'b' },
                { headerName: 'Product', calculatedExpression: '[a] * [b]' },
                { headerName: 'Sum', calculatedExpression: '[a] + [b]' },
            ],
            initialState: savedState,
        });
        await asyncSetTimeout(0);
        expect(headerNames(target)).toEqual([undefined, undefined, 'Product', 'Sum']);
    });

    test('a columnDefs-declared calc col deleted by the user stays deleted after a state round-trip', async () => {
        const source = createGrid('state-declared-remove-source', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(source)).toEqual(['a', 'b', 'declared']));
        await removeViaMenu(source, 'declared');
        await waitFor(() => expect(order(source)).toEqual(['a', 'b']));

        const savedState = source.getState();
        expect(savedState.userColumns).toEqual([{ colId: 'declared', type: 'calculated', removed: true }]);

        const target = createGrid('state-declared-remove-target', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
            initialState: savedState,
        });
        await asyncSetTimeout(0);
        expect(order(target)).toEqual(['a', 'b']);
        // The tombstone survives a re-save, so the deletion is not lost on the next reload.
        expect(target.getState().userColumns).toEqual(savedState.userColumns);
    });

    test('successive edits of a declared calc col each add to the persisted override', async () => {
        const source = createGrid('state-declared-successive-edits', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(source, 'declared')).toBe(13));
        await editViaDialog(source, 'declared', { expression: '[a] * [b]' });
        await editViaDialog(source, 'declared', { title: 'Renamed' });

        // The second edit must not replace the first: both properties differ from the declaration.
        const savedState = source.getState();
        expect(propertiesOf(savedState, 'declared')).toMatchObject({
            calculatedExpression: '[a] * [b]',
            headerName: 'Renamed',
        });

        const target = createGrid('state-declared-successive-edits-target', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
            initialState: savedState,
        });
        await waitFor(() => expect(cellValue(target, 'declared')).toBe(30));
        expect(target.getColumn('declared')!.getColDef().headerName).toBe('Renamed');
    });

    test('an override applies to a declared calc col that the previous state had removed', async () => {
        const api = createGrid('state-declared-tombstone-then-override', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));
        await removeViaMenu(api, 'declared');
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));

        // The column is absent only because of the tombstone, so an override arriving for it must still be
        // recognised as belonging to a declared column and bring the column back.
        api.setState({
            userColumns: [
                { colId: 'declared', properties: [{ property: 'calculatedExpression', value: '[a] * [b]' }] },
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));
        expect(cellValue(api, 'declared')).toBe(30);
    });

    test('a created column cannot take the colId of a declared column the user had removed', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());
        const api = createGrid('state-created-vs-tombstoned-declared', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));
        await removeViaMenu(api, 'declared');
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));

        // The colId belongs to `columnDefs` whether or not a column is currently built for it, so a created
        // entry claiming it is refused rather than shadowing the developer's column.
        api.setState({
            userColumns: [
                {
                    colId: 'declared',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '[a] * 5' }],
                },
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));
        expect(cellValue(api, 'declared')).toBe(13);
        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining(`userColumns: colId 'declared' is declared in columnDefs; skipping.`)
        );
    });

    test('restoring userColumns that lift a tombstone keeps a declared duplicate-field column apart from a created column holding its suffixed id', async () => {
        const api = createGrid('state-lifted-tombstone-suffixed-id', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [
                { field: 'a', headerName: 'A0' },
                { field: 'a', headerName: 'A1' },
                { field: 'b', headerName: 'B' },
            ],
        });
        const created: CalculatedUserColumnState = {
            colId: 'a_1',
            created: true,
            parentGroupId: null,
            properties: [
                { property: 'calculatedExpression', value: '[b] * 100' },
                { property: 'headerName', value: 'DYN' },
            ],
        };
        api.setState({ userColumns: [{ colId: 'a', removed: true }, created] });
        await waitFor(() => expect(api.getColumns()!.map((col) => col.getColDef().headerName)).toContain('DYN'));

        api.setState({ userColumns: [created] });

        const columns = api.getColumns()!;
        expect({
            ids: new Set(columns.map((col) => col.getColId())).size,
            headers: columns.map((col) => col.getColDef().headerName).sort(),
        }).toEqual({ ids: columns.length, headers: ['A0', 'A1', 'B', 'DYN'] });
    });

    test('a column without colId or field keeps its column and width when the user removes the column before it', async () => {
        const api = createGrid('state-removed-before-anonymous', {
            rowData: [{ id: 'r1', a: 1 }],
            columnDefs: [{ field: 'a' }, { headerName: 'X' }],
        });
        const column = api.getColumn('0')!;
        api.applyColumnState({ state: [{ colId: '0', width: 333 }] });

        api.setState({ userColumns: [{ colId: 'a', removed: true }] });

        await waitFor(() => expect(api.getColumns()!.map((col) => col.getColId())).toEqual(['0']));
        expect(api.getColumn('0')).toBe(column);
        expect(column.getActualWidth()).toBe(333);
    });

    test('removing columns of a group keeps the other columns, with the group’s padding and beside groups', async () => {
        const api = createGrid('state-removed-in-groups', {
            rowData: [{ id: 'r1', a: 1, b: 2, c: 3, d: 4, e: 5 }],
            columnDefs: [
                { field: 'd' },
                { field: 'e' },
                { groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] },
                { groupId: 'q', children: [{ groupId: 'r', children: [{ field: 'c' }] }] },
            ],
        });
        const ids = () => api.getColumns()!.map((col) => col.getColId());

        api.setState({ userColumns: [{ colId: 'a', removed: true }] });
        await waitFor(() => expect(ids()).toEqual(['d', 'e', 'b', 'c']));
        expect(api.getColumn('b')!.getOriginalParent()!.getOriginalParent()!.getGroupId()).toBe('g');

        api.setState({
            userColumns: [
                { colId: 'a', removed: true },
                { colId: 'b', removed: true },
            ],
        });
        await waitFor(() => expect(ids()).toEqual(['d', 'e', 'c']));
        expect(api.getProvidedColumnGroup('g')!.getChildren()).toEqual([]);

        api.setState({ userColumns: [{ colId: 'd', removed: true }] });
        await waitFor(() => expect(ids()).toEqual(['e', 'a', 'b', 'c']));
    });

    test('a created column restored into a group whose last column the user removed goes after the group’s last remaining column', async () => {
        const api = createGrid('state-created-after-removed-last-leaf', {
            rowData: [{ id: 'r1', a: 10, b: 3, c: 1 }],
            columnDefs: [
                { field: 'a' },
                {
                    groupId: 'g',
                    headerName: 'G',
                    children: [{ field: 'b' }, { colId: 'declared', calculatedExpression: '[a] + [b]' }],
                },
                { field: 'c' },
            ],
        });
        expect(order(api)).toEqual(['a', 'b', 'declared', 'c']);

        api.setState({
            userColumns: [
                { colId: 'declared', removed: true },
                {
                    colId: 'dyn',
                    created: true,
                    parentGroupId: 'g',
                    properties: [
                        { property: 'calculatedExpression', value: '[a] * 2' },
                        { property: 'headerName', value: 'DYN' },
                    ],
                },
            ],
        });

        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'dyn', 'c']));
        expect(cellValue(api, 'dyn')).toBe(20);
        await new GridColumns(api, 'created column placed after the last remaining column of its group').checkColumns(`
            CENTER
            ├── a "A" width:200
            ├─┬ "G" GROUP
            │ ├── b "B" width:200
            │ └── dyn "DYN" width:200 ƒ
            └── c "C" width:200
        `);
    });

    test('created columns restored into a group with no columns left go into that group, in the order they were saved, at the end; into a group the grid does not declare, at the end of the top level', async () => {
        const createGridWithGroup = (id: string) =>
            createGrid(id, {
                rowData: [{ id: 'r1', a: 10, b: 3, c: 1 }],
                columnDefs: [
                    { field: 'a' },
                    {
                        groupId: 'g',
                        headerName: 'G',
                        children: [{ field: 'b' }, { colId: 'declared', calculatedExpression: '[a] + [b]' }],
                    },
                    { field: 'c' },
                ],
            });
        const created = (parentGroupId: string, colId = 'dyn'): CalculatedUserColumnState => ({
            colId,
            created: true,
            parentGroupId,
            properties: [
                { property: 'calculatedExpression', value: '[a] * 2' },
                { property: 'headerName', value: colId.toUpperCase() },
            ],
        });

        const emptiedGroup = createGridWithGroup('state-created-emptied-group');
        expect(order(emptiedGroup)).toEqual(['a', 'b', 'declared', 'c']);
        emptiedGroup.setState({
            userColumns: [
                { colId: 'b', removed: true },
                { colId: 'declared', removed: true },
                created('g'),
                created('g', 'dyn2'),
            ],
        });
        await waitFor(() => expect(order(emptiedGroup)).toEqual(['a', 'c', 'dyn', 'dyn2']));
        await new GridColumns(emptiedGroup, 'created columns of a group with no columns left').checkColumns(`
            CENTER
            ├── a "A" width:200
            ├── c "C" width:200
            └─┬ "G" GROUP
              ├── dyn "DYN" width:200 ƒ
              └── dyn2 "DYN2" width:200 ƒ
        `);

        // a group above leaf level, as another group is deeper: the column is padded down to leaf level under it
        const besideDeeperGroup = createGrid('state-created-emptied-group-beside-deeper', {
            rowData: [{ id: 'r1', a: 10, b: 3, c: 1 }],
            columnDefs: [
                { field: 'a' },
                {
                    groupId: 'g',
                    headerName: 'G',
                    children: [{ colId: 'declared', calculatedExpression: '[a] + [b]' }],
                },
                {
                    groupId: 'p',
                    headerName: 'P',
                    children: [{ groupId: 'q', headerName: 'Q', children: [{ field: 'c' }] }],
                },
            ],
        });
        besideDeeperGroup.setState({ userColumns: [created('unknown')] });
        await waitFor(() => expect(order(besideDeeperGroup)).toEqual(['a', 'declared', 'c', 'dyn']));
        const topLevelPadding = besideDeeperGroup.getColumn('dyn')!.getOriginalParent()!.getOriginalParent()!;
        besideDeeperGroup.setState({ userColumns: [{ colId: 'declared', removed: true }, created('g')] });
        await waitFor(() => expect(order(besideDeeperGroup)).toEqual(['a', 'c', 'dyn']));
        const dynParent = besideDeeperGroup.getColumn('dyn')!.getOriginalParent()!;
        const dynParentFacts = () => [
            dynParent instanceof AgProvidedColumnGroup && dynParent.isAlive(),
            dynParent.isPadding(),
            dynParent.getLevel(),
            dynParent.getOriginalParent()?.getGroupId(),
        ];
        expect(dynParentFacts()).toEqual([true, true, 1, 'g']);
        // the top of its top-level padding goes; rebuilds keep the new one, as they keep every other column's
        expect(topLevelPadding instanceof AgProvidedColumnGroup && !topLevelPadding.isAlive()).toBe(true);
        for (const extra of ['dyn2', 'dyn3']) {
            besideDeeperGroup.setState({
                userColumns: [{ colId: 'declared', removed: true }, created('g'), created('unknown', extra)],
            });
            await waitFor(() => expect(order(besideDeeperGroup)).toEqual(['a', 'c', 'dyn', extra]));
            expect(besideDeeperGroup.getColumn('dyn')!.getOriginalParent()).toBe(dynParent);
            expect(dynParentFacts()).toEqual([true, true, 1, 'g']);
        }
        // a second column there, then only the first: the group keeps only the first
        besideDeeperGroup.setState({
            userColumns: [{ colId: 'declared', removed: true }, created('g'), created('g', 'dyn2')],
        });
        await waitFor(() => expect(order(besideDeeperGroup)).toContain('dyn2'));
        besideDeeperGroup.setState({ userColumns: [{ colId: 'declared', removed: true }, created('g')] });
        await waitFor(() => expect(order(besideDeeperGroup)).toEqual(['a', 'c', 'dyn']));
        const leavesOfG = besideDeeperGroup.getProvidedColumnGroup('g')!.getLeafColumns();
        expect(leavesOfG.map((col) => col.getColId())).toEqual(['dyn']);

        const unknownGroup = createGridWithGroup('state-created-unknown-group');
        expect(order(unknownGroup)).toEqual(['a', 'b', 'declared', 'c']);
        unknownGroup.setState({ userColumns: [created('unknown')] });
        await waitFor(() => expect(order(unknownGroup)).toEqual(['a', 'b', 'declared', 'c', 'dyn']));
        await new GridColumns(unknownGroup, 'created column of a group the grid does not declare').checkColumns(`
            CENTER
            ├── a "A" width:200
            ├─┬ "G" GROUP
            │ ├── b "B" width:200
            │ └── declared width:200 ƒ
            ├── c "C" width:200
            └── dyn "DYN" width:200 ƒ
        `);
    });

    test('a created column under an emptied group above leaf level gets padding as its neighbours get; one at the top level, padding outside the group state as the grid’s service columns get', async () => {
        const api = createGrid('state-created-emptied-group-padding', {
            rowData: [{ id: 'r1', a: 10, b: 3, c: 1 }],
            defaultColGroupDef: { headerClass: 'padded' },
            columnDefs: [
                { field: 'a' },
                { groupId: 'g', headerName: 'G', children: [{ colId: 'declared', calculatedExpression: '[a]' }] },
                {
                    groupId: 'p',
                    headerName: 'P',
                    children: [{ groupId: 'q', headerName: 'Q', children: [{ field: 'c' }] }],
                },
            ],
        });
        api.setState({
            userColumns: [
                { colId: 'declared', removed: true },
                {
                    colId: 'dyn',
                    created: true,
                    parentGroupId: 'g',
                    properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
                },
                {
                    colId: 'top',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '[a] * 3' }],
                },
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'c', 'dyn', 'top']));
        const dynPadding = api.getColumn('dyn')!.getOriginalParent()!;
        const aPadding = api.getColumn('a')!.getOriginalParent()!;
        const stateIds = api.getColumnGroupState().map((state) => state.groupId);
        const paddingFacts = (padding: typeof aPadding) => [
            padding.isPadding(),
            padding.getColGroupDef()?.headerClass,
            stateIds.includes(padding.getGroupId()),
        ];
        expect(paddingFacts(dynPadding)).toEqual([true, 'padded', true]);
        expect(paddingFacts(api.getColumn('top')!.getOriginalParent()!)).toEqual([true, undefined, false]);
        expect(paddingFacts(aPadding)).toEqual([true, 'padded', true]);
    });

    test('a created column naming a group the grid does not declare goes last at the top level, though a padding group has that id', async () => {
        const api = createGrid('state-created-padding-group-id', {
            rowData: [{ id: 'r1', a: 10, b: 3 }],
            columnDefs: [{ field: 'a' }, { groupId: 'g', headerName: 'G', children: [{ field: 'b' }] }],
        });
        const aPadding = api.getColumn('a')!.getOriginalParent()!;
        expect(aPadding.isPadding()).toBe(true);
        api.setState({
            userColumns: [
                {
                    colId: 'dyn',
                    created: true,
                    parentGroupId: aPadding.getGroupId(),
                    properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
                },
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'dyn']));
        expect(api.getColumn('a')!.getOriginalParent()!.getChildren()).toEqual([api.getColumn('a')]);
    });

    test('a created column at the top level keeps its padding when a removed declared column before it comes back', async () => {
        const api = createGrid('state-created-padding-kept', {
            rowData: [{ id: 'r1', a: 10, x: 2, b: 3 }],
            columnDefs: [{ field: 'a' }, { field: 'x' }, { groupId: 'g', headerName: 'G', children: [{ field: 'b' }] }],
        });
        const top: CalculatedUserColumnState = {
            colId: 'top',
            created: true,
            parentGroupId: null,
            properties: [{ property: 'calculatedExpression', value: '[a] * 3' }],
        };
        api.setState({ userColumns: [{ colId: 'x', removed: true }, top] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'top']));
        const padding = api.getColumn('top')!.getOriginalParent();

        api.setState({ userColumns: [top] });
        // without columnOrder the state keeps the current order: the returning column goes last
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'top', 'x']));
        expect(api.getColumn('top')!.getOriginalParent()).toBe(padding);
    });

    test('a created column under an emptied group above leaf level keeps its padding when a removed declared column comes back', async () => {
        const api = createGrid('state-created-emptied-group-padding-kept', {
            rowData: [{ id: 'r1', a: 10, x: 2, b: 3, c: 1 }],
            columnDefs: [
                { field: 'a' },
                { field: 'x' },
                { groupId: 'g', headerName: 'G', children: [{ colId: 'declared', calculatedExpression: '[a] + [b]' }] },
                {
                    groupId: 'p',
                    headerName: 'P',
                    children: [{ groupId: 'q', headerName: 'Q', children: [{ field: 'c' }] }],
                },
            ],
        });
        const dyn: CalculatedUserColumnState = {
            colId: 'dyn',
            created: true,
            parentGroupId: 'g',
            properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
        };
        api.setState({ userColumns: [{ colId: 'x', removed: true }, { colId: 'declared', removed: true }, dyn] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'c', 'dyn']));
        const padding = api.getColumn('dyn')!.getOriginalParent()!;
        const paddingId = padding.getGroupId();

        api.setState({ userColumns: [{ colId: 'declared', removed: true }, dyn] });
        // without columnOrder the state keeps the current order: the returning column goes last
        await waitFor(() => expect(order(api)).toEqual(['a', 'c', 'dyn', 'x']));
        expect(api.getColumn('dyn')!.getOriginalParent()).toBe(padding);
        expect(padding.getGroupId()).toBe(paddingId);
    });

    test('a created column at the top level among groups keeps only itself in its padding once a column added from it goes', async () => {
        const api = createGrid('state-created-padding-follower-removed', {
            rowData: [{ id: 'r1', a: 10, b: 3 }],
            columnDefs: [{ field: 'a' }, { groupId: 'g', headerName: 'G', children: [{ field: 'b' }] }],
        });
        api.setState({
            userColumns: [
                {
                    colId: 'top',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '[a] * 3' }],
                },
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'top']));
        const added = await addViaDialog(api, 'top', '[a] * 5');
        const paddingChildren = () =>
            api
                .getColumn('top')!
                .getOriginalParent()!
                .getChildren()!
                .map((child) => ('getColId' in child ? child.getColId() : child.getGroupId()));
        expect(paddingChildren()).toEqual(['top', added]);

        await removeViaMenu(api, added);
        expect(paddingChildren()).toEqual(['top']);
    });

    test.each([
        [
            'a suffixed id',
            [
                { field: 'b', headerName: 'B0' },
                { field: 'b', headerName: 'B1' },
            ],
            'b_1',
        ],
        ['a positional id', [{ headerName: 'B0' }, { headerName: 'B1' }], '1'],
    ])(
        'a created column restored at %s a declared column holds keeps it, and the declared column takes another',
        (_name, columnDefs, colId) => {
            const api = createGrid('state-created-at-generated-id', { rowData: [{ id: 'r1', b: 2 }], columnDefs });
            const generated = api.getColumns()!.map((col) => col.getColId());

            api.setState({
                userColumns: [
                    {
                        colId,
                        created: true,
                        parentGroupId: null,
                        properties: [
                            { property: 'calculatedExpression', value: '1 + 1' },
                            { property: 'headerName', value: 'DYN' },
                        ],
                    },
                ],
            });

            const columns = api.getColumns()!;
            const ids = columns.map((col) => col.getColId());
            expect({
                generated: generated.includes(colId),
                ids,
                created: api.getColumn(colId)?.getColDef().headerName,
                // a created column without a source column goes at the end, after the declared ones
                displayed: api.getAllDisplayedColumns().map((col) => col.getColDef().headerName),
            }).toEqual({ generated: true, ids: [...new Set(ids)], created: 'DYN', displayed: ['B0', 'B1', 'DYN'] });
        }
    );

    test('a created column restored into the group holding the grid’s first column goes after that column', async () => {
        const api = createGrid('state-created-group-first-column', {
            rowData: [{ id: 'r1', a: 10, b: 3 }],
            columnDefs: [{ groupId: 'g', headerName: 'G', children: [{ field: 'a' }] }, { field: 'b' }],
        });
        api.setState({
            userColumns: [
                {
                    colId: 'dyn',
                    created: true,
                    parentGroupId: 'g',
                    properties: [
                        { property: 'calculatedExpression', value: '[a] * 2' },
                        { property: 'headerName', value: 'DYN' },
                    ],
                },
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'dyn', 'b']));
        await new GridColumns(api, 'created column after the first column of its group').checkColumns(`
            CENTER
            ├─┬ "G" GROUP
            │ ├── a "A" width:200
            │ └── dyn "DYN" width:200 ƒ
            └── b "B" width:200
        `);
    });

    test('a created column restored twice while calculated columns are off lands in the group the latest state names once they are on', async () => {
        const api = createGrid('state-created-off-regrouped', {
            calculatedColumns: false,
            rowData: [{ id: 'r1', a: 10, b: 3, c: 1 }],
            columnDefs: [
                { groupId: 'g1', headerName: 'G1', children: [{ field: 'a' }] },
                { groupId: 'g2', headerName: 'G2', children: [{ field: 'b' }] },
                { field: 'c' },
            ],
        });
        const created = (parentGroupId: string): CalculatedUserColumnState => ({
            colId: 'dyn',
            created: true,
            parentGroupId,
            properties: [
                { property: 'calculatedExpression', value: '[a] * 2' },
                { property: 'headerName', value: 'DYN' },
            ],
        });
        api.setState({ userColumns: [created('g1')] });
        api.setState({ userColumns: [created('g2')] });
        expect(order(api)).toEqual(['a', 'b', 'c']);

        api.setGridOption('calculatedColumns', true);
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'dyn', 'c']));
        await new GridColumns(api, 'created column in the group the latest state names').checkColumns(`
            CENTER
            ├─┬ "G1" GROUP
            │ └── a "A" width:200
            ├─┬ "G2" GROUP
            │ ├── b "B" width:200
            │ └── dyn "DYN" width:200 ƒ
            └── c "C" width:200
        `);
    });

    test('a created entry with no calculated expression leaves a declared column its generated id and state', () => {
        const api = createGrid('state-created-no-expression', {
            rowData: [{ id: 'r1', b: 2 }],
            columnDefs: [
                { field: 'b', headerName: 'B0' },
                { field: 'b', headerName: 'B1' },
            ],
        });
        api.applyColumnState({ state: [{ colId: 'b_1', width: 333 }] });

        api.setState({
            userColumns: [
                {
                    colId: 'b_1',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'headerName', value: 'DYN' }],
                },
            ],
        });

        expect(
            api.getColumns()!.map((col) => `${col.getColId()} ${col.getColDef().headerName} ${col.getActualWidth()}`)
        ).toEqual(['b B0 200', 'b_1 B1 333']);
    });

    test('a created column restored at a hierarchy column’s id keeps it, and the hierarchy column takes another', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());
        const api = createGrid('state-created-at-hierarchy-id', {
            rowData: [{ id: 'r1', date: new Date(2020, 0, 1) }],
            columnDefs: [{ field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }] }],
        });
        api.setState({
            userColumns: [
                {
                    colId: 'y',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '1 + 1' }],
                },
            ],
        });

        const ids = api.getAllGridColumns().map((col) => col.getColId());
        expect({
            ids: ids.sort(),
            expression: api.getColumn('y')?.getColDef().calculatedExpression,
            warned: warn.mock.calls.flat().join(' ').includes('warning #273'),
        }).toEqual({
            ids: ['date', 'y', 'y_1'],
            expression: '1 + 1',
            warned: true,
        });
    });

    test('a hierarchy part added with the id of a created column takes another, and the created column keeps it', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());
        const api = createGrid('state-hierarchy-added-at-created-id', {
            rowData: [{ id: 'r1', date: new Date(2020, 0, 1) }],
            columnDefs: [{ field: 'date', rowGroup: true, type: 'parts' }],
            columnTypes: { parts: {} },
        });
        api.setState({
            userColumns: [
                {
                    colId: 'y',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '1 + 1' }],
                },
            ],
        });

        api.setGridOption('columnTypes', { parts: { groupHierarchy: [{ colId: 'y' }] } });

        const ids = api.getAllGridColumns().map((col) => col.getColId());
        expect({
            ids: ids.sort(),
            expression: api.getColumn('y')?.getColDef().calculatedExpression,
            warned: warn.mock.calls.flat().join(' ').includes('warning #273'),
        }).toEqual({
            ids: ['ag-Grid-AutoColumn', 'date', 'y', 'y_1'],
            expression: '1 + 1',
            warned: true,
        });
    });

    test('turning calculated columns off frees a calculated column’s id for a new declared column', () => {
        const api = createGrid('state-created-then-off', {
            rowData: [{ id: 'r1', b: 2 }],
            columnDefs: [{ field: 'b', headerName: 'B0' }],
        });
        api.setState({
            userColumns: [
                {
                    colId: 'b_1',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '1 + 1' }],
                },
            ],
        });
        api.setGridOption('calculatedColumns', false);

        api.setGridOption('columnDefs', [
            { field: 'b', headerName: 'B0' },
            { field: 'b', headerName: 'B1' },
        ]);

        expect(api.getColumns()!.map((col) => `${col.getColId()} ${col.getColDef().headerName}`)).toEqual([
            'b B0',
            'b_1 B1',
        ]);
    });

    test.each([
        ['getColumnDefs() saved with it', (api: GridApi): GridOptions['columnDefs'] => api.getColumnDefs(), '1 + 1'],
        [
            'a declared column at its colId',
            (): GridOptions['columnDefs'] => [{ field: 'a' }, { colId: 'restored' }],
            undefined,
        ],
        [
            'a declared field equal to its colId',
            (): GridOptions['columnDefs'] => [{ field: 'a' }, { field: 'restored' }],
            undefined,
        ],
    ])(
        'setting columnDefs to %s gives the id of the created column the update drops',
        (_name, nextDefs, expression) => {
            const api = createGrid('state-created-dropped-id', {
                rowData: [{ id: 'r1', a: 2 }],
                columnDefs: [{ field: 'a' }],
            });
            api.setState({
                userColumns: [
                    {
                        colId: 'restored',
                        created: true,
                        parentGroupId: null,
                        properties: [{ property: 'calculatedExpression', value: '1 + 1' }],
                    },
                ],
            });
            expect(order(api)).toEqual(['a', 'restored']);

            api.setGridOption('columnDefs', nextDefs(api));

            expect({
                order: order(api),
                expression: api.getColumn('restored')?.getColDef().calculatedExpression,
            }).toEqual({
                order: ['a', 'restored'],
                expression,
            });
        }
    );

    test('a created column restored while calculated columns are off leaves a declared column its generated id', () => {
        const api = createGrid('state-created-at-generated-id-off', {
            calculatedColumns: false,
            rowData: [{ id: 'r1', b: 2 }],
            columnDefs: [
                { field: 'b', headerName: 'B0' },
                { field: 'b', headerName: 'B1' },
            ],
        });

        api.setState({
            userColumns: [
                {
                    colId: 'b_1',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '1 + 1' }],
                },
            ],
        });

        expect(api.getColumns()!.map((col) => `${col.getColId()} ${col.getColDef().headerName}`)).toEqual([
            'b B0',
            'b_1 B1',
        ]);
    });

    // `userColumns` is a record of the user's own choices, not a second route into `columnDefs`. A
    // hand-authored entry naming a property no dialog offers is dropped, so state cannot define columns
    // behind `columnDefs`' back, nor contend with the sections that own width/visibility/sort/order.
    test('an override entry only applies the properties the dialog can produce', async () => {
        const api = createGrid('state-override-unowned-properties', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));

        api.setState({
            userColumns: [
                {
                    colId: 'declared',
                    properties: UNTYPED_PROPERTIES([
                        { property: 'headerName', value: 'Renamed' },
                        { property: 'editable', value: true },
                        { property: 'width', value: 400 },
                        { property: 'valueGetter', value: () => 99 },
                    ]),
                },
            ],
        });

        const colDef = await waitFor(() => {
            const declared = api.getColumn('declared')!.getColDef();
            expect(declared.headerName).toBe('Renamed');
            return declared;
        });
        expect(colDef.editable).toBeUndefined();
        expect(colDef.valueGetter).toBeUndefined();
        expect(api.getColumn('declared')!.getActualWidth()).not.toBe(400);
        expect(cellValue(api, 'declared')).toBe(13);
        // The dropped properties must not come back on a re-save either.
        expect(Object.keys(propertiesOf(api.getState(), 'declared')!)).toEqual(['headerName']);
    });

    test('an override keyed by field keeps the declared column and its width', async () => {
        const api = createGrid('state-override-field-keyed', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));
        const colB = api.getColumn('b');
        api.applyColumnState({ state: [{ colId: 'b', width: 111 }] });

        api.setState({
            ...api.getState(),
            userColumns: [{ colId: 'b', properties: [{ property: 'headerName', value: 'Renamed' }] }],
        });

        await waitFor(() => expect(api.getColumn('b')!.getColDef().headerName).toBe('Renamed'));
        expect(order(api)).toEqual(['a', 'b', 'declared']);
        expect(api.getColumn('b')).toBe(colB);
        expect(api.getColumn('b')!.getActualWidth()).toBe(111);
    });

    test('a column with a numeric colId, as JSON definitions give it, takes the entry of its string form', async () => {
        const api = createGrid('state-declared-number-colid', {
            rowData: STATIC_ROW_DATA,
            columnDefs: JSON.parse('[{"field":"a"},{"colId":1,"field":"b"}]'),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', '1']));

        api.setState({
            ...api.getState(),
            userColumns: [{ colId: '1', properties: [{ property: 'headerName', value: 'Renamed' }] }],
        });

        await waitFor(() => expect(api.getColumn('1')!.getColDef().headerName).toBe('Renamed'));
    });

    test('an entry saved with a numeric colId reaches its column, as JSON state and definitions give it', async () => {
        const api = createGrid('state-number-colid-entries', {
            rowData: STATIC_ROW_DATA,
            columnDefs: JSON.parse('[{"colId":5,"field":"a"},{"colId":6,"field":"b"}]'),
        });
        await waitFor(() => expect(order(api)).toEqual(['5', '6']));

        api.setState({
            ...api.getState(),
            userColumns: JSON.parse(
                '[{"colId":6,"removed":true},{"colId":5,"properties":[{"property":"headerName","value":"X"}]}]'
            ),
        });

        await waitFor(() => expect(order(api)).toEqual(['5']));
        expect(api.getColumn('5')!.getColDef().headerName).toBe('X');
    });

    test('a created entry saved with a numeric parentGroupId lands in its group, as JSON state and definitions give it', async () => {
        const api = createGrid('state-number-parent-group-id', {
            rowData: STATIC_ROW_DATA,
            columnDefs: JSON.parse('[{"field":"a"},{"groupId":7,"headerName":"G","children":[{"field":"b"}]}]'),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));

        api.setState({
            ...api.getState(),
            userColumns: JSON.parse(
                '[{"colId":"calculated_9","created":true,"parentGroupId":7,"properties":[{"property":"calculatedExpression","value":"[a] * [b]"}]}]'
            ),
        });

        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'calculated_9']));
        expect(api.getColumn('calculated_9')!.getParent()!.getGroupId()).toBe('7');
        expect(entryOf(api.getState(), 'calculated_9').parentGroupId).toBe('7');
    });

    test('a created entry only applies the properties the dialog can produce', async () => {
        const api = createGrid('state-created-unowned-properties', {
            rowData: STATIC_ROW_DATA,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));

        api.setState({
            userColumns: [
                {
                    colId: 'calculated_1',
                    created: true,
                    parentGroupId: null,
                    properties: UNTYPED_PROPERTIES([
                        { property: 'calculatedExpression', value: '[a] * [b]' },
                        { property: 'headerName', value: 'Product' },
                        { property: 'pinned', value: 'left' },
                        { property: 'rowGroup', value: true },
                    ]),
                },
            ],
        });

        await waitFor(() => expect(order(api)).toContain('calculated_1'));
        const colDef = api.getColumn('calculated_1')!.getColDef();
        expect(colDef.headerName).toBe('Product');
        expect(cellValue(api, 'calculated_1')).toBe(30);
        expect(colDef.pinned).toBeUndefined();
        expect(colDef.rowGroup).toBeUndefined();
        expect(api.getColumn('calculated_1')!.isRowGroupActive()).toBe(false);
    });

    test('replacing a grouped calc col through setState keeps the replacement in the group', async () => {
        const groupedColumnDefs = (): GridOptions['columnDefs'] => [
            { field: 'a' },
            { groupId: 'derived', headerName: 'Derived', children: [{ field: 'b' }] },
        ];
        const api = createGrid('state-grouped-calc-col-replaced', {
            rowData: STATIC_ROW_DATA,
            columnDefs: groupedColumnDefs(),
        });
        const firstId = await addViaDialog(api, 'b', '[a] + [b]');
        expect(api.getColumn(firstId)!.getParent()!.getGroupId()).toBe('derived');

        // The outgoing column still sits in `colDefList` when the incoming one looks for an anchor, so an
        // anchor search that does not filter it out seats the replacement at the top level instead.
        api.setState({
            userColumns: [
                {
                    colId: 'calculated_9',
                    created: true,
                    parentGroupId: 'derived',
                    properties: [{ property: 'calculatedExpression', value: '[a] * [b]' }],
                },
            ],
        });
        await waitFor(() => expect(api.getColumn('calculated_9')).toBeTruthy());
        expect(api.getColumn(firstId)).toBeNull();
        expect(api.getColumn('calculated_9')!.getParent()!.getGroupId()).toBe('derived');
    });

    // === incoming state is authoritative over an existing dynamic calc col ======================
    // A dynamic calc col only survives `setState` when the incoming entry still describes it as a created
    // calculated column. An entry of any other kind names the same colId but does not define that column,
    // so the old one must go rather than linger because an entry happens to exist.
    test.each([
        ['a tombstone', { colId: 'calculated_1', removed: true }],
        ['an override', { colId: 'calculated_1', properties: [{ property: 'headerName', value: 'Renamed' }] }],
        ['a created entry with no expression', { colId: 'calculated_1', created: true, parentGroupId: null }],
    ])('api.setState replacing an existing calc col with %s removes it', async (name, entry) => {
        const api = createGrid(`state-existing-dynamic-vs-${name.replace(/\s+/g, '-')}`, {
            rowData: STATIC_ROW_DATA,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const calcId = await addViaDialog(api, 'a', '[a] + [b]');
        expect(calcId).toBe('calculated_1');

        api.setState({ userColumns: [entry as NonNullable<GridState['userColumns']>[number]] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));
    });

    test('api.setState moves an existing calc col into the group its saved entry names', async () => {
        const api = createGrid('state-existing-dynamic-regroup', {
            rowData: STATIC_ROW_DATA,
            columnDefs: [{ field: 'a' }, { groupId: 'derived', headerName: 'Derived', children: [{ field: 'b' }] }],
        });
        const calcId = await addViaDialog(api, 'a', '[a] + [b]');
        // Added with no anchor, so it lands at the top level — inside the synthetic root group, not 'derived'.
        expect(api.getColumn(calcId)!.getParent()!.getGroupId()).not.toBe('derived');

        // Same colId and same properties, but the state places it inside the group: placement is part of
        // what the entry describes, so adoption must reconcile it and not keep the previous position.
        api.setState({
            userColumns: [
                {
                    colId: calcId,
                    created: true,
                    parentGroupId: 'derived',
                    properties: [{ property: 'calculatedExpression', value: '[a] + [b]' }],
                },
            ],
        });
        await waitFor(() => expect(api.getColumn(calcId)!.getParent()!.getGroupId()).toBe('derived'));
    });

    test('applying a state that lists no override reverts a live edit to the declared definition', async () => {
        const clean = createGrid('state-declared-revert-clean', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(clean, 'declared')).toBe(13));
        const cleanState = clean.getState();

        const api = createGrid('state-declared-revert', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(api, 'declared')).toBe(13));
        await editViaDialog(api, 'declared', { expression: '[a] * [b]' });
        expect(cellValue(api, 'declared')).toBe(30);

        api.setState(cleanState);
        await waitFor(() => expect(cellValue(api, 'declared')).toBe(13));
        expect(api.getState().userColumns).toBeUndefined();
    });

    test('a persisted override is dropped when columnDefs no longer declares the calc col', async () => {
        const source = createGrid('state-declared-gone-source', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(source, 'declared')).toBe(13));
        await editViaDialog(source, 'declared', { expression: '[a] * [b]' });

        // The developer owns the column's existence, so dropping it from columnDefs drops the override
        // with it — the state cannot reinstate a column the developer no longer declares.
        const target = createGrid('state-declared-gone-target', {
            rowData: STATIC_ROW_DATA,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: source.getState(),
        });
        await asyncSetTimeout(0);
        expect(order(target)).toEqual(['a', 'b']);
        expect(target.getState().userColumns).toBeUndefined();
    });

    test('applying a state that deletes a columnDefs-declared calc col closes its open dialog', async () => {
        const source = createGrid('state-declared-tombstone-dialog-source', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(source)).toEqual(['a', 'b', 'declared']));
        await removeViaMenu(source, 'declared');
        const tombstoneState = source.getState();

        const api = createGrid('state-declared-tombstone-dialog', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'declared']));
        api.showColumnMenu('declared');
        await clickMenuOption('Edit Calculated Column');
        await waitFor(() => expect(document.querySelectorAll('.ag-calculated-column-form')).toHaveLength(1));

        // The dialog edits a column the state has just deleted, so it cannot be left open — same
        // contract as removing the column through its header menu.
        api.setState(tombstoneState);
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));
        expect(document.querySelectorAll('.ag-calculated-column-form')).toHaveLength(0);
    });

    test('a restored override whose expression references a missing column shows an error value', async () => {
        const source = createGrid('state-declared-badref-source', {
            rowData: STATIC_ROW_DATA,
            columnDefs: staticColumnDefs(),
        });
        await waitFor(() => expect(cellValue(source, 'declared')).toBe(13));
        await editViaDialog(source, 'declared', { expression: '[a] * [b]' });

        // `b` is gone from the target grid, so the persisted expression cannot resolve. The override
        // still applies — the column reports the error rather than silently keeping its declared value.
        const target = createGrid('state-declared-badref-target', {
            rowData: [{ id: 'r1', a: 10 }],
            columnDefs: [{ field: 'a' }, { colId: 'declared', headerName: 'Declared', calculatedExpression: '[a]' }],
            initialState: source.getState(),
        });
        await waitFor(() => expect(cellValue(target, 'declared')).toBe('#PARSE!'));
    });
});
