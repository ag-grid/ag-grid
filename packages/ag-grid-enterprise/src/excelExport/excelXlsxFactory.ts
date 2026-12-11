import { _escapeString } from 'ag-stack';

import type { ExcelCustomMetadata, ExcelImage, ExcelRelationship, ExcelWorksheet } from 'ag-grid-community';

import { resolveExcelImages } from './assets/excelImage';
import { createXmlPart } from './assets/excelUtils';
import type { HeaderFooterImagePlacement, ImageIdMap } from './drawingTypes';
import commentsFactory from './files/ooxml/comments';
import contentTypesFactory, { _normaliseImageExtension } from './files/ooxml/contentTypes';
import coreFactory from './files/ooxml/core';
import customPropertiesFactory from './files/ooxml/customProperties';
import drawingFactory from './files/ooxml/drawing';
import noteVmlDrawingFactory from './files/ooxml/noteVmlDrawing';
import relationshipsFactory from './files/ooxml/relationships';
import sharedStringsFactory from './files/ooxml/sharedStrings';
import { Stylesheet } from './files/ooxml/styles/stylesheet';
import tableFactory from './files/ooxml/table';
import officeThemeFactory from './files/ooxml/themes/office';
import vmlDrawingFactory from './files/ooxml/vmlDrawing';
import workbookFactory from './files/ooxml/workbook';
import worksheetFactory from './files/ooxml/worksheet';
import { WorkbookError } from './workbookError';
import type {
    OoxmlTable,
    SerializedWorksheet,
    WorksheetComment,
    WorksheetOptions,
    WorksheetResources,
    WorksheetStyle,
} from './workbookTypes';

export class Workbook {
    public readonly styles = new Stylesheet();
    public readonly sharedStrings = new Map<string, number>();
    public readonly imageIds: ImageIdMap = new Map();
    public readonly images = new Map<string, string>();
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
        worksheet: ExcelWorksheet,
        options: WorksheetOptions = {}
    ): SerializedWorksheet {
        this.assertBuilding();
        try {
            const name = this.addSheetName(worksheet.name);
            const sheetNumber = this.sheets.length + 1;
            this.styles.registerStyles(styles, sheetNumber);
            this.mapSharedStrings(worksheet);

            const resources: WorksheetResources = {
                images: [],
                imageIds: new Map(),
                headerFooterImages: [],
                comments: [],
                table: options.table ? { ...options.table, name: `table${++this.tableCount}` } : undefined,
            };
            for (const image of options.images ?? []) {
                if (!resources.imageIds.has(image.id)) {
                    resources.imageIds.set(image.id, { index: resources.imageIds.size, type: image.imageType });
                }
                this.registerImage(image);
            }

            const xml = createXmlPart(
                worksheetFactory.getTemplate({
                    worksheet,
                    currentSheet: sheetNumber - 1,
                    config: options,
                    resources,
                    styles: this.styles,
                })
            );
            resources.images = resolveExcelImages(options.images, worksheet);
            for (const image of resources.headerFooterImages) {
                this.registerImage(image);
            }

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

    public getSheetNames(): string[] {
        return this.sheets.map((sheet) => sheet.name);
    }

    /** Preserves the legacy positional fallback for caller-edited worksheet XML. */
    public withSheetData(data: string[]): SerializedWorksheet[] {
        this.assertBuilding();
        if (data.length > this.sheets.length) {
            throw new WorkbookError('sheetData');
        }
        return data.map((xml, index) => {
            const sheet = { ...this.sheets[index], xml };
            this.sheets[index] = sheet;
            return sheet;
        });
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
        this.imageIds.clear();
        this.images.clear();
        this.styles.clear();
    }

    private registerImage(image: Pick<ExcelImage, 'id' | 'base64' | 'imageType'>): void {
        if (!this.images.has(image.id)) {
            this.images.set(image.id, image.base64);
            this.imageIds.set(image.id, { index: this.imageIds.size, type: image.imageType });
        }
    }

    private addSheetName(sheetName: string): string {
        const name = _escapeString(sheetName) || '';
        let suffix = 0;
        let candidate = name;
        while (this.sheetNames.has(candidate)) {
            candidate = `${name}_${++suffix}`;
        }
        this.sheetNames.add(candidate);
        return candidate;
    }

    private mapSharedStrings(worksheet: ExcelWorksheet): void {
        const strings = this.sharedStrings;
        for (const row of worksheet.table.rows) {
            for (const cell of row.cells) {
                const data = cell.data;
                if (data?.type !== 's' || data.value == null || data.value === '') {
                    continue;
                }
                const value = String(data.value);
                let index = strings.get(value);
                if (index === undefined) {
                    index = strings.size;
                    strings.set(value, index);
                }
                data.value = String(index);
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

export function createXlsxSharedStrings(strings: Map<string, number>): string {
    return createXmlPart(sharedStringsFactory.getTemplate(strings));
}

export function createXlsxCore(author: string): string {
    return createXmlPart(coreFactory.getTemplate(author));
}

export function createXlsxCustomProperties(metadata: ExcelCustomMetadata): string {
    return createXmlPart(customPropertiesFactory.getTemplate(metadata));
}

export function createXlsxContentTypes(
    sheets: SerializedWorksheet[],
    imageIds: ImageIdMap,
    hasCustomProperties?: boolean
): string {
    return createXmlPart(contentTypesFactory.getTemplate({ sheets, imageIds, hasCustomProperties }));
}

export function createXlsxRels(hasCustomProperties?: boolean): string {
    const relationships: ExcelRelationship[] = [
        {
            Id: 'rId1',
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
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
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties',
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
    const worksheets = new Array(sheetLen).fill(undefined).map((v, i) => ({
        Id: `rId${i + 1}`,
        Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet',
        Target: `worksheets/sheet${i + 1}.xml`,
    }));

    const rs = relationshipsFactory.getTemplate([
        ...worksheets,
        {
            Id: `rId${sheetLen + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme',
            Target: 'theme/theme1.xml',
        },
        {
            Id: `rId${sheetLen + 2}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
            Target: 'styles.xml',
        },
        {
            Id: `rId${sheetLen + 3}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings',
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

export function createXlsxDrawingRel(worksheetImageIds: ImageIdMap, workbookImageIds: ImageIdMap) {
    const XMLArr: ExcelRelationship[] = [];

    for (const [key, value] of worksheetImageIds) {
        const { index, type } = value;

        XMLArr.push({
            Id: `rId${index + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
            Target: `../media/image${workbookImageIds.get(key)!.index + 1}.${_normaliseImageExtension(type)}`,
        });
    }

    return createXmlPart(relationshipsFactory.getTemplate(XMLArr));
}

export function createXlsxVmlDrawing(images: HeaderFooterImagePlacement[]) {
    return createXmlPart(vmlDrawingFactory.getTemplate(images), true);
}

export function createXlsxNoteVmlDrawing(comments: WorksheetComment[]) {
    return createXmlPart(noteVmlDrawingFactory.getTemplate(comments), true);
}

export function createXlsxVmlDrawingRel(
    worksheetHeaderFooterImages: HeaderFooterImagePlacement[],
    workbookImageIds: ImageIdMap
) {
    const XMLArr: ExcelRelationship[] = [];

    for (let i = 0; i < worksheetHeaderFooterImages.length; i++) {
        const headerFooterImage = worksheetHeaderFooterImages[i];
        const workbookImage = workbookImageIds.get(headerFooterImage.id);

        if (!workbookImage) {
            continue;
        }

        const { index, type } = workbookImage;

        XMLArr.push({
            Id: `rId${i + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
            Target: `../media/image${index + 1}.${_normaliseImageExtension(type)}`,
        });
    }

    return createXmlPart(relationshipsFactory.getTemplate(XMLArr));
}

export function createXlsxRelationships({
    drawingIndex,
    noteVmlDrawingIndex,
    headerFooterVmlDrawingIndex,
    commentsIndex,
    tableName,
}: {
    drawingIndex?: number;
    noteVmlDrawingIndex?: number;
    headerFooterVmlDrawingIndex?: number;
    commentsIndex?: number;
    tableName?: string;
} = {}) {
    if (
        drawingIndex === undefined &&
        noteVmlDrawingIndex === undefined &&
        headerFooterVmlDrawingIndex === undefined &&
        commentsIndex === undefined &&
        tableName === undefined
    ) {
        return '';
    }

    const config = [];
    if (drawingIndex != null) {
        config.push({
            Id: `rId${config.length + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing',
            Target: `../drawings/drawing${drawingIndex + 1}.xml`,
        });
    }

    if (noteVmlDrawingIndex != null) {
        config.push({
            Id: `rId${config.length + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing',
            Target: `../drawings/vmlDrawing${noteVmlDrawingIndex + 1}.vml`,
        });
    }

    if (headerFooterVmlDrawingIndex != null) {
        config.push({
            Id: `rId${config.length + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing',
            Target: `../drawings/vmlDrawing${headerFooterVmlDrawingIndex + 1}.vml`,
        });
    }

    if (tableName != null) {
        config.push({
            Id: `rId${config.length + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/table',
            Target: `../tables/${tableName}.xml`,
        });
    }

    if (commentsIndex != null) {
        config.push({
            Id: `rId${config.length + 1}`,
            Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments',
            Target: `../comments${commentsIndex + 1}.xml`,
        });
    }

    const rs = relationshipsFactory.getTemplate(config);
    return createXmlPart(rs);
}
