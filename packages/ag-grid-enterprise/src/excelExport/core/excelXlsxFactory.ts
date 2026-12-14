import { RELATIONSHIP_NAMESPACE } from './assets/excelConstants';
import { createXml, createXmlPart } from './assets/xmlFactory';
import type { HeaderFooterImagePlacement, ImageResource } from './drawingTypes';
import commentsFactory from './files/ooxml/comments';
import contentTypesFactory, { _normaliseImageExtension } from './files/ooxml/contentTypes';
import coreFactory from './files/ooxml/core';
import customPropertiesFactory from './files/ooxml/customProperties';
import drawingFactory from './files/ooxml/drawing';
import noteVmlDrawingFactory from './files/ooxml/noteVmlDrawing';
import type { OoxmlRelationship } from './files/ooxml/relationship';
import relationshipsFactory from './files/ooxml/relationships';
import type { SharedStringTable } from './files/ooxml/sharedStrings';
import type { Stylesheet } from './files/ooxml/styles/stylesheet';
import tableFactory from './files/ooxml/table';
import officeThemeFactory from './files/ooxml/themes/office';
import vmlDrawingFactory from './files/ooxml/vmlDrawing';
import workbookFactory from './files/ooxml/workbook';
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

export function createXlsxWorkbook(sheets: WorksheetHandle[], currentSheet: number): string {
    return createXmlPart(
        workbookFactory.getTemplate(
            sheets.map((sheet) => sheet.name),
            currentSheet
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

export function createXlsxTable(dataTable: OoxmlTable, index: number): string {
    return createXmlPart(tableFactory.getTemplate(dataTable, index));
}

export function createXlsxWorkbookRels(sheetLen: number): string {
    const worksheets = new Array(sheetLen).fill(undefined).map<OoxmlRelationship>((v, i) => ({
        Id: `rId${i + 1}`,
        Type: `${RELATIONSHIP_NAMESPACE}/worksheet`,
        Target: `worksheets/sheet${i + 1}.xml`,
    }));

    const rs = relationshipsFactory.getTemplate([
        ...worksheets,
        {
            Id: `rId${sheetLen + 1}`,
            Type: `${RELATIONSHIP_NAMESPACE}/theme`,
            Target: 'theme/theme1.xml',
        },
        {
            Id: `rId${sheetLen + 2}`,
            Type: `${RELATIONSHIP_NAMESPACE}/styles`,
            Target: 'styles.xml',
        },
        {
            Id: `rId${sheetLen + 3}`,
            Type: `${RELATIONSHIP_NAMESPACE}/sharedStrings`,
            Target: 'sharedStrings.xml',
        },
    ]);

    return createXmlPart(rs);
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

const relationshipTypes: Record<WorksheetReference, string> = {
    drawing: 'drawing',
    legacyDrawing: 'vmlDrawing',
    legacyDrawingHF: 'vmlDrawing',
    tablePart: 'table',
};

export function createXlsxRelationships(references: WorksheetResources['references'], targets: WorksheetTargets) {
    const config: OoxmlRelationship[] = [];
    for (const [name, Id] of references) {
        const target = targets[name];
        if (!target) {
            throw new WorkbookError('sheetData');
        }
        config.push({ Id, Type: `${RELATIONSHIP_NAMESPACE}/${relationshipTypes[name]}`, Target: `../${target}` });
    }

    // The comments part has no explicit worksheet element; legacyDrawing references its VML shapes.
    if (targets.comments) {
        config.push({
            Id: `rId${references.size + 1}`,
            Type: `${RELATIONSHIP_NAMESPACE}/comments`,
            Target: `../${targets.comments}`,
        });
    }
    return createXmlPart(relationshipsFactory.getTemplate(config));
}
