import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import path from 'node:path';
import * as XLSX from 'xlsx';

test('generates a compressed workbook in a dedicated worker without a Grid', async ({ page }) => {
    const { outputFiles } = await build({
        stdin: {
            contents: `import { createReport } from './test/workbookFixture';
                createReport().writeCompressed().then(blob => postMessage(blob), error => postMessage(String(error)));`,
            resolveDir: path.resolve(__dirname, '../src/excelExport/core'),
        },
        tsconfig: path.resolve(__dirname, '../tsconfig.excel.worker.json'),
        bundle: true,
        platform: 'neutral',
        write: false,
    });
    const bytes = await page.evaluate(async (code) => {
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        const worker = new Worker(url);
        try {
            const blob = await new Promise<Blob>((resolve, reject) => {
                worker.onmessage = ({ data }) => (data instanceof Blob ? resolve(data) : reject(new Error(data)));
                worker.onerror = (event) => reject(new Error(event.message));
            });
            return Array.from(new Uint8Array(await blob.arrayBuffer()));
        } finally {
            worker.terminate();
            URL.revokeObjectURL(url);
        }
    }, outputFiles[0].text);
    const report = XLSX.read(new Uint8Array(bytes), { type: 'array' });
    expect(report.SheetNames).toEqual(['Sales', 'Summary']);
    expect(report.Sheets.Sales.A2.v).toBe('North & West');
    expect(report.Sheets.Summary.A1.f).toBe('Sales!B2');
});
