import {
    ColumnFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { DateFilterModel, GridApi, ICombinedSimpleModel } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, setupAgTestIds } from 'ag-grid-community';

import { describeInTimezones } from '../timezone-test-utils';

/**
 * AG-16444: with `enableTimezoneConversion`, a Date Filter operand in the hour a DST change repeats keeps its instant
 * while the filter rebuilds its model from the inputs. In America/New_York, 05:30Z and 06:30Z are both 01:30 local
 * time on 2020-11-01, and the date input shows that local time without its offset.
 */
interface Row {
    id: string;
    when: Date;
}

const SECOND_0130 = '2020-11-01T06:30:00Z';
const SECOND_0145 = '2020-11-01T06:45:00Z';

describeInTimezones('Date Filter operands in the hour a DST change repeats (AG-16444)', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, DateFilterModule] });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    async function createGrid(): Promise<GridApi<Row>> {
        return gridsManager.createGridAndWait<Row>('grid', {
            columnDefs: [{ field: 'when', cellDataType: 'dateTime', filter: 'agDateColumnFilter' }],
            rowData: [
                { id: 'first', when: new Date(Date.UTC(2020, 10, 1, 5, 30)) },
                { id: 'second', when: new Date(Date.UTC(2020, 10, 1, 6, 30)) },
            ],
            getRowId: ({ data }) => data.id,
            enableTimezoneConversion: true,
        });
    }

    async function setModel(api: GridApi<Row>, model: DateFilterModel | ICombinedSimpleModel<DateFilterModel>) {
        await api.setColumnFilterModel('when', model);
        api.onFilterChanged();
        await asyncSetTimeout(0);
    }

    test('changing only the operator keeps the second 01:30', async () => {
        const api = await createGrid();
        await setModel(api, { filterType: 'date', type: 'equals', dateFrom: SECOND_0130, dateTo: null });
        const { dateFrom } = api.getColumnFilterModel('when') as DateFilterModel;

        const filter = await ColumnFilterHarness.open(api, 'when');
        await filter.selectOperator('After');

        const after = api.getColumnFilterModel('when') as DateFilterModel;
        expect(after.type).toBe('greaterThan');
        expect(Date.parse(after.dateFrom!)).toBe(Date.parse(dateFrom!));
    });

    test('rebuilding the model for another condition keeps both bounds of the first', async () => {
        const api = await createGrid();
        await setModel(api, {
            filterType: 'date',
            operator: 'AND',
            conditions: [
                { filterType: 'date', type: 'inRange', dateFrom: SECOND_0130, dateTo: SECOND_0145 },
                { filterType: 'date', type: 'notEqual', dateFrom: '2020-10-10T10:10:10Z', dateTo: null },
            ],
        });
        const [inRange] = (api.getColumnFilterModel('when') as ICombinedSimpleModel<DateFilterModel>).conditions;

        const filter = await ColumnFilterHarness.open(api, 'when');
        await filter.selectOperator('Before', 1);

        const model = api.getColumnFilterModel('when') as ICombinedSimpleModel<DateFilterModel>;
        const instants = ({ type, dateFrom, dateTo }: DateFilterModel) => [
            type,
            Date.parse(dateFrom!),
            Date.parse(dateTo!),
        ];
        expect(instants(model.conditions[0])).toEqual(instants(inRange));
        expect(model.conditions[1].type).toBe('lessThan');
    });
});
