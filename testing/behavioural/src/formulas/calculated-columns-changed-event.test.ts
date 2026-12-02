import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, asyncSetTimeout, clickMenuOption } from 'ag-test-utils';
import { onTestFinished, vi } from 'vitest';

import type {
    CalculatedColumnChangedEvent,
    CalculatedColumnValidationParams,
    ColDef,
    GridApi,
} from 'ag-grid-community';
import { _processOnChange, enableDevValidations } from 'ag-grid-community';

import {
    clickDialogButton,
    closeDialog,
    createGrid,
    openEditDialogViaMenu,
    selectDataType,
    setExpression,
    setTitle,
    setupCalculatedColumnsSuite,
    showColumnMenu,
} from './calculatedColumnsHarness';

/** Silences `console.warn` for the running test, restored after it; reads each warning printed, as one line. */
function captureWarnings(): () => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return () => warnSpy.mock.calls.map((args) => args.join(' '));
}

/** Deprecation #306 for listening to `calculatedColumnExpressionChanged`. */
const EXPRESSION_CHANGED_DEPRECATED = expect.stringMatching(
    /warning #306 .*`calculatedColumnExpressionChanged` is deprecated/
);

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

const profit: ColDef = {
    colId: 'profit',
    headerName: 'Profit',
    cellDataType: 'number',
    calculatedExpression: '[revenue] - [cost]',
};
const columnDefs: ColDef[] = [{ field: 'revenue' }, { field: 'cost' }, profit];
const rowData = [{ id: 'r1', revenue: 10, cost: 3 }];

describe('calculatedColumnChanged', () => {
    setupCalculatedColumnsSuite();

    test.each(['api', 'gridOptionsChanged'] as const)('reports declarative changes with source %s', async (source) => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const original = { ...profit };
        const definitions = [{ field: 'revenue' }, { field: 'cost' }, original];
        const api = createGrid(`changed-${source}`, {
            columnDefs: definitions,
            rowData,
            onCalculatedColumnChanged: changed,
        });
        await asyncSetTimeout(0);
        expect(changed).not.toHaveBeenCalled();

        // mutating the application object must not mutate the saved previous values.
        Object.assign(original, {
            headerName: 'Net Profit',
            cellDataType: 'text',
            calculatedExpression: '[revenue] * 2',
            columnGroupShow: 'open',
        });
        const update = () => {
            if (source === 'api') {
                api.setGridOption('columnDefs', [...definitions]);
            } else {
                _processOnChange({ columnDefs: [...definitions] }, api);
            }
        };
        update();
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        const event = changed.mock.calls[0][0];
        const changes = {
            headerName: { oldValue: 'Profit', newValue: 'Net Profit' },
            cellDataType: { oldValue: 'number', newValue: 'text' },
            calculatedExpression: { oldValue: '[revenue] - [cost]', newValue: '[revenue] * 2' },
            columnGroupShow: { oldValue: undefined, newValue: 'open' },
        };
        expect(event).toMatchObject({ column: api.getColumn('profit'), source, expression: '[revenue] * 2' });
        expect(event.changes).toEqual(changes);
        expect(event.expressionValidation).toEqual({ valid: true });

        original.width = 240;
        original.filter = true;
        update();
        await asyncSetTimeout(0);
        expect(changed).toHaveBeenCalledTimes(1);

        original.headerName = 'Final Profit';
        update();
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
        expect(changed.mock.calls[1][0].changes).toEqual({
            headerName: { oldValue: 'Net Profit', newValue: 'Final Profit' },
        });
        expect(event.changes).toEqual(changes);
    });

    test('deferred Apply combines changes and preserves the deprecated expression event', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const expressionChanged = vi.fn();
        const warnings = captureWarnings();
        const api = createGrid('changed-deferred', {
            columnDefs,
            rowData,
            calculatedColumns: { applyMode: 'deferred' },
            onCalculatedColumnChanged: changed,
        });
        api.addEventListener('calculatedColumnExpressionChanged', expressionChanged);
        await openEditDialogViaMenu(api, 'profit');
        setTitle('Net Profit');
        await selectDataType('Text');
        setExpression('[Revenue] * 2');
        expect(changed).not.toHaveBeenCalled();
        clickDialogButton('Apply');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        await asyncSetTimeout(0);
        expect(changed).toHaveBeenCalledTimes(1);
        expect(changed.mock.calls[0][0].changes).toEqual({
            headerName: { oldValue: 'Profit', newValue: 'Net Profit' },
            cellDataType: { oldValue: 'number', newValue: 'text' },
            calculatedExpression: { oldValue: '[revenue] - [cost]', newValue: '[revenue] * 2' },
        });
        expect(changed.mock.calls[0][0].source).toBe('calculatedColumn');
        expect(changed.mock.calls[0][0].expressionValidation).toEqual({ valid: true });
        expect(expressionChanged).toHaveBeenCalledTimes(1);
        expect(expressionChanged).toHaveBeenCalledWith(
            expect.objectContaining({
                expression: '[revenue] * 2',
                oldExpression: '[revenue] - [cost]',
                source: 'calculatedColumn',
            })
        );

        changed.mockClear();
        expressionChanged.mockClear();
        await openEditDialogViaMenu(api, 'profit');
        clickDialogButton('Apply');
        await openEditDialogViaMenu(api, 'profit');
        setTitle('Discarded');
        clickDialogButton('Cancel');
        await asyncSetTimeout(0);
        expect(changed).not.toHaveBeenCalled();
        expect(expressionChanged).not.toHaveBeenCalled();
        expect(warnings()).toEqual([EXPRESSION_CHANGED_DEPRECATED]);
    });

    test.each([undefined, false, true])('a title-only edit preserves cellDataType %s', async (cellDataType) => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const api = createGrid('changed-title', {
            columnDefs: [...columnDefs.slice(0, 2), { ...profit, cellDataType }],
            rowData,
            calculatedColumns: { applyMode: 'deferred' },
            onCalculatedColumnChanged: changed,
        });
        const originalType = api.getColumn('profit')!.getColDef().cellDataType;
        await openEditDialogViaMenu(api, 'profit');
        setTitle('Net Profit');
        clickDialogButton('Apply');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].changes).toEqual({
            headerName: { oldValue: 'Profit', newValue: 'Net Profit' },
        });
        expect(api.getColumn('profit')!.getColDef().cellDataType).toBe(originalType);
    });

    test.each(['live', 'deferred'] as const)(
        'a type-only %s edit does not persist a generated title',
        async (applyMode) => {
            const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
            const api = createGrid('changed-type', {
                columnDefs: [...columnDefs.slice(0, 2), { ...profit, headerName: undefined }],
                rowData,
                calculatedColumns: { applyMode },
                onCalculatedColumnChanged: changed,
            });
            await openEditDialogViaMenu(api, 'profit');
            await selectDataType('Text');
            if (applyMode === 'deferred') {
                clickDialogButton('Apply');
            }
            await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
            expect(changed.mock.calls[0][0].changes).toEqual({
                cellDataType: { oldValue: 'number', newValue: 'text' },
            });
            expect(api.getColumn('profit')!.getColDef().headerName).toBeUndefined();
        }
    );

    test('live changes are batched and report intermediate expressions on the legacy cadence', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const expressionChanged = vi.fn();
        const warnings = captureWarnings();
        const api = createGrid('changed-live', { columnDefs, rowData, onCalculatedColumnChanged: changed });
        api.addEventListener('calculatedColumnExpressionChanged', expressionChanged);
        await openEditDialogViaMenu(api, 'profit');
        setTitle('Net Profit');
        setExpression('[Revenue] +');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].changes).toEqual({
            headerName: { oldValue: 'Profit', newValue: 'Net Profit' },
            calculatedExpression: { oldValue: '[revenue] - [cost]', newValue: '[revenue] +' },
        });
        const invalidSnapshot = changed.mock.calls[0][0].expressionValidation;
        expect(invalidSnapshot).toEqual({ valid: false, reason: 'invalidExpression' });
        setExpression('[Revenue] + 1');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
        expect(changed.mock.calls[1][0].changes).toEqual({
            calculatedExpression: { oldValue: '[revenue] +', newValue: '[revenue] + 1' },
        });
        expect(changed.mock.calls[1][0].expressionValidation).toEqual({ valid: true });
        expect(invalidSnapshot).toEqual({ valid: false, reason: 'invalidExpression' });
        expect(expressionChanged).toHaveBeenCalledTimes(2);
        setTitle('Profit');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(3));
        expect(changed.mock.calls[2][0].changes).toEqual({
            headerName: { oldValue: 'Net Profit', newValue: 'Profit' },
        });
        expect(expressionChanged).toHaveBeenCalledTimes(2);
        expect(warnings()).toEqual([EXPRESSION_CHANGED_DEPRECATED]);
    });

    test.each([
        { expression: '[missing]', validation: { valid: false, reason: 'unknownReference' } },
        { expression: '[revenue] +', validation: { valid: false, reason: 'invalidExpression' } },
        { expression: 'NOT_A_FUNC([revenue])', validation: { valid: false, reason: 'invalidExpression' } },
        { expression: '', validation: { valid: true } },
        { expression: '   ', validation: { valid: true } },
        { expression: '[revenue] / 0', validation: { valid: true } },
    ])('reports expression validation for an API edit to "$expression"', async ({ expression, validation }) => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const isColumnReferenceable = vi.fn(() => false);
        const getValidationErrors = vi.fn(() => ({ calculatedExpression: ['Dialog edits are not allowed.'] }));
        const api = createGrid('changed-validation-api', {
            columnDefs,
            rowData,
            calculatedColumns: { isColumnReferenceable, getValidationErrors },
            onCalculatedColumnChanged: changed,
        });
        api.setGridOption('columnDefs', [...columnDefs.slice(0, 2), { ...profit, calculatedExpression: expression }]);
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].expressionValidation).toEqual(validation);
        expect(isColumnReferenceable).not.toHaveBeenCalled();
        expect(getValidationErrors).not.toHaveBeenCalled();
    });

    test('reports restricted live edits without rechecking grandfathered or programmatic expressions', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const isColumnReferenceable = vi.fn(({ colDef }: { colDef: ColDef }) => colDef.field !== 'cost');
        const api = createGrid('changed-validation-restricted', {
            columnDefs,
            rowData,
            calculatedColumns: { isColumnReferenceable },
            onCalculatedColumnChanged: changed,
        });
        await openEditDialogViaMenu(api, 'profit');
        isColumnReferenceable.mockClear();
        setTitle('Net Profit');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].expressionValidation).toEqual({ valid: true });

        setExpression('[Cost] * 2');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
        const blockedEvent = changed.mock.calls[1][0];
        expect(blockedEvent.expression).toBe('[cost] * 2');
        expect(blockedEvent.expressionValidation).toEqual({ valid: false, reason: 'restrictedReference' });
        expect(api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'profit' })).toBe('#REF!');

        setExpression('[Revenue] * 2');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(3));
        expect(changed.mock.calls[2][0].expressionValidation).toEqual({ valid: true });
        expect(blockedEvent.expressionValidation).toEqual({ valid: false, reason: 'restrictedReference' });
        expect(isColumnReferenceable).not.toHaveBeenCalled();
    });

    test('reports custom validation on expression and title edits without invoking the callback again', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const getValidationErrors = vi.fn(({ colDef }: CalculatedColumnValidationParams) =>
            colDef.calculatedExpression === '[revenue] * 2'
                ? { calculatedExpression: ['This expression is not allowed.'] }
                : null
        );
        const api = createGrid('changed-validation-custom', {
            columnDefs,
            rowData,
            calculatedColumns: { getValidationErrors },
            onCalculatedColumnChanged: changed,
        });
        await openEditDialogViaMenu(api, 'profit');
        getValidationErrors.mockClear();
        setExpression('[Revenue] * 2');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].expressionValidation).toEqual({ valid: false, reason: 'customValidation' });
        expect(getValidationErrors).toHaveBeenCalledTimes(1);

        setTitle('Net Profit');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
        expect(changed.mock.calls[1][0].changes).toEqual({
            headerName: { oldValue: 'Profit', newValue: 'Net Profit' },
        });
        expect(changed.mock.calls[1][0].expressionValidation).toEqual({ valid: false, reason: 'customValidation' });
        expect(getValidationErrors).toHaveBeenCalledTimes(2);

        setExpression('[Revenue] * 3');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(3));
        expect(changed.mock.calls[2][0].expressionValidation).toEqual({ valid: true });
        expect(getValidationErrors).toHaveBeenCalledTimes(3);
    });

    test('captures validation before asynchronous event delivery', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const api = createGrid('changed-validation-snapshot', {
            columnDefs,
            rowData,
            onCalculatedColumnChanged: changed,
        });
        api.setGridOption('columnDefs', [...columnDefs.slice(0, 2), { ...profit, calculatedExpression: '[missing]' }]);
        api.setGridOption('columnDefs', [...columnDefs.slice(0, 2), { ...profit, calculatedExpression: '[revenue]' }]);
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
        expect(
            changed.mock.calls.map(([event]) => ({
                expression: event.expression,
                validation: event.expressionValidation,
            }))
        ).toEqual([
            { expression: '[missing]', validation: { valid: false, reason: 'unknownReference' } },
            { expression: '[revenue]', validation: { valid: true } },
        ]);
    });

    test('validates the authored event expression rather than processColDef output', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const api = createGrid('changed-validation-authored', {
            columnDefs: columnDefs.slice(0, 2),
            rowData,
            calculatedColumns: {
                processColDef: ({ colDef }) => ({ ...colDef, calculatedExpression: '[revenue]' }),
            },
            onCalculatedColumnChanged: changed,
        });
        showColumnMenu(api, 'revenue');
        await clickMenuOption('Add Calculated Column');
        setExpression('[Missing]');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].expression).toBe('[Missing]');
        expect(changed.mock.calls[0][0].expressionValidation).toEqual({ valid: false, reason: 'unknownReference' });
        expect(api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'calculated_1' })).toBe(10);
    });

    test.each(['live', 'deferred'] as const)(
        'creation and removal in %s mode have no Changed event',
        async (applyMode) => {
            const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
            const created = vi.fn();
            const removed = vi.fn();
            const api = createGrid('changed-create-remove', {
                columnDefs: columnDefs.slice(0, 2),
                rowData,
                calculatedColumns: { applyMode },
                onCalculatedColumnChanged: changed,
                onCalculatedColumnCreated: created,
                onCalculatedColumnRemoved: removed,
            });
            showColumnMenu(api, 'revenue');
            await clickMenuOption('Add Calculated Column');
            if (applyMode === 'deferred') {
                setExpression('[Revenue]');
                clickDialogButton('Apply');
            }
            await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
            expect(changed).not.toHaveBeenCalled();
            const column = created.mock.calls[0][0].column;
            if (applyMode === 'live') {
                setExpression('[Revenue]');
                await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
                closeDialog();
                changed.mockClear();
            }
            showColumnMenu(api, column.getColId());
            await clickMenuOption('Remove Calculated Column');
            await waitFor(() => expect(removed).toHaveBeenCalledTimes(1));
            expect(changed).not.toHaveBeenCalled();
        }
    );

    test('state restoration stays silent and resets the baseline for the next edit', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const created = vi.fn();
        const removed = vi.fn();
        const api = createGrid('changed-state', {
            columnDefs: columnDefs.slice(0, 2),
            rowData,
            onCalculatedColumnChanged: changed,
            onCalculatedColumnCreated: created,
            onCalculatedColumnRemoved: removed,
        });
        showColumnMenu(api, 'revenue');
        await clickMenuOption('Add Calculated Column');
        await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
        const colId = created.mock.calls[0][0].column.getColId();
        setTitle('Saved');
        setExpression('[Revenue]');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        closeDialog();
        const state = api.getState();
        const columnState = api.getColumnState();

        await openEditDialogViaMenu(api, colId);
        setTitle('Edited');
        setExpression('[Revenue] * 2');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
        closeDialog();
        changed.mockClear();
        created.mockClear();

        api.resetColumnState();
        expect(api.getColumn(colId)).toBeNull();
        api.applyColumnState({ state: columnState, applyOrder: true });
        expect(api.getColumn(colId)).not.toBeNull();
        api.setState(state);
        expect(api.getColumn(colId)!.getColDef().headerName).toBe('Saved');
        await asyncSetTimeout(0);
        expect(changed).not.toHaveBeenCalled();
        expect(created).not.toHaveBeenCalled();
        expect(removed).not.toHaveBeenCalled();

        await openEditDialogViaMenu(api, colId);
        setTitle('Final');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        expect(changed.mock.calls[0][0].changes).toEqual({ headerName: { oldValue: 'Saved', newValue: 'Final' } });
    });

    describe('validation state across a state restore and a later column rebuild', () => {
        const eventTypes = [
            'calculatedColumnCreated',
            'calculatedColumnRemoved',
            'calculatedColumnChanged',
            'calculatedColumnValidationStateChanged',
        ] as const;

        /** Records every calculatedColumn* event; `flush` returns those raised since the last flush, in order. */
        function recordCalculatedColumnEvents(api: GridApi) {
            const events: { type: string; colId: string; source: string; valid?: boolean }[] = [];
            for (const type of eventTypes) {
                api.addEventListener(type, (event: any) => {
                    const entry: (typeof events)[number] = {
                        type,
                        colId: event.column.getColId(),
                        source: event.source,
                    };
                    if (type === 'calculatedColumnValidationStateChanged') {
                        entry.valid = event.valid;
                    }
                    events.push(entry);
                });
            }
            return async () => {
                await asyncSetTimeout(0);
                return events.splice(0);
            };
        }

        const abc = [{ field: 'a' }, { field: 'b' }];
        const data = [{ id: 'r1', a: 5, b: 2 }];

        test('a state restore that leaves a column invalid raises no validation event at the next column rebuild', async () => {
            const api = createGrid('validation-restore-invalid', { columnDefs: abc, rowData: data });
            const flush = recordCalculatedColumnEvents(api);
            expect(await flush()).toEqual([]);

            api.setState({
                userColumns: [
                    {
                        colId: 'bad',
                        created: true,
                        properties: [{ property: 'calculatedExpression', value: '[missing] + 1' }],
                    },
                ],
            });
            expect(api.getColumn('bad')!.getColDef().calculatedExpression).toBe('[missing] + 1');
            expect(await flush()).toEqual([]);

            api.setGridOption('columnTypes', { foo: {} });
            expect(await flush()).toEqual([]);

            api.setGridOption('defaultColDef', { width: 150 });
            expect(await flush()).toEqual([]);
        });

        test('a state restore that turns a valid created column invalid raises no validation event at the next column rebuild', async () => {
            const api = createGrid('validation-restore-valid-to-invalid', {
                columnDefs: abc,
                rowData: data,
                initialState: {
                    userColumns: [
                        {
                            colId: 'c',
                            created: true,
                            properties: [{ property: 'calculatedExpression', value: '[b] * 2' }],
                        },
                    ],
                },
            });
            const flush = recordCalculatedColumnEvents(api);
            expect(api.getColumn('c')!.getColDef().calculatedExpression).toBe('[b] * 2');
            expect(await flush()).toEqual([]);

            api.setState({
                userColumns: [
                    {
                        colId: 'c',
                        created: true,
                        properties: [{ property: 'calculatedExpression', value: '[missing] * 2' }],
                    },
                ],
            });
            expect(api.getColumn('c')!.getColDef().calculatedExpression).toBe('[missing] * 2');
            expect(await flush()).toEqual([]);

            api.setGridOption('columnTypes', { foo: {} });
            expect(await flush()).toEqual([]);

            api.setGridOption('defaultColDef', { width: 150 });
            expect(await flush()).toEqual([]);
        });

        test('a state restore that makes a declared invalid column valid raises no validation event at the next column rebuild', async () => {
            const api = createGrid('validation-restore-invalid-to-valid', {
                columnDefs: [...abc, { colId: 'declared', calculatedExpression: '[missing] + 1' }],
                rowData: data,
            });
            const flush = recordCalculatedColumnEvents(api);
            expect(await flush()).toEqual([]);

            api.setState({
                userColumns: [
                    {
                        colId: 'declared',
                        type: 'calculated',
                        properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
                    },
                ],
            });
            expect(api.getColumn('declared')!.getColDef().calculatedExpression).toBe('[a] * 2');
            expect(await flush()).toEqual([]);

            api.setGridOption('columnTypes', { foo: {} });
            expect(await flush()).toEqual([]);

            api.setGridOption('defaultColDef', { width: 150 });
            expect(await flush()).toEqual([]);
        });

        test('a column turned invalid by a columnDefs update after a state restore raises its validation event once, and the next column rebuild none', async () => {
            const declared = { colId: 'c', calculatedExpression: '[b] * 2' };
            const api = createGrid('validation-columnDefs-flip', { columnDefs: [...abc, declared], rowData: data });
            const flush = recordCalculatedColumnEvents(api);
            expect(await flush()).toEqual([]);

            api.setState({
                userColumns: [{ colId: 'c', type: 'calculated', properties: [{ property: 'headerName', value: 'X' }] }],
            });
            expect(api.getColumn('c')!.getColDef().headerName).toBe('X');
            expect(await flush()).toEqual([]);

            api.setGridOption('columnDefs', [{ field: 'a' }, declared]);
            expect(await flush()).toEqual([
                { type: 'calculatedColumnChanged', colId: 'c', source: 'api' },
                { type: 'calculatedColumnValidationStateChanged', colId: 'c', source: 'api', valid: false },
            ]);

            api.setGridOption('columnTypes', { foo: {} });
            expect(await flush()).toEqual([]);

            api.setGridOption('defaultColDef', { width: 150 });
            expect(await flush()).toEqual([]);
        });

        test('the first column build raises no event even when calculated columns were switched on after creation, and a later change still raises its events', async () => {
            const invalid = [{ field: 'a' }, { colId: 'bad', calculatedExpression: '[missing] + 1' }];

            const onFromStart = createGrid('first-build-on-from-start', { calculatedColumns: true, rowData: data });
            const flushOnFromStart = recordCalculatedColumnEvents(onFromStart);
            expect(await flushOnFromStart()).toEqual([]);
            onFromStart.setGridOption('columnDefs', invalid);
            expect(onFromStart.getColumn('bad')!.getColDef().calculatedExpression).toBe('[missing] + 1');
            expect(await flushOnFromStart()).toEqual([]);

            const api = createGrid('first-build-switched-on', { calculatedColumns: false, rowData: data });
            const flush = recordCalculatedColumnEvents(api);
            expect(await flush()).toEqual([]);

            api.setGridOption('calculatedColumns', true);
            expect(await flush()).toEqual([]);

            api.setGridOption('columnDefs', invalid);
            expect(api.getColumn('bad')!.getColDef().calculatedExpression).toBe('[missing] + 1');
            expect(await flush()).toEqual([]);

            api.setGridOption('columnDefs', [{ field: 'a' }, { colId: 'bad', calculatedExpression: '[a] + 1' }]);
            expect(api.getColumn('bad')!.getColDef().calculatedExpression).toBe('[a] + 1');
            expect(await flush()).toEqual([
                { type: 'calculatedColumnChanged', colId: 'bad', source: 'api' },
                { type: 'calculatedColumnValidationStateChanged', colId: 'bad', source: 'api', valid: true },
            ]);
        });
    });

    test('an ordinary rebuild keeps user overrides without reporting changes', async () => {
        const changed = vi.fn<(event: CalculatedColumnChangedEvent) => void>();
        const api = createGrid('changed-rebuild', { columnDefs, rowData, onCalculatedColumnChanged: changed });
        await openEditDialogViaMenu(api, 'profit');
        setTitle('User Profit');
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        closeDialog();
        changed.mockClear();
        api.setGridOption('defaultColDef', { headerName: 'Default', cellDataType: 'text', width: 240 });
        await asyncSetTimeout(0);
        expect(api.getColumn('profit')!.getColDef().headerName).toBe('User Profit');
        expect(changed).not.toHaveBeenCalled();
    });
});
