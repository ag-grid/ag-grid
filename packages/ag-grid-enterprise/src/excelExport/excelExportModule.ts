import type { _ExcelExportGridApi, _ModuleWithApi } from 'ag-grid-community';
import { _SharedExportModule } from 'ag-grid-community';

import { EnterpriseCoreModule } from '../agGridEnterpriseModule';
import { VERSION } from '../version';
import {
    exportDataAsExcel,
    exportMultipleSheetsAsExcel,
    getDataAsExcel,
    getMultipleSheetsAsExcel,
    getSheetDataForExcel,
} from './excelExportApi';
import { ExcelCreator } from './grid-adapter/excelCreator';

/**
 * @feature Import & Export -> Excel
 */
export const ExcelExportModule: _ModuleWithApi<_ExcelExportGridApi> = {
    moduleName: 'ExcelExport',
    version: VERSION,
    beans: [ExcelCreator],
    apiFunctions: {
        getDataAsExcel,
        exportDataAsExcel,
        getSheetDataForExcel,
        getMultipleSheetsAsExcel,
        exportMultipleSheetsAsExcel,
    },
    dependsOn: [_SharedExportModule, EnterpriseCoreModule],
};
