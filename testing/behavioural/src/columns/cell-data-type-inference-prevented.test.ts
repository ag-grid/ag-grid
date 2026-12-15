import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager } from 'ag-test-utils';
import { afterEach, describe, expect, test } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule } from 'ag-grid-community';
import { SparklinesModule } from 'ag-grid-enterprise';

// column definitions loaded as JSON set a property to null to unset it, which the ColDef types leave out
describe('cellDataType inference prevented by the properties that give a column its own values', () => {
    const gridsManager = new TestGridsManager({
        modules: [CellStyleModule, ClientSideRowModelModule, SparklinesModule.with(AgChartsEnterpriseModule)],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const columnTypes: { [key: string]: ColDef } = {
        getter: { valueGetter: (params) => params.data.n },
        clearsGetter: JSON.parse('{"valueGetter":null}'),
        refs: { refData: { 1: 'one' } },
        sparkline: { cellRenderer: 'agSparklineCellRenderer' },
        parser: { valueParser: (params) => params.newValue },
    };

    const inferred = (api: GridApi, colIds: string[]) =>
        colIds.map((colId) => ({ colId, cellDataType: api.getColumn(colId)!.getColDef().cellDataType }));

    test('a column or a column type setting a valueGetter, valueParser, refData or the sparkline renderer is not inferred', () => {
        const columnDefs: ColDef[] = [
            { colId: 'plain', field: 'n' },
            { colId: 'getter', field: 'n', valueGetter: (params) => params.data.n },
            { colId: 'parser', field: 'n', valueParser: (params) => params.newValue },
            { colId: 'refData', field: 'n', refData: { 1: 'one' } },
            { colId: 'sparkline', field: 'n', cellRenderer: 'agSparklineCellRenderer', hide: true },
            { colId: 'ownRenderer', field: 'n', cellRenderer: (params: { value: number }) => String(params.value) },
            { colId: 'typeGetter', field: 'n', type: 'getter' },
            JSON.parse('{"colId":"typeGetterOwnNull","field":"n","type":"getter","valueGetter":null}'),
            { colId: 'firstTypeClears', field: 'n', type: ['clearsGetter', 'getter'] },
            { colId: 'secondTypeRefs', field: 'n', type: ['clearsGetter', 'refs'] },
            JSON.parse('{"colId":"typeRefsOwnNull","field":"n","type":"refs","refData":null}'),
            JSON.parse('{"colId":"typeSparklineOwnNull","field":"n","type":"sparkline","cellRenderer":null}'),
            JSON.parse('{"colId":"typeParserOwnNull","field":"n","type":"parser","valueParser":null}'),
            JSON.parse(
                '{"colId":"allNull","field":"n","valueGetter":null,"valueParser":null,"refData":null,"cellRenderer":null}'
            ),
            { colId: 'builtInType', field: 'n', type: 'numericColumn' },
        ];
        const api = gridsManager.createGrid('types', { columnDefs, columnTypes, rowData: [{ n: 1 }] });

        expect(
            inferred(
                api,
                columnDefs.map((colDef) => colDef.colId!)
            )
        ).toEqual([
            { colId: 'plain', cellDataType: 'number' },
            { colId: 'getter', cellDataType: false },
            { colId: 'parser', cellDataType: false },
            { colId: 'refData', cellDataType: false },
            { colId: 'sparkline', cellDataType: false },
            { colId: 'ownRenderer', cellDataType: 'number' },
            { colId: 'typeGetter', cellDataType: false },
            { colId: 'typeGetterOwnNull', cellDataType: 'number' },
            { colId: 'firstTypeClears', cellDataType: 'number' },
            { colId: 'secondTypeRefs', cellDataType: false },
            { colId: 'typeRefsOwnNull', cellDataType: 'number' },
            { colId: 'typeSparklineOwnNull', cellDataType: 'number' },
            { colId: 'typeParserOwnNull', cellDataType: 'number' },
            { colId: 'allNull', cellDataType: 'number' },
            { colId: 'builtInType', cellDataType: 'number' },
        ]);
    });

    test("a defaultColDef setting refData or a type is not inferred: a column's own null refData lifts it, a null type still takes the default's type", () => {
        const api = gridsManager.createGrid('defaults', {
            columnDefs: [{ colId: 'plain', field: 'n' }, JSON.parse('{"colId":"ownNull","field":"n","refData":null}')],
            defaultColDef: { refData: { 1: 'one' } },
            columnTypes,
            rowData: [{ n: 1 }],
        });
        const typed = gridsManager.createGrid('defaultType', {
            columnDefs: [JSON.parse('{"colId":"typeNull","field":"n","type":null}')],
            defaultColDef: { type: 'getter' },
            columnTypes,
            rowData: [{ n: 1 }],
        });

        expect({
            refData: inferred(api, ['plain', 'ownNull']),
            type: inferred(typed, ['typeNull']),
        }).toEqual({
            refData: [
                { colId: 'plain', cellDataType: false },
                { colId: 'ownNull', cellDataType: 'number' },
            ],
            type: [{ colId: 'typeNull', cellDataType: false }],
        });
    });

    test('the data types of the application match before the built-in ones, a built-in one they override with its own matcher, and a value none matches is an object', () => {
        const api = gridsManager.createGrid('matchers', {
            columnDefs: [
                { colId: 'one', field: 'one' },
                { colId: 'x', field: 'x' },
                { colId: 'y', field: 'y' },
                { colId: 'obj', field: 'obj' },
            ],
            dataTypeDefinitions: {
                dateTimeString: {
                    baseDataType: 'dateTimeString',
                    extendsDataType: 'dateTimeString',
                    dataTypeMatcher: (value) => value === 'x' || value === 'y',
                },
                count: {
                    baseDataType: 'number',
                    extendsDataType: 'number',
                    dataTypeMatcher: (value) => value === 1 || value === 'x',
                },
                object: {
                    baseDataType: 'object',
                    extendsDataType: 'object',
                    valueFormatter: (params) => JSON.stringify(params.value),
                },
            },
            rowData: [{ one: 1, x: 'x', y: 'y', obj: { a: 1 } }],
        });

        expect(inferred(api, ['one', 'x', 'y', 'obj'])).toEqual([
            { colId: 'one', cellDataType: 'count' },
            { colId: 'x', cellDataType: 'count' },
            { colId: 'y', cellDataType: 'dateTimeString' },
            { colId: 'obj', cellDataType: 'object' },
        ]);
    });
});
