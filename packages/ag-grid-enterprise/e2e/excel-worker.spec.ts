import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import path from 'node:path';
import * as XLSX from 'xlsx';

test('generates a compressed workbook in a dedicated worker without a Grid', async ({ page }) => {
    const { outputFiles } = await build({
        stdin: {
            contents: `import { createReport, pivotFixture } from './test/workbookFixture';
                const book = createReport();
                book.addPivotReport(pivotFixture, [['A', true, 7], ['A', true, 2]]);
                book.writeCompressed().then(blob => postMessage(blob), error => postMessage(String(error)));`,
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
    const data = new Uint8Array(bytes);
    const report = XLSX.read(data, { type: 'array' });
    expect(report.SheetNames).toEqual(['Sales', 'Summary', 'Report', 'Data']);
    expect(report.Sheets.Report.B3.v).toBe(9);
    expect(report.Sheets.Data.C3.v).toBe(2);
    expect(report.Sheets.Sales.A2.v).toBe('North & West');
    expect(report.Sheets.Summary.A1.f).toBe('Sales!B2');

    const zip = XLSX.CFB.read(data, { type: 'array' });
    expect(zip.FullPaths).toEqual(
        expect.arrayContaining([
            'Root Entry/xl/worksheets/_rels/sheet1.xml.rels',
            'Root Entry/xl/tables/table1.xml',
            'Root Entry/xl/tables/table2.xml',
            'Root Entry/xl/pivotTables/pivotTable1.xml',
            'Root Entry/xl/pivotCache/pivotCacheDefinition1.xml',
            'Root Entry/xl/pivotCache/pivotCacheRecords1.xml',
            'Root Entry/xl/comments1.xml',
            'Root Entry/xl/drawings/vmlDrawing1.vml',
            'Root Entry/xl/drawings/drawing1.xml',
            'Root Entry/xl/drawings/_rels/drawing1.xml.rels',
            'Root Entry/xl/media/image1.png',
        ])
    );
});
