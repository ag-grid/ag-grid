import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule, AiToolkitModule } from 'ag-grid-enterprise';

import { describeInTimezones } from '../timezone-test-utils';
import {
    LOCAL_10_10_10,
    UTC_10_10_10,
    buildRows,
    displayedIds,
    idsWhere,
    isLocal_2020_10_10,
    toLocalMidnight,
    toLocalString,
} from './date-filter-timezone-test-utils';

/**
 * AG-16444 and AG-17194 for the Advanced Filter model and the AI Toolkit date filter schema, behind
 * `enableTimezoneConversion`. The Advanced Filter cases run west of UTC, east of UTC and in UTC.
 */

describeInTimezones('Advanced Filter model values with enableTimezoneConversion (AG-16444 TC7)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextFilterModule, DateFilterModule, AdvancedFilterModule],
    });

    afterEach(() => gridsManager.reset());

    async function createGrid(
        enableTimezoneConversion: boolean,
        cellDataType: 'date' | 'dateTime' | 'dateString' | 'dateTimeString'
    ) {
        const rows = buildRows();
        const toCell = {
            date: toLocalMidnight,
            dateTime: (when: Date) => when,
            dateString: (when: Date) => toLocalString(when).slice(0, 10),
            dateTimeString: (when: Date) => toLocalString(when),
        }[cellDataType];
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [{ field: 'when', cellDataType, filter: true }],
            rowData: rows.map((row) => ({ ...row, when: toCell(row.when) as unknown as Date })),
            getRowId: ({ data }) => data.id,
            enableAdvancedFilter: true,
            enableTimezoneConversion,
        });
        return { api, rows };
    }

    describe.each(['dateTime', 'dateTimeString'] as const)('%s column', (cellDataType) => {
        test.each([
            ['Z', '2020-10-10T10:10:10Z'],
            ['offset', '2020-10-10T12:10:10+02:00'],
        ])('equals with %s keeps that instant', async (_, filter) => {
            const { api, rows } = await createGrid(true, cellDataType);
            api.setAdvancedFilterModel({ filterType: cellDataType, colId: 'when', type: 'equals', filter });
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === UTC_10_10_10));
        });

        test('without the option a Z value is local wall time, as in v36', async () => {
            const { api, rows } = await createGrid(false, cellDataType);
            api.setAdvancedFilterModel({
                filterType: cellDataType,
                colId: 'when',
                type: 'equals',
                filter: '2020-10-10T10:10:10Z',
            });
            await asyncSetTimeout(0);
            const local = LOCAL_10_10_10().getTime();
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === local));
        });
    });

    test('inRange reads both bounds with Z', async () => {
        const { api, rows } = await createGrid(true, 'dateTime');
        api.setAdvancedFilterModel({
            filterType: 'dateTime',
            colId: 'when',
            type: 'inRange',
            filter: '2020-10-10T09:00:00Z',
            filterTo: '2020-10-10T11:00:00Z',
        });
        await asyncSetTimeout(0);
        const from = Date.UTC(2020, 9, 10, 9);
        const to = Date.UTC(2020, 9, 10, 11);
        expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t > from && t < to));
    });

    test.each([
        ['dateTime', (time: number): unknown => new Date(time)],
        ['dateTimeString', (time: number): unknown => new Date(time).toISOString()],
    ] as const)(
        '%s: equals with Z keeps the instant in the hour a DST change repeats',
        async (cellDataType, toCell) => {
            // In America/New_York both instants are 01:30 local time on 2020-11-01.
            const first = Date.UTC(2020, 10, 1, 5, 30);
            const second = Date.UTC(2020, 10, 1, 6, 30);
            const api = await gridsManager.createGridAndWait('grid', {
                columnDefs: [{ field: 'when', cellDataType, filter: true }],
                rowData: [
                    { id: 'first', when: toCell(first) },
                    { id: 'second', when: toCell(second) },
                ],
                getRowId: ({ data }) => data.id,
                enableAdvancedFilter: true,
                enableTimezoneConversion: true,
            });
            for (const [filter, expected] of [
                ['2020-11-01T05:30:00Z', ['first']],
                ['2020-11-01T06:30:00Z', ['second']],
            ] as const) {
                api.setAdvancedFilterModel({ filterType: cellDataType, colId: 'when', type: 'equals', filter });
                await asyncSetTimeout(0);
                expect(displayedIds(api)).toEqual(expected);
            }
        }
    );

    describe.each(['date', 'dateString'] as const)('%s column', (cellDataType) => {
        test('a Z value is the date it names, as in v36', async () => {
            const { api, rows } = await createGrid(true, cellDataType);
            api.setAdvancedFilterModel({
                filterType: cellDataType,
                colId: 'when',
                type: 'equals',
                filter: '2020-10-10T00:00:00Z',
            });
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(idsWhere(rows, isLocal_2020_10_10));
        });
    });
});
describe('AI Toolkit date filter schema with enableTimezoneConversion (AG-17194)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, DateFilterModule, AiToolkitModule],
    });

    afterEach(() => gridsManager.reset());

    function dateFromSchema(
        enableTimezoneConversion: boolean,
        colDef: ColDef
    ): { pattern: string; description: string } {
        const api = gridsManager.createGrid('grid', {
            columnDefs: [{ field: 'when', filter: 'agDateColumnFilter', ...colDef }],
            rowData: [],
            enableTimezoneConversion,
        });
        const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
        let dateFilter = schema.properties.filter.properties.filterModel.properties.when;
        dateFilter = dateFilter.anyOf?.find((sub: any) => sub.type === 'object') ?? dateFilter;
        const condition = dateFilter.properties.conditions?.items ?? dateFilter;
        return condition.properties.dateFrom;
    }

    const ISO_UTC = String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`;
    const V36_SPACE = String.raw`^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$`;
    const V36_ISO_SEPARATOR = String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$`;

    test('dateTime and dateTimeString columns take Date.toISOString() values with the option', () => {
        for (const cellDataType of ['dateTime', 'dateTimeString']) {
            const dateFrom = dateFromSchema(true, { cellDataType, filterParams: { useIsoSeparator: true } });
            expect(dateFrom.pattern).toBe(ISO_UTC);
            expect(new RegExp(dateFrom.pattern).test(new Date(2020, 9, 10, 10, 10, 10).toISOString())).toBe(true);
            gridsManager.reset();
        }
    });

    test('without the option the schema is as in v36', () => {
        expect(dateFromSchema(false, { cellDataType: 'dateTime' })).toMatchObject({
            pattern: V36_SPACE,
            description: 'Primary date filter value in YYYY-MM-DD HH:mm:ss format',
        });
        gridsManager.reset();
        expect(
            dateFromSchema(false, { cellDataType: 'dateTime', filterParams: { useIsoSeparator: true } }).pattern
        ).toBe(V36_ISO_SEPARATOR);
    });

    test('a date column keeps the v36 pattern with the option', () => {
        expect(dateFromSchema(true, { cellDataType: 'date' }).pattern).toBe(V36_SPACE);
    });
});
