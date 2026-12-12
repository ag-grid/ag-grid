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
import type { WorkbookOptions, WorksheetSelection } from './workbookTypes';
import { ZipContainer } from './zipContainer/zipContainer';

const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const packageWorkbook = (
    workbook: Workbook,
    { sheets, xmlOverrides }: WorksheetSelection,
    options: WorkbookOptions
): ZipContainer => {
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
        for (const id of sheet.resources.imageIds.keys()) {
            imageIds.set(id, workbook.imageIds.get(id)!);
        }
        for (const image of headerFooterImages) {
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
        imageIds.forEach(({ index, type, base64 }) => {
            zip.addFile(`xl/media/image${index + 1}.${_normaliseImageExtension(type)}`, base64, true);
        });
    }

    const {
        fontSize = 11,
        author = 'AG Grid',
        activeSheetIndex = 0,
        customMetadata,
        suppressPrependAuthorToNotes,
    } = options;
    const subset = sheets.length < workbook.getSheetCount() ? workbook.sharedStrings.createSubset() : undefined;
    let drawingCount = 0;
    let commentCount = 0;
    let vmlCount = 0;
    let tableCount = 0;
    for (let i = 0, len = sheets.length; i < len; ++i) {
        const sheet = sheets[i];
        const resources = sheet.resources;
        const xml = xmlOverrides?.get(sheet) ?? sheet.xml;
        zip.addFile(`xl/worksheets/sheet${i + 1}.xml`, subset ? subset.remap(xml) : xml);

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
    zip.addFile('xl/sharedStrings.xml', createXlsxSharedStrings(subset?.table ?? workbook.sharedStrings));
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
    selection: WorksheetSelection = { sheets: workbook.getSheets() }
): Blob {
    workbook.beginWrite(selection.sheets);
    try {
        const zip = packageWorkbook(workbook, selection, options);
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
    selection: WorksheetSelection = { sheets: workbook.getSheets() }
): Promise<Blob> {
    workbook.beginWrite(selection.sheets);
    try {
        const zip = packageWorkbook(workbook, selection, options);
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
