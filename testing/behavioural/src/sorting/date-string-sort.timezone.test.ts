import { _parseDateTimeInstant } from 'ag-stack';
import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions, SortComparatorFn, SortMissingValues } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { FormulaModule, RowGroupingModule } from 'ag-grid-enterprise';

import { describeInTimezones } from '../timezone-test-utils';

/** Values with offsets, keyed by the UTC hour each represents. */
const OFFSET_VALUES: Record<string, string> = {
    '04': '2020-10-10T23:00:00-05:00',
    '20': '2020-10-10T20:00:00Z',
    '05': '2020-10-10T22:00:00-07:00',
    '01': '2020-10-11T01:00:00Z',
};
const INSTANT_ORDER = ['20', '01', '04', '05'];
const TEXT_ORDER = ['20', '05', '04', '01'];

const textComparator: SortComparatorFn = (a, b) => (a === b ? 0 : a < b ? -1 : 1);

describeInTimezones('sorting date string columns', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, FormulaModule],
    });

    afterEach(() => gridsManager.reset());

    function createGrid(values: Record<string, unknown>, options: GridOptions = {}, colDef: ColDef = {}): GridApi {
        return gridsManager.createGrid('grid', {
            columnDefs: [{ field: 'v', cellDataType: 'dateTimeString', ...colDef }],
            rowData: Object.entries(values).map(([id, v]) => ({ id, v })),
            getRowId: (params) => params.data.id,
            ...options,
        });
    }

    function sortedIds(api: GridApi, sort: 'asc' | 'desc' = 'asc', colId = 'v'): string[] {
        api.applyColumnState({ state: [{ colId, sort }], defaultState: { sort: null } });
        const ids: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
        return ids;
    }

    test('orders offsets, local values, fractions and invalid dates by instant', () => {
        // listed so that equal instants are in the opposite order to their text
        const api = createGrid({
            invalidDay: '2021-02-30T10:00:00Z',
            localLater: '2020-10-13T12:00',
            minus05: '2020-10-10T23:00:00.5-05:00',
            fraction4: '2020-10-11T04:00:00.1238Z',
            fraction7: '2020-10-11T04:00:00.1234567Z',
            plus01: '2020-10-11 02:00+01',
            z01: '2020-10-11T01:00:00.000Z',
            z20: '2020-10-10T20:00:00Z',
            localDay: '2020-10-09',
            newYorkGapTime: '2020-03-08T02:30:00Z',
        });

        expect(sortedIds(api)).toEqual([
            'newYorkGapTime',
            'localDay',
            'z20',
            'plus01',
            'z01',
            'fraction4',
            'fraction7',
            'minus05',
            'localLater',
            'invalidDay',
        ]);
    });

    test('orders local times near a DST change as their instants', () => {
        const values = ['', 'not a date', '2021-02-30'];
        for (const day of ['2020-03-08', '2020-04-05', '2020-09-06', '2020-09-27', '2020-10-04', '2020-11-01']) {
            for (const time of ['', 'T00:00', 'T00:30', 'T01:30', 'T01:59:59.9999', 'T02:30', 'T03:15', 'T24:30']) {
                values.push(day + time);
            }
            values.push(`${day}T02:15Z`, `${day}T00:45-04:00`, `${day} 02:45:00.5+13:00`);
        }
        const instant = (value: string) => {
            const time = _parseDateTimeInstant(value);
            return Number.isNaN(time) ? Infinity : time;
        };
        const ids = values.map((_value, i) => `r${i}`);
        const byInstant = ids
            .map((id, i) => ({ id, time: instant(values[i]) }))
            .sort((a, b) => (a.time === b.time ? 0 : a.time - b.time))
            .map(({ id }) => id);
        const api = createGrid(Object.fromEntries(values.map((value, i) => [ids[i], value])));

        expect(sortedIds(api)).toEqual(byInstant);
    });

    test('sorts a dateString column holding offsets by instant', () => {
        const api = createGrid(OFFSET_VALUES, {}, { cellDataType: 'dateString' });

        expect(sortedIds(api)).toEqual(INSTANT_ORDER);
    });

    test.each<[SortMissingValues | undefined, string[]]>([
        [undefined, ['missing', 'earlier', 'valid', 'empty', 'invalid']],
        ['last', ['earlier', 'valid', 'empty', 'invalid', 'missing']],
    ])('places missing, empty and invalid values with sortMissingValues %s', (sortMissingValues, ascending) => {
        const api = createGrid(
            { missing: null, empty: '', valid: '2020-10-11T01:00:00Z', invalid: 'not a date', earlier: '2020-01-01' },
            {},
            { sortMissingValues }
        );

        expect(sortedIds(api)).toEqual(ascending);
        expect(sortedIds(api, 'desc')).toEqual(['empty', 'invalid', 'valid', 'earlier', 'missing']);
    });

    test('sorts formula errors after the dates, like NaN', () => {
        const api = createGrid(
            { error: '=1 / 0', later: '2020-10-11T01:00:00Z', earlier: '2020-10-10T23:00:00-05:00' },
            {},
            { allowFormula: true }
        );

        expect(sortedIds(api)).toEqual(['later', 'earlier', 'error']);
        expect(sortedIds(api, 'desc')).toEqual(['error', 'earlier', 'later']);
    });

    test('sorts group rows by an aggregated count', () => {
        const api = gridsManager.createGrid('groups', {
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                { field: 'v', cellDataType: 'dateTimeString', aggFunc: 'count' },
            ],
            autoGroupColumnDef: { field: 'g' },
            groupDefaultExpanded: -1,
            rowData: [
                { g: 'two', v: '2020-10-11T01:00:00Z' },
                { g: 'one', v: '2020-10-10T20:00:00Z' },
                { g: 'two', v: '2020-10-10T20:00:00Z' },
                { g: 'three', v: '2020-10-10T20:00:00Z' },
                { g: 'three', v: '2020-10-10T20:00:00Z' },
                { g: 'three', v: '2020-10-10T20:00:00Z' },
            ],
        });

        api.applyColumnState({ state: [{ colId: 'v', sort: 'desc' }] });
        const groups: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => node.group && groups.push(node.key!));

        expect(groups).toEqual(['three', 'two', 'one']);
    });

    test.each<[string, GridOptions, ColDef]>([
        ['the column', {}, { comparator: textComparator }],
        ['defaultColDef', { defaultColDef: { comparator: textComparator } }, {}],
        ['a column type', { columnTypes: { text: { comparator: textComparator } } }, { type: 'text' }],
    ])('a comparator on %s replaces the instant comparator', (_name, options, colDef) => {
        expect(sortedIds(createGrid(OFFSET_VALUES, options, colDef))).toEqual(TEXT_ORDER);
    });

    test('a custom data type sorts by its own dateParser', () => {
        const wallTime = (value: string | undefined) => (value ? new Date(value.slice(0, 19)) : undefined);
        const api = createGrid(OFFSET_VALUES, {
            dataTypeDefinitions: {
                wallTime: { baseDataType: 'dateTimeString', extendsDataType: 'dateTimeString', dateParser: wallTime },
                inherited: { baseDataType: 'dateTimeString', extendsDataType: 'dateTimeString' },
                noDefaults: {
                    baseDataType: 'dateTimeString',
                    extendsDataType: 'dateTimeString',
                    suppressDefaultProperties: true,
                },
            },
            columnDefs: [
                { field: 'v', cellDataType: 'wallTime' },
                { colId: 'inherited', field: 'v', cellDataType: 'inherited' },
                { colId: 'noDefaults', field: 'v', cellDataType: 'noDefaults' },
            ],
        });

        expect(sortedIds(api)).toEqual(TEXT_ORDER);
        expect(sortedIds(api, 'asc', 'inherited')).toEqual(INSTANT_ORDER);
        expect(sortedIds(api, 'asc', 'noDefaults')).toEqual(TEXT_ORDER);
    });
});
