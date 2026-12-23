import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { DataTypeDefinition } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

import { describeInTimezones } from '../timezone-test-utils';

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

    function definition(
        base: 'dateString' | 'dateTimeString',
        dateParser = (value: string | undefined) => (value ? new Date(Date.UTC(1999, 0, 1)) : undefined)
    ): DataTypeDefinition {
        return {
            baseDataType: base,
            extendsDataType: base,
            dateParser,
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
        'a custom data type extending %s: its dateParser is used',
        async (base) => {
            const when = await chartedValues({ custom: definition(base) }, 'custom', [
                '2020-10-10T23:30:00',
                '2020-10-11T00:00:00',
            ]);

            expect(when).toEqual([new Date(Date.UTC(1999, 0, 1)), new Date(Date.UTC(1999, 0, 1))]);
        }
    );

    test('overriding the built-in dateString definition: its dateParser is used', async () => {
        const when = await chartedValues({ dateString: definition('dateString') }, 'dateString', [
            '2020-10-10',
            '2020-10-11',
        ]);

        expect(when).toEqual([new Date(Date.UTC(1999, 0, 1)), new Date(Date.UTC(1999, 0, 1))]);
    });

    test('overriding the built-in dateTimeString definition: its dateParser is used', async () => {
        const when = await chartedValues({ dateTimeString: definition('dateTimeString') }, 'dateTimeString', [
            '2020-10-10',
            '2020-10-11',
        ]);

        expect(when).toEqual([new Date(Date.UTC(1999, 0, 1)), new Date(Date.UTC(1999, 0, 1))]);
    });

    test.each(['dateString', 'dateTimeString'] as const)(
        'a custom data type extending %s with a non-ISO dateParser: every row is plotted',
        async (base) => {
            const parseDayMonthYear = (value: string | undefined) => {
                const match = value?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
                return match ? new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])) : undefined;
            };
            const when = await chartedValues({ dayMonthYear: definition(base, parseDayMonthYear) }, 'dayMonthYear', [
                '25/12/2020',
                '26/12/2020',
            ]);

            expect(when).toEqual([new Date(2020, 11, 25), new Date(2020, 11, 26)]);
        }
    );
});
