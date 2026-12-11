import type { ImageIdMap } from './drawingTypes';
import type { Workbook } from './excelXlsxFactory';
import {
    createXlsxComments,
    createXlsxContentTypes,
    createXlsxCore,
    createXlsxCustomProperties,
    createXlsxDrawing,
    createXlsxDrawingRel,
    createXlsxNoteVmlDrawing,
    createXlsxRelationships,
    createXlsxRels,
    createXlsxSharedStrings,
    createXlsxStylesheet,
    createXlsxTable,
    createXlsxTheme,
    createXlsxVmlDrawing,
    createXlsxVmlDrawingRel,
    createXlsxWorkbook,
    createXlsxWorkbookRels,
} from './excelXlsxFactory';
import { _normaliseImageExtension } from './files/ooxml/contentTypes';
import { WorkbookError } from './workbookError';
import type { SerializedWorksheet, WorkbookOptions } from './workbookTypes';
import { ZipContainer } from './zipContainer/zipContainer';

const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const packageWorkbook = (workbook: Workbook, sheets: SerializedWorksheet[], options: WorkbookOptions): ZipContainer => {
    if (!sheets.length) {
        throw new WorkbookError('empty');
    }

    const zip = new ZipContainer();
    zip.addFolders(['_rels/', 'docProps/', 'xl/', 'xl/theme/', 'xl/_rels/', 'xl/worksheets/']);

    const imageIds: ImageIdMap = new Map();
    let hasDrawings = false;
    let hasDrawingRels = false;
    let hasSheetRels = false;
    let hasTables = false;
    for (const sheet of sheets) {
        const { images, headerFooterImages, comments, table } = sheet.resources;
        const hasImages = images.length > 0 || headerFooterImages.length > 0;
        hasDrawingRels ||= hasImages;
        hasDrawings ||= hasImages || comments.length > 0;
        hasSheetRels ||= hasImages || comments.length > 0 || !!table;
        hasTables ||= !!table;
        for (const image of [...images, ...headerFooterImages]) {
            imageIds.set(image.id, workbook.imageIds.get(image.id)!);
        }
    }
    if (hasSheetRels) {
        zip.addFolders(['xl/worksheets/_rels']);
    }
    if (hasDrawings) {
        zip.addFolders(['xl/drawings/']);
    }
    if (hasDrawingRels) {
        zip.addFolders(['xl/drawings/_rels']);
    }
    if (hasTables) {
        zip.addFolders(['xl/tables/']);
    }
    if (imageIds.size) {
        zip.addFolders(['xl/media/']);
        imageIds.forEach(({ index, type }, id) => {
            zip.addFile(`xl/media/image${index + 1}.${_normaliseImageExtension(type)}`, workbook.images.get(id)!, true);
        });
    }

    const {
        fontSize = 11,
        author = 'AG Grid',
        activeSheetIndex = 0,
        customMetadata,
        suppressPrependAuthorToNotes,
    } = options;
    let drawingCount = 0;
    let commentCount = 0;
    let vmlCount = 0;
    let tableCount = 0;
    for (let i = 0, len = sheets.length; i < len; ++i) {
        const sheet = sheets[i];
        const resources = sheet.resources;
        zip.addFile(`xl/worksheets/sheet${i + 1}.xml`, sheet.xml);

        let drawingIndex: number | undefined;
        let commentsIndex: number | undefined;
        let noteVmlDrawingIndex: number | undefined;
        let headerFooterVmlDrawingIndex: number | undefined;
        if (resources.images.length) {
            drawingIndex = drawingCount++;
            zip.addFile(`xl/drawings/drawing${drawingIndex + 1}.xml`, createXlsxDrawing(resources));
            zip.addFile(
                `xl/drawings/_rels/drawing${drawingIndex + 1}.xml.rels`,
                createXlsxDrawingRel(resources.imageIds, imageIds)
            );
        }
        if (resources.comments.length) {
            commentsIndex = commentCount++;
            noteVmlDrawingIndex = vmlCount++;
            zip.addFile(
                `xl/comments${commentsIndex + 1}.xml`,
                createXlsxComments(resources.comments, author, suppressPrependAuthorToNotes)
            );
            zip.addFile(
                `xl/drawings/vmlDrawing${noteVmlDrawingIndex + 1}.vml`,
                createXlsxNoteVmlDrawing(resources.comments)
            );
        }
        if (resources.headerFooterImages.length) {
            headerFooterVmlDrawingIndex = vmlCount++;
            zip.addFile(
                `xl/drawings/vmlDrawing${headerFooterVmlDrawingIndex + 1}.vml`,
                createXlsxVmlDrawing(resources.headerFooterImages)
            );
            zip.addFile(
                `xl/drawings/_rels/vmlDrawing${headerFooterVmlDrawingIndex + 1}.vml.rels`,
                createXlsxVmlDrawingRel(resources.headerFooterImages, imageIds)
            );
        }
        const table = resources.table;
        if (table) {
            zip.addFile(`xl/tables/${table.name}.xml`, createXlsxTable(table, tableCount++));
        }
        const relationships = createXlsxRelationships({
            drawingIndex,
            commentsIndex,
            noteVmlDrawingIndex,
            headerFooterVmlDrawingIndex,
            tableName: table?.name,
        });
        if (relationships) {
            zip.addFile(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, relationships);
        }
    }

    const hasCustomMetadata =
        !!customMetadata && Object.keys(customMetadata).some((key) => customMetadata[key] != null);
    const activeTab = Math.max(0, Math.min(activeSheetIndex, sheets.length - 1));
    zip.addFile('xl/workbook.xml', createXlsxWorkbook(sheets, activeTab));
    zip.addFile('xl/styles.xml', createXlsxStylesheet(workbook.styles, fontSize));
    zip.addFile('xl/sharedStrings.xml', createXlsxSharedStrings(workbook.sharedStrings));
    zip.addFile('xl/theme/theme1.xml', createXlsxTheme());
    zip.addFile('xl/_rels/workbook.xml.rels', createXlsxWorkbookRels(sheets.length));
    zip.addFile('docProps/core.xml', createXlsxCore(author));
    if (hasCustomMetadata) {
        zip.addFile('docProps/custom.xml', createXlsxCustomProperties(customMetadata));
    }
    zip.addFile('[Content_Types].xml', createXlsxContentTypes(sheets, imageIds, hasCustomMetadata));
    zip.addFile('_rels/.rels', createXlsxRels(hasCustomMetadata));
    workbook.releaseResources();
    return zip;
};

export function getWorkbookAsExcel(
    workbook: Workbook,
    options: WorkbookOptions = {},
    sheets: SerializedWorksheet[] = workbook.getSheets()
): Blob {
    workbook.beginWrite(sheets);
    try {
        const zip = packageWorkbook(workbook, sheets, options);
        const result = zip.getUncompressedZipFile(options.mimeType || XLSX_MIME_TYPE);
        workbook.complete();
        return result;
    } catch (error) {
        workbook.fail();
        throw error;
    }
}

export function getWorkbookAsExcelCompressed(
    workbook: Workbook,
    options: WorkbookOptions = {},
    sheets: SerializedWorksheet[] = workbook.getSheets()
): Promise<Blob> {
    workbook.beginWrite(sheets);
    try {
        const zip = packageWorkbook(workbook, sheets, options);
        return zip.getZipFile(options.mimeType || XLSX_MIME_TYPE).then(
            (result) => {
                workbook.complete();
                return result;
            },
            (error) => {
                workbook.fail();
                throw error;
            }
        );
    } catch (error) {
        workbook.fail();
        throw error;
    }
}
