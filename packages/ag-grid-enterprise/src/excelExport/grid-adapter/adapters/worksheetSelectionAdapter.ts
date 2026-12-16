import { WorkbookError } from '../../core/workbookError';
import type { WorksheetHandle, WorksheetSelection } from '../../core/workbookTypes';
import type { ExcelAdapter } from '../gridAdapterTypes';

interface WorksheetSelectionInput {
    sheets: readonly WorksheetHandle[];
    data: unknown;
}

/** Matches worksheet XML to its original resources, reserving exact matches before assigning edited sheets. */
export const worksheetSelectionAdapter: ExcelAdapter<WorksheetSelectionInput, WorksheetSelection> = {
    adapt({ sheets, data: input }) {
        if (input == null || (Array.isArray(input) && !input.length)) {
            throw new WorkbookError('empty');
        }
        if (!Array.isArray(input) || input.length > sheets.length) {
            throw new WorkbookError('sheetData');
        }
        if (input.length === sheets.length && sheets.every((sheet, sheetIndex) => sheet.xml === input[sheetIndex])) {
            return { sheets };
        }

        const data = Array.from(input, unwrapWorksheet);
        const byXml = new Map<string, { sheets: WorksheetHandle[]; next: number }>();
        for (const sheet of sheets) {
            const matches = byXml.get(sheet.xml);
            if (matches) {
                matches.sheets.push(sheet);
            } else {
                byXml.set(sheet.xml, { sheets: [sheet], next: 0 });
            }
        }

        const selected = new Array<WorksheetHandle>(data.length);
        // an edit can equal another sheet's XML. Prefer that sheet's original slot in a tie.
        for (let i = 0; i < data.length; i++) {
            const matches = byXml.get(data[i]);
            if (matches?.sheets.length === 1 && matches.sheets[0] === sheets[i]) {
                selected[i] = sheets[i];
                matches.next = 1;
            }
        }
        const edits: number[] = [];
        for (let i = 0; i < data.length; i++) {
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

        // where edits are ambiguous, retain preparation order among the unmatched handles.
        const reserved = new Set(selected);
        const remaining = sheets.filter((sheet) => !reserved.has(sheet));
        const xmlOverrides = new Map<WorksheetHandle, string>();
        for (let i = 0; i < edits.length; i++) {
            const index = edits[i];
            const sheet = remaining[i];
            const xml = data[index];
            selected[index] = sheet;
            xmlOverrides.set(sheet, xml);
        }
        return { sheets: selected, xmlOverrides };
    },
};

function unwrapWorksheet(entry: unknown): string {
    // some JavaScript callers collect each sheet in its own single-element array.
    const xml = Array.isArray(entry) && entry.length === 1 ? entry[0] : entry;
    if (typeof xml !== 'string') {
        throw new WorkbookError('sheetData');
    }
    return xml;
}
