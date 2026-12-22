import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { DataTypeDefinition } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

import { local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in which `dateParser` a range chart uses today to turn date strings into time axis values when the column has
 * `chartDataType: 'time'`. Every parser below returns 1 January 1999 UTC, so a value that is not that date shows the
 * parser was not called.
 */

describeInTimezones('date lock-in: range chart date parser', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            AllCommunityModule,
            ClientSideRowModelModule,
            CellSelectionModule,
            IntegratedChartsModule.with(AgChartsEnterpriseModule),
        ],
    });

    beforeAll(async () => {
        setupAgTestIds();
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => gridsManager.reset());

    function definition(base: 'dateString' | 'dateTimeString'): DataTypeDefinition {
        return {
            baseDataType: base,
            extendsDataType: base,
            dateParser: (value: string | undefined) => (value ? new Date(Date.UTC(1999, 0, 1)) : undefined),
            dateFormatter: (value: Date | undefined) => value?.toISOString(),
        } as DataTypeDefinition;
    }

    /** Charts `when` (with `chartDataType: 'time'`) against `gold` and returns each datum's `when`. */
    async function chartedValues(
        dataTypeDefinitions: Record<string, DataTypeDefinition>,
        cellDataType: string,
        values: string[]
    ) {
        const api = await gridsManager.createGridAndWait('chart', {
            dataTypeDefinitions,
            columnDefs: [{ field: 'when', cellDataType, chartDataType: 'time' }, { field: 'gold' }],
            rowData: values.map((when, index) => ({ when, gold: index + 1 })),
            cellSelection: true,
        });
        const ref = api.createRangeChart({ cellRange: { columns: ['when', 'gold'] }, chartType: 'line' })!;
        await ref.chart.waitForUpdate();
        return (ref.chart.getOptions() as any).data.map((datum: any) => datum.when);
    }

    test.each(['dateString', 'dateTimeString'] as const)(
        'a custom data type extending %s: its dateParser is ignored',
        async (base) => {
            const when = await chartedValues({ custom: definition(base) }, 'custom', [
                '2020-10-10T23:30:00',
                '2020-10-11T00:00:00',
            ]);

            // current behaviour: the grid's own parser reads the strings as local time.
            expect(when).toEqual([local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);
        }
    );

    test('overriding the built-in dateString definition: its dateParser is used', async () => {
        const when = await chartedValues({ dateString: definition('dateString') }, 'dateString', [
            '2020-10-10',
            '2020-10-11',
        ]);

        expect(when).toEqual([new Date(Date.UTC(1999, 0, 1)), new Date(Date.UTC(1999, 0, 1))]);
    });

    test('overriding the built-in dateTimeString definition: its dateParser is ignored', async () => {
        const when = await chartedValues({ dateTimeString: definition('dateTimeString') }, 'dateTimeString', [
            '2020-10-10',
            '2020-10-11',
        ]);

        // current behaviour: only `dateString` columns use the data type's parser.
        expect(when).toEqual([local(2020, 10, 10), local(2020, 10, 11)]);
    });
});
