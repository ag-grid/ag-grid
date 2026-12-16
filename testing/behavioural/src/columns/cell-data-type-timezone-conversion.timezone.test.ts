import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions, ValueParserFunc } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateEditorModule,
    DateFilterModule,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

import { describeInTimezones } from '../timezone-test-utils';

interface Row {
    id: string;
    when: string | Date | null;
}

/** Each case's expected instant: `utc` is read with `enableTimezoneConversion`, `local` (wall time) without it. */
interface Case {
    value: string;
    on: Date | null;
    off: Date | null;
}

const utc = (...parts: [number, number, number, number, number, number]) => new Date(Date.UTC(...parts));
const local = (...parts: [number, number, number, number, number, number]) => new Date(...parts);

/** The `YYYY-MM-DDTHH:mm:ss` local wall time of an instant, as the grid writes back an edit. */
function toLocalString(date: Date): string {
    const pad = (n: number, size = 2) => String(n).padStart(size, '0');
    return (
        `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
}

/**
 * `enableTimezoneConversion` reads the timezone of `dateTime` and `dateTimeString` values. Results depend on the
 * process timezone, so every case runs east of UTC, west of UTC and in UTC, with the option on and off. Off must
 * match v36: a trailing `Z` or offset is dropped and the time is read as local wall time.
 */
describeInTimezones('enableTimezoneConversion', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, DateFilterModule, DateEditorModule, SetFilterModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());

    afterEach(() => gridsManager.reset());

    // built in the test, after TZ is set, so `local(...)` is read in the timezone under test
    const cases = (): Case[] => [
        { value: '2020-10-10T23:30:00Z', on: utc(2020, 9, 10, 23, 30, 0), off: local(2020, 9, 10, 23, 30, 0) },
        { value: '2020-10-10T10:10:10+02:00', on: utc(2020, 9, 10, 8, 10, 10), off: local(2020, 9, 10, 10, 10, 10) },
        { value: '2020-10-10T10:10:10-0500', on: utc(2020, 9, 10, 15, 10, 10), off: local(2020, 9, 10, 10, 10, 10) },
        { value: '2020-10-10T10:10:10+05', on: utc(2020, 9, 10, 5, 10, 10), off: local(2020, 9, 10, 10, 10, 10) },
        { value: '2020-10-10T10:10:10.500Z', on: utc(2020, 9, 10, 10, 10, 10), off: local(2020, 9, 10, 10, 10, 10) },
        // after the 12:00 local filter threshold as local wall time, before it as UTC west of UTC
        { value: '2020-10-10T14:00:00Z', on: utc(2020, 9, 10, 14, 0, 0), off: local(2020, 9, 10, 14, 0, 0) },
        { value: '2020-10-10T13:00:00', on: local(2020, 9, 10, 13, 0, 0), off: local(2020, 9, 10, 13, 0, 0) },
        { value: '2020-10-10', on: local(2020, 9, 10, 0, 0, 0), off: local(2020, 9, 10, 0, 0, 0) },
        { value: '2020-10-10T24:00:00Z', on: null, off: local(2020, 9, 10, 0, 0, 0) },
        { value: '2020-02-30T10:10:10Z', on: null, off: null },
    ];

    function createGrid(
        enableTimezoneConversion: boolean | undefined,
        colDef: ColDef<Row>,
        rowData: Row[],
        options: GridOptions<Row> = {}
    ): GridApi<Row> {
        return gridsManager.createGrid<Row>('grid', {
            columnDefs: [{ field: 'when', ...colDef }],
            getRowId: ({ data }) => data.id,
            rowData,
            ...(enableTimezoneConversion === undefined ? {} : { enableTimezoneConversion }),
            ...options,
        });
    }

    const rowsOf = (values: string[]): Row[] => values.map((when, i) => ({ id: String(i), when }));

    describe.each([
        ['on', true],
        ['off', false],
        ['not set', undefined],
    ] as const)('option %s', (mode, enableTimezoneConversion) => {
        const expected = (c: Case) => (mode === 'on' ? c.on : c.off);

        test('the dateTime valueParser reads strings at their timezone', () => {
            const api = createGrid(enableTimezoneConversion, { cellDataType: 'dateTime' }, []);
            const valueParser = api.getColumn('when')!.getColDef().valueParser as ValueParserFunc;

            for (const c of cases()) {
                const parsed = valueParser({ newValue: c.value } as any) as Date | null;
                expect([c.value, parsed?.getTime() ?? null]).toEqual([c.value, expected(c)?.getTime() ?? null]);
            }
        });

        test('the dateTimeString Date Filter compares the parsed instant', async () => {
            const all = cases();
            const api = createGrid(
                enableTimezoneConversion,
                { cellDataType: 'dateTimeString', filter: 'agDateColumnFilter' },
                rowsOf(all.map((c) => c.value))
            );
            const threshold = local(2020, 9, 10, 12, 0, 0);

            await api.setColumnFilterModel('when', {
                filterType: 'date',
                type: 'greaterThan',
                dateFrom: '2020-10-10 12:00:00',
            });
            api.onFilterChanged();
            await asyncSetTimeout(0);

            const shown: string[] = [];
            api.forEachNodeAfterFilter((node) => shown.push(node.data!.when as string));
            const passing = all.filter((c) => {
                const instant = expected(c);
                return instant != null && instant > threshold;
            });
            expect(shown).toEqual(passing.map((c) => c.value));
        });

        test('the dateTimeString Set Filter tree groups by the local year of the instant', async () => {
            // either side of the new year in UTC, so the year each sits under depends on the timezone
            const values = ['2020-12-31T23:30:00Z', '2021-01-01T00:30:00+02:00'];
            const instants = {
                on: [utc(2020, 11, 31, 23, 30, 0), utc(2020, 11, 31, 22, 30, 0)],
                off: [local(2020, 11, 31, 23, 30, 0), local(2021, 0, 1, 0, 30, 0)],
            };
            const api = createGrid(
                enableTimezoneConversion,
                { cellDataType: 'dateTimeString', filter: 'agSetColumnFilter' },
                rowsOf(values)
            );
            await ColumnFilterHarness.open(api, 'when');

            const years = Array.from(
                document.querySelectorAll<HTMLElement>('.ag-filter-menu .ag-filter-virtual-list-item')
            )
                .map((el) => el.textContent!.trim())
                .filter((text) => /^\d{4}$/.test(text));
            const expectedYears = [
                ...new Set(instants[mode === 'on' ? 'on' : 'off'].map((d) => String(d.getFullYear()))),
            ];
            expect(years).toEqual(expectedYears.sort());
        });

        // `Z`, and an offset so the value moves in UTC too
        test.each([
            ['2020-10-10T10:10:10Z', utc(2020, 9, 10, 10, 10, 10)],
            ['2020-10-10T10:10:10+02:00', utc(2020, 9, 10, 8, 10, 10)],
        ])(
            'the dateTimeString editor opens %s on the local time and writes back without a timezone',
            async (value, onInstant) => {
                const instant = mode === 'on' ? onInstant : local(2020, 9, 10, 10, 10, 10);
                const api = createGrid(
                    enableTimezoneConversion,
                    { cellDataType: 'dateTimeString', editable: true, cellEditor: 'agDateStringCellEditor' },
                    rowsOf([value])
                );

                api.startEditingCell({ rowIndex: 0, colKey: 'when' });
                const input = getGridElement(api)!.querySelector<HTMLInputElement>(
                    '[row-index="0"] [col-id="when"] input'
                )!;
                expect(input.value).toBe(toLocalString(instant));

                const edited = new Date(instant);
                edited.setMinutes(45);
                input.value = toLocalString(edited);
                input.dispatchEvent(new Event('input', { bubbles: true }));
                api.stopEditing();
                await asyncSetTimeout(0);

                expect(api.getRowNode('0')!.data!.when).toBe(toLocalString(edited));
            }
        );

        test('editor min and max strings with a timezone are read at that timezone', () => {
            const api = createGrid(
                enableTimezoneConversion,
                {
                    cellDataType: 'dateTimeString',
                    editable: true,
                    cellEditor: 'agDateStringCellEditor',
                    // 15:00Z is after the 10:10 local value in every zone tested; read as local 10:00 it is before
                    cellEditorParams: { min: '2020-10-10T10:00:00-05:00' },
                },
                rowsOf(['2020-10-10T10:10:00']),
                { invalidEditValueMode: 'block' }
            );
            api.startEditingCell({ rowIndex: 0, colKey: 'when' });

            const min = mode === 'on' ? utc(2020, 9, 10, 15, 0, 0) : local(2020, 9, 10, 10, 0, 0);
            const belowMin = local(2020, 9, 10, 10, 10, 0) < min;
            expect((api.getEditValidationErrors()?.length ?? 0) > 0).toBe(belowMin);
        });
    });

    test('changing the option after the grid is created is ignored with a warning', () => {
        enableDevValidations({ throwOn: [] });
        onTestFinished(() => enableDevValidations({ throwOn: ALL_SEVERITIES }));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());

        const api = createGrid(undefined, { cellDataType: 'dateTime' }, []);
        // initial-only, so not a managed key for TypeScript users: a JavaScript caller can still pass it
        (api.setGridOption as (key: string, value: unknown) => void)('enableTimezoneConversion', true);

        const warnings = warn.mock.calls.map((args) => args.join(' '));
        expect(warnings.some((w) => w.includes('enableTimezoneConversion is an initial property'))).toBe(true);
        const valueParser = api.getColumn('when')!.getColDef().valueParser as ValueParserFunc;
        expect((valueParser({ newValue: '2020-10-10T10:10:10Z' } as any) as Date).getTime()).toBe(
            local(2020, 9, 10, 10, 10, 10).getTime()
        );
    });

    test('date columns are unchanged by the option', () => {
        const api = createGrid(true, { cellDataType: 'date' }, []);
        const valueParser = api.getColumn('when')!.getColDef().valueParser as ValueParserFunc;
        expect((valueParser({ newValue: '2020-10-10T10:10:10Z' } as any) as Date).getTime()).toBe(
            local(2020, 9, 10, 10, 10, 10).getTime()
        );
    });
});
