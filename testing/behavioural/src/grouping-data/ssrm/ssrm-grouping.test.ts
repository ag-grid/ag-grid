import { waitFor } from '@testing-library/dom';
import {
    GridRows,
    TestGridsManager,
    clickMenuOption,
    ssrmExpandAndLoadAll,
    unindentText,
    waitForNoLoadingRows,
} from 'ag-test-utils';

import type {
    GetRowIdParams,
    IServerSideDatasource,
    IServerSideGetRowsParams,
    IServerSideGetRowsRequest,
} from 'ag-grid-community';
import {
    CsvExportModule,
    GRAND_TOTAL_ROW_ID,
    GROUP_TOTAL_ROW_ID_PREFIX,
    GridStateModule,
    getGridElement,
} from 'ag-grid-community';
import {
    ColumnMenuModule,
    DuplicateColumnsModule,
    RowGroupingModule,
    ServerSideRowModelModule,
    TreeDataModule,
} from 'ag-grid-enterprise';

describe('csv exports for server-side grouping', () => {
    const gridManager = new TestGridsManager({
        modules: [CsvExportModule, RowGroupingModule, ServerSideRowModelModule],
    });

    beforeEach(() => {
        gridManager.reset();
    });

    afterEach(() => {
        gridManager.reset();
    });

    interface ServerSideRow {
        id: string;
        country: string;
        year: string;
        medals: number;
    }

    type ServerSideResponseRow = Partial<ServerSideRow> & {
        id: string;
        group?: true;
        leafGroup?: boolean;
        key?: string | null;
        groupData?: Record<string, string | null>;
    };

    const serverSideRows: ServerSideRow[] = [
        { id: 'ie-2000-1', country: 'Ireland', year: '2000', medals: 2 },
        { id: 'ie-2000-2', country: 'Ireland', year: '2000', medals: 3 },
        { id: 'ie-blank-1', country: 'Ireland', year: '', medals: 1 },
        { id: 'es-2000-1', country: 'Spain', year: '2000', medals: 4 },
        { id: 'es-2001-1', country: 'Spain', year: '2001', medals: 5 },
        { id: 'blank-2000-1', country: '', year: '2000', medals: 6 },
        { id: 'blank-2000-2', country: '', year: '2000', medals: 7 },
        { id: 'blank-2001-1', country: '', year: '2001', medals: 8 },
        { id: 'blank-blank-1', country: '', year: '', medals: 9 },
    ];

    const normaliseGroupKey = (key: string | null | undefined): string => (key == null || key === '' ? 'BLANK' : key);

    const getGroupId = (groupKeys: Array<string | null>, field: string, value: string | null | undefined) =>
        [...groupKeys.map(normaliseGroupKey), `${field}:${normaliseGroupKey(value)}`].join('|') || 'root';

    const getDataForRequest = (request: IServerSideGetRowsRequest): ServerSideResponseRow[] => {
        const rowGroupCols = request.rowGroupCols ?? [];
        const groupKeys = (request.groupKeys ?? []) as Array<string | null>;

        const normaliseForComparison = (value: string | null | undefined) => (value == null ? '' : value);

        const matching = serverSideRows.filter((row) =>
            groupKeys.every((key, idx) => {
                const field = rowGroupCols[idx].field! as keyof ServerSideRow;
                return (row[field] ?? '') === normaliseForComparison(key);
            })
        );

        if (rowGroupCols.length > groupKeys.length) {
            const nextField = rowGroupCols[groupKeys.length].field! as keyof ServerSideRow;
            const seen = new Set<string>();
            const rows: ServerSideResponseRow[] = [];

            for (const row of matching) {
                const rawValue = (row[nextField] ?? '') as string;
                const seenKey = rawValue === '' ? '__BLANK__' : rawValue;
                if (seen.has(seenKey)) {
                    continue;
                }
                seen.add(seenKey);
                const keyValue = rawValue === '' ? null : rawValue;
                const valueForData = rawValue;
                const childRows = matching.filter((candidate) => (candidate[nextField] ?? '') === rawValue);
                const medals = childRows.reduce((total, candidate) => total + (candidate.medals ?? 0), 0);
                rows.push({
                    id: getGroupId(groupKeys, nextField, keyValue),
                    key: keyValue,
                    [nextField]: valueForData,
                    groupData: { [nextField]: keyValue },
                    group: true,
                    leafGroup: groupKeys.length === rowGroupCols.length - 1,
                    medals,
                });
            }
            return rows;
        }

        return matching.map((row) => ({ ...row }));
    };

    const createDatasource = (): IServerSideDatasource => ({
        getRows(params: IServerSideGetRowsParams) {
            const { request } = params;
            const rowData = getDataForRequest(request);
            setTimeout(() => {
                params.success?.({ rowData });
            }, 0);
        },
    });

    const getRowId = ({ data, parentKeys }: GetRowIdParams<ServerSideRow>): string => {
        if (data.id) {
            return data.id;
        }
        const keySegments = [...(parentKeys ?? [])];
        if ('country' in data) {
            keySegments.push(`country:${data.country ?? ''}`);
        }
        if ('year' in data && data.year !== undefined) {
            keySegments.push(`year:${data.year ?? ''}`);
        }
        return keySegments.join('|') || 'root';
    };

    test('grouping with aggregation and blanks ', async () => {
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'medals', headerName: 'Medals', aggFunc: 'sum' },
            ],
            autoGroupColumnDef: { headerName: 'Country', useValueFormatterForExport: false },
            groupDisplayType: 'multipleColumns',
            showOpenedGroup: true,
            rowModelType: 'serverSide',
            serverSideDatasource: createDatasource(),
            getRowId,
            groupTotalRow: 'bottom',
        });

        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        const gridRows = new GridRows(api, 'ssrm grouping state');
        await gridRows.check(unindentText`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-year:null
            ├─┬ GROUP id:"country:Ireland" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:null country:"Ireland"
            │ ├─┬ GROUP-leafGroup id:"Ireland|year:2000" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" year:"2000"
            │ │ ├── LEAF id:ie-2000-1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" country:"Ireland" year:"2000" medals:2
            │ │ ├── LEAF id:ie-2000-2 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" country:"Ireland" year:"2000" medals:3
            │ │ └─ footer collapsed id:"rowGroupFooter_Ireland|year:2000" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:5
            │ ├─┬ GROUP-leafGroup id:"Ireland|year:BLANK" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"(Blanks)" year:""
            │ │ ├── LEAF id:ie-blank-1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"(Blanks)" country:"Ireland" year:"" medals:1
            │ │ └─ footer collapsed id:"rowGroupFooter_Ireland|year:BLANK" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"Total (Blanks)" year:"" medals:1
            │ └─ footer collapsed id:"rowGroupFooter_country:Ireland" ag-Grid-AutoColumn-country:"Total Ireland" ag-Grid-AutoColumn-year:null country:"Ireland" medals:6
            ├─┬ GROUP id:"country:Spain" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:null country:"Spain"
            │ ├─┬ GROUP-leafGroup id:"Spain|year:2000" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2000" year:"2000"
            │ │ ├── LEAF id:es-2000-1 ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2000" country:"Spain" year:"2000" medals:4
            │ │ └─ footer collapsed id:"rowGroupFooter_Spain|year:2000" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:4
            │ ├─┬ GROUP-leafGroup id:"Spain|year:2001" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2001" year:"2001"
            │ │ ├── LEAF id:es-2001-1 ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2001" country:"Spain" year:"2001" medals:5
            │ │ └─ footer collapsed id:"rowGroupFooter_Spain|year:2001" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"Total 2001" year:"2001" medals:5
            │ └─ footer collapsed id:"rowGroupFooter_country:Spain" ag-Grid-AutoColumn-country:"Total Spain" ag-Grid-AutoColumn-year:null country:"Spain" medals:9
            └─┬ GROUP id:"country:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:null country:""
            · ├─┬ GROUP-leafGroup id:"BLANK|year:2000" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" year:"2000"
            · │ ├── LEAF id:blank-2000-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" country:"" year:"2000" medals:6
            · │ ├── LEAF id:blank-2000-2 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" country:"" year:"2000" medals:7
            · │ └─ footer collapsed id:"rowGroupFooter_BLANK|year:2000" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:13
            · ├─┬ GROUP-leafGroup id:"BLANK|year:2001" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2001" year:"2001"
            · │ ├── LEAF id:blank-2001-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2001" country:"" year:"2001" medals:8
            · │ └─ footer collapsed id:"rowGroupFooter_BLANK|year:2001" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total 2001" year:"2001" medals:8
            · ├─┬ GROUP-leafGroup id:"BLANK|year:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"(Blanks)" year:""
            · │ ├── LEAF id:blank-blank-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"(Blanks)" country:"" year:"" medals:9
            · │ └─ footer collapsed id:"rowGroupFooter_BLANK|year:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total (Blanks)" year:"" medals:9
            · └─ footer collapsed id:"rowGroupFooter_country:BLANK" ag-Grid-AutoColumn-country:"Total (Blanks)" ag-Grid-AutoColumn-year:null country:"" medals:30
        `);

        const irelandGroupTotal = api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'country:Ireland');
        expect(irelandGroupTotal?.footer).toBe(true);
        expect(irelandGroupTotal?.data?.medals).toBe(6);

        const irelandYear2000Total = api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'Ireland|year:2000');
        expect(irelandYear2000Total?.footer).toBe(true);
        expect(irelandYear2000Total?.data?.medals).toBe(5);

        expect(api.getCellValue({ rowNode: irelandGroupTotal!, colKey: 'ag-Grid-AutoColumn-country' })).toBe('Ireland');
        expect(api.getCellValue({ rowNode: irelandYear2000Total!, colKey: 'ag-Grid-AutoColumn-year' })).toBe('2000');

        expect(unindentText(api.getDataAsCsv({ suppressQuotes: true }))).toEqual(unindentText`
            Country,Country,sum(Medals)
            Ireland,,
            Ireland,2000,
            Ireland,2000,2
            Ireland,2000,3
            Ireland,Total 2000,5
            Ireland,(Blanks),
            Ireland,(Blanks),1
            Ireland,Total (Blanks),1
            Total Ireland,,6
            Spain,,
            Spain,2000,
            Spain,2000,4
            Spain,Total 2000,4
            Spain,2001,
            Spain,2001,5
            Spain,Total 2001,5
            Total Spain,,9
            (Blanks),,
            (Blanks),2000,
            (Blanks),2000,6
            (Blanks),2000,7
            (Blanks),Total 2000,13
            (Blanks),2001,
            (Blanks),2001,8
            (Blanks),Total 2001,8
            (Blanks),(Blanks),
            (Blanks),(Blanks),9
            (Blanks),Total (Blanks),9
            Total (Blanks),,30
        `);
    });

    test('grouping with aggregation and blanks (groupHideOpenParents)', async () => {
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'medals', headerName: 'Medals', aggFunc: 'sum' },
            ],
            autoGroupColumnDef: { headerName: 'Country', useValueFormatterForExport: false },
            groupDisplayType: 'multipleColumns',
            groupHideOpenParents: true,
            showOpenedGroup: true,
            rowModelType: 'serverSide',
            serverSideDatasource: createDatasource(),
            getRowId,
            groupTotalRow: 'bottom',
        });

        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        const gridRows = new GridRows(api, 'ssrm grouping state');
        await gridRows.check(unindentText`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-year:null
            ├── LEAF id:ie-2000-1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" country:"Ireland" year:"2000" medals:2
            ├── LEAF id:ie-2000-2 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" country:"Ireland" year:"2000" medals:3
            ├─ footer collapsed id:"rowGroupFooter_Ireland|year:2000" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:5
            ├── LEAF id:ie-blank-1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"(Blanks)" country:"Ireland" year:"" medals:1
            ├─ footer collapsed id:"rowGroupFooter_Ireland|year:BLANK" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"Total (Blanks)" year:"" medals:1
            ├─ footer collapsed id:"rowGroupFooter_country:Ireland" ag-Grid-AutoColumn-country:"Total Ireland" ag-Grid-AutoColumn-year:null country:"Ireland" medals:6
            ├── LEAF id:es-2000-1 ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2000" country:"Spain" year:"2000" medals:4
            ├─ footer collapsed id:"rowGroupFooter_Spain|year:2000" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:4
            ├── LEAF id:es-2001-1 ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2001" country:"Spain" year:"2001" medals:5
            ├─ footer collapsed id:"rowGroupFooter_Spain|year:2001" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"Total 2001" year:"2001" medals:5
            ├─ footer collapsed id:"rowGroupFooter_country:Spain" ag-Grid-AutoColumn-country:"Total Spain" ag-Grid-AutoColumn-year:null country:"Spain" medals:9
            ├── LEAF id:blank-2000-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" country:"" year:"2000" medals:6
            ├── LEAF id:blank-2000-2 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" country:"" year:"2000" medals:7
            ├─ footer collapsed id:"rowGroupFooter_BLANK|year:2000" ag-Grid-AutoColumn-country:"" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:13
            ├── LEAF id:blank-2001-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2001" country:"" year:"2001" medals:8
            ├─ footer collapsed id:"rowGroupFooter_BLANK|year:2001" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total 2001" year:"2001" medals:8
            ├── LEAF id:blank-blank-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"(Blanks)" country:"" year:"" medals:9
            ├─ footer collapsed id:"rowGroupFooter_BLANK|year:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total (Blanks)" year:"" medals:9
            └─ footer collapsed id:"rowGroupFooter_country:BLANK" ag-Grid-AutoColumn-country:"Total (Blanks)" ag-Grid-AutoColumn-year:null country:"" medals:30
        `);

        expect(unindentText(api.getDataAsCsv({ suppressQuotes: true }))).toEqual(unindentText`
            Country,Country,sum(Medals)
            Ireland,2000,2
            Ireland,2000,3
            Ireland,Total 2000,5
            Ireland,(Blanks),1
            Ireland,Total (Blanks),1
            Total Ireland,,6
            Spain,2000,4
            Spain,Total 2000,4
            Spain,2001,5
            Spain,Total 2001,5
            Total Spain,,9
            (Blanks),2000,6
            (Blanks),2000,7
            ,Total 2000,13
            (Blanks),2001,8
            (Blanks),Total 2001,8
            (Blanks),(Blanks),9
            (Blanks),Total (Blanks),9
            Total (Blanks),,30
        `);
    });

    test('grouping csv export with aggregation and blanks (groupHideParentOfSingleChild)', async () => {
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'medals', headerName: 'Medals', aggFunc: 'sum' },
            ],
            autoGroupColumnDef: { headerName: 'Country', useValueFormatterForExport: false },
            groupDisplayType: 'multipleColumns',
            groupHideParentOfSingleChild: true,
            showOpenedGroup: true,
            rowModelType: 'serverSide',
            serverSideDatasource: createDatasource(),
            getRowId,
            groupTotalRow: 'bottom',
        });

        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        const gridRows = new GridRows(api, 'ssrm grouping state');
        await gridRows.check(unindentText`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-year:null
            ├─┬ GROUP id:"country:Ireland" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:null country:"Ireland"
            │ ├─┬ GROUP-leafGroup id:"Ireland|year:2000" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" year:"2000"
            │ │ ├── LEAF id:ie-2000-1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" country:"Ireland" year:"2000" medals:2
            │ │ ├── LEAF id:ie-2000-2 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"2000" country:"Ireland" year:"2000" medals:3
            │ │ └─ footer collapsed id:"rowGroupFooter_Ireland|year:2000" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:5
            │ ├─┬ GROUP-leafGroup id:"Ireland|year:BLANK" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"(Blanks)" year:""
            │ │ ├── LEAF id:ie-blank-1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"(Blanks)" country:"Ireland" year:"" medals:1
            │ │ └─ footer collapsed id:"rowGroupFooter_Ireland|year:BLANK" ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-year:"Total (Blanks)" year:"" medals:1
            │ └─ footer collapsed id:"rowGroupFooter_country:Ireland" ag-Grid-AutoColumn-country:"Total Ireland" ag-Grid-AutoColumn-year:null country:"Ireland" medals:6
            ├─┬ GROUP id:"country:Spain" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:null country:"Spain"
            │ ├─┬ GROUP-leafGroup id:"Spain|year:2000" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2000" year:"2000"
            │ │ ├── LEAF id:es-2000-1 ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2000" country:"Spain" year:"2000" medals:4
            │ │ └─ footer collapsed id:"rowGroupFooter_Spain|year:2000" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:4
            │ ├─┬ GROUP-leafGroup id:"Spain|year:2001" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2001" year:"2001"
            │ │ ├── LEAF id:es-2001-1 ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"2001" country:"Spain" year:"2001" medals:5
            │ │ └─ footer collapsed id:"rowGroupFooter_Spain|year:2001" ag-Grid-AutoColumn-country:"Spain" ag-Grid-AutoColumn-year:"Total 2001" year:"2001" medals:5
            │ └─ footer collapsed id:"rowGroupFooter_country:Spain" ag-Grid-AutoColumn-country:"Total Spain" ag-Grid-AutoColumn-year:null country:"Spain" medals:9
            └─┬ GROUP id:"country:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:null country:""
            · ├─┬ GROUP-leafGroup id:"BLANK|year:2000" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" year:"2000"
            · │ ├── LEAF id:blank-2000-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" country:"" year:"2000" medals:6
            · │ ├── LEAF id:blank-2000-2 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2000" country:"" year:"2000" medals:7
            · │ └─ footer collapsed id:"rowGroupFooter_BLANK|year:2000" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total 2000" year:"2000" medals:13
            · ├─┬ GROUP-leafGroup id:"BLANK|year:2001" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2001" year:"2001"
            · │ ├── LEAF id:blank-2001-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"2001" country:"" year:"2001" medals:8
            · │ └─ footer collapsed id:"rowGroupFooter_BLANK|year:2001" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total 2001" year:"2001" medals:8
            · ├─┬ GROUP-leafGroup id:"BLANK|year:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"(Blanks)" year:""
            · │ ├── LEAF id:blank-blank-1 ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"(Blanks)" country:"" year:"" medals:9
            · │ └─ footer collapsed id:"rowGroupFooter_BLANK|year:BLANK" ag-Grid-AutoColumn-country:"(Blanks)" ag-Grid-AutoColumn-year:"Total (Blanks)" year:"" medals:9
            · └─ footer collapsed id:"rowGroupFooter_country:BLANK" ag-Grid-AutoColumn-country:"Total (Blanks)" ag-Grid-AutoColumn-year:null country:"" medals:30
        `);

        const csv = unindentText(api.getDataAsCsv({ suppressQuotes: true }));

        expect(csv).toEqual(unindentText`
            Country,Country,sum(Medals)
            Ireland,,
            Ireland,2000,
            Ireland,2000,2
            Ireland,2000,3
            Ireland,Total 2000,5
            Ireland,(Blanks),
            Ireland,(Blanks),1
            Ireland,Total (Blanks),1
            Total Ireland,,6
            Spain,,
            Spain,2000,
            Spain,2000,4
            Spain,Total 2000,4
            Spain,2001,
            Spain,2001,5
            Spain,Total 2001,5
            Total Spain,,9
            (Blanks),,
            (Blanks),2000,
            (Blanks),2000,6
            (Blanks),2000,7
            (Blanks),Total 2000,13
            (Blanks),2001,
            (Blanks),2001,8
            (Blanks),Total 2001,8
            (Blanks),(Blanks),
            (Blanks),(Blanks),9
            (Blanks),Total (Blanks),9
            Total (Blanks),,30
        `);
    });
});

describe('SSRM footer mirrors the group field value', () => {
    const gridManager = new TestGridsManager({
        modules: [RowGroupingModule, ServerSideRowModelModule],
    });

    beforeEach(() => gridManager.reset());
    afterEach(() => gridManager.reset());

    const createMirrorDatasource = (): IServerSideDatasource => ({
        getRows(params: IServerSideGetRowsParams) {
            const isRoot = (params.request.groupKeys ?? []).length === 0;
            setTimeout(() => {
                params.success?.({
                    rowData: isRoot
                        ? [
                              {
                                  id: 'g-Ireland',
                                  key: 'Ireland',
                                  country: 'Ireland',
                                  meta: { label: 'meta-IE' },
                                  group: true,
                                  leafGroup: true,
                              },
                          ]
                        : [
                              { id: 'ie-1', country: 'Ireland', meta: { label: 'meta-IE' }, sales: 10 },
                              { id: 'ie-2', country: 'Ireland', meta: { label: 'meta-IE' }, sales: 20 },
                          ],
                });
            }, 0);
        },
    });

    test('footer reads the group field, not the column dotted field', async () => {
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { colId: 'countryCol', field: 'country', rowGroup: true, hide: true },
                { colId: 'grp', showRowGroup: 'country', field: 'meta.label', cellRenderer: 'agGroupCellRenderer' },
                { field: 'sales', aggFunc: 'sum' },
            ],
            groupDisplayType: 'custom',
            rowModelType: 'serverSide',
            serverSideDatasource: createMirrorDatasource(),
            getRowId: ({ data, parentKeys }: GetRowIdParams) =>
                data.id ?? [...(parentKeys ?? []), data.country].join('|'),
            groupTotalRow: 'bottom',
        });

        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        // 'grp' names countryCol by field; its footer mirrors `country` ('Ireland'), not its own `meta.label`.
        await new GridRows(api, 'ssrm footer mirrors group field').check(`
            ROOT id:ROOT_NODE_ID grp:null
            └─┬ GROUP-leafGroup id:g-Ireland countryCol:"Ireland" grp:"Ireland"
            · ├── LEAF id:ie-1 countryCol:"Ireland" grp:"meta-IE" sales:10
            · ├── LEAF id:ie-2 countryCol:"Ireland" grp:"meta-IE" sales:20
            · └─ footer collapsed id:rowGroupFooter_g-Ireland countryCol:"Ireland" grp:"Total Ireland"
        `);

        const footerNode = api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'g-Ireland')!;
        expect(footerNode.footer).toBe(true);

        expect(api.getCellValue({ rowNode: footerNode, colKey: 'grp' })).toBe('Ireland');
    });

    test('a group total row turned on after load takes the height getRowHeight gives it, not its group', async () => {
        const footerUiLevels = new Set<number>();
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sales', aggFunc: 'sum' },
            ],
            rowModelType: 'serverSide',
            serverSideDatasource: createMirrorDatasource(),
            getRowId: ({ data }: GetRowIdParams) => data.id,
            getRowHeight: ({ node }) => {
                if (node.footer) {
                    footerUiLevels.add(node.uiLevel);
                }
                return node.footer ? (node.sibling ? 30 : 99) : 50;
            },
        });
        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        api.setGridOption('groupTotalRow', 'bottom');

        await waitFor(() => expect(api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'g-Ireland')?.rowHeight).toBe(30));
        const footerNode = api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'g-Ireland')!;
        expect(api.getRowNode('g-Ireland')!.rowHeight).toBe(50);
        expect(footerNode.rowTop).toBe(150);
        expect(footerUiLevels).toEqual(new Set([1]));
    });

    test('resetting row heights asks a group total row its own height again', async () => {
        let totalRowHeight = 30;
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sales', aggFunc: 'sum' },
            ],
            rowModelType: 'serverSide',
            serverSideDatasource: createMirrorDatasource(),
            getRowId: ({ data }: GetRowIdParams) => data.id,
            groupTotalRow: 'bottom',
            getRowHeight: ({ node }) => (node.footer ? totalRowHeight : 50),
        });
        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);
        await waitFor(() => expect(api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'g-Ireland')?.rowHeight).toBe(30));

        totalRowHeight = 60;
        api.resetRowHeights();

        expect(api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'g-Ireland')!.rowHeight).toBe(60);
    });
});

describe('SSRM group total row callback disagreeing with the footer sibling', () => {
    const gridManager = new TestGridsManager({
        modules: [CsvExportModule, RowGroupingModule, ServerSideRowModelModule],
    });

    beforeEach(() => gridManager.reset());
    afterEach(() => gridManager.reset());

    const createDatasource = (): IServerSideDatasource => ({
        getRows(params: IServerSideGetRowsParams) {
            const isRoot = (params.request.groupKeys ?? []).length === 0;
            setTimeout(() => {
                params.success?.({
                    rowData: isRoot
                        ? [{ id: 'g-Ireland', key: 'Ireland', country: 'Ireland', group: true, leafGroup: true }]
                        : [
                              { id: 'ie-1', country: 'Ireland', medals: 2 },
                              { id: 'ie-2', country: 'Ireland', medals: 3 },
                          ],
                });
            }, 0);
        },
    });

    // a function-valued `groupTotalRow` is re-read on export while the footer node is only created when
    // display indexes are assigned, so the two can disagree and the export must skip the missing footer
    async function exportSkipsFooterlessGroupTotalRow(position: 'top' | 'bottom'): Promise<void> {
        let footerPosition: 'top' | 'bottom' | undefined = undefined;

        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'medals', headerName: 'Medals', aggFunc: 'sum' },
            ],
            autoGroupColumnDef: { headerName: 'Country', useValueFormatterForExport: false },
            rowModelType: 'serverSide',
            serverSideDatasource: createDatasource(),
            getRowId: ({ data }: GetRowIdParams) => data.id,
            groupTotalRow: () => footerPosition,
        });

        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        expect(api.getRowNode(GROUP_TOTAL_ROW_ID_PREFIX + 'g-Ireland')).toBeUndefined();

        footerPosition = position;

        expect(unindentText(api.getDataAsCsv({ suppressQuotes: true }))).toEqual(unindentText`
            Country,sum(Medals)
             -> Ireland,
            ,2
            ,3
        `);
    }

    test('export skips a top group total row with no footer sibling', async () => {
        await exportSkipsFooterlessGroupTotalRow('top');
    });

    test('export skips a bottom group total row with no footer sibling', async () => {
        await exportSkipsFooterlessGroupTotalRow('bottom');
    });
});

describe('SSRM custom group column naming its grouped column', () => {
    const gridManager = new TestGridsManager({
        modules: [RowGroupingModule, ServerSideRowModelModule],
    });

    beforeEach(() => {
        gridManager.reset();
    });

    afterEach(() => {
        gridManager.reset();
    });

    const rows: Record<string, string | number>[] = [
        { id: '1', country: 'Spain', year: '2000', gold: 1 },
        { id: '2', country: 'Italy', year: '2001', gold: 2 },
        { id: '3', country: 'Spain', year: '2001', gold: 4 },
    ];

    const createDatasource = (requests: string[] = []): IServerSideDatasource => ({
        getRows(params: IServerSideGetRowsParams) {
            const { groupKeys, rowGroupCols } = params.request;
            requests.push(JSON.stringify(groupKeys));
            const matching = rows.filter((row) =>
                groupKeys.every((key, i) => row[rowGroupCols[i].field ?? ''] === key)
            );
            let rowData: object[] = matching;
            if (groupKeys.length < rowGroupCols.length) {
                const field = rowGroupCols[groupKeys.length].field ?? '';
                const keys = [...new Set(matching.map((row) => row[field]))].sort();
                rowData = keys.map((key) => ({ id: ['g', ...groupKeys, key].join('-'), [field]: key }));
            }
            setTimeout(() => params.success({ rowData }), 0);
        },
    });

    test('a column whose colId is the name wins over one whose field is, for group total rows too', async () => {
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { colId: 'g', showRowGroup: 'country', cellRenderer: 'agGroupCellRenderer' },
                { colId: 'country', field: 'year', rowGroup: true, hide: true },
                { colId: 'cc', field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            groupDisplayType: 'custom',
            rowModelType: 'serverSide',
            serverSideDatasource: createDatasource(),
            getRowId: (params: GetRowIdParams) => params.data.id,
            groupTotalRow: 'bottom',
            isServerSideGroupOpenByDefault: () => true,
        });
        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);

        // 'g' shows the year groups: the country groups and their totals show nothing in it
        const totals: string[] = [];
        api.forEachNode((node) => {
            if (node.sibling) {
                const value = api.getCellValue({ rowNode: node.sibling, colKey: 'g', useFormatter: true });
                totals.push(`${node.sibling.id} ${value ?? ''}`.trim());
            }
        });
        expect(totals).toEqual([
            'rowGroupFooter_g-2000 Total 2000',
            'rowGroupFooter_g-2000-Spain',
            'rowGroupFooter_g-2001 Total 2001',
            'rowGroupFooter_g-2001-Italy',
            'rowGroupFooter_g-2001-Spain',
        ]);
    });

    test('sorting a group column naming its grouped column by field asks again for the level it shows', async () => {
        const requests: string[] = [];
        const api = await gridManager.createGridAndWait(null, {
            columnDefs: [
                { colId: 'g', showRowGroup: 'country', cellRenderer: 'agGroupCellRenderer' },
                { colId: 'cc', field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            // a comparator of its own: the group column sorts alone, its grouped column keeps no sort
            autoGroupColumnDef: { comparator: (a, b) => String(a).localeCompare(String(b)) },
            groupDisplayType: 'custom',
            rowModelType: 'serverSide',
            serverSideDatasource: createDatasource(requests),
            getRowId: (params: GetRowIdParams) => params.data.id,
            isServerSideGroupOpenByDefault: () => true,
        });
        await ssrmExpandAndLoadAll(api);
        await waitForNoLoadingRows(api);
        requests.length = 0;

        api.applyColumnState({ state: [{ colId: 'g', sort: 'asc' }] });

        await waitFor(() => expect(requests.sort()).toEqual(['["Italy"]', '["Spain"]', '[]']));
    });
});

describe('a duplicated value column with server-side grouping', () => {
    const gridManager = new TestGridsManager({
        modules: [
            ColumnMenuModule,
            DuplicateColumnsModule,
            GridStateModule,
            RowGroupingModule,
            ServerSideRowModelModule,
            TreeDataModule,
        ],
    });

    afterEach(() => {
        gridManager.reset();
    });

    const leaves = [
        { id: 'us-2020', country: 'USA', gold: 8 },
        { id: 'us-2024', country: 'USA', gold: 4 },
        { id: 'ru-2020', country: 'Russia', gold: 2 },
        { id: 'ru-2024', country: 'Russia', gold: 6 },
    ];
    const aggregate = (aggFunc: string, values: number[]) => {
        const sum = values.reduce((a, b) => a + b, 0);
        return aggFunc === 'avg' ? sum / values.length : sum;
    };

    // Returns each aggregate under its value column's id, as the request's valueCols name it.
    const datasource: IServerSideDatasource = {
        getRows: (params: IServerSideGetRowsParams) => {
            const { groupKeys, valueCols } = params.request;
            const totals = (country: string | null) => {
                const values = leaves.filter((row) => country === null || row.country === country).map((r) => r.gold);
                return Object.fromEntries(valueCols.map((col) => [col.id, aggregate(col.aggFunc!, values)]));
            };
            const rowData = groupKeys.length
                ? leaves.filter((row) => row.country === groupKeys[0]).map((row) => ({ ...row }))
                : ['USA', 'Russia'].map((country) => ({ id: country, country, ...totals(country) }));
            params.success({ rowData, grandTotalData: totals(null) });
        },
    };

    test('group, group total and grand total rows show the copy its own aggregate; leaf rows show the field', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-value-col', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
            groupTotalRow: 'bottom',
            grandTotalRow: 'bottom',
            getRowId: ({ data, parentKeys }) => [...(parentKeys ?? []), data.id].join('/'),
            rowModelType: 'serverSide',
            serverSideDatasource: datasource,
        });
        await waitForNoLoadingRows(api);
        api.setColumnAggFunc('duplicate_1', 'avg');
        await waitFor(() => expect(api.getRowNode('USA')?.data.duplicate_1).toBe(6));
        api.getRowNode('USA')!.setExpanded(true);
        await waitForNoLoadingRows(api);

        const cellText = (rowId: string, colId: string) =>
            getGridElement(api)!.querySelector(`.ag-row[row-id="${rowId}"] .ag-cell[col-id="${colId}"]`)?.textContent;
        const values = (rowId: string) => {
            const rowNode = api.getRowNode(rowId)!;
            return ['gold', 'duplicate_1'].map((colKey) => api.getCellValue({ rowNode, colKey }));
        };
        expect({
            openGroupCells: ['gold', 'duplicate_1'].map((colId) => cellText('USA', colId)),
            group: values('Russia'),
            groupTotal: values(GROUP_TOTAL_ROW_ID_PREFIX + 'USA'),
            grandTotal: values(GRAND_TOTAL_ROW_ID),
            leaf: values('USA/us-2020'),
        }).toEqual({
            openGroupCells: ['', ''],
            group: [8, 4],
            groupTotal: [12, 6],
            grandTotal: [20, 5],
            leaf: [8, 8],
        });
    });

    test('a copy whose source is gone shows #REF! on group rows too', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-ref-error', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'silver', aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
                aggregation: { aggregationModel: [{ colId: 'duplicate_1', aggFunc: 'sum' }] },
                rowGroup: { groupColIds: ['country'] },
            },
            getRowId: (params) => params.data.id,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) =>
                    params.success({ rowData: [{ id: 'USA', country: 'USA', silver: 3, duplicate_1: 7 }] }),
            },
        });
        await waitForNoLoadingRows(api);
        const group = api.getRowNode('USA')!;
        expect({
            group: group.group,
            aggregated: api.getColumn('duplicate_1')!.isValueActive(),
            value: api.getCellValue({ rowNode: group, colKey: 'duplicate_1' }),
        }).toEqual({ group: true, aggregated: true, value: '#REF!' });
    });

    test('setting the copy on a group row writes its own value, even under a dotted source field, and leaves its source alone', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-value-col-set-dotted', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'medals.gold', aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'medals.gold' }],
            },
            getRowId: (params) => params.data.id,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) =>
                    params.success({
                        rowData: [{ id: 'USA', country: 'USA', medals: { gold: 12 }, duplicate_1: 6 }],
                    }),
            },
        });
        await waitForNoLoadingRows(api);
        const group = api.getRowNode('USA')!;

        group.setDataValue('duplicate_1', 99);
        group.setDataValue('medals.gold', 13);

        expect({
            data: group.data,
            values: ['medals.gold', 'duplicate_1'].map((colKey) => api.getCellValue({ rowNode: group, colKey })),
        }).toEqual({
            data: { id: 'USA', country: 'USA', medals: { gold: 13 }, duplicate_1: 99 },
            values: [13, 99],
        });
    });

    test('setting the copy on a leaf row writes the field it shares with its source', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-value-col-set-leaf', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
            getRowId: ({ data, parentKeys }) => [...(parentKeys ?? []), data.id].join('/'),
            rowModelType: 'serverSide',
            serverSideDatasource: datasource,
        });
        await waitForNoLoadingRows(api);
        api.getRowNode('USA')!.setExpanded(true);
        await waitFor(() => expect(api.getRowNode('USA/us-2020')?.data.gold).toBe(8));
        const leaf = api.getRowNode('USA/us-2020')!;

        leaf.setDataValue('duplicate_1', 50);

        expect({
            gold: leaf.data.gold,
            values: ['gold', 'duplicate_1'].map((colKey) => api.getCellValue({ rowNode: leaf, colKey })),
        }).toEqual({ gold: 50, values: [50, 50] });
    });

    test('a copy of a valueGetter column runs the getter on group rows, as its source does', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-value-getter', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { colId: 'gold', valueGetter: (params) => params.data?.gold, aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
            getRowId: (params) => params.data.id,
            rowModelType: 'serverSide',
            serverSideDatasource: datasource,
        });
        await waitForNoLoadingRows(api);
        api.setColumnAggFunc('duplicate_1', 'avg');
        await waitFor(() => expect(api.getRowNode('USA')?.data.duplicate_1).toBe(6));

        const group = api.getRowNode('USA')!;
        expect(['gold', 'duplicate_1'].map((colKey) => api.getCellValue({ rowNode: group, colKey }))).toEqual([12, 12]);
    });

    test('a tree data parent row shows the copy its own aggregate; its children show the field', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-tree-data', {
            columnDefs: [{ field: 'gold', aggFunc: 'sum' }],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
                aggregation: {
                    aggregationModel: [
                        { colId: 'gold', aggFunc: 'sum' },
                        { colId: 'duplicate_1', aggFunc: 'avg' },
                    ],
                },
            },
            treeData: true,
            isServerSideGroup: (data) => !!data.group,
            getServerSideGroupKey: (data) => data.id,
            getRowId: (params) => params.data.id,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params: IServerSideGetRowsParams) =>
                    params.success({
                        rowData: params.request.groupKeys.length
                            ? [
                                  { id: 'c1', gold: 8 },
                                  { id: 'c2', gold: 4 },
                              ]
                            : [{ id: 'p', group: true, gold: 12, duplicate_1: 6 }],
                    }),
            },
        });
        await waitForNoLoadingRows(api);
        api.getRowNode('p')!.setExpanded(true);
        await waitFor(() => expect(api.getRowNode('c1')?.data.gold).toBe(8));

        expect(
            ['p', 'c1'].map((id) =>
                ['gold', 'duplicate_1'].map((colKey) => api.getCellValue({ rowNode: api.getRowNode(id)!, colKey }))
            )
        ).toEqual([
            [12, 6],
            [8, 8],
        ]);
    });

    test('a copy of a copy reads its own aggregate', async () => {
        const api = gridManager.createGrid('ssrm-duplicate-of-duplicate', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
            defaultColDef: { enableDuplicate: true },
            getRowId: (params) => params.data.id,
            rowModelType: 'serverSide',
            serverSideDatasource: datasource,
        });
        await waitForNoLoadingRows(api);
        api.showColumnMenu('duplicate_1');
        await clickMenuOption('Duplicate Column');
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        api.setColumnAggFunc('duplicate_2', 'avg');
        await waitFor(() => expect(api.getRowNode('Russia')?.data.duplicate_2).toBe(4));

        const group = api.getRowNode('Russia')!;
        expect(
            ['gold', 'duplicate_1', 'duplicate_2'].map((colKey) => api.getCellValue({ rowNode: group, colKey }))
        ).toEqual([8, 8, 4]);
    });

    test("a copy keeps its source's own aggValueGetter", async () => {
        const api = gridManager.createGrid('ssrm-duplicate-own-agg-getter', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum', aggValueGetter: (params) => `${params.aggFunc}:${params.value}` },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
            getRowId: (params) => params.data.id,
            rowModelType: 'serverSide',
            serverSideDatasource: datasource,
        });
        await waitForNoLoadingRows(api);
        const group = api.getRowNode('Russia')!;
        expect(['gold', 'duplicate_1'].map((colKey) => api.getCellValue({ rowNode: group, colKey }))).toEqual([
            'sum:8',
            'sum:8',
        ]);
    });
});
