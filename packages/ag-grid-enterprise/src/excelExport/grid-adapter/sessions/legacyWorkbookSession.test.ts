// @vitest-environment node
import { Workbook } from '../../core/workbook';
import { legacySheetAdapter } from '../adapters/legacySheetAdapter';
import { legacyWorkbookSession } from './legacyWorkbookSession';

describe('legacy Excel workbook session', () => {
    afterEach(() => {
        if (legacyWorkbookSession.isActive()) {
            legacyWorkbookSession.prepare().dispose();
        }
    });

    test.each(['comment', 'element'])('handles a note reference in a %s on a sheet with header images', (kind) => {
        const workbook = legacyWorkbookSession.prepare();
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
        const selection = legacySheetAdapter.adapt({ sheets: workbook.getSheets(), data: [xml] });
        expect(selection.xmlOverrides?.get(sheet)).toBe(xml);
        if (kind === 'comment') {
            expect(workbook.write({}, selection)).toBeInstanceOf(Blob);
        } else {
            expect(() => workbook.write({}, selection)).toThrow('sheetData');
        }
        expect(legacyWorkbookSession.isActive()).toBe(false);
    });

    test('switching modes does not cancel or replace a session', () => {
        expect(legacyWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        legacyWorkbookSession.setFactoryMode('SINGLE_SHEET');
        expect(legacyWorkbookSession.isActive()).toBe(false);
        legacyWorkbookSession.setFactoryMode('MULTI_SHEET');
        const workbook = legacyWorkbookSession.prepare();
        legacyWorkbookSession.setFactoryMode('SINGLE_SHEET');
        expect(legacyWorkbookSession.isActive()).toBe(true);
        expect(legacyWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        legacyWorkbookSession.setFactoryMode('MULTI_SHEET');
        expect(legacyWorkbookSession.prepare()).toBe(workbook);
        expect(legacyWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
        workbook.dispose();
        expect(legacyWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        expect(legacyWorkbookSession.isActive()).toBe(false);
    });

    test.each([false, true])('ends after direct writing completes (compressed: %s)', async (compressed) => {
        const workbook = legacyWorkbookSession.prepare();
        workbook.addWorksheet([], { name: 'Sheet', table: { columns: [], rows: [] } });

        const result = compressed ? await workbook.writeCompressed() : workbook.write();

        expect(result).toBeInstanceOf(Blob);
        expect(legacyWorkbookSession.isActive()).toBe(false);
        expect(legacyWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        expect(legacyWorkbookSession.prepare()).not.toBe(workbook);
    });

    test.each([false, true])(
        'ends after asynchronous writing fails without clearing a replacement (replacement: %s)',
        async (replaceSession) => {
            const workbook = legacyWorkbookSession.prepare();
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
            const output = workbook.writeCompressed();
            let replacement: Workbook | undefined;
            if (replaceSession) {
                legacyWorkbookSession.finish(workbook);
                replacement = legacyWorkbookSession.prepare();
            }

            await expect(output).rejects.toThrow();

            expect(legacyWorkbookSession.isActive()).toBe(replaceSession);
            expect(legacyWorkbookSession.getFactoryMode()).toBe(replaceSession ? 'MULTI_SHEET' : 'SINGLE_SHEET');
            if (replacement) {
                expect(legacyWorkbookSession.prepare()).toBe(replacement);
            }
        }
    );

    test('late asynchronous completion does not end a replacement session', async () => {
        const workbook = legacyWorkbookSession.prepare();
        workbook.addWorksheet([], { name: 'Sheet', table: { columns: [], rows: [] } });
        const output = workbook.writeCompressed();
        legacyWorkbookSession.finish(workbook);
        const replacement = legacyWorkbookSession.prepare();

        await expect(output).resolves.toBeInstanceOf(Blob);

        expect(legacyWorkbookSession.isActive()).toBe(true);
        expect(legacyWorkbookSession.prepare()).toBe(replacement);
        expect(legacyWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
    });

    test('preparation recovery cannot reset a replacement session', () => {
        const previous = legacyWorkbookSession.prepare();
        previous.addWorksheet([], { name: 'Previous', table: { columns: [], rows: [] } });
        legacyWorkbookSession.finish(previous);
        const replacement = legacyWorkbookSession.prepare();

        legacyWorkbookSession.recover(previous);

        expect(previous.getSheets().map((sheet) => sheet.name)).toEqual(['Previous']);
        expect(legacyWorkbookSession.prepare()).toBe(replacement);
        expect(legacyWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
        previous.dispose();
        legacyWorkbookSession.recover(previous);
        expect(legacyWorkbookSession.prepare()).toBe(replacement);
        expect(legacyWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
    });

    test.each(['write', 'dispose'] as const)('an independent workbook cannot end the session on %s', (action) => {
        const session = legacyWorkbookSession.prepare();

        const other = new Workbook();
        other.addWorksheet([], { name: 'Other', table: { columns: [], rows: [] } });
        other[action]();

        expect(legacyWorkbookSession.isActive()).toBe(true);
        expect(legacyWorkbookSession.prepare()).toBe(session);
    });
});
