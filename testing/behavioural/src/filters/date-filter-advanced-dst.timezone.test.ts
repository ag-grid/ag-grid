import { waitFor } from '@testing-library/dom';
import {
    AdvancedFilterBuilderHarness,
    AdvancedFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { AdvancedFilterModel, ColDef, ColumnAdvancedFilterModel, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, GridStateModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

import { describeInTimezones } from '../timezone-test-utils';

/**
 * AG-16444: with `enableTimezoneConversion`, an Advanced Filter datetime value in the hour a DST change repeats keeps
 * its instant. In America/New_York, 05:30Z and 06:30Z are both 01:30 local time on 2020-11-01; the expression text and
 * the model name each with its offset, so every path that re-reads the text finds the same instant.
 */
interface Row {
    id: string;
    when: unknown;
}

const FIRST = Date.UTC(2020, 10, 1, 5, 30);
const SECOND = Date.UTC(2020, 10, 1, 6, 30);
const FIRST_Z = '2020-11-01T05:30:00Z';
const SECOND_Z = '2020-11-01T06:30:00Z';

/** Each 01:30 of the repeated hour, its row id and its New York offset. */
const REPEATED = [
    { id: 'first', iso: FIRST_Z, offset: '-04:00' },
    { id: 'second', iso: SECOND_Z, offset: '-05:00' },
] as const;

function displayedIds(api: GridApi<Row>): string[] {
    const ids: string[] = [];
    api.forEachNodeAfterFilterAndSort((node) => ids.push(node.data!.id));
    return ids;
}

describeInTimezones('Advanced Filter datetime values in the hour a DST change repeats (AG-16444)', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextFilterModule, DateFilterModule, GridStateModule, AdvancedFilterModule],
    });

    afterEach(() => gridsManager.reset());

    describe.each([
        ['dateTime', (time: number): unknown => new Date(time)],
        ['dateTimeString', (time: number): unknown => new Date(time).toISOString()],
    ] as const)('%s column', (cellDataType, toCell) => {
        const columnDefs = (): ColDef<Row>[] => [{ field: 'when', cellDataType, filter: true }];

        async function createGrid(enableTimezoneConversion = true) {
            return gridsManager.createGridAndWait<Row>('grid', {
                columnDefs: columnDefs(),
                rowData: [
                    { id: 'first', when: toCell(FIRST) },
                    { id: 'second', when: toCell(SECOND) },
                ],
                getRowId: ({ data }) => data.id,
                enableAdvancedFilter: true,
                enableTimezoneConversion,
            });
        }

        async function setModel(api: GridApi<Row>, model: AdvancedFilterModel | null) {
            api.setAdvancedFilterModel(model);
            await asyncSetTimeout(0);
        }

        const equals = (filter: string): AdvancedFilterModel => ({
            filterType: cellDataType,
            colId: 'when',
            type: 'equals',
            filter,
        });

        const modelValue = (api: GridApi<Row>) =>
            (api.getAdvancedFilterModel() as ColumnAdvancedFilterModel & { filter: string }).filter;

        const filterText = (api: GridApi<Row>) => AdvancedFilterHarness.get(api).value;

        test('setAdvancedFilterModel selects the instant each value names', async () => {
            const api = await createGrid();
            await setModel(api, equals(FIRST_Z));
            expect(displayedIds(api)).toEqual(['first']);
            await setModel(api, equals(SECOND_Z));
            expect(displayedIds(api)).toEqual(['second']);
        });

        test('each 01:30 carries its own offset in the model and the text', async () => {
            const api = await createGrid();
            for (const { iso, offset } of REPEATED) {
                await setModel(api, equals(iso));
                if (timezone === 'America/New_York') {
                    expect(modelValue(api)).toMatch(new RegExp(`^2020-11-01[ T]01:30:00${offset}$`));
                    expect(filterText(api)).toContain(`01:30:00${offset}`);
                } else {
                    expect(modelValue(api)).not.toMatch(/[+-]\d{2}:\d{2}$|Z$/);
                }
            }
        });

        test('a value outside the repeated hour is written exactly as without the fix', async () => {
            const api = await createGrid();
            await setModel(api, equals('2020-10-10T10:10:10Z'));
            expect(modelValue(api)).not.toMatch(/[+-]\d{2}:\d{2}$|Z$/);
        });

        test('with enableTimezoneConversion off, model and text are written as before', async () => {
            const api = await createGrid(false);
            for (const { iso } of REPEATED) {
                await setModel(api, equals(iso));
                // without the option a Z value is read as local wall time, and nothing gains an offset
                expect(modelValue(api)).toBe(iso.slice(0, -1));
                expect(filterText(api)).not.toMatch(/[+-]\d{2}:\d{2}"?$/);
            }
        });

        describe.each(REPEATED)('the $id 01:30', ({ id, iso }) => {
            test('getAdvancedFilterModel → setAdvancedFilterModel keeps it', async () => {
                const api = await createGrid();
                await setModel(api, equals(iso));
                const model = api.getAdvancedFilterModel();
                await setModel(api, null);
                await setModel(api, model);
                expect(displayedIds(api)).toEqual([id]);
            });

            test('getState → setState keeps it', async () => {
                const api = await createGrid();
                await setModel(api, equals(iso));
                const state = api.getState();
                await setModel(api, null);
                api.setState(state);
                await asyncSetTimeout(0);
                expect(displayedIds(api)).toEqual([id]);
            });

            test('a column refresh keeps it', async () => {
                const api = await createGrid();
                await setModel(api, equals(iso));
                api.setGridOption('columnDefs', columnDefs());
                await asyncSetTimeout(0);
                expect(displayedIds(api)).toEqual([id]);
            });

            test('its text, typed back in and applied, is a valid expression that keeps it', async () => {
                const api = await createGrid();
                await setModel(api, equals(iso));
                const text = filterText(api);
                const model = api.getAdvancedFilterModel();
                await setModel(api, null);
                await AdvancedFilterHarness.get(api).applyExpression(text);
                expect(api.getAdvancedFilterModel()).toEqual(model);
                expect(displayedIds(api)).toEqual([id]);
            });
        });

        describe('with the builder and autocomplete laid out', () => {
            beforeAll(() => installFilterLayoutMock());
            afterAll(() => uninstallFilterLayoutMock());

            describe.each(REPEATED)('the $id 01:30', ({ id, iso, offset }) => {
                test('re-entering the value in the builder keeps it', async () => {
                    const api = await createGrid();
                    await setModel(api, equals(iso));
                    api.onFilterChanged();
                    await asyncSetTimeout(0);
                    const builder = await AdvancedFilterBuilderHarness.open(api);
                    const condition = await waitFor(async () => {
                        const [item] = await builder.conditionItems();
                        expect(item).toBeDefined();
                        return item;
                    });
                    if (timezone === 'America/New_York') {
                        expect(builder.valuePillText(condition)).toContain(`01:30:00${offset}`);
                    }
                    const editor = await builder.openValueEditor(condition);
                    // the value as the builder shows it, typed back in and committed
                    editor.value = `${editor.value}`;
                    editor.dispatchEvent(new Event('input', { bubbles: true }));
                    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                    await asyncSetTimeout(0);
                    await builder.apply();
                    await asyncSetTimeout(0);
                    expect(displayedIds(api)).toEqual([id]);
                });
            });

            test('after a value with an offset it offers the join operators', async () => {
                const api = await createGrid();
                await setModel(api, equals(SECOND_Z));
                const harness = AdvancedFilterHarness.get(api);
                await harness.type(`${harness.value} `);
                expect(harness.autocompleteEntries()).toEqual(['AND', 'OR']);
            });
        });
    });

    test('a dateTime formatter whose text already names its zone gets no second offset', async () => {
        const api = await gridsManager.createGridAndWait<Row>('grid', {
            columnDefs: [
                {
                    field: 'when',
                    cellDataType: 'dateTime',
                    filter: true,
                    valueFormatter: ({ value }) => (value as Date | null)?.toISOString() ?? '',
                },
            ],
            rowData: [
                { id: 'first', when: new Date(FIRST) },
                { id: 'second', when: new Date(SECOND) },
            ],
            getRowId: ({ data }) => data.id,
            enableAdvancedFilter: true,
            enableTimezoneConversion: true,
        });
        api.setAdvancedFilterModel({ filterType: 'dateTime', colId: 'when', type: 'equals', filter: SECOND_Z });
        await asyncSetTimeout(0);
        expect(AdvancedFilterHarness.get(api).value).not.toMatch(/Z[+-]\d{2}:\d{2}/);
        expect(displayedIds(api)).toEqual(['second']);
        const model = api.getAdvancedFilterModel();
        api.setAdvancedFilterModel(null);
        api.setAdvancedFilterModel(model);
        await asyncSetTimeout(0);
        expect(displayedIds(api)).toEqual(['second']);
    });
});
