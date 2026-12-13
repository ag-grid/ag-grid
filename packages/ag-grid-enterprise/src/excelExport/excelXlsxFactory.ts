import { _escapeString } from 'ag-stack';

import type { ExcelCustomMetadata, ExcelImage } from 'ag-grid-community';

import { RELATIONSHIP_NAMESPACE } from './assets/excelConstants';
import { resolveExcelImages } from './assets/excelImage';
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
import { SharedStringTable } from './files/ooxml/sharedStrings';
import { Stylesheet } from './files/ooxml/styles/stylesheet';
import tableFactory from './files/ooxml/table';
import officeThemeFactory from './files/ooxml/themes/office';
import vmlDrawingFactory from './files/ooxml/vmlDrawing';
import workbookFactory from './files/ooxml/workbook';
import worksheetFactory, { getMergedCellsAndAddColumnGroups } from './files/ooxml/worksheet';
import { WorkbookError } from './workbookError';
import type {
    OoxmlTable,
    ResolvedWorksheet,
    SerializedWorksheet,
    WorksheetComment,
    WorksheetOptions,
    WorksheetReference,
    WorksheetResources,
    WorksheetStyle,
    WorksheetTargets,
} from './workbookTypes';

export class Workbook {
    public readonly styles = new Stylesheet();
    public readonly sharedStrings = new SharedStringTable();
    private readonly mediaById = new Map<string, ImageResource[]>();
    private mediaCount = 0;
    private readonly sheets: SerializedWorksheet[] = [];
    private readonly sheetNames = new Set<string>();
    private tableCount = 0;
    private state: 'building' | 'writing' | 'complete' | 'failed' = 'building';

    public constructor(private onClose?: (workbook: Workbook) => void) {}

    /**
     * Takes ownership of the resolved rows, cells and columns and serialises them immediately.
     * The caller must provide fresh worksheet data for each call: serialisation updates cell values
     * and layout in place, avoiding a second full copy of the Grid's export data.
     */
    public addWorksheet(
        styles: WorksheetStyle[],
        worksheet: ResolvedWorksheet,
        options: WorksheetOptions = {}
    ): SerializedWorksheet {
        this.assertBuilding();
        try {
            const name = this.addSheetName(worksheet.name);
            const styleIds = this.styles.registerStyles(styles);
            this.mapSharedStrings(worksheet);

            const resources: WorksheetResources = {
                references: new Map(),
                images: [],
                bodyMedia: [],
                headerFooterImages: [],
                headerFooterMedia: [],
                comments: [],
                table: options.table ? { ...options.table, name: `table${++this.tableCount}` } : undefined,
            };
            // Outlines can extend the column list. Resolve placements against the final dimensions.
            const { rows, columns } = worksheet.table;
            const mergedCells = getMergedCellsAndAddColumnGroups(rows, columns, !!options.suppressColumnOutline);
            if (options.images?.length) {
                const indices = new Map<ImageResource, number>();
                for (const image of resolveExcelImages(options.images, worksheet, options.legacyColumnWidths)) {
                    const media = this.registerImage(image);
                    let relationshipIndex = indices.get(media);
                    if (relationshipIndex === undefined) {
                        relationshipIndex = resources.bodyMedia.push(media) - 1;
                        indices.set(media, relationshipIndex);
                    }
                    resources.images.push({ image, relationshipIndex });
                }
            }
            const xml = createXmlPart(
                worksheetFactory.getTemplate({ worksheet, mergedCells, config: options, resources, styleIds })
            );
            resources.headerFooterMedia = resources.headerFooterImages.map((image) => this.registerImage(image));

            const sheet: SerializedWorksheet = { name, xml, resources };
            this.sheets.push(sheet);
            return sheet;
        } catch (error) {
            this.fail();
            throw error;
        }
    }

    public getSheets(): SerializedWorksheet[] {
        return this.sheets.slice();
    }

    public getSheetCount(): number {
        return this.sheets.length;
    }

    public beginWrite(sheets: SerializedWorksheet[]): void {
        this.assertBuilding();
        const owned = new Set(this.sheets);
        const selected = new Set<SerializedWorksheet>();
        for (const sheet of sheets) {
            if (!owned.has(sheet) || selected.has(sheet)) {
                throw new WorkbookError('sheetSelection');
            }
            selected.add(sheet);
        }
        this.state = 'writing';
    }

    public complete(): void {
        this.close('complete');
    }

    public fail(): void {
        this.close('failed');
    }

    private close(state: 'complete' | 'failed'): void {
        this.state = state;
        this.releaseResources();
        const onClose = this.onClose;
        this.onClose = undefined;
        onClose?.(this);
    }

    private assertBuilding(): void {
        if (this.state !== 'building') {
            throw new WorkbookError('state', this.state);
        }
    }

    public releaseResources(): void {
        this.sheets.length = 0;
        this.sheetNames.clear();
        this.sharedStrings.clear();
        this.mediaById.clear();
        this.styles.clear();
    }

    private registerImage({ id, base64, imageType }: Pick<ExcelImage, 'id' | 'base64' | 'imageType'>): ImageResource {
        // Independent grids can use the same local ID for different images.
        const variants = this.mediaById.get(id);
        const existing = variants?.find((entry) => entry.type === imageType && entry.base64 === base64);
        if (existing) {
            return existing;
        }
        const media = { index: this.mediaCount++, type: imageType, base64 };
        if (variants) {
            variants.push(media);
        } else {
            this.mediaById.set(id, [media]);
        }
        return media;
    }

    private addSheetName(sheetName: string): string {
        let suffix = 0;
        let candidate: string;
        do {
            const ending = suffix ? '_' + suffix : '';
            // Reserve space for the suffix before XML escaping and never split a surrogate pair.
            candidate = sheetName.slice(0, 31 - ending.length).replace(/[\uD800-\uDBFF]$/, '') + ending;
            suffix++;
        } while (this.sheetNames.has(candidate.toLowerCase()));
        this.sheetNames.add(candidate.toLowerCase());
        return _escapeString(candidate) ?? '';
    }

    private mapSharedStrings(worksheet: ResolvedWorksheet): void {
        const strings = this.sharedStrings;
        for (const row of worksheet.table.rows) {
            for (const cell of row.cells) {
                const data = cell.data;
                if (data?.type !== 's' || data.value == null || data.value === '') {
                    continue;
                }
                data.value = String(strings.register(String(data.value)));
            }
        }
    }
}

export function createXlsxWorkbook(sheets: SerializedWorksheet[], currentSheet: number): string {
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

export function createXlsxCustomProperties(metadata: ExcelCustomMetadata): string {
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
    const defaultAuthor = author || 'AG Grid';
    const prependAuthor = !suppressPrependAuthorToNotes;

    return createXmlPart(commentsFactory.getTemplate({ comments, defaultAuthor, prependAuthor }));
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
