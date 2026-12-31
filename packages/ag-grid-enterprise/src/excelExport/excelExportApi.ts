import type { BeanCollection, ExcelExportMultipleSheetParams, ExcelExportParams } from 'ag-grid-community';

export function getDataAsExcel(beans: BeanCollection, params?: ExcelExportParams): string | Blob | undefined {
    if (!assertNotExcelMultiSheet(beans)) {
        return undefined;
    }
    return beans.excelCreator?.getDataAsExcel(params);
}

export function exportDataAsExcel(beans: BeanCollection, params?: ExcelExportParams): Promise<void> {
    return (assertNotExcelMultiSheet(beans) && beans.excelCreator?.exportDataAsExcel(params)) || Promise.resolve();
}

/** Prepares one sheet for the shared workbook and returns its XML for selection or customisation. */
export function getSheetDataForExcel(beans: BeanCollection, params?: ExcelExportParams): string | undefined {
    return beans.excelCreator?.getSheetDataForExcel(params) || undefined;
}

export function getMultipleSheetsAsExcel(
    beans: BeanCollection,
    params: ExcelExportMultipleSheetParams
): Blob | undefined {
    return beans.excelCreator?.getMultipleSheetsAsExcel(params);
}

export function exportMultipleSheetsAsExcel(
    beans: BeanCollection,
    params: ExcelExportMultipleSheetParams
): Promise<void> {
    return beans.excelCreator?.exportMultipleSheetsAsExcel(params) ?? Promise.resolve();
}

function assertNotExcelMultiSheet(beans: BeanCollection): boolean {
    if (beans.excelCreator?.getFactoryMode() === 'MULTI_SHEET') {
        beans.log.warn(161);
        return false;
    }
    return true;
}
