import type { ExcelFactoryMode } from 'ag-grid-community';

import { Workbook } from './excelXlsxFactory';
import type { SerializedWorksheet } from './workbookTypes';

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
    if (!workbook.getSheets().length) {
        workbook.fail();
    } else if (legacyWorkbook === workbook) {
        // Preparation has not changed workbook resources; retain completed sheets without blocking normal exports.
        legacyFactoryMode = 'SINGLE_SHEET';
    }
}

export function getLegacyExcelSheets(workbook: Workbook, data: string[]): SerializedWorksheet[] {
    const sheets = workbook.getSheets();
    const byXml = new Map<string, SerializedWorksheet[]>();
    for (const sheet of sheets) {
        const matches = byXml.get(sheet.xml);
        if (matches) {
            matches.push(sheet);
        } else {
            byXml.set(sheet.xml, [sheet]);
        }
    }

    const selected: SerializedWorksheet[] = [];
    for (const xml of data) {
        const sheet = byXml.get(xml)?.shift();
        if (!sheet) {
            // Edited XML can equal another sheet's XML; only handles provide unambiguous identity.
            return workbook.withSheetData(data);
        }
        selected.push(sheet);
    }
    return selected;
}
