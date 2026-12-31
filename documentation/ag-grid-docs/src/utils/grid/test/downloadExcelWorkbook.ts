import type { Page } from '@playwright/test';
import { ensureGridReady, expect, waitForGridContent } from '@utils/grid/test-utils';
import { readFile } from 'node:fs/promises';
import XLSX from 'xlsx';

export async function downloadExcelWorkbook(page: Page, buttonName: string) {
    await ensureGridReady(page);
    await waitForGridContent(page);

    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: buttonName, exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('export.xlsx');
    const downloadPath = await download.path();
    if (!downloadPath) {
        throw new Error(`Expected ${buttonName} to create a downloadable file.`);
    }

    const data = await readFile(downloadPath);
    const workbook = XLSX.read(data, { type: 'buffer', cellStyles: true, cellNF: true });
    const zip = XLSX.CFB.read(data, { type: 'buffer' });
    const rows = (sheetName: string) =>
        XLSX.utils.sheet_to_json<(string | number | null)[]>(workbook.Sheets[sheetName], { header: 1, defval: null });
    const readXml = (path: string) => new TextDecoder().decode(XLSX.CFB.find(zip, path).content);
    const readAttributes = (path: string, selector = ':root') =>
        page.evaluate(
            ({ xml, selector }) => {
                const element = new DOMParser().parseFromString(xml, 'application/xml').querySelector(selector)!;
                return Object.fromEntries(Array.from(element.attributes, ({ name, value }) => [name, value]));
            },
            { xml: readXml(path), selector }
        );

    return { sheetNames: workbook.SheetNames, sheets: workbook.Sheets, rows, zip, readXml, readAttributes };
}
