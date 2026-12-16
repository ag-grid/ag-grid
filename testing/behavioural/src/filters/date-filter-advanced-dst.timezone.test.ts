import { waitFor } from '@testing-library/dom';
import { AdvancedFilterBuilderHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { AdvancedFilterModel, ColDef, ColumnAdvancedFilterModel, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, GridStateModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

import { describeInTimezones } from '../timezone-test-utils';

/**
 * AG-16444: with `enableTimezoneConversion`, an Advanced Filter datetime value in the hour a DST change repeats keeps
 * its instant. In America/New_York, 05:30Z and 06:30Z are both 01:30 local time on 2020-11-01; the expression text and
 * the model name the second with its offset, so every path that re-reads the text finds the same instant.
 */
interface Row {
    id: string;
    when: unknown;
}

const FIRST = Date.UTC(2020, 10, 1, 5, 30);
const SECOND = Date.UTC(2020, 10, 1, 6, 30);
const SECOND_Z = '2020-11-01T06:30:00Z';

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

        test('setAdvancedFilterModel selects the instant each value names', async () => {
            const api = await createGrid();
            await setModel(api, equals('2020-11-01T05:30:00Z'));
            expect(displayedIds(api)).toEqual(['first']);
            await setModel(api, equals(SECOND_Z));
            expect(displayedIds(api)).toEqual(['second']);
        });

        test('the second 01:30 carries its offset in the model; the first stays local', async () => {
            const api = await createGrid();
            await setModel(api, equals(SECOND_Z));
            const second = modelValue(api);
            await setModel(api, equals('2020-11-01T05:30:00Z'));
            const first = modelValue(api);
            if (timezone === 'America/New_York') {
                expect(second).toMatch(/^2020-11-01[ T]01:30:00-05:00$/);
                expect(first).toMatch(/^2020-11-01[ T]01:30:00$/);
            } else {
                expect(second).not.toMatch(/[+-]\d{2}:\d{2}$|Z$/);
            }
        });

        test('a value outside the repeated hour is written exactly as without the fix', async () => {
            const api = await createGrid();
            await setModel(api, equals('2020-10-10T10:10:10Z'));
            expect(modelValue(api)).not.toMatch(/[+-]\d{2}:\d{2}$|Z$/);
        });

        test('getAdvancedFilterModel → setAdvancedFilterModel keeps the second 01:30', async () => {
            const api = await createGrid();
            await setModel(api, equals(SECOND_Z));
            const model = api.getAdvancedFilterModel();
            await setModel(api, null);
            await setModel(api, model);
            expect(displayedIds(api)).toEqual(['second']);
        });

        test('getState → setState keeps the second 01:30', async () => {
            const api = await createGrid();
            await setModel(api, equals(SECOND_Z));
            const state = api.getState();
            await setModel(api, null);
            api.setState(state);
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(['second']);
        });

        test('a column refresh keeps the second 01:30', async () => {
            const api = await createGrid();
            await setModel(api, equals(SECOND_Z));
            api.setGridOption('columnDefs', columnDefs());
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(['second']);
        });

        test('re-entering the value in the builder keeps the second 01:30', async () => {
            const api = await createGrid();
            await setModel(api, equals(SECOND_Z));
            api.onFilterChanged();
            await asyncSetTimeout(0);
            const builder = await AdvancedFilterBuilderHarness.open(api);
            const condition = await waitFor(async () => {
                const [item] = await builder.conditionItems();
                expect(item).toBeDefined();
                return item;
            });
            const editor = await builder.openValueEditor(condition);
            // the value as the builder shows it, typed back in and committed
            editor.value = `${editor.value}`;
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            await asyncSetTimeout(0);
            await builder.apply();
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(['second']);
        });
    });
});
