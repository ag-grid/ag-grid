import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager, clipboardUtils, waitForEvent } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { CellSelectionModule, ClipboardModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, DST_TIMES, TO_STRING_ZONE, local } from '../../date-lock-in-utils';
import { describeInTimezones } from '../../timezone-test-utils';

describeInTimezones('date lock-in: clipboard copy', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, ClipboardModule, CellSelectionModule],
    });

    beforeEach(() => clipboardUtils.init());
    afterEach(() => {
        gridsManager.reset();
        clipboardUtils.reset();
    });

    async function copyRow(api: GridApi, rowIndex: number, columns: string[] = [...DATE_TYPES]): Promise<void> {
        clipboardUtils.setText('');
        api.clearCellSelection();
        api.addCellRange({ rowStartIndex: rowIndex, rowEndIndex: rowIndex, columns });
        api.copyToClipboard();
        await waitFor(() => expect(clipboardUtils.getText()).not.toBe(''));
    }

    async function pasteAt(api: GridApi, rowIndex: number, column: string): Promise<void> {
        api.clearCellSelection();
        api.setFocusedCell(rowIndex, column);
        const pasteEnd = waitForEvent('pasteEnd', api);
        api.pasteFromClipboard();
        await pasteEnd;
    }

    /** 10 Oct 2020 23:30:15.500 local time. */
    function withMilliseconds(): Date {
        const date = local(2020, 10, 10, 23, 30, 15);
        date.setMilliseconds(500);
        return date;
    }

    /** The text copied for `withMilliseconds()`. */
    const LOSSLESS_TEXT = `2020-10-10T23:30:15.500${TO_STRING_ZONE[timezone].replace(/^GMT(...)(..).*$/, '$1:$2')}`;

    test('with useValueFormatterForExport false, copies Dates as local ISO text', async () => {
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: DATE_TYPES.map((type) => ({
                field: type,
                cellDataType: type,
                useValueFormatterForExport: false,
            })),
            rowData: [
                {
                    date: local(2020, 10, 10),
                    dateString: DATE_STRINGS.dateOnly,
                    dateTime: local(2020, 10, 10, 23, 30, 15),
                    dateTimeString: DATE_STRINGS.positiveOffset,
                },
            ],
        });

        await copyRow(api, 0);

        expect(clipboardUtils.getText()).toBe(
            ['2020-10-10', DATE_STRINGS.dateOnly, '2020-10-10T23:30:15', DATE_STRINGS.positiveOffset].join('\t')
        );
    });

    test('preserves the original values across copy and paste', async () => {
        const withMs = withMilliseconds();
        const dst = DST_TIMES[timezone];
        const rows: Record<string, unknown>[] = [
            {
                date: withMs,
                dateString: DATE_STRINGS.dateOnly,
                dateTime: withMs,
                dateTimeString: DATE_STRINGS.positiveOffset,
            },
            {
                date: local(2020, 10, 10),
                dateString: DATE_STRINGS.dateOnly,
                dateTime: local(2020, 10, 10),
                dateTimeString: DATE_STRINGS.milliseconds,
            },
        ];
        if (dst) {
            // The second occurrence of the repeated hour: one hour after the first.
            const second = new Date(new Date(dst.overlap).getTime() + 3_600_000);
            rows.push({
                date: second,
                dateString: dst.gap.slice(0, 10),
                dateTime: second,
                dateTimeString: dst.overlap,
            });
        }
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: rows.map((row) => ({ ...row })),
        });

        for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            await copyRow(api, rowIndex);
            await pasteAt(api, rowIndex, 'date');
        }
        const pastedBack = rows.map((_, rowIndex) => api.getDisplayedRowAtIndex(rowIndex)!.data);

        // Columns in order: date, dateString, dateTime, dateTimeString.
        expect(pastedBack).toEqual(rows);
    });

    test('adds milliseconds and the offset only to Dates whose text would not paste back', async () => {
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: ['date', 'dateTime'].map((type) => ({ field: type, cellDataType: type })),
            rowData: [
                { date: local(2020, 10, 10), dateTime: local(2020, 10, 10, 23, 30, 15) },
                { date: withMilliseconds(), dateTime: withMilliseconds() },
                { date: null, dateTime: new Date(Number.NaN) },
            ],
        });

        const copied: string[] = [];
        for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
            await copyRow(api, rowIndex, ['date', 'dateTime']);
            copied.push(clipboardUtils.getText());
        }

        expect(copied).toEqual([
            '2020-10-10\t2020-10-10T23:30:15',
            `${LOSSLESS_TEXT}\t${LOSSLESS_TEXT}`,
            '\tInvalid Date',
        ]);
    });

    test.each<[string, ColDef, GridOptions]>([
        ['a custom valueFormatter', { valueFormatter: () => '2020-10-10' }, {}],
        ['a custom valueParser', { valueParser: ({ newValue }) => newValue }, {}],
        ['useValueFormatterForExport false', { useValueFormatterForExport: false }, {}],
        ['useValueParserForImport false', { useValueParserForImport: false }, {}],
        ['processCellFromClipboard', {}, { processCellFromClipboard: ({ value }) => value }],
    ])('copies the displayed text with %s', async (_, colDef, gridOptions) => {
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: [{ field: 'date', cellDataType: 'date', ...colDef }],
            rowData: [{ date: withMilliseconds() }],
            ...gridOptions,
        });

        await copyRow(api, 0, ['date']);

        expect(clipboardUtils.getText()).toBe('2020-10-10');
    });

    test('a custom valueParser receives the copied text of another date column', async () => {
        const valueParser = vi.fn(() => local(2000, 1, 1));
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: [
                { field: 'source', cellDataType: 'dateTime' },
                { field: 'target', cellDataType: 'dateTime', editable: true, valueParser },
            ],
            rowData: [{ source: withMilliseconds(), target: null }],
        });

        await copyRow(api, 0, ['source']);
        await pasteAt(api, 0, 'target');

        expect(valueParser).toHaveBeenCalledWith(expect.objectContaining({ newValue: LOSSLESS_TEXT }));
        expect(api.getDisplayedRowAtIndex(0)!.data.target).toEqual(local(2000, 1, 1));
    });

    test('a Date with a time pastes as text into string columns, and dateString rejects it', async () => {
        // The rejected value logs warning #135.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [135] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());

        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: ['date', 'text', 'dateTimeString', 'dateString'].map((type) => ({
                field: type,
                cellDataType: type,
                editable: true,
            })),
            rowData: [
                { date: withMilliseconds(), text: '', dateTimeString: DATE_STRINGS.utc, dateString: '2000-01-01' },
                { date: local(2020, 10, 10), text: '', dateTimeString: DATE_STRINGS.utc, dateString: '2000-01-01' },
            ],
        });

        for (const column of ['text', 'dateTimeString', 'dateString']) {
            await copyRow(api, 0, ['date']);
            await pasteAt(api, 0, column);
        }
        await copyRow(api, 1, ['date']);
        await pasteAt(api, 1, 'dateString');

        expect(api.getDisplayedRowAtIndex(0)!.data).toMatchObject({
            text: LOSSLESS_TEXT,
            dateTimeString: LOSSLESS_TEXT,
            dateString: '2000-01-01',
        });
        expect(api.getDisplayedRowAtIndex(1)!.data.dateString).toBe('2020-10-10');
    });

    test('a custom data type that inherits the date formatter and parser keeps the value', async () => {
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            dataTypeDefinitions: {
                deadline: { baseDataType: 'dateTime', extendsDataType: 'dateTime', columnTypes: 'rightAligned' },
            },
            columnDefs: ['source', 'target'].map((field) => ({ field, cellDataType: 'deadline', editable: true })),
            rowData: [{ source: withMilliseconds(), target: null }],
        });

        await copyRow(api, 0, ['source']);
        await pasteAt(api, 0, 'target');

        expect(api.getDisplayedRowAtIndex(0)!.data.target).toEqual(withMilliseconds());
    });

    test.each<[string, ColDef, GridOptions]>([
        ['built-in formatter and parser', {}, {}],
        ['a custom valueFormatter', { valueFormatter: ({ value }) => value?.toLocaleDateString('en-GB') ?? '' }, {}],
        ['useValueFormatterForExport false', { useValueFormatterForExport: false }, {}],
        [
            'a custom valueParser and useValueParserForImport false',
            { valueParser: () => null, useValueParserForImport: false },
            {},
        ],
        ['processCellForClipboard returning the Date', {}, { processCellForClipboard: ({ value }) => value }],
    ])('copy range down keeps the time, milliseconds and repeated hour with %s', async (_, colDef, gridOptions) => {
        const dst = DST_TIMES[timezone];
        const dateTime = dst ? new Date(new Date(dst.overlap).getTime() + 3_600_000) : withMilliseconds();
        const source = { date: withMilliseconds(), dateTime };
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: ['date', 'dateTime'].map((type) => ({
                field: type,
                cellDataType: type,
                editable: true,
                ...colDef,
            })),
            rowData: [{ ...source }, { date: null, dateTime: null }],
            ...gridOptions,
        });

        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['date', 'dateTime'] });
        api.copySelectedRangeDown();

        const copied = api.getDisplayedRowAtIndex(1)!.data;
        expect(copied).toEqual(source);
        expect(copied.date).not.toBe(source.date);
    });

    test('copy range down passes the displayed text and the old value to a custom valueParser', async () => {
        const accepted = local(2000, 1, 1);
        const existing = local(2010, 1, 1);
        // Rejects the copied value when the cell already has one.
        const valueParser = vi.fn(({ oldValue }) => oldValue ?? accepted);
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: ['date', 'dateTime'].map((type) => ({
                field: type,
                cellDataType: type,
                editable: true,
                valueParser,
            })),
            rowData: [
                { date: withMilliseconds(), dateTime: withMilliseconds() },
                { date: null, dateTime: null },
                { date: existing, dateTime: existing },
            ],
        });

        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 2, columns: ['date', 'dateTime'] });
        api.copySelectedRangeDown();

        expect(valueParser.mock.calls.map(([params]) => [params.newValue, params.oldValue])).toEqual([
            ['2020-10-10', null],
            ['2020-10-10T23:30:15', null],
            ['2020-10-10', existing],
            ['2020-10-10T23:30:15', existing],
        ]);
        expect(api.getDisplayedRowAtIndex(1)!.data).toEqual({ date: accepted, dateTime: accepted });
        expect(api.getDisplayedRowAtIndex(2)!.data).toEqual({ date: existing, dateTime: existing });
    });

    test('copy range down passes the displayed text to processCellFromClipboard', async () => {
        const processCellFromClipboard = vi.fn(() => null);
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: [{ field: 'date', cellDataType: 'date', editable: true }],
            rowData: [{ date: withMilliseconds() }, { date: null }],
            processCellFromClipboard,
        });

        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['date'] });
        api.copySelectedRangeDown();

        expect(processCellFromClipboard).toHaveBeenCalledWith(expect.objectContaining({ value: '2020-10-10' }));
    });
});
