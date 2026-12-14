import type { ImageResource } from './drawingTypes';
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
import type { SharedStringTable } from './files/ooxml/sharedStrings';
import type { Stylesheet } from './files/ooxml/styles/stylesheet';
import { WorkbookError } from './workbookError';
import type { SerializedWorksheet, WorkbookOptions, WorksheetSelection, WorksheetTargets } from './workbookTypes';
import { processWorksheetXml } from './worksheetXml';
import { ZipContainer } from './zipContainer/zipContainer';

export function packageWorkbook(
    sheets: SerializedWorksheet[],
    xmlOverrides: WorksheetSelection['xmlOverrides'],
    styles: Stylesheet,
    sharedStrings: SharedStringTable,
    isSubset: boolean,
    options: WorkbookOptions
): ZipContainer {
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
        author = '',
        noteAuthor = author,
        activeSheetIndex = 0,
        customMetadata,
        suppressPrependAuthorToNotes,
    } = options;
    const subset = isSubset ? sharedStrings.createSubset() : undefined;
    let drawingCount = 0;
    let commentCount = 0;
    let vmlCount = 0;
    let tableCount = 0;
    for (let i = 0, len = sheets.length; i < len; ++i) {
        const { handle: sheet, resources } = sheets[i];
        const override = xmlOverrides?.get(sheet);
        const xml =
            override !== undefined || subset
                ? processWorksheetXml(
                      override ?? sheet.xml,
                      resources.references,
                      sharedStrings.getUniqueCount(),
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
                createXlsxComments(resources.comments, noteAuthor, suppressPrependAuthorToNotes)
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
    zip.addFile(
        'xl/workbook.xml',
        createXlsxWorkbook(
            sheets.map((sheet) => sheet.handle),
            activeTab
        )
    );
    zip.addFile('xl/styles.xml', createXlsxStylesheet(styles, fontSize));
    zip.addFile('xl/sharedStrings.xml', createXlsxSharedStrings(subset?.table ?? sharedStrings));
    zip.addFile('xl/theme/theme1.xml', createXlsxTheme());
    zip.addFile('xl/_rels/workbook.xml.rels', createXlsxWorkbookRels(sheets.length));
    zip.addFile('docProps/core.xml', createXlsxCore(author));
    if (hasCustomMetadata) {
        zip.addFile('docProps/custom.xml', createXlsxCustomProperties(customMetadata));
    }
    zip.addFile('[Content_Types].xml', createXlsxContentTypes(sheets, media, hasCustomMetadata));
    zip.addFile('_rels/.rels', createXlsxRels(hasCustomMetadata));
    return zip;
}
