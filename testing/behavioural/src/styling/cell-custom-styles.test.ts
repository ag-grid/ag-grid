import { getByTestId, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { CellStyleModule, agTestIdFor, getGridElement, setupAgTestIds } from 'ag-grid-community';

describe('Cell Custom Styles', () => {
    const gridMgr = new TestGridsManager({
        modules: [CellStyleModule],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('cellClass applies static classes from string, array and function', async () => {
        const api = await gridMgr.createGridAndWait('cellClassGrid', {
            columnDefs: [
                { field: 'str', cellClass: 'class-from-string' },
                { field: 'arr', cellClass: ['class-a', 'class-b'] },
                { field: 'fn', cellClass: (params) => (params.value >= 50 ? 'high' : 'low') },
            ],
            rowData: [
                { id: 'ROW_0', str: 'x', arr: 'y', fn: 80 },
                { id: 'ROW_1', str: 'x', arr: 'y', fn: 10 },
            ],
            getRowId: (params) => params.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0); // flush the debounced test-id assignment

        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'str'))).toHaveClass('class-from-string');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'arr'))).toHaveClass('class-a', 'class-b');

        // function evaluated per row with the cell value
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'fn'))).toHaveClass('high');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'fn'))).not.toHaveClass('low');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_1', 'fn'))).toHaveClass('low');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_1', 'fn'))).not.toHaveClass('high');
    });

    test('cellClass function returning false applies no class and still renders the cell', async () => {
        const api = await gridMgr.createGridAndWait('falsyCellClassGrid', {
            columnDefs: [
                // @ts-expect-error -- the JS idiom `cond && 'cls'` returns `false`, outside the declared return type
                { field: 'score', cellClass: (params) => params.value >= 50 && 'high' },
            ],
            rowData: [
                { id: 'ROW_0', score: 10 },
                { id: 'ROW_1', score: 80 },
            ],
            getRowId: (params) => params.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0); // flush the debounced test-id assignment

        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'score'))).toHaveTextContent('10');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'score'))).not.toHaveClass('high');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_1', 'score'))).toHaveClass('high');
    });

    test('cellStyle applies inline styles from object and function', async () => {
        const api = await gridMgr.createGridAndWait('cellStyleGrid', {
            columnDefs: [
                { field: 'obj', cellStyle: { backgroundColor: 'rgb(0, 0, 255)' } },
                {
                    field: 'fn',
                    cellStyle: (params) =>
                        params.value >= 50 ? { color: 'rgb(255, 0, 0)' } : { color: 'rgb(0, 128, 0)' },
                },
            ],
            rowData: [
                { id: 'ROW_0', obj: 'x', fn: 80 },
                { id: 'ROW_1', obj: 'x', fn: 10 },
            ],
            getRowId: (params) => params.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0); // flush the debounced test-id assignment

        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'obj'))).toHaveStyle({
            backgroundColor: 'rgb(0, 0, 255)',
        });
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'fn'))).toHaveStyle({ color: 'rgb(255, 0, 0)' });
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_1', 'fn'))).toHaveStyle({ color: 'rgb(0, 128, 0)' });
    });

    test('cellClassRules adds the class when the rule becomes true and removes it when it becomes false', async () => {
        const api = await gridMgr.createGridAndWait('cellClassRulesGrid', {
            columnDefs: [{ field: 'score', cellClassRules: { 'score-high': (params) => params.value >= 50 } }],
            rowData: [{ id: 'ROW_0', score: 10 }],
            getRowId: (params) => params.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0); // flush the debounced test-id assignment

        // rule is false initially — class not applied
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'score'))).not.toHaveClass('score-high');

        // raise the value above the threshold — rule becomes true
        api.applyTransaction({ update: [{ id: 'ROW_0', score: 80 }] });
        await asyncSetTimeout(0);

        await new GridRows(api, 'after raising score above threshold').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:ROW_0 score:80
        `);
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'score'))).toHaveClass('score-high');

        // lower it back below the threshold — rule becomes false, class must be removed
        api.applyTransaction({ update: [{ id: 'ROW_0', score: 20 }] });
        await asyncSetTimeout(0);

        await new GridRows(api, 'after lowering score below threshold').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:ROW_0 score:20
        `);
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'score'))).not.toHaveClass('score-high');
    });

    test('updating data re-evaluates a value-dependent cellClass, removing the stale static class', async () => {
        const api = await gridMgr.createGridAndWait('staticClassDiffGrid', {
            columnDefs: [
                { field: 'a', cellClass: (params) => (params.value === 'CHANGED' ? 'is-changed' : 'is-original') },
            ],
            rowData: [{ id: 'ROW_0', a: 'original' }],
            getRowId: (params) => params.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0); // flush the debounced test-id assignment

        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'a'))).toHaveClass('is-original');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'a'))).not.toHaveClass('is-changed');

        // change the value so the cellClass function returns a different class
        api.applyTransaction({ update: [{ id: 'ROW_0', a: 'CHANGED' }] });
        await asyncSetTimeout(0);

        // the previously-applied static class must be removed, not just the new one added
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'a'))).toHaveClass('is-changed');
        expect(getByTestId(gridDiv, agTestIdFor.cell('ROW_0', 'a'))).not.toHaveClass('is-original');
    });

    describe('numeric cell class', () => {
        const cell = (api: GridApi, colId: string) =>
            getGridElement(api)!.querySelector(`.ag-row[row-index="0"] .ag-cell[col-id="${colId}"]`);

        test('is applied to number columns and numericColumn types, not to other right-aligned columns', async () => {
            const api = await gridMgr.createGridAndWait('numericCellGrid', {
                columnDefs: [
                    { field: 'inferred' },
                    { field: 'explicit', cellDataType: 'number' },
                    { field: 'inferredBigint' },
                    { field: 'explicitBigint', cellDataType: 'bigint' },
                    { field: 'typed', type: 'numericColumn' },
                    { field: 'rightAlignedText', type: 'rightAligned' },
                    { field: 'text' },
                    { field: 'noInference', cellDataType: false },
                ],
                rowData: [
                    {
                        inferred: 1,
                        explicit: 2,
                        inferredBigint: 5n,
                        explicitBigint: 6n,
                        typed: '3',
                        rightAlignedText: 'abc',
                        text: 'xyz',
                        noInference: 4,
                    },
                ],
            });

            expect(cell(api, 'inferred')).toHaveClass('ag-numeric-cell');
            expect(cell(api, 'explicit')).toHaveClass('ag-numeric-cell');
            expect(cell(api, 'inferredBigint')).toHaveClass('ag-numeric-cell');
            expect(cell(api, 'explicitBigint')).toHaveClass('ag-numeric-cell');
            expect(cell(api, 'typed')).toHaveClass('ag-numeric-cell', 'ag-right-aligned-cell');
            expect(cell(api, 'rightAlignedText')).toHaveClass('ag-right-aligned-cell');
            expect(cell(api, 'rightAlignedText')).not.toHaveClass('ag-numeric-cell');
            expect(cell(api, 'text')).not.toHaveClass('ag-numeric-cell');
            expect(cell(api, 'noInference')).not.toHaveClass('ag-numeric-cell');
        });

        test('follows the data type inferred once row data arrives', async () => {
            const api = gridMgr.createGrid('numericCellLateDataGrid', {
                columnDefs: [{ field: 'value' }],
            });

            api.setGridOption('rowData', [{ value: 5 }]);

            await waitFor(() => expect(cell(api, 'value')).toHaveClass('ag-numeric-cell'));
        });

        test('follows column definition updates', async () => {
            const api = await gridMgr.createGridAndWait('numericCellUpdateGrid', {
                columnDefs: [{ field: 'value', type: 'numericColumn' }],
                rowData: [{ value: 'a' }],
            });
            expect(cell(api, 'value')).toHaveClass('ag-numeric-cell');

            api.setGridOption('columnDefs', [{ field: 'value', type: 'rightAligned' }]);
            await waitFor(() => expect(cell(api, 'value')).not.toHaveClass('ag-numeric-cell'));

            api.setGridOption('columnDefs', [{ field: 'value', cellDataType: 'number' }]);
            await waitFor(() => expect(cell(api, 'value')).toHaveClass('ag-numeric-cell'));
        });
    });
});
