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
import { getWorkbookAsExcel, getWorkbookAsExcelCompressed } from './excelWorkbookWriter';
import { Workbook } from './excelXlsxFactory';
import { WorkbookError } from './workbookError';
import type { WorkbookOptions } from './workbookTypes';
import { ZipEncodingError } from './zipContainer/zipContainerHelper';

function throwExcelExportError(error: unknown): never {
    if (error instanceof ZipEncodingError) {
        throw _errorToThrowWithoutAttribution(255, { point: error.point });
    }
    throw error;
}

function hasExcelSheetData(params: ExcelExportMultipleSheetParams, gridId?: string): boolean {
    if (params.data?.length) {
        return true;
    }
    if (gridId) {
        _warnForGrid(gridId, 159);
    } else {
        _warnWithoutAttribution(159);
    }
    return false;
}

function warnInvalidWorkbook(error: unknown, gridId?: string): void {
    if (!(error instanceof WorkbookError)) {
        throwExcelExportError(error);
    }
    if (gridId) {
        _warnForGrid(gridId, 363);
    } else {
        _warnWithoutAttribution(363);
    }
}

function getMultipleSheetsAsExcelCompressed(
    params: ExcelExportMultipleSheetParams,
    workbook: Workbook = getExcelWorkbookSession(),
    gridId?: string
): Promise<Blob | undefined> {
    try {
        if (!hasExcelSheetData(params, gridId)) {
            workbook.fail();
            return Promise.resolve(undefined);
        }
        return getWorkbookAsExcelCompressed(workbook, params, getLegacyExcelSheets(workbook, params.data)).catch(
            throwExcelExportError
        );
    } catch (error) {
        workbook.fail();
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
        if (!hasExcelSheetData(params, gridId)) {
            workbook.fail();
            return;
        }
        return getWorkbookAsExcel(workbook, params, getLegacyExcelSheets(workbook, params.data));
    } catch (error) {
        workbook.fail();
        warnInvalidWorkbook(error, gridId);
        return undefined;
    } finally {
        endExcelWorkbookSession(workbook);
    }
};

export const exportMultipleSheetsAsExcel = (params: ExcelExportMultipleSheetParams) => {
    const { fileName = 'export.xlsx' } = params;
    void getMultipleSheetsAsExcelCompressed(params).then((contents) => {
        if (contents) {
            const downloadFileName = typeof fileName === 'function' ? fileName() : fileName;
            _downloadFile(downloadFileName, contents);
        }
    });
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

            const { fontSize, author, mimeType, customMetadata, suppressPrependAuthorToNotes } = mergedParams;

            const exportParams: WorkbookOptions = {
                fontSize,
                author,
                mimeType,
                customMetadata,
                suppressPrependAuthorToNotes,
            };

            return getWorkbookAsExcelCompressed(workbook, exportParams).then(
                (packageFile) => packageFile && this.download(mergedParams, packageFile),
                throwExcelExportError
            );
        });
    }

    public exportDataAsExcel(params?: ExcelExportParams, source: ExportEventSource = 'api'): Promise<void> {
        return this.export(params, source);
    }

    public getDataAsExcel(params?: ExcelExportParams): Blob | string | undefined {
        const mergedParams = this.getMergedParams(params);
        const workbook = new Workbook();
        this.getDataForWorkbook(mergedParams, workbook);

        const { fontSize, author, mimeType, customMetadata, suppressPrependAuthorToNotes } = mergedParams;

        const exportParams: WorkbookOptions = {
            fontSize,
            author,
            mimeType,
            customMetadata,
            suppressPrependAuthorToNotes,
        };

        try {
            return getWorkbookAsExcel(workbook, exportParams);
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
        return this.trackExport('excel', 'api', () =>
            getMultipleSheetsAsExcelCompressed(params, getExcelWorkbookSession(), this.beans.context.getId()).then(
                (contents) => {
                    if (!contents) {
                        return undefined;
                    }
                    const { fileName = 'export.xlsx' } = params;
                    const downloadFileName = typeof fileName === 'function' ? fileName() : fileName;

                    _downloadFile(downloadFileName, contents);
                    return downloadFileName;
                }
            )
        )();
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
        try {
            return this.beans.gridSerializer!.serialize(this.createSerializingSession(params, workbook), params);
        } catch (error) {
            recoverExcelWorkbookSession(workbook);
            throw error;
        }
    }
}
