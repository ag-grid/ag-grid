import { resolveExcelImages } from './assets/excelImage';
import { createXmlPart } from './assets/xmlFactory';
import type { ImageResource, WorksheetImage } from './drawingTypes';
import { packageWorkbook } from './excelWorkbookWriter';
import { SharedStringTable } from './ooxml/sharedStrings';
import { Stylesheet } from './ooxml/styles/stylesheet';
import worksheetFactory, { getMergedCellsAndAddColumnGroups } from './ooxml/worksheet';
import type { PivotOptions, PivotReportInput, PivotScalar, PreparedPivot } from './pivotTable';
import { preparePivotReport, uniquePivotName } from './pivotTable';
import { WorkbookError } from './workbookError';
import type {
    ResolvedWorksheet,
    SerializedWorksheet,
    WorkbookOptions,
    WorksheetHandle,
    WorksheetOptions,
    WorksheetResources,
    WorksheetSelection,
} from './workbookTypes';
import type { WorksheetStyle } from './worksheetStyle';
import type { ZipContainer } from './zipContainer/zipContainer';

const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Owns one set of sheets and shared resources. A workbook can be written only once. */
export class Workbook {
    private readonly styles = new Stylesheet();
    private readonly sharedStrings = new SharedStringTable();
    private readonly mediaById = new Map<string, ImageResource[]>();
    private mediaCount = 0;
    private readonly sheets = new Map<WorksheetHandle, WorksheetResources>();
    private readonly sheetNames = new Set<string>();
    private readonly pivotNames = new Set<string>();
    private tableCount = 0;
    private state: 'building' | 'writing' | 'complete' | 'failed' = 'building';

    public constructor(private onClose?: (workbook: Workbook) => void) {}

    /** Registers the report and its source table together and returns both worksheet handles. */
    public addPivotReport(
        input: PivotReportInput,
        records: Iterable<readonly PivotScalar[]>,
        options: PivotOptions = {}
    ) {
        this.assertBuilding();
        return this.addPreparedPivotReport(preparePivotReport(input, records, options));
    }

    /** Takes ownership after the caller has resolved any drawings against the final report layout. */
    public addPreparedPivotReport({ report, source, styles, table, resource, options }: PreparedPivot) {
        const { config } = resource;
        const reportHandle = this.addOwnedWorksheet(styles, report, {
            ...options.report,
            frozenRowCount: config.freezeHeaders ? resource.headerRows : options.report?.frozenRowCount,
        });
        const sourceHandle = this.addOwnedWorksheet(styles, source, { ...options.source, table });
        const formats = resource.config.values.map((measure) =>
            measure.numberFormat ? this.styles.registerNumberFmt(measure.numberFormat) : 0
        );
        const sourceFormats = resource.config.fields.map(({ numberFormat }, fieldIndex) => {
            const { kind } = resource.fields[fieldIndex];
            if (numberFormat && (kind === 'number' || kind === 'date')) {
                return this.styles.registerNumberFmt(numberFormat);
            }
            return kind === 'date' ? 14 : 0;
        });
        this.sheets.get(reportHandle)!.pivot = {
            ...resource,
            name: uniquePivotName(config.name, this.pivotNames),
            source: sourceHandle,
            formats,
            sourceFormats,
        };
        return { report: reportHandle, source: sourceHandle };
    }

    /** Registers a copy of the worksheet so the caller can reuse its rows and columns. */
    public addWorksheet(
        styles: readonly WorksheetStyle[],
        worksheet: ResolvedWorksheet,
        options: WorksheetOptions = {}
    ): WorksheetHandle {
        return this.registerWorksheet(styles, worksheet, options, false);
    }

    /** Transfers fresh rows, cells and columns to avoid a second full copy during export. */
    public addOwnedWorksheet(
        styles: readonly WorksheetStyle[],
        worksheet: ResolvedWorksheet,
        options: WorksheetOptions
    ): WorksheetHandle {
        return this.registerWorksheet(styles, worksheet, options, true);
    }

    public getSheets(): WorksheetHandle[] {
        return Array.from(this.sheets.keys());
    }

    public getSheetCount(): number {
        return this.sheets.size;
    }

    /** Finalises the workbook synchronously, storing ZIP entries without compression. */
    public write(options: WorkbookOptions = {}, selection?: WorksheetSelection): Blob {
        const zip = this.prepareWrite(options, selection);
        try {
            const result = zip.getUncompressedZipFile(options.mimeType || XLSX_MIME_TYPE);
            this.close('complete');
            return result;
        } catch (error) {
            this.close('failed');
            throw error;
        }
    }

    /** Validates and packages the sheets synchronously before compressing the workbook asynchronously. */
    public writeCompressed(options: WorkbookOptions = {}, selection?: WorksheetSelection): Promise<Blob> {
        const zip = this.prepareWrite(options, selection);
        return this.compress(zip, options);
    }

    public dispose(): void {
        if (this.state !== 'building') {
            return;
        }
        this.close('failed');
    }

    private assertBuilding(): void {
        if (this.state === 'building') {
            return;
        }
        throw new WorkbookError('state', this.state);
    }

    private registerWorksheet(
        styles: readonly WorksheetStyle[],
        input: ResolvedWorksheet,
        options: WorksheetOptions,
        owned: boolean
    ): WorksheetHandle {
        this.assertBuilding();
        try {
            const worksheet = owned ? input : copyWorksheet(input);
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
                table: options.table
                    ? {
                          ...options.table,
                          columns: options.table.columns.slice(),
                          showFilterButtons: options.table.showFilterButtons.slice(),
                          rowRange: [...options.table.rowRange],
                          name: `table${++this.tableCount}`,
                      }
                    : undefined,
            };
            // outlines can extend the column list. Resolve placements against the final dimensions.
            const { rows, columns } = worksheet.table;
            const mergedCells = getMergedCellsAndAddColumnGroups(rows, columns, !!options.suppressColumnOutline);
            if (options.images?.length) {
                const indices = new Map<ImageResource, number>();
                for (const image of resolveExcelImages(options.images, worksheet)) {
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

            const handle = Object.freeze({ name, xml });
            this.sheets.set(handle, resources);
            return handle;
        } catch (error) {
            this.close('failed');
            throw error;
        }
    }

    private addSheetName(sheetName: string): string {
        const cleaned = sheetName.replace(/[\p{Cc}\\/:?*[\]]/gu, '_');
        const base = !cleaned.trim() || /^history$/i.test(cleaned) ? 'ag-grid' : cleaned;
        let suffix = 0;
        let candidate: string;
        do {
            const ending = suffix ? '_' + suffix : '';
            // reserve space for the suffix before XML escaping and never split a surrogate pair.
            const prefix = base.slice(0, 31 - ending.length).replace(/[\uD800-\uDBFF]$/, '');
            candidate = (prefix + ending).replace(/^'|'$/g, '_');
            suffix++;
        } while (this.sheetNames.has(candidate.toLowerCase()));
        this.sheetNames.add(candidate.toLowerCase());
        return candidate;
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

    private registerImage({
        id,
        base64,
        imageType,
    }: Pick<WorksheetImage, 'id' | 'base64' | 'imageType'>): ImageResource {
        // independent sheets can use the same local ID for different images.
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

    private prepareWrite(options: WorkbookOptions, selection?: WorksheetSelection): ZipContainer {
        this.assertBuilding();
        const selected = new Set<WorksheetHandle>();
        const sheets: SerializedWorksheet[] = [];
        for (const handle of selection?.sheets ?? this.sheets.keys()) {
            const resources = this.sheets.get(handle);
            if (!resources || selected.has(handle)) {
                throw new WorkbookError('sheetSelection');
            }
            selected.add(handle);
            sheets.push({ handle, resources });
        }
        if (selection?.xmlOverrides) {
            for (const handle of selection.xmlOverrides.keys()) {
                if (!selected.has(handle)) {
                    throw new WorkbookError('sheetSelection');
                }
            }
        }
        // invalid selections can be retried until packaging starts consuming workbook resources.
        this.state = 'writing';
        try {
            const zip = packageWorkbook(
                sheets,
                selection?.xmlOverrides,
                this.styles,
                this.sharedStrings,
                sheets.length < this.sheets.size,
                options
            );
            this.releaseResources();
            return zip;
        } catch (error) {
            this.close('failed');
            throw error;
        }
    }

    private async compress(zip: ZipContainer, options: WorkbookOptions): Promise<Blob> {
        try {
            const result = await zip.getZipFile(options.mimeType || XLSX_MIME_TYPE);
            this.close('complete');
            return result;
        } catch (error) {
            this.close('failed');
            throw error;
        }
    }

    private close(state: 'complete' | 'failed'): void {
        this.state = state;
        this.releaseResources();
        const onClose = this.onClose;
        this.onClose = undefined;
        onClose?.(this);
    }

    private releaseResources(): void {
        this.sheets.clear();
        this.sheetNames.clear();
        this.pivotNames.clear();
        this.sharedStrings.clear();
        this.mediaById.clear();
        this.styles.clear();
    }
}

function copyWorksheet({ name, table }: ResolvedWorksheet): ResolvedWorksheet {
    return {
        name,
        table: {
            columns: table.columns.map((column) => ({ ...column })),
            rows: table.rows.map((row) => ({
                ...row,
                cells: row.cells.map((cell) => ({ ...cell, data: cell.data && { ...cell.data } })),
            })),
        },
    };
}
