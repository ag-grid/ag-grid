import { _downloadFile } from 'ag-stack';

import type {
    AgColumn,
    AgColumnGroup,
    ExcelExportMultipleSheetParams,
    ExcelExportParams,
    ExcelFactoryMode,
    ExcelRow,
    ExcelStyle,
    ExportEventSource,
    IExcelCreator,
    NamedBean,
} from 'ag-grid-community';
import {
    BaseCreator,
    _addGridCommonParams,
    _errorToThrowWithoutAttribution,
    _getHeaderClassesFromColDef,
    _warnForGrid,
    _warnWithoutAttribution,
} from 'ag-grid-community';

import { Workbook } from '../core/workbook';
import { WorkbookError, ZipEncodingError } from '../core/workbookError';
import type { WorkbookOptions } from '../core/workbookTypes';
import type { ExcelGridSessionConfig, ExcelStyleLinkerParams } from './excelSerializingSession';
import { ExcelSerializingSession } from './excelSerializingSession';
import {
    endExcelWorkbookSession,
    getExcelWorkbookFactoryMode,
    getExcelWorkbookSession,
    getLegacyExcelSheets,
    recoverExcelWorkbookSession,
    setExcelWorkbookFactoryMode,
} from './excelWorkbookSession';

const DEFAULT_AUTHOR = 'AG Grid';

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

function getMultipleSheetOptions(params: ExcelExportMultipleSheetParams): WorkbookOptions {
    return { ...getWorkbookOptions(params), activeSheetIndex: params.activeSheetIndex };
}

function throwExcelExportError(error: unknown): never {
    if (error instanceof ZipEncodingError) {
        throw _errorToThrowWithoutAttribution(255, { point: error.point });
    }
    throw error;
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

function getMultipleSheetsAsExcelCompressed(
    params: ExcelExportMultipleSheetParams,
    gridId?: string
): Promise<Blob | undefined> {
    const workbook = getExcelWorkbookSession();
    try {
        return workbook
            .writeCompressed(getMultipleSheetOptions(params), getLegacyExcelSheets(workbook, params.data))
            .catch(throwExcelExportError);
    } catch (error) {
        workbook.dispose();
        warnInvalidWorkbook(error, gridId);
        return Promise.resolve(undefined);
    } finally {
        // Release the session before compression finishes; a new export can start while this job completes.
        endExcelWorkbookSession(workbook);
    }
}

export const getMultipleSheetsAsExcel = (
    params: ExcelExportMultipleSheetParams,
    workbook: Workbook = getExcelWorkbookSession(),
    gridId?: string
): Blob | undefined => {
    try {
        return workbook.write(getMultipleSheetOptions(params), getLegacyExcelSheets(workbook, params.data));
    } catch (error) {
        workbook.dispose();
        warnInvalidWorkbook(error, gridId);
        return undefined;
    } finally {
        endExcelWorkbookSession(workbook);
    }
};

function resolveExcelFileName(fileName: ExcelExportMultipleSheetParams['fileName'] = 'export.xlsx'): string {
    return typeof fileName === 'function' ? fileName() : fileName;
}

function downloadMultipleSheets(params: ExcelExportMultipleSheetParams, gridId?: string): Promise<string | undefined> {
    // Capture before compressing: reusing the params object must not rename a running export.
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

export const exportMultipleSheetsAsExcel = (params: ExcelExportMultipleSheetParams) => {
    void downloadMultipleSheets(params);
};

export class ExcelCreator
    extends BaseCreator<ExcelRow[], ExcelSerializingSession, ExcelExportParams>
    implements NamedBean, IExcelCreator
{
    beanName = 'excelCreator' as const;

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
            this.getDataForWorkbook(mergedParams, workbook);

            return workbook
                .writeCompressed(getWorkbookOptions(mergedParams))
                .then((packageFile) => packageFile && this.download(mergedParams, packageFile), throwExcelExportError);
        });
    }

    public exportDataAsExcel(params?: ExcelExportParams, source: ExportEventSource = 'api'): Promise<void> {
        return this.export(params, source);
    }

    public getDataAsExcel(params?: ExcelExportParams): Blob {
        const mergedParams = this.getMergedParams(params);
        const workbook = new Workbook();
        this.getDataForWorkbook(mergedParams, workbook);

        try {
            return workbook.write(getWorkbookOptions(mergedParams));
        } catch (error) {
            throwExcelExportError(error);
        }
    }

    public setFactoryMode(factoryMode: ExcelFactoryMode): void {
        setExcelWorkbookFactoryMode(factoryMode);
    }

    public getFactoryMode(): ExcelFactoryMode {
        return getExcelWorkbookFactoryMode();
    }

    public getSheetDataForExcel(params: ExcelExportParams): string {
        const workbook = getExcelWorkbookSession();
        try {
            return this.getDataForWorkbook(this.getMergedParams(params), workbook);
        } catch (error) {
            recoverExcelWorkbookSession(workbook);
            throw error;
        }
    }

    public getMultipleSheetsAsExcel(params: ExcelExportMultipleSheetParams): Blob | undefined {
        return getMultipleSheetsAsExcel(params, getExcelWorkbookSession(), this.beans.context.getId());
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
        const { colModel, colNames, rowGroupColsSvc, valueSvc, formula, gos, notesSvc, log } = this.beans;
        const baseExcelStyles = gos.get('excelStyles') ?? [];
        const styleLinker = this.createStyleLinker(baseExcelStyles);

        const config: ExcelGridSessionConfig = {
            ...params,
            colModel,
            colNames,
            rowGroupColsSvc,
            valueSvc,
            formulaSvc: formula,
            gos,
            log,
            suppressRowOutline: params.suppressRowOutline || params.skipRowGroups,
            headerRowHeight: params.headerRowHeight || params.rowHeight,
            baseExcelStyles,
            rightToLeft: params.rightToLeft ?? gos.get('enableRtl'),
            styleLinker,
            notesSvc,
            pivotModeActive: colModel.isPivotActive(),
            workbook,
        };

        return new ExcelSerializingSession(config);
    }

    private createStyleLinker(baseExcelStyles: ExcelStyle[]): (params: ExcelStyleLinkerParams) => string[] {
        const styleIds: string[] = [];
        const styleIdsSet = new Set<string>();
        const styleIdOrder = new Map<string, number>();

        baseExcelStyles.forEach((it, idx) => {
            styleIds.push(it.id);
            styleIdsSet.add(it.id);
            styleIdOrder.set(it.id, idx);
        });

        const { gos, cellStyles } = this.beans;
        const defaultStyles = ['cell'];

        return (params) => {
            const { rowType, rowIndex, value, column, columnGroup, node } = params;
            const isHeader = rowType === 'HEADER';
            const isGroupHeader = rowType === 'HEADER_GROUPING';
            const col = (isHeader ? column : columnGroup) as AgColumn | AgColumnGroup | null;
            let headerClasses: string[] = [];

            if (isHeader || isGroupHeader) {
                headerClasses.push('header');
                if (isGroupHeader) {
                    headerClasses.push('headerGroup');
                }

                if (col) {
                    headerClasses = headerClasses.concat(
                        _getHeaderClassesFromColDef(
                            col.getDefinition(),
                            this.beans,
                            (column as AgColumn) || null,
                            (columnGroup as AgColumnGroup) || null
                        )
                    );
                }

                return headerClasses;
            }

            if (!styleIds.length) {
                return defaultStyles;
            }

            const colDef = (column as AgColumn).getColDef();
            if (!colDef.cellClass && !colDef.cellClassRules) {
                return defaultStyles;
            }
            const applicableStyles: string[] = ['cell'];
            cellStyles?.processAllCellClasses(
                colDef,
                _addGridCommonParams(gos, {
                    value,
                    data: node!.data,
                    node: node!,
                    colDef,
                    column: column!,
                    rowIndex: rowIndex,
                }),
                (className: string) => {
                    if (styleIdsSet.has(className)) {
                        applicableStyles.push(className);
                    }
                }
            );

            if (applicableStyles.length < 2) {
                return applicableStyles;
            }
            return applicableStyles.sort((left: string, right: string): number => {
                const leftIdx = styleIdOrder.get(left) ?? -1;
                const rightIdx = styleIdOrder.get(right) ?? -1;
                return leftIdx === rightIdx ? 0 : leftIdx < rightIdx ? -1 : 1;
            });
        };
    }

    public isExportSuppressed(): boolean {
        return this.gos.get('suppressExcelExport');
    }

    private getDataForWorkbook(params: ExcelExportParams, workbook: Workbook): string {
        return this.beans.gridSerializer!.serialize(this.createSerializingSession(params, workbook), params);
    }
}
