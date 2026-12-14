// @vitest-environment node
import { getWorkbookAsExcel, getWorkbookAsExcelCompressed } from '../core/excelWorkbookWriter';
import { Workbook } from '../core/excelXlsxFactory';
import {
    endExcelWorkbookSession,
    getExcelWorkbookFactoryMode,
    getExcelWorkbookSession,
    getLegacyExcelSheets,
    isExcelWorkbookSessionActive,
    recoverExcelWorkbookSession,
    setExcelWorkbookFactoryMode,
} from './excelWorkbookSession';

describe('legacy Excel workbook session', () => {
    afterEach(() => endExcelWorkbookSession(getExcelWorkbookSession()));

    test.each(['comment', 'element'])('handles a note reference in a %s on a sheet with header images', (kind) => {
        const workbook = getExcelWorkbookSession();
        const image = {
            id: 'header',
            imageType: 'png' as const,
            base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
            width: 20,
            height: 12,
            brightness: 50,
            contrast: 50,
        };
        const sheet = workbook.addWorksheet(
            [],
            { name: 'Header', table: { columns: [], rows: [] } },
            {
                headerFooterConfig: { all: { header: [{ value: '&[Picture]', image }] } },
            }
        );
        const edited = sheet.xml.replace('</worksheet>', '<!--\n<legacyDrawing/>\n--></worksheet>');
        const xml = kind === 'comment' ? edited : edited.replace('legacyDrawingHF', 'legacyDrawing');
        const selection = getLegacyExcelSheets(workbook, [xml]);
        expect(selection.xmlOverrides?.get(sheet)).toBe(xml);
        if (kind === 'comment') {
            expect(getWorkbookAsExcel(workbook, {}, selection)).toBeInstanceOf(Blob);
        } else {
            expect(() => getWorkbookAsExcel(workbook, {}, selection)).toThrow('sheetData');
        }
        expect(isExcelWorkbookSessionActive()).toBe(false);
    });

    test('switching modes does not cancel or replace a session', () => {
        expect(getExcelWorkbookFactoryMode()).toBe('SINGLE_SHEET');
        setExcelWorkbookFactoryMode('SINGLE_SHEET');
        expect(isExcelWorkbookSessionActive()).toBe(false);
        setExcelWorkbookFactoryMode('MULTI_SHEET');
        const workbook = getExcelWorkbookSession();
        setExcelWorkbookFactoryMode('SINGLE_SHEET');
        expect(isExcelWorkbookSessionActive()).toBe(true);
        expect(getExcelWorkbookFactoryMode()).toBe('SINGLE_SHEET');
        setExcelWorkbookFactoryMode('MULTI_SHEET');
        expect(getExcelWorkbookSession()).toBe(workbook);
        expect(getExcelWorkbookFactoryMode()).toBe('MULTI_SHEET');
        workbook.fail();
        expect(getExcelWorkbookFactoryMode()).toBe('SINGLE_SHEET');
        expect(isExcelWorkbookSessionActive()).toBe(false);
    });

    test.each([false, true])('ends after direct writing completes (compressed: %s)', async (compressed) => {
        const workbook = getExcelWorkbookSession();
        workbook.addWorksheet([], { name: 'Sheet', table: { columns: [], rows: [] } });

        const result = compressed ? await getWorkbookAsExcelCompressed(workbook) : getWorkbookAsExcel(workbook);

        expect(result).toBeInstanceOf(Blob);
        expect(isExcelWorkbookSessionActive()).toBe(false);
        expect(getExcelWorkbookFactoryMode()).toBe('SINGLE_SHEET');
        expect(getExcelWorkbookSession()).not.toBe(workbook);
    });

    test.each([false, true])(
        'ends after asynchronous writing fails without clearing a replacement (replacement: %s)',
        async (replaceSession) => {
            const workbook = getExcelWorkbookSession();
            workbook.addWorksheet(
                [],
                {
                    name: 'Failed',
                    table: { columns: [{ width: 100 }], rows: [{ cells: [{ data: { type: 's', value: 'Value' } }] }] },
                },
                {
                    images: [
                        {
                            id: 'invalid-image',
                            imageType: 'png',
                            base64: 'data:image/png;base64,%%%',
                            width: 1,
                            height: 1,
                            position: { row: 1, column: 1 },
                        },
                    ],
                }
            );
            const output = getWorkbookAsExcelCompressed(workbook);
            let replacement: Workbook | undefined;
            if (replaceSession) {
                endExcelWorkbookSession(workbook);
                replacement = getExcelWorkbookSession();
            }

            await expect(output).rejects.toThrow();

            expect(isExcelWorkbookSessionActive()).toBe(replaceSession);
            expect(getExcelWorkbookFactoryMode()).toBe(replaceSession ? 'MULTI_SHEET' : 'SINGLE_SHEET');
            if (replacement) {
                expect(getExcelWorkbookSession()).toBe(replacement);
            }
        }
    );

    test('late asynchronous completion does not end a replacement session', async () => {
        const workbook = getExcelWorkbookSession();
        workbook.addWorksheet([], { name: 'Sheet', table: { columns: [], rows: [] } });
        const output = getWorkbookAsExcelCompressed(workbook);
        endExcelWorkbookSession(workbook);
        const replacement = getExcelWorkbookSession();

        await expect(output).resolves.toBeInstanceOf(Blob);

        expect(isExcelWorkbookSessionActive()).toBe(true);
        expect(getExcelWorkbookSession()).toBe(replacement);
        expect(getExcelWorkbookFactoryMode()).toBe('MULTI_SHEET');
    });

    test('preparation recovery cannot reset a replacement session', () => {
        const previous = getExcelWorkbookSession();
        previous.addWorksheet([], { name: 'Previous', table: { columns: [], rows: [] } });
        endExcelWorkbookSession(previous);
        const replacement = getExcelWorkbookSession();

        recoverExcelWorkbookSession(previous);

        expect(previous.getSheets().map((sheet) => sheet.name)).toEqual(['Previous']);
        expect(getExcelWorkbookSession()).toBe(replacement);
        expect(getExcelWorkbookFactoryMode()).toBe('MULTI_SHEET');
        previous.fail();
        recoverExcelWorkbookSession(previous);
        expect(getExcelWorkbookSession()).toBe(replacement);
        expect(getExcelWorkbookFactoryMode()).toBe('MULTI_SHEET');
    });

    test.each(['complete', 'fail'] as const)('an independent workbook cannot end the session on %s', (action) => {
        const session = getExcelWorkbookSession();

        new Workbook()[action]();

        expect(isExcelWorkbookSessionActive()).toBe(true);
        expect(getExcelWorkbookSession()).toBe(session);
    });
});
