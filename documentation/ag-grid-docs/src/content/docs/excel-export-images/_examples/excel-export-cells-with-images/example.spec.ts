import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';
import { readFile } from 'node:fs/promises';
import XLSX from 'xlsx';

test.agExample(import.meta, () => {
    test.eachFramework('Grid renders the olympic data', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        // Rows with a null country are filtered out (createBase64FlagsFromResponse).
        // Filtered row 0: Natalie Coughlin, total 6.
        await expect(agIdFor.cell('0', 'athlete')).toContainText('Natalie Coughlin');
        await expect(agIdFor.cell('0', 'total')).toContainText('6');
        // Filtered row 1: Alicia Coutts, total 5.
        await expect(agIdFor.cell('1', 'athlete')).toContainText('Alicia Coutts');
    });

    test.eachFramework('Sorting by athlete reorders the rows', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        // Alicia Coutts (filtered row 1) is alphabetically first and unique.
        const alicia = agIdFor.rowNode('1');
        await expect(alicia).not.toHaveAttribute('row-index', '0');

        await agIdFor.headerCell('athlete').click(); // ascending
        await expect(alicia).toHaveAttribute('row-index', '0');
    });

    for (const [positioning, editAs] of [
        ['fixed', 'absolute'],
        ['move', 'oneCell'],
        ['moveAndResize', 'twoCell'],
    ] as const) {
        test.eachFramework(`Exports images with ${positioning} positioning`, async ({ agIdFor, page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);
            await expect(agIdFor.cell('0', 'athlete')).toContainText('Natalie Coughlin');

            const positioningSelect = page.getByLabel('Image positioning', { exact: true });
            await expect(positioningSelect).toHaveValue('fixed');
            await positioningSelect.selectOption(positioning);

            const [download] = await Promise.all([
                page.waitForEvent('download'),
                page.getByRole('button', { name: 'Export to Excel', exact: true }).click(),
            ]);
            expect(download.suggestedFilename()).toBe('export.xlsx');
            const downloadPath = await download.path();
            if (!downloadPath) {
                throw new Error(`Expected the ${positioning} export to create a downloadable file.`);
            }

            const zip = XLSX.CFB.read(await readFile(downloadPath), { type: 'buffer' });
            const drawingXml = new TextDecoder().decode(XLSX.CFB.find(zip, '/xl/drawings/drawing1.xml').content);
            const anchors = await page.evaluate((xml) => {
                const doc = new DOMParser().parseFromString(xml, 'application/xml');
                const drawingNamespace = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
                const imageNamespace = 'http://schemas.openxmlformats.org/drawingml/2006/main';
                const relationshipNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

                return Array.from(doc.getElementsByTagNameNS(drawingNamespace, 'twoCellAnchor'), (anchor) => {
                    const from = anchor.getElementsByTagNameNS(drawingNamespace, 'from')[0];
                    const blip = anchor.getElementsByTagNameNS(imageNamespace, 'blip')[0];
                    const extent = anchor.getElementsByTagNameNS(imageNamespace, 'ext')[0];
                    return {
                        editAs: anchor.getAttribute('editAs'),
                        column: Number(from.getElementsByTagNameNS(drawingNamespace, 'col')[0].textContent),
                        row: Number(from.getElementsByTagNameNS(drawingNamespace, 'row')[0].textContent),
                        width: Number(extent.getAttribute('cx')),
                        height: Number(extent.getAttribute('cy')),
                        image: blip.getAttributeNS(relationshipNamespace, 'embed'),
                    };
                });
            }, drawingXml);

            // The data contains 27 rows with a country, sharing nine flag images.
            expect(anchors).toHaveLength(27);
            for (const anchor of anchors) {
                // Drawing dimensions use 9,525 EMUs per pixel.
                expect(anchor).toMatchObject({ editAs, column: 0, width: 20 * 9525, height: 11 * 9525 });
                expect(anchor.image).toBeTruthy();
            }
            expect(anchors.map((anchor) => anchor.row)).toEqual(Array.from({ length: 27 }, (_, index) => index + 1));
            expect(new Set(anchors.map((anchor) => anchor.image)).size).toBe(9);
            expect(zip.FullPaths.filter((path: string) => /\/xl\/media\/image\d+\.png$/.test(path))).toHaveLength(9);
        });
    }
});
