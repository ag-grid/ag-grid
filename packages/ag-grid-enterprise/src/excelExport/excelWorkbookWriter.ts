import type { ImageResource } from './drawingTypes';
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
    createXlsxWorkbook,
    createXlsxWorkbookRels,
} from './excelXlsxFactory';
import { _normaliseImageExtension } from './files/ooxml/contentTypes';
import { WorkbookError } from './workbookError';
import type { WorkbookOptions, WorksheetSelection, WorksheetTargets } from './workbookTypes';
import { processWorksheetXml } from './worksheetXml';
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

    const media = new Set<ImageResource>();
    let hasDrawings = false;
    let hasDrawingRels = false;
    let hasSheetRels = false;
    let hasTables = false;
    for (const sheet of sheets) {
        const { references, bodyMedia, headerFooterMedia } = sheet.resources;
        const hasImages = references.has('drawing') || references.has('legacyDrawingHF');
        hasDrawingRels ||= hasImages;
        hasDrawings ||= hasImages || references.has('legacyDrawing');
        hasSheetRels ||= !!references.size;
        hasTables ||= references.has('tablePart');
        if (references.has('drawing')) {
            for (const image of bodyMedia) {
                media.add(image);
            }
        }
        if (references.has('legacyDrawingHF')) {
            for (const image of headerFooterMedia) {
                media.add(image);
            }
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
    if (media.size) {
        zip.addFolders(['xl/media/']);
        for (const { index, type, base64 } of media) {
            zip.addFile(`xl/media/image${index + 1}.${_normaliseImageExtension(type)}`, base64, true);
        }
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
        const override = xmlOverrides?.get(sheet);
        const xml =
            override !== undefined || subset
                ? processWorksheetXml(
                      override ?? sheet.xml,
                      resources.references,
                      workbook.sharedStrings.getUniqueCount(),
                      subset?.remap
                  )
                : sheet.xml;
        zip.addFile(`xl/worksheets/sheet${i + 1}.xml`, xml);

        const { references, table } = resources;
        if (!references.size) {
            continue;
        }

        const targets: WorksheetTargets = {};
        if (references.has('drawing')) {
            const file = `drawing${++drawingCount}.xml`;
            targets.drawing = `drawings/${file}`;
            zip.addFile(`xl/${targets.drawing}`, createXlsxDrawing(resources));
            zip.addFile(`xl/drawings/_rels/${file}.rels`, createXlsxDrawingRel(resources.bodyMedia));
        }
        if (references.has('legacyDrawing')) {
            targets.comments = `comments${++commentCount}.xml`;
            targets.legacyDrawing = `drawings/vmlDrawing${++vmlCount}.vml`;
            zip.addFile(
                `xl/${targets.comments}`,
                createXlsxComments(resources.comments, author, suppressPrependAuthorToNotes)
            );
            zip.addFile(`xl/${targets.legacyDrawing}`, createXlsxNoteVmlDrawing(resources.comments));
        }
        if (references.has('legacyDrawingHF')) {
            const file = `vmlDrawing${++vmlCount}.vml`;
            targets.legacyDrawingHF = `drawings/${file}`;
            zip.addFile(`xl/${targets.legacyDrawingHF}`, createXlsxVmlDrawing(resources.headerFooterImages));
            zip.addFile(`xl/drawings/_rels/${file}.rels`, createXlsxDrawingRel(resources.headerFooterMedia));
        }
        if (references.has('tablePart') && table) {
            targets.tablePart = `tables/${table.name}.xml`;
            zip.addFile(`xl/${targets.tablePart}`, createXlsxTable(table, tableCount++));
        }
        zip.addFile(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, createXlsxRelationships(references, targets));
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
    zip.addFile('[Content_Types].xml', createXlsxContentTypes(sheets, media, hasCustomMetadata));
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
