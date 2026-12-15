import { TestGridsManager, asyncSetTimeout, waitForNoLoadingRows } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { GridApi, IServerSideGetRowsParams } from 'ag-grid-community';
import { CsvExportModule } from 'ag-grid-community';
import { ExcelExportModule, RowGroupingModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

describe('SSRM export with groupHideOpenParents', () => {
    const gridsManager = new TestGridsManager({
        modules: [CsvExportModule, ExcelExportModule, RowGroupingModule, ServerSideRowModelModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const rows = [
        { id: 'ie-2000-1', country: 'Ireland', year: '2000', athlete: 'Ann' },
        { id: 'ie-2000-2', country: 'Ireland', year: '2000', athlete: 'Bob' },
        { id: 'ie-2001-1', country: 'Ireland', year: '2001', athlete: 'Cat' },
        { id: 'es-2000-1', country: 'Spain', year: '2000', athlete: 'Dan' },
    ];

    const createGrid = async (id: string, heldRoutes: string[] = []): Promise<GridApi> => {
        const getRows = (params: IServerSideGetRowsParams) => {
            const { groupKeys, rowGroupCols } = params.request;
            if (heldRoutes.includes(groupKeys.join('|'))) {
                return; // children of this route never finish loading
            }
            const matching = rows.filter((row) =>
                groupKeys.every((key, index) => row[rowGroupCols[index].field as 'country' | 'year'] === key)
            );
            if (groupKeys.length < rowGroupCols.length) {
                const field = rowGroupCols[groupKeys.length].field as 'country' | 'year';
                const keys = [...new Set(matching.map((row) => row[field]))];
                params.success({ rowData: keys.map((key) => ({ [field]: key })) });
                return;
            }
            params.success({ rowData: matching });
        };

        const api = gridsManager.createGrid(id, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'athlete' },
            ],
            groupDisplayType: 'multipleColumns',
            rowModelType: 'serverSide',
            serverSideDatasource: { getRows },
            getRowId: ({ data, parentKeys = [] }) => data.id ?? [...parentKeys, data.year ?? data.country].join('|'),
            groupHideOpenParents: true,
        });
        await waitForNoLoadingRows(api);
        return api;
    };

    const expand = async (api: GridApi, id: string) => {
        api.getRowNode(id)!.setExpanded(true);
        await waitForNoLoadingRows(api);
    };

    const getExcelRows = async (api: GridApi): Promise<string[][]> => {
        const workbook = XLSX.read(await (api.getDataAsExcel() as Blob).arrayBuffer());
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        return XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '', raw: false });
    };

    const expectExport = async (api: GridApi, expected: string[][]) => {
        const csv = expected.map((row) => row.map((value) => `"${value}"`).join(',')).join('\r\n');
        expect(api.getDataAsCsv()).toBe(csv);
        expect(await getExcelRows(api)).toEqual(expected);
    };

    const header = ['Country', 'Year', 'Athlete'];

    test('exports collapsed group rows', async () => {
        const api = await createGrid('ssrm-export-hide-open-parents-collapsed');

        await expectExport(api, [header, ['Ireland', '', ''], ['Spain', '', '']]);
    });

    test('exports the children of expanded groups in place of the group rows', async () => {
        const api = await createGrid('ssrm-export-hide-open-parents-mixed');
        await expand(api, 'Ireland');
        await expand(api, 'Ireland|2000');

        await expectExport(api, [
            header,
            ['Ireland', '2000', 'Ann'],
            ['', '', 'Bob'],
            ['', '2001', ''],
            ['Spain', '', ''],
        ]);
    });

    test('exports the cached children of a collapsed group in place of the group row', async () => {
        const api = await createGrid('ssrm-export-hide-open-parents-collapsed-cached');
        await expand(api, 'Ireland');
        api.getRowNode('Ireland')!.setExpanded(false);
        await waitForNoLoadingRows(api);

        await expectExport(api, [header, ['Ireland', '2000', ''], ['', '2001', ''], ['Spain', '', '']]);
    });

    test('exports an expanded group row while its children are loading', async () => {
        const api = await createGrid('ssrm-export-hide-open-parents-loading', ['Spain']);
        await expand(api, 'Ireland');
        api.getRowNode('Spain')!.setExpanded(true);
        await asyncSetTimeout(0); // the request for Spain's children is held, so they stay loading

        const spainChildren: boolean[] = [];
        api.forEachNode((node) => node.parent?.id === 'Spain' && spainChildren.push(!!node.stub));
        expect(spainChildren).toEqual([true]);
        await expectExport(api, [header, ['Ireland', '2000', ''], ['', '2001', ''], ['Spain', '', '']]);
    });
});
