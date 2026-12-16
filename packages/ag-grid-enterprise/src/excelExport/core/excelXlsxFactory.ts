import { RELATIONSHIP_NAMESPACE } from './assets/excelConstants';
import { createXml, createXmlPart } from './assets/xmlFactory';
import type { HeaderFooterImagePlacement, ImageResource } from './drawingTypes';
import commentsFactory from './ooxml/comments';
import contentTypesFactory, { _normaliseImageExtension } from './ooxml/contentTypes';
import coreFactory from './ooxml/core';
import customPropertiesFactory from './ooxml/customProperties';
import drawingFactory from './ooxml/drawing';
import noteVmlDrawingFactory from './ooxml/noteVmlDrawing';
import type { OoxmlRelationship } from './ooxml/relationship';
import relationshipsFactory from './ooxml/relationships';
import type { SharedStringTable } from './ooxml/sharedStrings';
import type { Stylesheet } from './ooxml/styles/stylesheet';
import tableFactory from './ooxml/table';
import officeThemeFactory from './ooxml/themes/office';
import vmlDrawingFactory from './ooxml/vmlDrawing';
import workbookFactory from './ooxml/workbook';
import { WorkbookError } from './workbookError';
import type {
    OoxmlTable,
    SerializedWorksheet,
    WorkbookMetadata,
    WorksheetComment,
    WorksheetHandle,
    WorksheetReference,
    WorksheetResources,
    WorksheetTargets,
} from './workbookTypes';

const relationshipTypes: Record<WorksheetReference, string> = {
    drawing: 'drawing',
    legacyDrawing: 'vmlDrawing',
    legacyDrawingHF: 'vmlDrawing',
    tablePart: 'table',
};

export function createXlsxWorkbook(sheets: WorksheetHandle[], currentSheet: number, cacheIds: string[] = []): string {
    return createXmlPart(
        workbookFactory.getTemplate(
            sheets.map((sheet) => sheet.name),
            currentSheet,
            cacheIds
        )
    );
}

export function createXlsxStylesheet(styles: Stylesheet, defaultFontSize: number): string {
    return createXmlPart(styles.getTemplate(defaultFontSize));
}

export function createXlsxSharedStrings(strings: SharedStringTable): string {
    return createXmlPart(strings.getTemplate());
}

export function createXlsxCore(author: string): string {
    return createXmlPart(coreFactory.getTemplate(author));
}

export function createXlsxCustomProperties(metadata: WorkbookMetadata): string {
    return createXmlPart(customPropertiesFactory.getTemplate(metadata));
}

export function createXlsxContentTypes(
    sheets: SerializedWorksheet[],
    media: ReadonlySet<ImageResource>,
    hasCustomProperties?: boolean
): string {
    return createXmlPart(contentTypesFactory.getTemplate({ sheets, media, hasCustomProperties }));
}

export function createXlsxRels(hasCustomProperties?: boolean): string {
    const relationships: OoxmlRelationship[] = [
        {
            Id: 'rId1',
            Type: `${RELATIONSHIP_NAMESPACE}/officeDocument`,
            Target: 'xl/workbook.xml',
        },
        {
            Id: 'rId2',
            Type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
            Target: 'docProps/core.xml',
        },
    ];

    if (hasCustomProperties) {
        relationships.push({
            Id: 'rId3',
            Type: `${RELATIONSHIP_NAMESPACE}/custom-properties`,
            Target: 'docProps/custom.xml',
        });
    }

    const rs = relationshipsFactory.getTemplate(relationships);

    return createXmlPart(rs);
}

export function createXlsxTheme(): string {
    return createXmlPart(officeThemeFactory.getTemplate());
}

export function createXlsxTable(dataTable: OoxmlTable, index: number, displayName: string): string {
    return createXmlPart(tableFactory.getTemplate(dataTable, index, displayName));
}

/** Returns the workbook relationships and the IDs that workbook.xml must use for its pivot caches. */
export function createXlsxWorkbookRels(sheetCount: number, pivotCount: number) {
    const relationships: OoxmlRelationship[] = [];
    function add(type: string, target: string) {
        const Id: OoxmlRelationship['Id'] = `rId${relationships.length + 1}`;
        relationships.push({ Id, Type: `${RELATIONSHIP_NAMESPACE}/${type}`, Target: target });
        return Id;
    }
    for (let i = 1; i <= sheetCount; i++) {
        add('worksheet', `worksheets/sheet${i}.xml`);
    }
    add('theme', 'theme/theme1.xml');
    add('styles', 'styles.xml');
    add('sharedStrings', 'sharedStrings.xml');
    const cacheIds = Array.from({ length: pivotCount }, (_, cacheIndex) =>
        add('pivotCacheDefinition', `pivotCache/pivotCacheDefinition${cacheIndex + 1}.xml`)
    );
    return { xml: createXmlPart(relationshipsFactory.getTemplate(relationships)), cacheIds };
}

export function createXlsxDrawing(resources: WorksheetResources) {
    return createXmlPart(drawingFactory.getTemplate(resources));
}

export function createXlsxComments(
    comments: WorksheetComment[],
    author: string,
    suppressPrependAuthorToNotes?: boolean
) {
    const prependAuthor = !suppressPrependAuthorToNotes;

    return createXmlPart(commentsFactory.getTemplate({ comments, defaultAuthor: author, prependAuthor }));
}

export function createXlsxDrawingRel(media: ImageResource[]) {
    const relationships = media.map<OoxmlRelationship>((image, index) => ({
        Id: `rId${index + 1}`,
        Type: `${RELATIONSHIP_NAMESPACE}/image`,
        Target: `../media/image${image.index + 1}.${_normaliseImageExtension(image.type)}`,
    }));
    return createXmlPart(relationshipsFactory.getTemplate(relationships));
}

export function createXlsxVmlDrawing(images: HeaderFooterImagePlacement[]) {
    return createXml(vmlDrawingFactory.getTemplate(images));
}

export function createXlsxNoteVmlDrawing(comments: WorksheetComment[]) {
    return createXml(noteVmlDrawingFactory.getTemplate(comments));
}

/** Binds worksheet reference IDs to package paths, including implicit links for comments and PivotTables. */
export function createXlsxRelationships(references: WorksheetResources['references'], targets: WorksheetTargets) {
    const config: OoxmlRelationship[] = [];
    for (const [name, Id] of references) {
        const target = targets[name];
        if (!target) {
            throw new WorkbookError('sheetData');
        }
        config.push({ Id, Type: `${RELATIONSHIP_NAMESPACE}/${relationshipTypes[name]}`, Target: `../${target}` });
    }

    // the comments part has no explicit worksheet element; legacyDrawing references its VML shapes.
    if (targets.comments) {
        config.push({
            Id: `rId${references.size + 1}`,
            Type: `${RELATIONSHIP_NAMESPACE}/comments`,
            Target: `../${targets.comments}`,
        });
    }
    if (targets.pivotTable) {
        config.push({
            Id: `rId${config.length + 1}`,
            Type: `${RELATIONSHIP_NAMESPACE}/pivotTable`,
            Target: `../${targets.pivotTable}`,
        });
    }
    return createXmlPart(relationshipsFactory.getTemplate(config));
}
