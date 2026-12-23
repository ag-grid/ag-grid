import { TestGridsManager, objectUrls } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import { ClientSideRowModelModule } from 'ag-grid-community';
import { ExcelExportModule } from 'ag-grid-enterprise';

describe('Excel table column names with control characters', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ExcelExportModule],
    });

    beforeEach(() => {
        objectUrls.init();
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('table column name has control characters escaped', async () => {
        const api = gridsManager.createGrid('excel-table-control-chars', {
            columnDefs: [{ field: 'a', headerName: 'A\u0001B' }],
            rowData: [{ a: 1 }],
        });
        void api.exportDataAsExcel({ exportAsExcelTable: true });
        const zip = XLSX.CFB.read(new Uint8Array(await (await objectUrls.pullBlob()).arrayBuffer()), { type: 'array' });
        const tableXml = new TextDecoder().decode(XLSX.CFB.find(zip, '/xl/tables/table1.xml').content);
        const name = /<tableColumn\b[^>]*\bname="([^"]*)"/.exec(tableXml)?.[1];
        expect(name).toBe('A_x0001_B');
    });
});
