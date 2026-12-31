import { _downloadFile } from 'ag-stack';

import type {
    ExcelExportMultipleSheetParams,
    ExcelExportParams,
    ExcelFactoryMode,
    ExcelRow,
    ExportEventSource,
    IExcelCreator,
    NamedBean,
} from 'ag-grid-community';
import { BaseCreator, _errorToThrowWithoutAttribution, _warnForGrid, _warnWithoutAttribution } from 'ag-grid-community';

import { Workbook } from '../core/workbook';
import { WorkbookError, ZipEncodingError } from '../core/workbookError';
import type { WorkbookOptions } from '../core/workbookTypes';
import { excelPivotTableAdapter } from './adapters/excelPivotTableAdapter';
import { ExcelStyleAdapter } from './adapters/excelStyleAdapter';
import { worksheetSelectionAdapter } from './adapters/worksheetSelectionAdapter';
import type { ExcelGridSessionConfig } from './sessions/excelSerializingSession';
import { ExcelSerializingSession } from './sessions/excelSerializingSession';
import { sharedWorkbookSession } from './sessions/sharedWorkbookSession';

const DEFAULT_AUTHOR = 'AG Grid';

/** Consumes the shared workbook and returns the selected sheets as an uncompressed XLSX file. */
export const getMultipleSheetsAsExcel = (
    params: ExcelExportMultipleSheetParams,
    workbook: Workbook = sharedWorkbookSession.prepare(),
    gridId?: string
): Blob | undefined => {
    try {
        const selection = getMultipleSheetSelection(workbook, params);
        return workbook.write(getMultipleSheetOptions(params), selection);
    } catch (error) {
        workbook.dispose();
        warnInvalidWorkbook(error, gridId);
        return undefined;
    } finally {
        sharedWorkbookSession.finish(workbook);
    }
};

/** Starts a compressed download and releases the shared session before compression completes. */
export const exportMultipleSheetsAsExcel = (params: ExcelExportMultipleSheetParams) => {
    void downloadMultipleSheets(params);
};

export class ExcelCreator
    extends BaseCreator<ExcelRow[], ExcelSerializingSession, ExcelExportParams>
    implements NamedBean, IExcelCreator
{
    beanName = 'excelCreator' as const;

    public exportDataAsExcel(params?: ExcelExportParams, source: ExportEventSource = 'api'): Promise<void> {
        return this.export(params, source);
    }

    public getDataAsExcel(params?: ExcelExportParams): Blob | undefined {
        const mergedParams = this.getMergedParams(params);
        const workbook = new Workbook();
        if (!this.prepareWorkbook(mergedParams, workbook)) {
            return;
        }

        try {
            return workbook.write(getWorkbookOptions(mergedParams));
        } catch (error) {
            throwExcelExportError(error);
        }
    }

    public setFactoryMode(factoryMode: ExcelFactoryMode): void {
        sharedWorkbookSession.setFactoryMode(factoryMode);
    }

    public getFactoryMode(): ExcelFactoryMode {
        return sharedWorkbookSession.getFactoryMode();
    }

    public getSheetDataForExcel(params?: ExcelExportParams): string {
        const merged = this.getMergedParams(params);
        if (excelPivotTableAdapter.adapt({ beans: this.beans, params: merged, target: 'worksheet' }) === 'cancel') {
            // only the Grid API can return undefined; IExcelCreator must return a string.
            return '';
        }
        this.setFactoryMode('MULTI_SHEET');
        const workbook = sharedWorkbookSession.prepare();
        try {
            return this.getDataForWorkbook(merged, workbook);
        } catch (error) {
            sharedWorkbookSession.recover(workbook);
            throw error;
        }
    }

    public getMultipleSheetsAsExcel(params: ExcelExportMultipleSheetParams): Blob | undefined {
        return getMultipleSheetsAsExcel(params, sharedWorkbookSession.prepare(), this.beans.context.getId());
    }

    public exportMultipleSheetsAsExcel(params: ExcelExportMultipleSheetParams): Promise<void> {
        return this.trackExport('excel', 'api', () => downloadMultipleSheets(params, this.beans.context.getId()))();
    }

    public getDefaultFileExtension(): 'xlsx' {
        return 'xlsx';
    }

    public createSerializingSession(
        params: ExcelExportParams,
        workbook: Workbook = new Workbook()
    ): ExcelSerializingSession {
        const { colModel, colNames, rowGroupColsSvc, valueSvc, dataTypeSvc, formula, gos, notesSvc, log } = this.beans;
        const baseExcelStyles = gos.get('excelStyles') ?? [];

        const config: ExcelGridSessionConfig = {
            ...params,
            colModel,
            colNames,
            rowGroupColsSvc,
            valueSvc,
            dataTypeSvc,
            formulaSvc: formula,
            gos,
            log,
            suppressRowOutline: params.suppressRowOutline || params.skipRowGroups,
            headerRowHeight: params.headerRowHeight || params.rowHeight,
            baseExcelStyles,
            rightToLeft: params.rightToLeft ?? gos.get('enableRtl'),
            styleAdapter: new ExcelStyleAdapter(this.beans, baseExcelStyles),
            notesSvc,
            pivotModeActive: colModel.isPivotActive(),
        };

        return new ExcelSerializingSession(
            config,
            ({ styles, worksheet, options }) => workbook.addOwnedWorksheet(styles, worksheet, options).xml
        );
    }

    public isExportSuppressed(): boolean {
        return this.gos.get('suppressExcelExport');
    }

    protected getMergedParams(params?: ExcelExportParams): ExcelExportParams {
        const baseParams = this.gos.get('defaultExcelExportParams');
        return { ...baseParams, ...params };
    }

    protected export(userParams: ExcelExportParams | undefined, source: ExportEventSource): Promise<void> {
        if (this.isExportSuppressed()) {
            this.warn(160);
            return Promise.resolve();
        }

        return this.runExport('excel', source, () => {
            const mergedParams = this.getMergedParams(userParams);
            const workbook = new Workbook();
            if (!this.prepareWorkbook(mergedParams, workbook)) {
                return;
            }

            return workbook
                .writeCompressed(getWorkbookOptions(mergedParams))
                .then((packageFile) => packageFile && this.download(mergedParams, packageFile), throwExcelExportError);
        });
    }

    private prepareWorkbook(params: ExcelExportParams, workbook: Workbook): boolean {
        const result = excelPivotTableAdapter.adapt({ beans: this.beans, params, target: 'workbook' });
        if (result === 'cancel') {
            workbook.dispose();
            return false;
        }
        if (result === 'snapshot') {
            this.getDataForWorkbook(params, workbook);
        } else {
            workbook.addPreparedPivotReport(result);
        }
        return true;
    }

    private getDataForWorkbook(params: ExcelExportParams, workbook: Workbook): string {
        return this.beans.gridSerializer!.serialize(this.createSerializingSession(params, workbook), params);
    }
}

function getMultipleSheetSelection(workbook: Workbook, params: ExcelExportMultipleSheetParams) {
    // a data getter can prepare sheets and set workbook options before packaging.
    const data = params.data;
    return worksheetSelectionAdapter.adapt({ sheets: workbook.getSheets(), data });
}

function getMultipleSheetOptions(params: ExcelExportMultipleSheetParams): WorkbookOptions {
    return { ...getWorkbookOptions(params), activeSheetIndex: params.activeSheetIndex };
}

function getWorkbookOptions(params: ExcelExportParams | ExcelExportMultipleSheetParams): WorkbookOptions {
    const { fontSize, author = DEFAULT_AUTHOR, mimeType, customMetadata, suppressPrependAuthorToNotes } = params;
    return {
        fontSize,
        author,
        noteAuthor: author || DEFAULT_AUTHOR,
        mimeType,
        customMetadata,
        suppressPrependAuthorToNotes,
    };
}

function downloadMultipleSheets(params: ExcelExportMultipleSheetParams, gridId?: string): Promise<string | undefined> {
    // capture before compressing: reusing the params object must not rename a running export.
    const { fileName } = params;
    return getMultipleSheetsAsExcelCompressed(params, gridId).then((contents) => {
        if (!contents) {
            return;
        }
        const downloadFileName = resolveExcelFileName(fileName);
        _downloadFile(downloadFileName, contents);
        return downloadFileName;
    });
}

function getMultipleSheetsAsExcelCompressed(
    params: ExcelExportMultipleSheetParams,
    gridId?: string
): Promise<Blob | undefined> {
    const workbook = sharedWorkbookSession.prepare();
    try {
        const selection = getMultipleSheetSelection(workbook, params);
        return workbook.writeCompressed(getMultipleSheetOptions(params), selection).catch(throwExcelExportError);
    } catch (error) {
        workbook.dispose();
        warnInvalidWorkbook(error, gridId);
        return Promise.resolve(undefined);
    } finally {
        // release the session before compression finishes; a new export can start while this job completes.
        sharedWorkbookSession.finish(workbook);
    }
}

function resolveExcelFileName(fileName: ExcelExportMultipleSheetParams['fileName'] = 'export.xlsx'): string {
    return typeof fileName === 'function' ? fileName() : fileName;
}

function warnInvalidWorkbook(error: unknown, gridId?: string): void {
    if (!(error instanceof WorkbookError)) {
        throwExcelExportError(error);
    }
    const id = error.reason === 'empty' ? 159 : 363;
    if (gridId) {
        _warnForGrid(gridId, id);
    } else {
        _warnWithoutAttribution(id);
    }
}

function throwExcelExportError(error: unknown): never {
    if (error instanceof ZipEncodingError) {
        throw _errorToThrowWithoutAttribution(255, { point: error.point });
    }
    throw error;
}
