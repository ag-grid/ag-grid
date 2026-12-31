import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { ALL_SEVERITIES, TestGridsManager, waitForEvent } from 'ag-test-utils';
import { it } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, enableDevValidations, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, DST_TIMES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

describeInTimezones('date lock-in: fill handle', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, CellSelectionModule],
    });

    afterEach(() => gridsManager.reset());

    /** Selects rows 0 to `sourceRows - 1` of `columns` and double-clicks the fill handle, holding Alt with `alt`. */
    async function fill(
        options: GridOptions,
        sourceRows: number,
        { alt = false, columns }: { alt?: boolean; columns?: string[] } = {}
    ): Promise<{ api: GridApi; rows: Record<string, any>[] }> {
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            ...options,
        });
        const allColumns = api.getColumns()!.map((column) => column.getColId());
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: sourceRows - 1, columns: columns ?? allColumns });
        const fillHandle = await waitFor(() => {
            const element = getGridElement(api)!.querySelector<HTMLElement>('.ag-fill-handle');
            expect(element).not.toBeNull();
            return element!;
        });
        const user = userEvent.setup();
        if (alt) {
            await user.keyboard('{Alt>}');
        }
        const fillEnd = waitForEvent('fillEnd', api);
        await user.dblClick(fillHandle);
        await fillEnd;
        if (alt) {
            await user.keyboard('{/Alt}');
        }
        const rows: Record<string, any>[] = [];
        api.forEachNode((node) => rows.push(node.data));
        return { api, rows };
    }

    function day(n: number) {
        const date = local(2020, 10, n, 23, 30, 15);
        date.setMilliseconds(500);
        const dateString = '2020-10-' + n;
        return { date, dateString, dateTime: new Date(date), dateTimeString: dateString + 'T23:30:15' };
    }
    const filler = {
        date: local(1999, 1, 1),
        dateString: '1999-01-01',
        dateTime: local(1999, 1, 1),
        dateTimeString: '1999-01-01T00:00:00',
    };
    const dateColumns = DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true }));

    // AG-19886
    it('continues a daily series and preserves the time', async () => {
        const { rows } = await fill(
            { columnDefs: dateColumns, rowData: [day(10), day(11), filler, filler, filler].map((row) => ({ ...row })) },
            2
        );

        expect(rows).toEqual([10, 11, 12, 13, 14].map(day));
    });

    it('steps a single date by one day per cell with Alt', async () => {
        const { rows } = await fill(
            { columnDefs: dateColumns, rowData: [day(10), filler, filler, filler].map((row) => ({ ...row })) },
            1,
            { alt: true }
        );

        expect(rows).toEqual([10, 11, 12, 13].map(day));
    });

    it('copies a range of dates with Alt', async () => {
        const { rows } = await fill(
            {
                columnDefs: [
                    { field: 'dateString', cellDataType: 'dateString', editable: true },
                    { field: 'dateTimeString', cellDataType: 'dateTimeString', editable: true },
                ],
                rowData: [day(10), day(11), filler, filler].map(({ dateString, dateTimeString }) => ({
                    dateString,
                    dateTimeString,
                })),
            },
            2,
            { alt: true }
        );

        expect(rows.map((row) => row.dateTimeString)).toEqual([
            '2020-10-10T23:30:15',
            '2020-10-11T23:30:15',
            '2020-10-10T23:30:15',
            '2020-10-11T23:30:15',
        ]);
        expect(rows.map((row) => row.dateString)).toEqual(['2020-10-10', '2020-10-11', '2020-10-10', '2020-10-11']);
    });

    it.each([
        ['a single cell', { sources: [10], filled: [10, 10], alt: false }],
        ['a range with Alt', { sources: [10, 11], filled: [10, 11], alt: true }],
    ])('copies the full date value of %s', async (_name, { sources, filled, alt }) => {
        const row = (n: number) => ({ ...day(n), unformatted: day(n).dateTime });
        const { rows } = await fill(
            {
                columnDefs: [
                    ...dateColumns,
                    {
                        field: 'unformatted',
                        cellDataType: 'dateTime',
                        editable: true,
                        useValueFormatterForExport: false,
                    },
                ],
                rowData: [...sources.map(row), { ...filler }, { ...filler }],
            },
            sources.length,
            { alt }
        );

        expect(rows).toEqual([...sources, ...filled].map(row));
        for (const field of ['date', 'dateTime', 'unformatted']) {
            expect(new Set(rows.map((data) => data[field])).size).toBe(rows.length);
        }
    });

    it('copies the full date value when a blank cell stops the series', async () => {
        const { date, dateTime } = day(10);
        const { rows } = await fill(
            {
                columnDefs: dateColumns.filter(({ field }) => field === 'date' || field === 'dateTime'),
                rowData: [{ date, dateTime }, { date: null, dateTime: null }, {}, {}],
            },
            2
        );

        expect(rows[2]).toEqual({ date, dateTime });
        expect(rows[3]).toEqual({ date: null, dateTime: null });
    });

    it.skipIf(!DST_TIMES[timezone])('copies the second occurrence of a repeated DST time', async () => {
        const first = new Date(DST_TIMES[timezone]!.overlap);
        const second = new Date(first.getTime() + 60 * 60 * 1000);
        expect(second.getHours()).toBe(first.getHours());

        const { rows } = await fill(
            {
                columnDefs: [{ field: 'dateTime', cellDataType: 'dateTime', editable: true }],
                rowData: [{ dateTime: second }, {}],
            },
            1
        );

        expect(rows[1].dateTime).toEqual(second);
    });

    it.skipIf(!DST_TIMES[timezone])(
        'keeps the wall-clock time across a DST change, including sources on the skipped day',
        async () => {
            const [datePart, timePart] = DST_TIMES[timezone]!.gap.split('T');
            const [year, month, gapDay] = datePart.split('-').map(Number);
            const [hours, minutes] = timePart.split(':').map(Number);
            const at = (n: number) => local(year, month, n, hours, minutes);
            const columnDefs = ['crossing', 'fromGap'].flatMap((field) => [
                { field: field + 'Date', cellDataType: 'date', editable: true },
                { field: field + 'DateTime', cellDataType: 'dateTime', editable: true },
            ]);
            const row = (n: number) => ({
                crossingDate: at(n - 1),
                crossingDateTime: at(n - 1),
                fromGapDate: at(n + 1),
                fromGapDateTime: at(n + 1),
            });

            const { rows } = await fill({ columnDefs, rowData: [gapDay - 1, gapDay, 1, 1].map(row) }, 2);

            expect(rows).toEqual([gapDay - 1, gapDay, gapDay + 1, gapDay + 2].map(row));
        }
    );

    it('continues date strings in their own shape', async () => {
        const custom = {
            baseDataType: 'dateString' as const,
            extendsDataType: 'dateString' as const,
            dataTypeMatcher: (value: unknown) => typeof value === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(value),
            dateParser: (value: string | undefined) => {
                const [d, m, y] = (value ?? '').split('/').map(Number);
                return value ? local(y, m, d) : undefined;
            },
            dateFormatter: (value: Date | undefined) =>
                value &&
                [value.getDate(), value.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('/') +
                    '/' +
                    value.getFullYear(),
        };
        // A column typed `dateString` itself rejects a time.
        const dateStringWithTime = {
            baseDataType: 'dateString' as const,
            extendsDataType: 'dateString' as const,
            dataTypeMatcher: (value: unknown) => typeof value === 'string',
        };
        const valueParser = vi.fn((params) => params.newValue);
        const shapes = {
            utc: DATE_STRINGS.utc,
            milliseconds: DATE_STRINGS.milliseconds,
            positiveOffset: DATE_STRINGS.positiveOffset,
            shortOffset: DATE_STRINGS.shortOffset,
            spaceSeparator: DATE_STRINGS.spaceSeparator,
        };
        const nextDay = (value: string, n: number) => value.replace('2020-10-10', '2020-10-' + n);
        const row = (n: number) => ({
            ...Object.fromEntries(Object.entries(shapes).map(([key, value]) => [key, nextDay(value, n)])),
            dateStringWithTime: nextDay(DATE_STRINGS.noOffset, n),
            dateStringNoSeconds: nextDay('2020-10-10T23:30', n),
            custom: `${n}/10/2020`,
        });
        const columnDefs = [
            ...Object.keys(shapes).map((field) => ({ field, cellDataType: 'dateTimeString', editable: true })),
            { field: 'dateStringWithTime', cellDataType: 'dateStringWithTime', editable: true, valueParser },
            { field: 'dateStringNoSeconds', cellDataType: 'dateStringWithTime', editable: true },
            { field: 'custom', cellDataType: 'ddmmyyyy', editable: true },
        ];

        const { rows } = await fill(
            {
                columnDefs,
                dataTypeDefinitions: { ddmmyyyy: custom, dateStringWithTime },
                rowData: [10, 11, 10, 10].map(row),
            },
            2
        );

        expect(rows).toEqual([10, 11, 12, 13].map(row));
        expect(valueParser).not.toHaveBeenCalled();
    });

    it('does not fill date-times into a dateString column', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [135] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());
        const values = ['2020-10-10T23:30:00', '2020-10-11T23:30:00', '1999-01-01', '1999-01-01'];

        const { rows } = await fill(
            {
                columnDefs: [{ field: 'dateString', cellDataType: 'dateString', editable: true }],
                rowData: values.map((dateString) => ({ dateString })),
            },
            2
        );

        expect(rows.map((row) => row.dateString)).toEqual(values);
        expect(warn.mock.calls.some((args) => args.join(' ').includes('#135'))).toBe(true);
    });

    it('steps by elapsed time when the times of day differ', async () => {
        const hourly = ['2020-03-29T00:30:00Z', '2020-03-29T01:30:00Z', '2020-03-29T02:30:00Z', '2020-03-29T03:30:00Z'];
        const halfDaily = [8, 20, 32, 44].map((h) => local(2020, 10, 10, h));
        const { rows } = await fill(
            {
                columnDefs: [
                    { field: 'hourly', cellDataType: 'dateTimeString', editable: true },
                    { field: 'halfDaily', cellDataType: 'dateTime', editable: true },
                ],
                rowData: hourly.map((value, i) => ({ hourly: i < 2 ? value : null, halfDaily: halfDaily[i] })),
            },
            2
        );

        expect(rows.map((row) => row.hourly)).toEqual(hourly);
        expect(rows.map((row) => row.halfDaily)).toEqual(halfDaily);
    });

    it('fits uneven steps to whole days', async () => {
        const { rows } = await fill(
            {
                columnDefs: [{ field: 'dateString', cellDataType: 'dateString', editable: true }],
                rowData: ['2020-10-10', '2020-10-11', '2020-10-13', null, null, null].map((dateString) => ({
                    dateString,
                })),
            },
            3
        );

        expect(rows.map((row) => row.dateString)).toEqual([
            '2020-10-10',
            '2020-10-11',
            '2020-10-13',
            '2020-10-14',
            '2020-10-16',
            '2020-10-17',
        ]);
    });

    it('copies dates of differing shapes or types, and dates in a text column', async () => {
        const rowData = [
            { mixedShapes: DATE_STRINGS.utc, text: '2020-10-10' },
            { mixedShapes: '2020-10-11T23:30:00', text: '2020-10-11' },
            {},
            {},
        ];
        const { rows } = await fill(
            {
                columnDefs: [
                    { field: 'mixedShapes', cellDataType: 'dateTimeString', editable: true },
                    { field: 'text', cellDataType: 'text', editable: true },
                ],
                rowData,
            },
            2
        );

        expect(rows.map((row) => row.mixedShapes)).toEqual([
            DATE_STRINGS.utc,
            '2020-10-11T23:30:00',
            DATE_STRINGS.utc,
            '2020-10-11T23:30:00',
        ]);
        expect(rows.map((row) => row.text)).toEqual(['2020-10-10', '2020-10-11', '2020-10-10', '2020-10-11']);
    });

    it('continues a horizontal fill only when every source column has the target type', async () => {
        const columnDefs = ['a', 'b', 'c', 'd'].map((field) => ({ field, cellDataType: 'date', editable: true }));
        const sameType = await fill(
            {
                columnDefs,
                cellSelection: { handle: { mode: 'fill', direction: 'x' } },
                rowData: [{ a: local(2020, 10, 10, 9), b: local(2020, 10, 11, 9) }],
            },
            1,
            { columns: ['a', 'b'] }
        );
        expect(sameType.rows[0]).toEqual({
            a: local(2020, 10, 10, 9),
            b: local(2020, 10, 11, 9),
            c: local(2020, 10, 12, 9),
            d: local(2020, 10, 13, 9),
        });
        gridsManager.reset();

        const mixedTypes = await fill(
            {
                columnDefs: [
                    { field: 'a', cellDataType: 'date', editable: true },
                    { field: 'b', cellDataType: 'dateString', editable: true },
                    { field: 'c', cellDataType: 'date', editable: true },
                    { field: 'd', cellDataType: 'dateString', editable: true },
                ],
                cellSelection: { handle: { mode: 'fill', direction: 'x' } },
                rowData: [{ a: local(2020, 10, 10), b: '2020-10-11' }],
            },
            1,
            { columns: ['a', 'b'] }
        );
        expect(mixedTypes.rows[0]).toEqual({
            a: local(2020, 10, 10),
            b: '2020-10-11',
            c: local(2020, 10, 10),
            d: '2020-10-11',
        });
    });

    it('keeps the time when a date is copied across columns of other date types', async () => {
        const { date } = day(10);
        const { rows } = await fill(
            {
                columnDefs: [
                    { field: 'date', cellDataType: 'date', editable: true },
                    { field: 'dateString', cellDataType: 'dateString', editable: true },
                    { field: 'dateTime', cellDataType: 'dateTime', editable: true },
                    { field: 'dateTime2', cellDataType: 'dateTime', editable: true },
                ],
                cellSelection: { handle: { mode: 'fill', direction: 'x' } },
                rowData: [{ date }],
            },
            1,
            { columns: ['date'] }
        );

        expect(rows[0]).toEqual({ date, dateString: '2020-10-10', dateTime: date, dateTime2: date });
    });
});
