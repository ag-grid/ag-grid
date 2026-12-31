// @vitest-environment node
import { Workbook } from '../../core/workbook';
import { worksheetSelectionAdapter } from '../adapters/worksheetSelectionAdapter';
import { sharedWorkbookSession } from './sharedWorkbookSession';

describe('shared Excel workbook session', () => {
    afterEach(() => {
        if (!sharedWorkbookSession.isActive()) {
            return;
        }
        sharedWorkbookSession.prepare().dispose();
    });

    test.each(['comment', 'element'])('handles a note reference in a %s on a sheet with header images', (kind) => {
        const workbook = sharedWorkbookSession.prepare();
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
        const selection = worksheetSelectionAdapter.adapt({ sheets: workbook.getSheets(), data: [xml] });
        expect(selection.xmlOverrides?.get(sheet)).toBe(xml);
        if (kind === 'comment') {
            expect(workbook.write({}, selection)).toBeInstanceOf(Blob);
        } else {
            expect(() => workbook.write({}, selection)).toThrow('sheetData');
        }
        expect(sharedWorkbookSession.isActive()).toBe(false);
    });

    test('switching modes does not cancel or replace a session', () => {
        expect(sharedWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        sharedWorkbookSession.setFactoryMode('SINGLE_SHEET');
        expect(sharedWorkbookSession.isActive()).toBe(false);
        sharedWorkbookSession.setFactoryMode('MULTI_SHEET');
        const workbook = sharedWorkbookSession.prepare();
        sharedWorkbookSession.setFactoryMode('SINGLE_SHEET');
        expect(sharedWorkbookSession.isActive()).toBe(true);
        expect(sharedWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        sharedWorkbookSession.setFactoryMode('MULTI_SHEET');
        expect(sharedWorkbookSession.prepare()).toBe(workbook);
        expect(sharedWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
        workbook.dispose();
        expect(sharedWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        expect(sharedWorkbookSession.isActive()).toBe(false);
    });

    test.each([false, true])('ends after direct writing completes (compressed: %s)', async (compressed) => {
        const workbook = sharedWorkbookSession.prepare();
        workbook.addWorksheet([], { name: 'Sheet', table: { columns: [], rows: [] } });

        const result = compressed ? await workbook.writeCompressed() : workbook.write();

        expect(result).toBeInstanceOf(Blob);
        expect(sharedWorkbookSession.isActive()).toBe(false);
        expect(sharedWorkbookSession.getFactoryMode()).toBe('SINGLE_SHEET');
        expect(sharedWorkbookSession.prepare()).not.toBe(workbook);
    });

    test.each([false, true])(
        'ends after asynchronous writing fails without clearing a replacement (replacement: %s)',
        async (replaceSession) => {
            const workbook = sharedWorkbookSession.prepare();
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
                sharedWorkbookSession.finish(workbook);
                replacement = sharedWorkbookSession.prepare();
            }

            await expect(output).rejects.toThrow();

            expect(sharedWorkbookSession.isActive()).toBe(replaceSession);
            expect(sharedWorkbookSession.getFactoryMode()).toBe(replaceSession ? 'MULTI_SHEET' : 'SINGLE_SHEET');
            if (replacement) {
                expect(sharedWorkbookSession.prepare()).toBe(replacement);
            }
        }
    );

    test('late asynchronous completion does not end a replacement session', async () => {
        const workbook = sharedWorkbookSession.prepare();
        workbook.addWorksheet([], { name: 'Sheet', table: { columns: [], rows: [] } });
        const output = workbook.writeCompressed();
        sharedWorkbookSession.finish(workbook);
        const replacement = sharedWorkbookSession.prepare();

        await expect(output).resolves.toBeInstanceOf(Blob);

        expect(sharedWorkbookSession.isActive()).toBe(true);
        expect(sharedWorkbookSession.prepare()).toBe(replacement);
        expect(sharedWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
    });

    test('preparation recovery cannot reset a replacement session', () => {
        const previous = sharedWorkbookSession.prepare();
        previous.addWorksheet([], { name: 'Previous', table: { columns: [], rows: [] } });
        sharedWorkbookSession.finish(previous);
        const replacement = sharedWorkbookSession.prepare();

        sharedWorkbookSession.recover(previous);

        expect(previous.getSheets().map((sheet) => sheet.name)).toEqual(['Previous']);
        expect(sharedWorkbookSession.prepare()).toBe(replacement);
        expect(sharedWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
        previous.dispose();
        sharedWorkbookSession.recover(previous);
        expect(sharedWorkbookSession.prepare()).toBe(replacement);
        expect(sharedWorkbookSession.getFactoryMode()).toBe('MULTI_SHEET');
    });

    test.each(['write', 'dispose'] as const)('an independent workbook cannot end the session on %s', (action) => {
        const session = sharedWorkbookSession.prepare();

        const other = new Workbook();
        other.addWorksheet([], { name: 'Other', table: { columns: [], rows: [] } });
        other[action]();

        expect(sharedWorkbookSession.isActive()).toBe(true);
        expect(sharedWorkbookSession.prepare()).toBe(session);
    });
});
