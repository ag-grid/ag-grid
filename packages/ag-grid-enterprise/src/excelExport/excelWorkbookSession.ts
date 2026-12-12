import type { ExcelFactoryMode } from 'ag-grid-community';

import { Workbook } from './excelXlsxFactory';
import { WorkbookError } from './workbookError';
import type { SerializedWorksheet, WorksheetResources, WorksheetSelection } from './workbookTypes';

// Only the legacy string-based API shares a session across Grid instances.
let legacyWorkbook: Workbook | undefined;
let legacyFactoryMode: ExcelFactoryMode = 'SINGLE_SHEET';

export function getExcelWorkbookSession(): Workbook {
    if (!legacyWorkbook) {
        legacyWorkbook = new Workbook(endExcelWorkbookSession);
        legacyFactoryMode = 'MULTI_SHEET';
    }
    return legacyWorkbook;
}

export function setExcelWorkbookFactoryMode(mode: ExcelFactoryMode): void {
    if (mode === 'MULTI_SHEET') {
        getExcelWorkbookSession();
    }
    // The legacy mode flag controls export guards; it does not own or cancel prepared sheets.
    legacyFactoryMode = mode;
}

export function getExcelWorkbookFactoryMode(): ExcelFactoryMode {
    return legacyFactoryMode;
}

export function isExcelWorkbookSessionActive(): boolean {
    return legacyWorkbook !== undefined;
}

export function endExcelWorkbookSession(workbook: Workbook): void {
    if (legacyWorkbook === workbook) {
        legacyWorkbook = undefined;
        legacyFactoryMode = 'SINGLE_SHEET';
    }
}

export function recoverExcelWorkbookSession(workbook: Workbook): void {
    if (legacyWorkbook !== workbook) {
        return;
    }
    if (!workbook.getSheetCount()) {
        workbook.fail();
    } else {
        // Preparation has not changed workbook resources; retain completed sheets without blocking normal exports.
        legacyFactoryMode = 'SINGLE_SHEET';
    }
}

function matchesWorksheetResources(xml: string, resources: WorksheetResources): boolean {
    // Scan overrides once, ignoring tag-like text in comments and CDATA.
    const referenceTags =
        /<!--.*?-->|<!\[CDATA\[.*?\]\]>|<(?:[\w.-]+:)?(worksheet|drawing|legacyDrawingHF|legacyDrawing|tablePart)(?=[\s/>])/gs;
    const references = new Set<string>();
    for (const [, tag] of xml.matchAll(referenceTags)) {
        if (tag) {
            references.add(tag);
        }
    }
    return (
        references.has('worksheet') &&
        references.has('tablePart') === !!resources.table &&
        references.has('legacyDrawing') === !!resources.comments.length &&
        references.has('drawing') === !!resources.images.length &&
        references.has('legacyDrawingHF') === !!resources.headerFooterImages.length
    );
}

function unwrapWorksheet(entry: unknown): string {
    // Some JavaScript callers collect each sheet in its own single-element array.
    const xml = Array.isArray(entry) && entry.length === 1 ? entry[0] : entry;
    if (typeof xml !== 'string') {
        throw new WorkbookError('sheetData');
    }
    return xml;
}

export function getLegacyExcelSheets(workbook: Workbook, input: unknown): WorksheetSelection {
    if (input == null || (Array.isArray(input) && !input.length)) {
        throw new WorkbookError('empty');
    }
    if (!Array.isArray(input) || input.length > workbook.getSheetCount()) {
        throw new WorkbookError('sheetData');
    }
    const sheets = workbook.getSheets();
    if (input.length === sheets.length && sheets.every((sheet, i) => sheet.xml === input[i])) {
        return { sheets };
    }

    const data = Array.from(input, unwrapWorksheet);
    const byXml = new Map<string, { sheets: SerializedWorksheet[]; next: number }>();
    for (const sheet of sheets) {
        const matches = byXml.get(sheet.xml);
        if (matches) {
            matches.sheets.push(sheet);
        } else {
            byXml.set(sheet.xml, { sheets: [sheet], next: 0 });
        }
    }

    const selected = new Array<SerializedWorksheet>(data.length);
    // An edit can equal another sheet's XML. Prefer that sheet's original slot in a tie.
    for (let i = 0; i < data.length; ++i) {
        const matches = byXml.get(data[i]);
        if (matches?.sheets.length === 1 && matches.sheets[0] === sheets[i]) {
            selected[i] = sheets[i];
            matches.next = 1;
        }
    }
    const edits: number[] = [];
    for (let i = 0; i < data.length; ++i) {
        if (selected[i]) {
            continue;
        }
        const matches = byXml.get(data[i]);
        if (matches && matches.next < matches.sheets.length) {
            selected[i] = matches.sheets[matches.next++];
        } else {
            edits.push(i);
        }
    }
    if (!edits.length) {
        return { sheets: selected };
    }

    // A single remaining sheet is unambiguous. For multiple edits retain preparation order
    // among the unmatched sheets, without replacing the handles validated by beginWrite.
    const reserved = new Set(selected);
    const remaining = sheets.filter((sheet) => !reserved.has(sheet));
    const xmlOverrides = new Map<SerializedWorksheet, string>();
    for (let i = 0; i < edits.length; ++i) {
        const index = edits[i];
        const sheet = remaining[i];
        const xml = data[index];
        if (!matchesWorksheetResources(xml, sheet.resources)) {
            throw new WorkbookError('sheetData');
        }
        selected[index] = sheet;
        xmlOverrides.set(sheet, xml);
    }
    return { sheets: selected, xmlOverrides };
}
