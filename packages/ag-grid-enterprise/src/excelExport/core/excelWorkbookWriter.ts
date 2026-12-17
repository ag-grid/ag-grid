import { RELATIONSHIP_NAMESPACE } from './assets/excelConstants';
import { createXmlPart } from './assets/xmlFactory';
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
import { _normaliseImageExtension } from './ooxml/contentTypes';
import { createPivotCacheDefinition } from './ooxml/pivotCache';
import { createPivotTable } from './ooxml/pivotTable';
import relationshipsFactory from './ooxml/relationships';
import type { SharedStringTable } from './ooxml/sharedStrings';
import type { Stylesheet } from './ooxml/styles/stylesheet';
import { getTableDisplayName } from './ooxml/table';
import type { PivotResource } from './pivotTable';
import { uniquePivotName } from './pivotTable';
import { WorkbookError } from './workbookError';
import type {
    SerializedWorksheet,
    WorkbookOptions,
    WorksheetHandle,
    WorksheetSelection,
    WorksheetTargets,
} from './workbookTypes';
import { processWorksheetXml } from './worksheetXml';
import { ZipContainer } from './zipContainer/zipContainer';

/** Assembles the selected sheets and their dependent parts in output order, ready for ZIP encoding. */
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

    const archive = createWorkbookArchive(sheets);
    const { zip, media } = archive;
    const { fontSize = 11, author = '', activeSheetIndex = 0, customMetadata } = options;
    const subset = isSubset ? sharedStrings.createSubset() : undefined;
    const pivotCount = addWorksheets(archive, sheets, xmlOverrides, sharedStrings, subset, options);
    const hasCustomMetadata =
        !!customMetadata && Object.keys(customMetadata).some((key) => customMetadata[key] != null);
    const activeTab = Math.max(0, Math.min(activeSheetIndex, sheets.length - 1));
    const { xml: workbookRels, cacheIds } = createXlsxWorkbookRels(sheets.length, pivotCount);
    zip.addFile(
        'xl/workbook.xml',
        createXlsxWorkbook(
            sheets.map((sheet) => sheet.handle),
            activeTab,
            cacheIds
        )
    );
    zip.addFile('xl/styles.xml', createXlsxStylesheet(styles, fontSize));
    zip.addFile('xl/sharedStrings.xml', createXlsxSharedStrings(subset?.table ?? sharedStrings));
    zip.addFile('xl/theme/theme1.xml', createXlsxTheme());
    zip.addFile('xl/_rels/workbook.xml.rels', workbookRels);
    zip.addFile('docProps/core.xml', createXlsxCore(author));
    if (hasCustomMetadata) {
        zip.addFile('docProps/custom.xml', createXlsxCustomProperties(customMetadata));
    }
    zip.addFile('[Content_Types].xml', createXlsxContentTypes(sheets, media, hasCustomMetadata));
    zip.addFile('_rels/.rels', createXlsxRels(hasCustomMetadata));
    return zip;
}

// collect resources in output order so names and file numbers agree with the worksheet relationships.
function createWorkbookArchive(sheets: SerializedWorksheet[]) {
    const zip = new ZipContainer();
    zip.addFolders(['_rels/', 'docProps/', 'xl/', 'xl/theme/', 'xl/_rels/', 'xl/worksheets/']);

    const media = new Set<ImageResource>();
    let hasDrawings = false;
    let hasDrawingRels = false;
    let hasSheetRels = false;
    const tables = new Map<WorksheetHandle, string>();
    let hasPivots = false;
    for (const sheet of sheets) {
        const { references, bodyMedia, headerFooterMedia } = sheet.resources;
        const hasImages = references.has('drawing') || references.has('legacyDrawingHF');
        hasDrawingRels ||= hasImages;
        hasDrawings ||= hasImages || references.has('legacyDrawing');
        hasSheetRels ||= !!references.size || !!sheet.resources.pivot;
        if (references.has('tablePart') && sheet.resources.table) {
            tables.set(sheet.handle, getTableDisplayName(sheet.resources.table.displayName, tables.size));
        }
        hasPivots ||= !!sheet.resources.pivot;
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
    if (tables.size) {
        zip.addFolders(['xl/tables/']);
    }
    if (hasPivots) {
        const names = new Set<string>();
        tables.forEach((name, handle) => tables.set(handle, uniquePivotName(name, names)));
        zip.addFolders(['xl/pivotTables/', 'xl/pivotTables/_rels/', 'xl/pivotCache/', 'xl/pivotCache/_rels/']);
    }
    if (media.size) {
        zip.addFolders(['xl/media/']);
        for (const { index, type, base64 } of media) {
            zip.addFile(`xl/media/image${index + 1}.${_normaliseImageExtension(type)}`, base64, true);
        }
    }

    return { zip, tables, media };
}

function addWorksheets(
    { zip, tables }: ReturnType<typeof createWorkbookArchive>,
    sheets: SerializedWorksheet[],
    xmlOverrides: WorksheetSelection['xmlOverrides'],
    sharedStrings: SharedStringTable,
    subset: ReturnType<SharedStringTable['createSubset']> | undefined,
    { author = '', noteAuthor = author, suppressPrependAuthorToNotes }: WorkbookOptions
): number {
    let drawingCount = 0;
    let commentCount = 0;
    let vmlCount = 0;
    let tableCount = 0;
    let pivotCount = 0;
    for (let i = 0, len = sheets.length; i < len; i++) {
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

        const { references, table, pivot } = resources;
        if (!references.size && !pivot) {
            continue;
        }

        const targets: WorksheetTargets = {};
        if (pivot) {
            const name = tables.get(pivot.source);
            if (!name || override !== undefined || xmlOverrides?.has(pivot.source)) {
                throw new WorkbookError('sheetSelection');
            }
            targets.pivotTable = addPivotTable(zip, pivot, name, ++pivotCount);
        }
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
            zip.addFile(`xl/${targets.tablePart}`, createXlsxTable(table, tableCount++, tables.get(sheet)!));
        }
        zip.addFile(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, createXlsxRelationships(references, targets));
    }

    return pivotCount;
}

function addPivotTable(zip: ZipContainer, pivot: PivotResource, name: string, index: number): string {
    const target = `pivotTables/pivotTable${index}.xml`;
    zip.addFile(`xl/${target}`, createPivotTable(pivot, index - 1));
    zip.addFile(
        `xl/pivotTables/_rels/pivotTable${index}.xml.rels`,
        pivotRelationship('pivotCacheDefinition', `../pivotCache/pivotCacheDefinition${index}.xml`)
    );
    zip.addFile(`xl/pivotCache/pivotCacheDefinition${index}.xml`, createPivotCacheDefinition(pivot, name));
    zip.addFile(
        `xl/pivotCache/_rels/pivotCacheDefinition${index}.xml.rels`,
        pivotRelationship('pivotCacheRecords', `pivotCacheRecords${index}.xml`)
    );
    zip.addFile(`xl/pivotCache/pivotCacheRecords${index}.xml`, pivot.records);
    return target;
}

function pivotRelationship(type: string, Target: string): string {
    return createXmlPart(
        relationshipsFactory.getTemplate([{ Id: 'rId1', Type: `${RELATIONSHIP_NAMESPACE}/${type}`, Target }])
    );
}
