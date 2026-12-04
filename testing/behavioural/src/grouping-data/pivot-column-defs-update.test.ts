import { findByText, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    LEGACY_FILTER_WARNING_IDS,
    TestGridsManager,
    applyTransactionChecked,
    asyncSetTimeout,
} from 'ag-test-utils';
import { onTestFinished, vi } from 'vitest';

import type {
    AggValueGetterFunc,
    ColDef,
    ColGroupDef,
    Column,
    ColumnEventType,
    GridApi,
    GridOptions,
    IAggFuncParams,
    ICellRendererComp,
    ICellRendererParams,
    IFilterComp,
    IFilterParams,
    IHeaderComp,
    IHeaderParams,
} from 'ag-grid-community';
import {
    CellStyleModule,
    ClientSideRowModelModule,
    CustomFilterModule,
    QuickFilterModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import {
    CalculatedColumnsModule,
    ColumnHeaderEditModule,
    ColumnMenuModule,
    ColumnsToolPanelModule,
    PivotModule,
    RowGroupingModule,
} from 'ag-grid-enterprise';

import { openToolPanelContextMenu } from '../columnToolPanel/toolPanelContextMenuHarness';
import { pivotGroups } from './pivotGroups';

const LEGACY_FILTER_COMPONENT = 'A custom filter component is used without `enableFilterHandlers` set';

/** Keeps the test's console warnings off the output; the returned function lists the texts of those numbered `id`. */
function captureWarnings(): (id: number) => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return (id) => warnSpy.mock.calls.map((args) => args.join(' ')).filter((text) => text.includes(`warning #${id} `));
}

describe('pivot column identity across columnDefs updates', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CustomFilterModule, RowGroupingModule, PivotModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    const olympicLikeRows = [
        { id: 1, country: 'Russia', sport: 'Gymnastics', year: 2008, gold: 3 },
        { id: 2, country: 'Russia', sport: 'Gymnastics', year: 2012, gold: 1 },
        { id: 3, country: 'USA', sport: 'Gymnastics', year: 2008, gold: 4 },
        { id: 4, country: 'USA', sport: 'Swimming', year: 2008, gold: 2 },
        { id: 5, country: 'USA', sport: 'Swimming', year: 2012, gold: 5 },
    ];

    const baseColumnDefs: ColDef[] = [
        { field: 'country', rowGroup: true },
        { field: 'sport', pivot: true },
        { field: 'year', pivot: true },
        { field: 'gold', aggFunc: 'sum' },
    ];

    type ColSnapshot = { colId: string; field: string | undefined };

    const snapshotCols = (cols: Column[] | null): ColSnapshot[] =>
        (cols ?? []).map((col) => ({
            colId: col.getColId(),
            field: col.getColDef().field,
        }));

    const checkDefaultRows = (api: ReturnType<typeof gridsManager.createGrid>, label: string) =>
        new GridRows(api, label).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

    const checkDefaultCols = (api: ReturnType<typeof gridsManager.createGrid>, label: string) =>
        new GridColumns(api, label).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);

    test('setGridOption(columnDefs) preserves pivot result colIds and field/colId consistency', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        await new GridColumns(
            api,
            `setGridOption(columnDefs) preserves pivot result colIds and field/colId consiste setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── gold "Gold" width:200 aggFunc:sum
        `);
        await new GridRows(
            api,
            `setGridOption(columnDefs) preserves pivot result colIds and field/colId consiste setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
        `);
        applyTransactionChecked(api, { add: olympicLikeRows });

        await checkDefaultRows(api, 'rows before round-trip');
        await checkDefaultCols(api, 'cols before round-trip');

        const beforeIds = snapshotCols(api.getPivotResultColumns());
        expect(beforeIds.length).toBeGreaterThan(0);

        for (const { colId, field } of beforeIds) {
            expect(field).toBe(colId);
        }

        api.setGridOption('columnDefs', baseColumnDefs);
        await new GridColumns(
            api,
            `setGridOption(columnDefs) preserves pivot result colIds and field/colId consiste after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `setGridOption(columnDefs) preserves pivot result colIds and field/colId consiste after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        const afterIds = snapshotCols(api.getPivotResultColumns());
        expect(afterIds).toEqual(beforeIds);

        for (const { colId, field } of afterIds) {
            expect(field).toBe(colId);
        }

        await checkDefaultRows(api, 'rows after round-trip');
        await checkDefaultCols(api, 'cols after round-trip');
    });

    test('setGridOption(columnDefs) preserves pivot total result colIds and field/colId consistency', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        await new GridColumns(
            api,
            `setGridOption(columnDefs) preserves pivot total result colIds and field/colId co setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── gold "Gold" width:200 aggFunc:sum
        `);
        await new GridRows(
            api,
            `setGridOption(columnDefs) preserves pivot total result colIds and field/colId co setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
        `);
        applyTransactionChecked(api, { add: olympicLikeRows });

        await checkDefaultRows(api, 'rows before round-trip (totals)');
        await checkDefaultCols(api, 'cols before round-trip (totals)');

        const beforeAll = api.getPivotResultColumns() ?? [];
        const totalColsBefore = beforeAll.filter((col) => col.getColDef().pivotTotalColumnIds !== undefined);
        expect(totalColsBefore.length).toBeGreaterThan(0);

        for (const col of totalColsBefore) {
            const def = col.getColDef();
            expect(def.field).toBe(col.getColId());
            expect(def.colId).toBe(col.getColId());
        }

        const beforeSnapshot = snapshotCols(beforeAll);

        api.setGridOption('columnDefs', baseColumnDefs);
        await new GridColumns(
            api,
            `setGridOption(columnDefs) preserves pivot total result colIds and field/colId co after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `setGridOption(columnDefs) preserves pivot total result colIds and field/colId co after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        const afterAll = api.getPivotResultColumns() ?? [];
        expect(snapshotCols(afterAll)).toEqual(beforeSnapshot);

        const totalColsAfter = afterAll.filter((col) => col.getColDef().pivotTotalColumnIds !== undefined);
        expect(totalColsAfter.length).toBe(totalColsBefore.length);

        for (const col of totalColsAfter) {
            const def = col.getColDef();
            expect(def.field).toBe(col.getColId());
            expect(def.colId).toBe(col.getColId());
        }

        await checkDefaultRows(api, 'rows after round-trip (totals)');
        await checkDefaultCols(api, 'cols after round-trip (totals)');
    });

    test('setGridOption(columnDefs) preserves the pivot result Column instances', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        await new GridColumns(api, `setGridOption(columnDefs) preserves the pivot result Column instances setup`)
            .checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);
        await new GridRows(api, `setGridOption(columnDefs) preserves the pivot result Column instances setup`).check(
            `
                ROOT id:ROOT_NODE_ID
            `
        );
        applyTransactionChecked(api, { add: olympicLikeRows });

        await checkDefaultRows(api, 'rows before instance check');
        await checkDefaultCols(api, 'cols before instance check');

        const beforeCols = api.getPivotResultColumns() ?? [];
        expect(beforeCols.length).toBeGreaterThan(0);
        const beforeById = new Map(beforeCols.map((col) => [col.getColId(), col]));

        api.setGridOption('columnDefs', baseColumnDefs);
        await new GridColumns(
            api,
            `setGridOption(columnDefs) preserves the pivot result Column instances after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `setGridOption(columnDefs) preserves the pivot result Column instances after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        const afterCols = api.getPivotResultColumns() ?? [];
        expect(afterCols.length).toBe(beforeCols.length);

        for (const col of afterCols) {
            expect(beforeById.get(col.getColId())).toBe(col);
        }

        await checkDefaultRows(api, 'rows after instance check');
        await checkDefaultCols(api, 'cols after instance check');
    });

    test('updated context on the value column propagates to pivot result colDefs', async () => {
        // Per-pivot-col customization should be applied via processPivotResultColDef
        // (which runs on every recreate). When set on the value column's colDef,
        // context flows through to all derived pivot result colDefs.
        const initialDefs: ColDef[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'year', pivot: true },
            { field: 'gold', aggFunc: 'sum', context: { version: 1 } },
        ];

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: initialDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        await new GridColumns(api, `updated context on the value column propagates to pivot result colDefs setup`)
            .checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);
        await new GridRows(api, `updated context on the value column propagates to pivot result colDefs setup`).check(
            `
                ROOT id:ROOT_NODE_ID
            `
        );
        applyTransactionChecked(api, { add: olympicLikeRows });

        await checkDefaultRows(api, 'rows before context update');
        await checkDefaultCols(api, 'cols before context update');

        for (const col of api.getPivotResultColumns() ?? []) {
            expect(col.getColDef().context).toEqual({ version: 1 });
        }

        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'year', pivot: true },
            { field: 'gold', aggFunc: 'sum', context: { version: 2 } },
        ]);
        await new GridColumns(
            api,
            `updated context on the value column propagates to pivot result colDefs after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `updated context on the value column propagates to pivot result colDefs after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        for (const col of api.getPivotResultColumns() ?? []) {
            expect(col.getColDef().context).toEqual({ version: 2 });
        }

        await checkDefaultRows(api, 'rows after context update');
        await checkDefaultCols(api, 'cols after context update');
    });

    test('a pivot result column given the colId of a primary column keeps its column when a row adds a pivot key', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            processPivotResultColDef: (colDef: ColDef) => {
                if (colDef.colId === 'pivot_sport-year_Swimming_gold') {
                    colDef.colId = 'gold';
                }
            },
        });
        applyTransactionChecked(api, { add: olympicLikeRows });
        const column = api.getColumn('gold_1');

        applyTransactionChecked(api, { add: [{ id: 6, country: 'USA', sport: 'Diving', year: 2012, gold: 1 }] });

        expect(api.getColumn('pivot_sport-year_Diving_gold')?.getColDef().pivotKeys).toEqual(['Diving']);
        expect(column?.getColDef().pivotKeys).toEqual(['Swimming']);
        expect(api.getColumn('gold_1')).toBe(column);
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('processPivotResultColDef can attach pivot-col-specific context on every recreate', async () => {
        // The supported way to attach context per pivot result col is via
        // `processPivotResultColDef`, which runs on initial creation and every
        // recreate — so context is reapplied across columnDefs updates.
        const stamp = (colDef: ColDef): void => {
            colDef.context = { byColId: colDef.colId };
        };

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
            processPivotResultColDef: stamp,
        });
        await new GridColumns(
            api,
            `processPivotResultColDef can attach pivot-col-specific context on every recreate setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── gold "Gold" width:200 aggFunc:sum
        `);
        await new GridRows(
            api,
            `processPivotResultColDef can attach pivot-col-specific context on every recreate setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
        `);
        applyTransactionChecked(api, { add: olympicLikeRows });

        await checkDefaultRows(api, 'rows before callback recheck');
        await checkDefaultCols(api, 'cols before callback recheck');

        const beforeCols = api.getPivotResultColumns() ?? [];
        expect(beforeCols.length).toBeGreaterThan(0);
        for (const col of beforeCols) {
            expect(col.getColDef().context).toEqual({ byColId: col.getColId() });
        }

        api.setGridOption('columnDefs', baseColumnDefs);
        await new GridColumns(
            api,
            `processPivotResultColDef can attach pivot-col-specific context on every recreate after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `processPivotResultColDef can attach pivot-col-specific context on every recreate after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        for (const col of api.getPivotResultColumns() ?? []) {
            expect(col.getColDef().context).toEqual({ byColId: col.getColId() });
        }

        await checkDefaultRows(api, 'rows after callback recheck');
        await checkDefaultCols(api, 'cols after callback recheck');
    });

    test('custom properties on a pivot result colDef survive a no-op refresh and are wiped on actual change', async () => {
        type ColDefWithCustom = ColDef & { myCustomProp?: string };

        const liveDefs: ColDef[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'year', pivot: true },
            { field: 'gold', aggFunc: 'sum' },
        ];

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: liveDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        await new GridColumns(
            api,
            `custom properties on a pivot result colDef survive a no-op refresh and are wiped setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── gold "Gold" width:200 aggFunc:sum
        `);
        await new GridRows(
            api,
            `custom properties on a pivot result colDef survive a no-op refresh and are wiped setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
        `);
        applyTransactionChecked(api, { add: olympicLikeRows });

        await checkDefaultRows(api, 'rows before mutation');
        await checkDefaultCols(api, 'cols before mutation');

        const targetCol = api.getPivotResultColumns()![0];
        const targetColId = targetCol.getColId();
        (targetCol.getColDef() as ColDefWithCustom).myCustomProp = 'foo';

        api.setGridOption('columnDefs', liveDefs);
        await new GridColumns(
            api,
            `custom properties on a pivot result colDef survive a no-op refresh and are wiped after setGridOption columnDefs`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `custom properties on a pivot result colDef survive a no-op refresh and are wiped after setGridOption columnDefs`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        let afterCol = api.getPivotResultColumns()!.find((col) => col.getColId() === targetColId);
        expect(afterCol).toBeDefined();
        expect((afterCol!.getColDef() as ColDefWithCustom).myCustomProp).toBe('foo');

        liveDefs[3].headerName = 'Gold Medals';
        api.setGridOption('columnDefs', liveDefs);
        await new GridColumns(
            api,
            `custom properties on a pivot result colDef survive a no-op refresh and are wiped after setGridOption columnDefs #2`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold Medals" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold Medals" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold Medals" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold Medals" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold Medals" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold Medals" width:200 columnGroupShow:closed hidden
        `);
        await new GridRows(
            api,
            `custom properties on a pivot result colDef survive a no-op refresh and are wiped after setGridOption columnDefs #2`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Gymnastics-2008_gold:7 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:8 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:null pivot_sport-year_Swimming-2012_gold:null pivot_sport-year_Swimming_gold:null
            │ ├── LEAF hidden id:0 pivot_sport-year_Gymnastics-2008_gold:3 pivot_sport-year_Gymnastics-2012_gold:3 pivot_sport-year_Gymnastics_gold:3 pivot_sport-year_Swimming-2008_gold:3 pivot_sport-year_Swimming-2012_gold:3 pivot_sport-year_Swimming_gold:3
            │ └── LEAF hidden id:1 pivot_sport-year_Gymnastics-2008_gold:1 pivot_sport-year_Gymnastics-2012_gold:1 pivot_sport-year_Gymnastics_gold:1 pivot_sport-year_Swimming-2008_gold:1 pivot_sport-year_Swimming-2012_gold:1 pivot_sport-year_Swimming_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:null pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:7
            · ├── LEAF hidden id:2 pivot_sport-year_Gymnastics-2008_gold:4 pivot_sport-year_Gymnastics-2012_gold:4 pivot_sport-year_Gymnastics_gold:4 pivot_sport-year_Swimming-2008_gold:4 pivot_sport-year_Swimming-2012_gold:4 pivot_sport-year_Swimming_gold:4
            · ├── LEAF hidden id:3 pivot_sport-year_Gymnastics-2008_gold:2 pivot_sport-year_Gymnastics-2012_gold:2 pivot_sport-year_Gymnastics_gold:2 pivot_sport-year_Swimming-2008_gold:2 pivot_sport-year_Swimming-2012_gold:2 pivot_sport-year_Swimming_gold:2
            · └── LEAF hidden id:4 pivot_sport-year_Gymnastics-2008_gold:5 pivot_sport-year_Gymnastics-2012_gold:5 pivot_sport-year_Gymnastics_gold:5 pivot_sport-year_Swimming-2008_gold:5 pivot_sport-year_Swimming-2012_gold:5 pivot_sport-year_Swimming_gold:5
        `);

        afterCol = api.getPivotResultColumns()!.find((col) => col.getColId() === targetColId);
        expect(afterCol).toBeDefined();
        expect((afterCol!.getColDef() as ColDefWithCustom).myCustomProp).toBeUndefined();
        expect(afterCol!.getColDef().headerName).toBe('Gold Medals');
    });

    test('custom properties on a pivot result colDef survive applying the value columns’ current order again', async () => {
        type ColDefWithCustom = ColDef & { myCustomProp?: string };
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'year', aggFunc: 'sum' },
            ],
            pivotMode: true,
            getRowId: (params) => String(params.data.id),
        });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        const targetColId = api.getPivotResultColumns()![0].getColId();
        (api.getPivotResultColumns()![0].getColDef() as ColDefWithCustom).myCustomProp = 'foo';

        api.applyColumnState({
            state: [
                { colId: 'gold', valueIndex: 0 },
                { colId: 'year', valueIndex: 1 },
            ],
        });
        applyTransactionChecked(api, { update: [{ ...olympicLikeRows[0], gold: 30 }] });
        await asyncSetTimeout(0);

        const afterCol = api.getPivotResultColumns()!.find((col) => col.getColId() === targetColId);
        expect((afterCol!.getColDef() as ColDefWithCustom).myCustomProp).toBe('foo');
    });

    test('in-place mutation of a value column colDef propagates to pivot result colDefs', async () => {
        const liveDefs: ColDef[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'year', pivot: true },
            { field: 'gold', aggFunc: 'sum', headerName: 'Gold' },
        ];

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: liveDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        applyTransactionChecked(api, { add: olympicLikeRows });

        await new GridColumns(api, 'pivot cols with original headerName').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        for (const col of api.getPivotResultColumns() ?? []) {
            expect(col.getColDef().headerName).toBe('Gold');
        }

        liveDefs[3].headerName = 'Gold Medals';
        api.setGridOption('columnDefs', liveDefs);

        await new GridColumns(api, 'pivot cols pick up mutated headerName').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold Medals" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold Medals" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold Medals" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold Medals" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold Medals" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold Medals" width:200 columnGroupShow:closed hidden
        `);
        for (const col of api.getPivotResultColumns() ?? []) {
            expect(col.getColDef().headerName).toBe('Gold Medals');
        }
    });

    test('pivot result columns are shown when the default column definition hides columns, also after the definitions are set again', async () => {
        const defs = (): ColDef[] => [
            { field: 'country', rowGroup: true, hide: false },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum' },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs(),
            defaultColDef: { hide: true },
            pivotMode: true,
        });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        const hidden = () => (api.getPivotResultColumns() ?? []).filter((col) => !col.isVisible()).length;
        expect({ count: api.getPivotResultColumns()?.length, hidden: hidden() }).toEqual({ count: 2, hidden: 0 });

        api.setGridOption('columnDefs', defs());
        await asyncSetTimeout(0);
        expect(hidden()).toBe(0);
    });

    test('pivot result columns keep a width and visibility the user gave them over new data, and take the value column width its definition sets again', async () => {
        const defs = (width: number): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', width },
        ];
        const api = gridsManager.createGrid('myGrid', { columnDefs: defs(100), pivotMode: true });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        const widths = () =>
            (api.getPivotResultColumns() ?? [])
                .map((col) => `${col.getColId()} ${col.getActualWidth()}${col.isVisible() ? '' : ' hidden'}`)
                .sort();
        api.applyColumnState({
            state: [
                { colId: 'pivot_sport_Swimming_gold', width: 333 },
                { colId: 'pivot_sport_Gymnastics_gold', hide: true },
            ],
        });

        applyTransactionChecked(api, { add: [{ id: 6, country: 'USA', sport: 'Diving', year: 2012, gold: 1 }] });
        await asyncSetTimeout(0);
        expect(widths()).toEqual([
            'pivot_sport_Diving_gold 100',
            'pivot_sport_Gymnastics_gold 100 hidden',
            'pivot_sport_Swimming_gold 333',
        ]);

        const shown: string[] = [];
        api.addEventListener('columnVisible', (event) => shown.push(String(event.visible)));
        api.setGridOption('columnDefs', defs(250));
        await asyncSetTimeout(0);
        expect({ widths: widths(), shown }).toEqual({
            widths: [
                'pivot_sport_Diving_gold 250',
                'pivot_sport_Gymnastics_gold 250 hidden',
                'pivot_sport_Swimming_gold 250',
            ],
            shown: [],
        });
    });

    test('the pivot result columns of a hierarchy level used as a value column take the width its definition sets again, as a value column’s do', async () => {
        const defs = (width: number): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', width },
            {
                field: 'year',
                enableRowGroup: true,
                groupHierarchy: [{ colId: 'g', valueGetter: (params) => params.data?.gold, aggFunc: 'sum', width }],
            },
        ];
        const api = gridsManager.createGrid('myGrid', { columnDefs: defs(100), pivotMode: true });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        api.applyColumnState({
            state: [
                { colId: 'pivot_sport_Swimming_g', width: 333 },
                { colId: 'pivot_sport_Swimming_gold', width: 333 },
            ],
        });

        api.setGridOption('columnDefs', defs(250));
        await asyncSetTimeout(0);
        expect(
            (api.getPivotResultColumns() ?? []).map((col) => `${col.getColId()} ${col.getActualWidth()}`).sort()
        ).toEqual([
            'pivot_sport_Gymnastics_g 250',
            'pivot_sport_Gymnastics_gold 250',
            'pivot_sport_Swimming_g 250',
            'pivot_sport_Swimming_gold 250',
        ]);
    });

    test('a pivot result column keeps the width the user gave it over a default column width when another value column is removed, then pivot mode is turned off and on', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'silver', aggFunc: 'sum' },
            ],
            defaultColDef: { width: 200 },
            pivotMode: true,
        });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        api.setColumnWidths([{ key: 'pivot_sport_Swimming_gold', newWidth: 333 }]);
        const width = () => api.getColumn('pivot_sport_Swimming_gold')?.getActualWidth();

        api.removeValueColumns(['silver']);
        await asyncSetTimeout(0);
        expect(width()).toBe(333);

        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);
        api.setGridOption('pivotMode', true);
        await asyncSetTimeout(0);
        expect(width()).toBe(333);
    });

    test('a sort a pivot result column takes as pivot mode turns on is told by one sortChanged, before the rows it sorts', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            gold,
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: true,
            rowData: [
                { country: 'USA', sport: 'Swimming', gold: 2 },
                { country: 'UK', sport: 'Swimming', gold: 1 },
            ],
        });
        await asyncSetTimeout(0);
        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);
        api.setGridOption('columnDefs', defs({ field: 'gold', aggFunc: 'sum', sort: 'asc' }));
        await asyncSetTimeout(0);
        const heard: string[] = [];
        api.addEventListener('sortChanged', (event) =>
            heard.push(`sortChanged:${event.source}:${event.columns?.map((col) => col.getColId())}`)
        );
        api.addEventListener('modelUpdated', () => heard.push('modelUpdated'));

        api.setGridOption('pivotMode', true);
        await asyncSetTimeout(0);

        const keys: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => keys.push(String(node.key)));
        expect({ heard, keys }).toEqual({
            heard: ['sortChanged:api:pivot_sport_Swimming_gold', 'modelUpdated'],
            keys: ['UK', 'null', 'USA', 'null'],
        });
    });

    test('a columnDefs update made while pivot mode is off applies width, sort and pinned but not hide to the pivot result columns shown when pivot mode is turned back on', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            gold,
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
            defaultColDef: { width: 200 },
            pivotMode: true,
        });
        applyTransactionChecked(api, {
            add: [{ id: 1, country: 'USA', sport: 'Swimming', gold: 2 }],
        });
        await asyncSetTimeout(0);
        api.setColumnWidths([{ key: 'pivot_sport_Swimming_gold', newWidth: 333 }]);

        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);
        api.setGridOption(
            'columnDefs',
            defs({ field: 'gold', aggFunc: 'sum', width: 250, sort: 'asc', pinned: 'left', hide: true })
        );
        await asyncSetTimeout(0);
        api.setGridOption('pivotMode', true);
        await asyncSetTimeout(0);

        const col = api.getColumn('pivot_sport_Swimming_gold');
        expect({
            width: col?.getActualWidth(),
            sort: col?.getSort(),
            pinned: col?.getPinned(),
            visible: col?.isVisible(),
        }).toEqual({ width: 250, sort: 'asc', pinned: 'left', visible: true });
    });

    test('a columnDefs update made while pivot mode is off applies the new width to the pivot result columns of every value column it redefines', async () => {
        const defs = (width?: number): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', width },
            { field: 'silver', aggFunc: 'sum', width },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs(),
            defaultColDef: { width: 200 },
            pivotMode: true,
        });
        applyTransactionChecked(api, {
            add: [{ id: 1, country: 'USA', sport: 'Swimming', gold: 2, silver: 1 }],
        });
        await asyncSetTimeout(0);
        const resultIds = ['pivot_sport_Swimming_gold', 'pivot_sport_Swimming_silver'];
        api.setColumnWidths(resultIds.map((key) => ({ key, newWidth: 333 })));

        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);
        api.setGridOption('columnDefs', defs(250));
        await asyncSetTimeout(0);
        api.setGridOption('pivotMode', true);
        await asyncSetTimeout(0);

        expect(resultIds.map((id) => api.getColumn(id)?.getActualWidth())).toEqual([250, 250]);
    });

    const medalRows = [
        { country: 'USA', year: 2020, gold: 1 },
        { country: 'USA', year: 2021, gold: 2 },
        { country: 'Ireland', year: 2020, gold: 3 },
    ];
    const medalDefs = (gold: ColDef): ColDef[] => [
        { field: 'country', rowGroup: true },
        { field: 'year', pivot: true },
        { field: 'gold', aggFunc: 'sum', ...gold },
    ];

    test('processPivotResultColDef is not called for a value column redefined while pivot mode is off', async () => {
        const called: string[] = [];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: medalDefs({ valueFormatter: (params) => `A:${params.value}` }),
            rowData: medalRows,
            pivotMode: true,
            processPivotResultColDef: (colDef) => {
                called.push(colDef.colId!);
            },
        });
        await asyncSetTimeout(0);
        const resultIds = ['pivot_year_2020_gold', 'pivot_year_2021_gold'];
        expect(called.splice(0).sort()).toEqual(resultIds);

        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);
        called.length = 0;

        const calledDuringUpdate: string[][] = [];
        for (const label of ['B1', 'B2']) {
            api.setGridOption('columnDefs', medalDefs({ valueFormatter: (params) => `${label}:${params.value}` }));
            await asyncSetTimeout(0);
            calledDuringUpdate.push(called.splice(0));
        }
        expect(calledDuringUpdate).toEqual([[], []]);

        api.setGridOption('pivotMode', true);
        await asyncSetTimeout(0);
        const usa = api.getRowNode('row-group-country-USA')!;
        expect({
            called: called.splice(0).sort(),
            usa: resultIds.map((colKey) => api.getCellValue({ rowNode: usa, colKey, useFormatter: true })),
        }).toEqual({ called: resultIds, usa: ['B2:1', 'B2:2'] });
    });

    test('a columnDefs update while pivot mode is off reaches the pivot result columns when pivot mode returns', async () => {
        const resultState = (api: GridApi) =>
            api
                .getColumnState()
                .filter((state) => state.colId.startsWith('pivot_'))
                .map((state) => [state.colId, state.width, state.sort ?? null, state.pinned ?? null])
                .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
        const createCell = async (id: string, gold: ColDef, resizeFirstTo?: number) => {
            const api = gridsManager.createGrid(id, {
                columnDefs: medalDefs(gold),
                rowData: medalRows,
                pivotMode: true,
            });
            await asyncSetTimeout(0);
            if (resizeFirstTo !== undefined) {
                api.setColumnWidths([{ key: 'pivot_year_2020_gold', newWidth: resizeFirstTo }]);
            }
            api.setGridOption('pivotMode', false);
            await asyncSetTimeout(0);
            return api;
        };
        const pivotOn = async (api: GridApi) => {
            api.setGridOption('pivotMode', true);
            await asyncSetTimeout(0);
            return resultState(api);
        };

        const b2 = await createCell('b2', { width: 180 }, 250);
        b2.setGridOption('columnDefs', medalDefs({ width: 180 }));
        await asyncSetTimeout(0);

        const b3 = await createCell('b3', { width: 180 }, 250);

        const b4 = await createCell('b4', {}, 250);
        b4.setGridOption('columnDefs', medalDefs({ valueFormatter: (params) => `${params.value}` }));
        await asyncSetTimeout(0);

        expect({
            b2: await pivotOn(b2),
            b3: await pivotOn(b3),
            b4: await pivotOn(b4),
        }).toEqual({
            b2: [
                ['pivot_year_2020_gold', 180, null, null],
                ['pivot_year_2021_gold', 180, null, null],
            ],
            b3: [
                ['pivot_year_2020_gold', 250, null, null],
                ['pivot_year_2021_gold', 180, null, null],
            ],
            b4: [
                ['pivot_year_2020_gold', 250, null, null],
                ['pivot_year_2021_gold', 200, null, null],
            ],
        });

        // the update's width is applied once: a later toggle with no update keeps the user's
        b2.setColumnWidths([{ key: 'pivot_year_2020_gold', newWidth: 260 }]);
        b2.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);
        expect(await pivotOn(b2)).toEqual([
            ['pivot_year_2020_gold', 260, null, null],
            ['pivot_year_2021_gold', 180, null, null],
        ]);
    });

    test('a value column removed while pivot mode is off leaves the other value column’s width update to reach its pivot result columns when pivot mode returns', async () => {
        const defs = (gold: ColDef, withSilver: boolean): ColDef[] => [
            ...medalDefs(gold),
            ...(withSilver ? [{ field: 'silver', aggFunc: 'sum', width: 170 }] : []),
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs({}, true),
            rowData: medalRows.map((row, i) => ({ ...row, silver: i })),
            pivotMode: true,
        });
        await asyncSetTimeout(0);
        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);

        api.setGridOption('columnDefs', defs({ width: 180 }, true));
        api.setGridOption('columnDefs', defs({ width: 180 }, false));
        api.setGridOption('pivotMode', true);
        await asyncSetTimeout(0);

        expect(
            (api.getPivotResultColumns() ?? []).map((col) => `${col.getColId()}:${col.getActualWidth()}`).sort()
        ).toEqual(['pivot_year_2020_gold:180', 'pivot_year_2021_gold:180']);
    });

    test('setPivotResultColumns on a grid not yet given columnDefs is ignored: the rows give the pivot result columns once columnDefs arrive', async () => {
        const api = gridsManager.createGrid('myGrid', { rowData: medalRows, pivotMode: true });
        api.setPivotResultColumns([{ colId: 'supplied', field: 'gold' }]);
        const before = api.getPivotResultColumns();

        api.setGridOption('columnDefs', medalDefs({}));
        await asyncSetTimeout(0);

        expect({
            before,
            after: (api.getPivotResultColumns() ?? []).map((col) => col.getColId()).sort(),
        }).toEqual({ before: null, after: ['pivot_year_2020_gold', 'pivot_year_2021_gold'] });
    });

    test('a value column header change reaches the pivot result columns new data added since the last change', async () => {
        const liveDefs: ColDef[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', headerName: 'Gold' },
        ];
        const api = gridsManager.createGrid('myGrid', { columnDefs: liveDefs, pivotMode: true });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        liveDefs[2].headerName = 'Gold Medals';
        api.setGridOption('columnDefs', liveDefs);
        await asyncSetTimeout(0);

        applyTransactionChecked(api, { add: [{ id: 6, country: 'USA', sport: 'Diving', year: 2012, gold: 1 }] });
        await asyncSetTimeout(0);
        liveDefs[2].headerName = 'Golds';
        api.setGridOption('columnDefs', liveDefs);
        await asyncSetTimeout(0);

        const headers = (api.getPivotResultColumns() ?? []).map(
            (col) => `${col.getColId()} ${col.getColDef().headerName}`
        );
        expect(headers.sort()).toEqual([
            'pivot_sport_Diving_gold Golds',
            'pivot_sport_Gymnastics_gold Golds',
            'pivot_sport_Swimming_gold Golds',
        ]);
    });

    test('a pivot result column kept and redefined by a pivot sort change redraws its header', async () => {
        let headerClass = 'first';
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: olympicLikeRows,
            processPivotResultColDef: (colDef) => {
                colDef.headerClass = headerClass;
            },
        });
        const headerClasses = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell[col-id^="pivot_"]'), (cell) =>
                [
                    cell.getAttribute('col-id'),
                    cell.classList.contains('first'),
                    cell.classList.contains('second'),
                ].join()
            ).sort();
        await waitFor(() =>
            expect(headerClasses()).toEqual([
                'pivot_sport_Gymnastics_gold,true,false',
                'pivot_sport_Swimming_gold,true,false',
            ])
        );

        headerClass = 'second';
        api.applyColumnState({ state: [{ colId: 'sport', pivotSort: 'desc' }] });

        await waitFor(() =>
            expect(headerClasses()).toEqual([
                'pivot_sport_Gymnastics_gold,false,true',
                'pivot_sport_Swimming_gold,false,true',
            ])
        );
    });

    test('a column redefined while pivot result columns replace it is not redrawn again by a later change of another', async () => {
        const refreshes: string[] = [];
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                refreshes.push(`header ${params.column.getColId()}`);
                return true;
            }
        }
        class Renderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                this.eGui.className = 'drawn';
                refreshes.push(`cell ${params.column!.getColId()}`);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                refreshes.push(`cell ${params.column!.getColId()}`);
                return true;
            }
        }
        const columnDefs = (gold: number, year: number): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', headerComponent: Header, cellRenderer: Renderer, minWidth: gold },
            { field: 'year', headerComponent: Header, cellRenderer: Renderer, minWidth: year },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: columnDefs(51, 51),
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(2));

        api.setGridOption('columnDefs', columnDefs(52, 51));
        api.setGridOption('pivotMode', false);
        const root = getGridElement(api)!;
        await waitFor(() =>
            expect(root.querySelector('.ag-header-cell[col-id="gold"]')?.textContent?.trim()).toBe('sum(Gold)')
        );
        await waitFor(() => expect(root.querySelectorAll('.ag-cell[col-id="gold"] .drawn')).toHaveLength(2));
        refreshes.length = 0;

        api.applyColumnState({ state: [{ colId: 'year', headerName: 'Year 2' }] });
        expect(refreshes).toEqual(['header year']);

        api.setGridOption('columnDefs', columnDefs(52, 52));
        await asyncSetTimeout(0);
        // which columns redraw, not how often: refresh counts are outside the contract
        expect([...new Set(refreshes)].sort()).toEqual(['cell year', 'header year']);
    });

    test('a value column minWidth change reaches the pivot result columns new data added since the last change', async () => {
        const liveDefs: ColDef[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', minWidth: 51 },
        ];
        const api = gridsManager.createGrid('myGrid', { columnDefs: liveDefs, pivotMode: true });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);
        liveDefs[2].minWidth = 52;
        api.setGridOption('columnDefs', liveDefs);
        await asyncSetTimeout(0);

        applyTransactionChecked(api, { add: [{ id: 6, country: 'USA', sport: 'Diving', year: 2012, gold: 1 }] });
        await asyncSetTimeout(0);
        liveDefs[2].minWidth = 53;
        api.setGridOption('columnDefs', liveDefs);
        await asyncSetTimeout(0);

        const minWidths = (api.getPivotResultColumns() ?? []).map(
            (col) => `${col.getColId()} ${col.getColDef().minWidth}`
        );
        expect(minWidths.sort()).toEqual([
            'pivot_sport_Diving_gold 53',
            'pivot_sport_Gymnastics_gold 53',
            'pivot_sport_Swimming_gold 53',
        ]);
    });

    test('applyColumnState({applyOrder:true}) in pivot mode does not pull primary cols into pivot displayed list', async () => {
        const api = gridsManager.createGrid('applyOrderPivot', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);

        await new GridColumns(api, 'pivot displayed cols before applyOrder').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        const beforeIds = api.getAllDisplayedColumns().map((c) => c.getColId());
        expect(beforeIds).not.toContain('gold');
        expect(beforeIds).not.toContain('sport');

        api.applyColumnState({
            state: [{ colId: 'country' }, { colId: 'sport' }, { colId: 'year' }, { colId: 'gold' }],
            applyOrder: true,
        });
        await asyncSetTimeout(0);

        await new GridColumns(api, 'pivot displayed cols after applyOrder — primaries stay out').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        const afterIds = api.getAllDisplayedColumns().map((c) => c.getColId());
        expect(afterIds).not.toContain('gold');
        expect(afterIds).not.toContain('sport');
        expect(afterIds).not.toContain('year');
    });

    test('pivot result cols dropped across a clear/restore window are destroyed (no bean leak)', async () => {
        const api = gridsManager.createGrid('clearRestoreLeak', {
            columnDefs: baseColumnDefs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            pivotDefaultExpanded: -1,
        });
        applyTransactionChecked(api, { add: olympicLikeRows });
        await asyncSetTimeout(0);

        await new GridColumns(api, 'cols before clear/restore').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP open
            │ ├─┬ "2008" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2008_gold "Gold" width:200 columnGroupShow:open
            │ ├─┬ "2012" GROUP
            │ │ └── pivot_sport-year_Gymnastics-2012_gold "Gold" width:200 columnGroupShow:open
            │ └── pivot_sport-year_Gymnastics_gold "Gold" width:200 columnGroupShow:closed hidden
            └─┬ "Swimming" GROUP open
              ├─┬ "2008" GROUP
              │ └── pivot_sport-year_Swimming-2008_gold "Gold" width:200 columnGroupShow:open
              ├─┬ "2012" GROUP
              │ └── pivot_sport-year_Swimming-2012_gold "Gold" width:200 columnGroupShow:open
              └── pivot_sport-year_Swimming_gold "Gold" width:200 columnGroupShow:closed hidden
        `);
        const oldPivotCols = api.getPivotResultColumns() ?? [];
        expect(oldPivotCols.length).toBeGreaterThan(0);

        api.setPivotColumns([]);
        await asyncSetTimeout(0);
        await new GridColumns(api, 'cols after clearing pivot columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── gold "Gold" width:200 aggFunc:sum
        `);

        api.setPivotColumns(['sport']);
        await asyncSetTimeout(0);
        await new GridColumns(api, 'cols after restoring pivot sport').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "Gymnastics" GROUP
            │ └── pivot_sport_Gymnastics_gold "Gold" width:200 columnGroupShow:open
            └─┬ "Swimming" GROUP
              └── pivot_sport_Swimming_gold "Gold" width:200 columnGroupShow:open
        `);

        const newPivotCols = api.getPivotResultColumns() ?? [];
        const newSet = new Set(newPivotCols);

        for (const oldCol of oldPivotCols) {
            if (!newSet.has(oldCol)) {
                expect((oldCol as any).isAlive()).toBe(false);
            }
        }
    });

    test('setting pivotDefaultExpanded alone leaves the pivot result column groups as they are', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            pivotDefaultExpanded: 0,
            rowData: [
                { country: 'UK', sport: 'Swim', year: 2000, gold: 1 },
                { country: 'UK', sport: 'Swim', year: 2004, gold: 2 },
            ],
        });
        await new GridColumns(
            api,
            `setting pivotDefaultExpanded alone leaves the pivot result column groups as they are setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └─┬ "Swim" GROUP closed
              ├─┬ "2000" GROUP hidden
              │ └── pivot_sport-year_Swim-2000_gold "Gold" width:200 columnGroupShow:open hidden
              ├─┬ "2004" GROUP hidden
              │ └── pivot_sport-year_Swim-2004_gold "Gold" width:200 columnGroupShow:open hidden
              └── pivot_sport-year_Swim_gold "Gold" width:200 columnGroupShow:closed
        `);
        await new GridRows(
            api,
            `setting pivotDefaultExpanded alone leaves the pivot result column groups as they are setup`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Swim-2000_gold:1 pivot_sport-year_Swim-2004_gold:2 pivot_sport-year_Swim_gold:3
            └─┬ LEAF_GROUP collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK" pivot_sport-year_Swim-2000_gold:1 pivot_sport-year_Swim-2004_gold:2 pivot_sport-year_Swim_gold:3
            · ├── LEAF hidden id:0 pivot_sport-year_Swim-2000_gold:1 pivot_sport-year_Swim-2004_gold:1 pivot_sport-year_Swim_gold:1
            · └── LEAF hidden id:1 pivot_sport-year_Swim-2000_gold:2 pivot_sport-year_Swim-2004_gold:2 pivot_sport-year_Swim_gold:2
        `);

        await asyncSetTimeout(0);

        // Setting it alone rebuilds nothing: the next pivot build reads the new depth.
        api.setGridOption('pivotDefaultExpanded', 1);
        await new GridColumns(
            api,
            `setting pivotDefaultExpanded alone leaves the pivot result column groups as they are after setGridOption pivotDefaultExpanded`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └─┬ "Swim" GROUP closed
              ├─┬ "2000" GROUP hidden
              │ └── pivot_sport-year_Swim-2000_gold "Gold" width:200 columnGroupShow:open hidden
              ├─┬ "2004" GROUP hidden
              │ └── pivot_sport-year_Swim-2004_gold "Gold" width:200 columnGroupShow:open hidden
              └── pivot_sport-year_Swim_gold "Gold" width:200 columnGroupShow:closed
        `);
        await new GridRows(
            api,
            `setting pivotDefaultExpanded alone leaves the pivot result column groups as they are after setGridOption pivotDefaultExpanded`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport-year_Swim-2000_gold:1 pivot_sport-year_Swim-2004_gold:2 pivot_sport-year_Swim_gold:3
            └─┬ LEAF_GROUP collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK" pivot_sport-year_Swim-2000_gold:1 pivot_sport-year_Swim-2004_gold:2 pivot_sport-year_Swim_gold:3
            · ├── LEAF hidden id:0 pivot_sport-year_Swim-2000_gold:1 pivot_sport-year_Swim-2004_gold:1 pivot_sport-year_Swim_gold:1
            · └── LEAF hidden id:1 pivot_sport-year_Swim-2000_gold:2 pivot_sport-year_Swim-2004_gold:2 pivot_sport-year_Swim_gold:2
        `);
        await asyncSetTimeout(0);

        expect((api.getPivotResultColumns() ?? []).length).toBeGreaterThan(0);
    });

    const allOpen = [
        { id: 'pivotGroup_sport-year_Gymnastics', path: 'Gymnastics', open: true, expandable: true },
        { id: 'pivotGroup_sport-year_Gymnastics-2008', path: 'Gymnastics > 2008', open: true, expandable: false },
        { id: 'pivotGroup_sport-year_Gymnastics-2012', path: 'Gymnastics > 2012', open: true, expandable: false },
        { id: 'pivotGroup_sport-year_Swimming', path: 'Swimming', open: true, expandable: true },
        { id: 'pivotGroup_sport-year_Swimming-2008', path: 'Swimming > 2008', open: true, expandable: false },
        { id: 'pivotGroup_sport-year_Swimming-2012', path: 'Swimming > 2012', open: true, expandable: false },
    ];

    test.each([
        { keys: 'pivotMode first', first: 'pivotMode' as const },
        { keys: 'pivotDefaultExpanded first', first: 'pivotDefaultExpanded' as const },
    ])(
        'one update turning pivot mode on and setting pivotDefaultExpanded to -1 opens every pivot result column group ($keys)',
        async (row) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'sport', pivot: true, hide: true },
                    { field: 'year', pivot: true, hide: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                pivotDefaultExpanded: 0,
                rowData: olympicLikeRows,
            });
            const mode = { pivotMode: true };
            const expanded = { pivotDefaultExpanded: -1 };

            api.updateGridOptions(row.first === 'pivotMode' ? { ...mode, ...expanded } : { ...expanded, ...mode });

            expect(api.isPivotMode()).toBe(true);
            expect(pivotGroups(api)).toEqual(allOpen);
            await asyncSetTimeout(0);
            expect(pivotGroups(api)).toEqual(allOpen);
        }
    );

    test('an update giving columnDefs undefined beside pivotMode true or an autoGroupColumnDef acts as the update without columnDefs', () => {
        const createGrid = () =>
            gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'sport', hide: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: olympicLikeRows,
            });
        const displayedColIds = (api: GridApi) => api.getAllDisplayedColumns().map((col) => col.getColId());

        const withoutColumnDefs = createGrid();
        withoutColumnDefs.updateGridOptions({ pivotMode: true });
        const displayedWithout = displayedColIds(withoutColumnDefs);
        gridsManager.reset();

        const withUndefinedColumnDefs = createGrid();
        withUndefinedColumnDefs.updateGridOptions({ pivotMode: true, columnDefs: undefined });
        expect(withUndefinedColumnDefs.isPivotMode()).toBe(true);
        expect(displayedColIds(withUndefinedColumnDefs)).toEqual(displayedWithout);
        gridsManager.reset();

        const widthWithout = createGrid();
        widthWithout.updateGridOptions({ autoGroupColumnDef: { width: 333 } });
        expect(widthWithout.getColumn('ag-Grid-AutoColumn')!.getActualWidth()).toBe(333);
        gridsManager.reset();

        const widthApi = createGrid();
        widthApi.updateGridOptions({ autoGroupColumnDef: { width: 333 }, columnDefs: undefined });
        expect(widthApi.getColumn('ag-Grid-AutoColumn')!.getActualWidth()).toBe(333);
    });

    test('unsupported: a grid option set from a callback while an options update is applied does not break the grid or lose the update', () => {
        // Unsupported usage: this only guards that the grid survives it with every option of both calls applied.
        let callbackSetColumnDefs = false;
        const api: GridApi = gridsManager.createGrid(
            'myGrid',
            {
                columnDefs: [
                    {
                        field: 'a',
                        getQuickFilterText: (params) => {
                            if (!callbackSetColumnDefs) {
                                callbackSetColumnDefs = true;
                                api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'c' }]);
                            }
                            return String(params.value);
                        },
                    },
                    { field: 'b', enableRowGroup: true },
                ],
                rowData: [{ a: 'x', b: 'y' }],
                // the quick filter reads this column in pivot mode too, so the call's refresh runs the callback
                applyQuickFilterBeforePivotOrAgg: true,
            },
            { modules: [QuickFilterModule] }
        );
        expect(callbackSetColumnDefs).toBe(false);
        expect(api.isPivotMode()).toBe(false);

        api.updateGridOptions({ quickFilterText: 'x', pivotMode: true });

        expect(callbackSetColumnDefs).toBe(true);
        expect({
            pivotMode: api.isPivotMode(),
            quickFilterText: api.getGridOption('quickFilterText'),
            fields: (api.getColumnDefs() ?? []).map((colDef) => ('field' in colDef ? colDef.field : undefined)),
        }).toEqual({ pivotMode: true, quickFilterText: 'x', fields: ['a', 'b', 'c'] });
    });

    test('quickFilterText given with pivotMode in one call applies in pivot mode and never reads the column outside it, in either key order', () => {
        const results = new Map<string, { quickFilterPresent: boolean; pivotModeAtRead: boolean[] }>();
        for (const order of ['quickFilterText first', 'pivotMode first', 'quickFilterText alone']) {
            // the pivot mode each read of the column's quick filter text saw
            const pivotModeAtRead: boolean[] = [];
            const api: GridApi = gridsManager.createGrid(
                'myGrid',
                {
                    columnDefs: [
                        {
                            field: 'a',
                            getQuickFilterText: (params) => {
                                pivotModeAtRead.push(api.isPivotMode());
                                return String(params.value);
                            },
                        },
                        { field: 'b', enableRowGroup: true },
                    ],
                    rowData: [{ a: 'x', b: 'y' }],
                },
                { modules: [QuickFilterModule] }
            );
            if (order === 'quickFilterText alone') {
                api.setGridOption('quickFilterText', 'x');
            } else {
                api.updateGridOptions(
                    order === 'quickFilterText first'
                        ? { quickFilterText: 'x', pivotMode: true }
                        : { pivotMode: true, quickFilterText: 'x' }
                );
            }
            results.set(order, { quickFilterPresent: api.isQuickFilterPresent(), pivotModeAtRead });
            gridsManager.reset();
        }
        // in pivot mode the quick filter reads the pivot result columns, not this one; outside it, this one's one row
        expect([...results]).toEqual([
            ['quickFilterText first', { quickFilterPresent: true, pivotModeAtRead: [] }],
            ['pivotMode first', { quickFilterPresent: true, pivotModeAtRead: [] }],
            ['quickFilterText alone', { quickFilterPresent: true, pivotModeAtRead: [false] }],
        ]);
    });

    test('pivotDefaultExpanded 1 opens the first pivot group level and leaves the second level closed', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            pivotDefaultExpanded: 1,
            rowData: olympicLikeRows,
        });

        expect(pivotGroups(api)).toEqual([
            { id: 'pivotGroup_sport-year_Gymnastics', path: 'Gymnastics', open: true, expandable: true },
            { id: 'pivotGroup_sport-year_Gymnastics-2008', path: 'Gymnastics > 2008', open: false, expandable: false },
            { id: 'pivotGroup_sport-year_Gymnastics-2012', path: 'Gymnastics > 2012', open: false, expandable: false },
            { id: 'pivotGroup_sport-year_Swimming', path: 'Swimming', open: true, expandable: true },
            { id: 'pivotGroup_sport-year_Swimming-2008', path: 'Swimming > 2008', open: false, expandable: false },
            { id: 'pivotGroup_sport-year_Swimming-2012', path: 'Swimming > 2012', open: false, expandable: false },
        ]);
    });

    test('api.getColumn by field in pivot mode resolves primary col via lazy colsByDef map', async () => {
        const api = gridsManager.createGrid('pivotFieldLookup', {
            columnDefs: [
                { colId: 'countryCol', field: 'country', rowGroup: true, hide: true },
                { colId: 'sportCol', field: 'sport', pivot: true, hide: true },
                { colId: 'goldCol', field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [{ country: 'UK', sport: 'Swim', gold: 1 }],
        });
        await new GridColumns(
            api,
            `api.getColumn by field in pivot mode resolves primary col via lazy colsByDef map setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └─┬ "Swim" GROUP
              └── pivot_sportCol_Swim_goldCol "Gold" width:200 columnGroupShow:open
        `);
        await new GridRows(
            api,
            `api.getColumn by field in pivot mode resolves primary col via lazy colsByDef map setup`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sportCol_Swim_goldCol:1
            └─┬ LEAF_GROUP collapsed id:row-group-countryCol-UK ag-Grid-AutoColumn:"UK" pivot_sportCol_Swim_goldCol:1
            · └── LEAF hidden id:0 pivot_sportCol_Swim_goldCol:1
        `);

        await asyncSetTimeout(0);
        expect((api.getPivotResultColumns() ?? []).length).toBeGreaterThan(0);

        expect(api.getColumn('country')?.getColId()).toBe('countryCol');
        expect(api.getColumn('gold')?.getColId()).toBe('goldCol');
        await new GridRows(
            api,
            `api.getColumn by field in pivot mode resolves primary col via lazy colsByDef map final state`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sportCol_Swim_goldCol:1
            └─┬ LEAF_GROUP collapsed id:row-group-countryCol-UK ag-Grid-AutoColumn:"UK" pivot_sportCol_Swim_goldCol:1
            · └── LEAF hidden id:0 pivot_sportCol_Swim_goldCol:1
        `);
    });

    test('removePivotHeaderRowWhenSingleValueColumn collapses the bottom header row in single-value mode', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            removePivotHeaderRowWhenSingleValueColumn: true,
            rowData: [
                { country: 'UK', sport: 'Swim', gold: 1 },
                { country: 'UK', sport: 'Run', gold: 2 },
            ],
        });
        await new GridColumns(
            api,
            `removePivotHeaderRowWhenSingleValueColumn collapses the bottom header row in sin setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── pivot_sport_Run_gold "Run" width:200 columnGroupShow:open
            └── pivot_sport_Swim_gold "Swim" width:200 columnGroupShow:open
        `);
        await new GridRows(
            api,
            `removePivotHeaderRowWhenSingleValueColumn collapses the bottom header row in sin setup`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport_Run_gold:2 pivot_sport_Swim_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK" pivot_sport_Run_gold:2 pivot_sport_Swim_gold:1
            · ├── LEAF hidden id:0 pivot_sport_Run_gold:1 pivot_sport_Swim_gold:1
            · └── LEAF hidden id:1 pivot_sport_Run_gold:2 pivot_sport_Swim_gold:2
        `);

        await asyncSetTimeout(0);

        // With single value col + removePivotHeaderRow, leaf pivot cols are built directly under
        // their parent without an additional measure-name group row.
        const cols = api.getPivotResultColumns() ?? [];
        expect(cols.length).toBeGreaterThan(0);
        await new GridRows(
            api,
            `removePivotHeaderRowWhenSingleValueColumn collapses the bottom header row in sin final state`
        ).check(`
            ROOT id:ROOT_NODE_ID pivot_sport_Run_gold:2 pivot_sport_Swim_gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK" pivot_sport_Run_gold:2 pivot_sport_Swim_gold:1
            · ├── LEAF hidden id:0 pivot_sport_Run_gold:1 pivot_sport_Swim_gold:1
            · └── LEAF hidden id:1 pivot_sport_Run_gold:2 pivot_sport_Swim_gold:2
        `);
    });

    test('pivotRowTotals set on a pivoting grid adds the row total columns, and unset removes them', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [
                { country: 'UK', sport: 'Swim', gold: 1 },
                { country: 'UK', sport: 'Run', gold: 2 },
            ],
        });
        const columns = () => (api.getPivotResultColumns() ?? []).map((col) => col.getColId());
        const before = columns();

        api.setGridOption('pivotRowTotals', 'before');
        const withTotals = columns();

        api.setGridOption('pivotRowTotals', undefined);
        expect({ before, withTotals, after: columns() }).toEqual({
            before: ['pivot_sport_Run_gold', 'pivot_sport_Swim_gold'],
            withTotals: ['PivotRowTotal_pivot_sport__gold', 'pivot_sport_Run_gold', 'pivot_sport_Swim_gold'],
            after: ['pivot_sport_Run_gold', 'pivot_sport_Swim_gold'],
        });
    });

    test('pivotRowTotals set with columnDefs in one call adds the row total columns', async () => {
        const columnDefs: ColDef[] = [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'sport', pivot: true, hide: true },
            { field: 'gold', aggFunc: 'sum' },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            pivotMode: true,
            rowData: [
                { country: 'UK', sport: 'Swim', gold: 1 },
                { country: 'UK', sport: 'Run', gold: 2 },
            ],
        });

        api.updateGridOptions({ columnDefs: [...columnDefs], pivotRowTotals: 'before' });

        expect((api.getPivotResultColumns() ?? []).map((col) => col.getColId())).toEqual([
            'PivotRowTotal_pivot_sport__gold',
            'pivot_sport_Run_gold',
            'pivot_sport_Swim_gold',
        ]);
    });

    test('pivotRowTotals set once builds the pivot result columns for it, and a later refresh builds none', async () => {
        let built = 0;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [
                { country: 'UK', sport: 'Swim', gold: 1 },
                { country: 'US', sport: 'Run', gold: 2 },
            ],
            processPivotResultColDef: () => {
                ++built; // each pivot result column definition built
            },
        });

        built = 0;
        api.setGridOption('pivotRowTotals', 'before');
        const builtForOption = built;
        built = 0;
        api.refreshClientSideRowModel('pivot');

        expect({ builtForOption, builtByRefresh: built }).toEqual({ builtForOption: 3, builtByRefresh: 0 });
    });

    test('pivotRowTotals set while the rows regroup adds the row total columns in that refresh', async () => {
        let setTotals = false;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [
                { country: 'UK', sport: 'Swim', gold: 1 },
                { country: 'US', sport: 'Run', gold: 2 },
            ],
            initialGroupOrderComparator: ({ nodeA, nodeB }) => {
                if (setTotals) {
                    setTotals = false;
                    api.setGridOption('pivotRowTotals', 'before'); // an option set from a callback the refresh runs
                }
                return nodeA.key!.localeCompare(nodeB.key!);
            },
        });
        const columns = () => (api.getPivotResultColumns() ?? []).map((col) => col.getColId());
        const before = columns();

        setTotals = true;
        api.refreshClientSideRowModel('group');

        expect({ before, optionSet: !setTotals, after: columns() }).toEqual({
            before: ['pivot_sport_Run_gold', 'pivot_sport_Swim_gold'],
            optionSet: true,
            after: ['PivotRowTotal_pivot_sport__gold', 'pivot_sport_Run_gold', 'pivot_sport_Swim_gold'],
        });
    });

    test('a value column redefined draws each pivot result cell again once', async () => {
        const refreshes: string[] = [];
        class CountingRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            private id = '';
            public init(params: ICellRendererParams): void {
                this.id = `${params.column!.getColId()}@${params.node.id}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                refreshes.push(this.id);
                return true;
            }
        }
        const defs: ColDef[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', headerName: 'Gold', cellRenderer: CountingRenderer },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs,
            pivotMode: true,
            groupDefaultExpanded: -1,
            rowData: [
                { country: 'A', sport: 'S1', gold: 1 },
                { country: 'A', sport: 'S2', gold: 2 },
                { country: 'B', sport: 'S1', gold: 3 },
            ],
        });
        await asyncSetTimeout(0);

        defs[2].headerName = 'Gold Medals';
        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);

        expect(refreshes.sort()).toEqual([
            'pivot_sport_S1_gold@row-group-country-A',
            'pivot_sport_S1_gold@row-group-country-B',
            'pivot_sport_S2_gold@row-group-country-A',
            'pivot_sport_S2_gold@row-group-country-B',
        ]);
    });

    test.each([
        ['a new headerName', (defs: ColDef[]) => [defs[0], defs[1], { ...defs[2], headerName: 'Gold Medals' }], 1],
        ['the same definitions as new objects', (defs: ColDef[]) => defs.map((def) => ({ ...def })), 0],
    ])(
        'a value column given %s redefines each pivot result column as many times as it changed',
        async (_, change, times) => {
            const defs: ColDef[] = [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum', headerName: 'Gold' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs,
                defaultColDef: { minWidth: 50 },
                pivotMode: true,
                rowData: [
                    { country: 'A', sport: 'S1', gold: 1 },
                    { country: 'B', sport: 'S2', gold: 3 },
                ],
            });
            await asyncSetTimeout(0);
            const pivotCols = [...api.getPivotResultColumns()!];
            const colDefChanges = pivotCols.map(() => 0);
            pivotCols.forEach((col, i) => col.addEventListener('colDefChanged', () => ++colDefChanges[i]));

            api.setGridOption('columnDefs', change(defs));
            await asyncSetTimeout(0);

            expect(api.getPivotResultColumns()!.map((col) => col.getColId())).toEqual([
                'pivot_sport_S1_gold',
                'pivot_sport_S2_gold',
            ]);
            expect(api.getPivotResultColumns()!.map((col, i) => col === pivotCols[i])).toEqual([true, true]);
            expect(colDefChanges).toEqual([times, times]);
        }
    );

    const aggregatedValue: AggValueGetterFunc = (params) => params.value;
    test.each([
        ['an aggFunc', { aggFunc: 'sum' }, {}],
        ['an initialAggFunc', { initialAggFunc: 'sum' }, {}],
        ['an aggFunc and pivot column group totals', { aggFunc: 'sum' }, { pivotColumnGroupTotals: 'after' as const }],
        ['an aggFunc and an aggValueGetter', { aggFunc: 'sum', aggValueGetter: aggregatedValue }, {}],
    ])(
        'a value column with %s given a new hide redefines no pivot result column',
        async (_, aggDef: ColDef, options) => {
            const defs = (hide: boolean): ColDef[] => [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'year', pivot: true },
                { field: 'gold', hide, ...aggDef },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(false),
                pivotMode: true,
                rowData: [
                    { country: 'A', sport: 'S1', year: 2000, gold: 1 },
                    { country: 'B', sport: 'S1', year: 2004, gold: 3 },
                ],
                ...options,
            });
            await asyncSetTimeout(0);
            const pivotCols = [...api.getPivotResultColumns()!];
            const colDefChanges = pivotCols.map(() => 0);
            pivotCols.forEach((col, i) => col.addEventListener('colDefChanged', () => ++colDefChanges[i]));

            api.setGridOption('columnDefs', defs(true));
            await asyncSetTimeout(0);

            expect(api.getPivotResultColumns()!.map((col, i) => col === pivotCols[i])).toEqual([true, true, true]);
            expect(pivotCols.map((col) => col.getColDef().pivotTotalColumnIds != null)).toEqual([false, false, true]);
            expect(colDefChanges).toEqual(pivotCols.map(() => 0));
        }
    );

    test('a calculated value column given a new hide, then a new pivot key, redefines no pivot result column', async () => {
        const calcGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, RowGroupingModule, PivotModule, CalculatedColumnsModule],
        });
        onTestFinished(() => calcGridsManager.reset());
        const defs = (hide: boolean): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold' },
            { colId: 'doubled', calculatedExpression: '[gold] * 2', aggFunc: 'sum', hide },
        ];
        const api = calcGridsManager.createGrid('myGrid', {
            columnDefs: defs(false),
            calculatedColumns: true,
            pivotMode: true,
            rowData: [
                { country: 'A', sport: 'S1', gold: 1 },
                { country: 'B', sport: 'S2', gold: 3 },
            ],
        });
        await asyncSetTimeout(0);
        const pivotCols = [...api.getPivotResultColumns()!];
        const colDefChanges = pivotCols.map(() => 0);
        pivotCols.forEach((col, i) => col.addEventListener('colDefChanged', () => ++colDefChanges[i]));

        api.setGridOption('columnDefs', defs(true));
        await asyncSetTimeout(0);
        applyTransactionChecked(api, { add: [{ country: 'C', sport: 'S3', gold: 5 }] });
        await asyncSetTimeout(0);

        expect(api.getPivotResultColumns()!.map((col) => col.getColId())).toEqual([
            'pivot_sport_S1_doubled',
            'pivot_sport_S2_doubled',
            'pivot_sport_S3_doubled',
        ]);
        expect(api.getPivotResultColumns()!.map((col, i) => col === pivotCols[i])).toEqual([true, true, false]);
        expect(colDefChanges).toEqual([0, 0]);
    });

    test('a row adding a pivot key leaves the definitions of the other pivot result columns unchanged', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [{ id: '1', country: 'A', sport: 'S1', gold: 1 }],
            getRowId: (params) => params.data.id,
        });
        await asyncSetTimeout(0);
        const [s1] = api.getPivotResultColumns()!;
        let colDefChanges = 0;
        s1.addEventListener('colDefChanged', () => ++colDefChanges);

        applyTransactionChecked(api, { add: [{ id: '2', country: 'B', sport: 'S2', gold: 3 }] });
        await asyncSetTimeout(0);

        expect(api.getPivotResultColumns()!.map((col) => col.getColId())).toEqual([
            'pivot_sport_S1_gold',
            'pivot_sport_S2_gold',
        ]);
        expect(api.getPivotResultColumns()![0]).toBe(s1);
        expect(colDefChanges).toBe(0);
    });

    test('a kept pivot result column gives its filter the redefined column definition in the same update', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        const refreshes: { instance: IFilterComp; headerName: unknown }[] = [];
        class RecordingFilter implements IFilterComp {
            public readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return false;
            }
            public doesFilterPass(): boolean {
                return true;
            }
            public getModel(): null {
                return null;
            }
            public setModel(): void {}
            public refresh(params: IFilterParams): boolean {
                refreshes.push({ instance: this, headerName: params.colDef.headerName });
                return true;
            }
        }
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum', headerName: 'Gold', filter: RecordingFilter },
            ],
            pivotMode: true,
            pivotRowTotals: 'after',
            rowData: [
                { country: 'A', sport: 'S1', gold: 1 },
                { country: 'B', sport: 'S2', gold: 3 },
            ],
        });
        const pivotCols = [...api.getPivotResultColumns()!];
        const [s1] = pivotCols;
        expect(
            pivotCols.map((col) => (col.getColDef().pivotTotalColumnIds == null ? col.getColId() : 'total'))
        ).toEqual(['pivot_sport_S1_gold', 'pivot_sport_S2_gold', 'total']);
        const instance = await api.getColumnFilterInstance<RecordingFilter>(s1);
        expect(instance).toBeInstanceOf(RecordingFilter);
        expect(s1.getColDef().headerName).toBe('Gold');
        expect(refreshes).toEqual([]);

        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', headerName: 'Gold Medals', filter: RecordingFilter },
        ]);

        expect(api.getPivotResultColumns()!.map((col, i) => col === pivotCols[i])).toEqual([true, true, true]);
        expect(refreshes).toEqual([{ instance, headerName: 'Gold Medals' }]);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test('a value column replaced by one with its colId as field shows the new field in the pivot result columns', async () => {
        const defs = (value: ColDef): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            value,
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs({ colId: 'gold', field: 'silver', aggFunc: 'sum' }),
            pivotMode: true,
            rowData: [
                { country: 'A', sport: 'S1', gold: 1, silver: 2 },
                { country: 'B', sport: 'S1', gold: 3, silver: 4 },
            ],
        });
        await asyncSetTimeout(0);

        api.setGridOption('columnDefs', defs({ field: 'gold', aggFunc: 'sum' }));
        await asyncSetTimeout(0);

        const shown: unknown[] = [];
        api.forEachNode((node) => {
            if (node.group) {
                shown.push(api.getCellValue({ rowNode: node, colKey: 'pivot_sport_S1_gold' }));
            }
        });
        expect(shown).toEqual([1, 3]);
    });

    // The header texts the DOM shows, and each pivot result column's display name, as one reader.
    const headerSnapshot = (api: GridApi) => ({
        dom: Array.from(
            getGridElement(api)!.querySelectorAll('.ag-header-cell-text, .ag-header-group-text'),
            (el) => el.textContent
        ),
        names: (api.getPivotResultColumns() ?? []).map(
            (col) => `${col.getColId()}: ${api.getDisplayNameForColumn(col, 'header')}`
        ),
    });

    const sameInstances = (now: Column[] | null, before: Column[]) =>
        (now ?? []).map((col, i) => col === before[i]).concat(before.length === (now ?? []).length ? [] : [false]);

    test('renaming a value column with applyColumnState renames every pivot result header in the same call as a grid named so from the start, keeping the columns and a width the user set', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        api.setColumnWidths([{ key: 'pivot_country_USA_gold', newWidth: 333 }]);
        const widths = () =>
            (api.getPivotResultColumns() ?? []).map((col) => `${col.getColId()} ${col.getActualWidth()}`);

        const before = headerSnapshot(api);
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        const widthsBefore = widths();
        expect(before.names).toEqual(['pivot_country_Russia_gold: Gold', 'pivot_country_USA_gold: Gold']);
        expect(widthsBefore).toEqual(['pivot_country_Russia_gold 200', 'pivot_country_USA_gold 333']);

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const after = headerSnapshot(api);
        const afterState = {
            same: sameInstances(api.getPivotResultColumns(), colsBefore),
            widths: widths(),
        };
        gridsManager.reset();

        const control = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum', headerName: 'Medals' }),
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        const expected = headerSnapshot(control);

        expect(after).toEqual(expected);
        expect(after.names).toEqual(['pivot_country_Russia_gold: Medals', 'pivot_country_USA_gold: Medals']);
        expect(after.dom).not.toEqual(before.dom);
        expect(afterState).toEqual({ same: [true, true], widths: widthsBefore });
    });

    test('renaming a value column renames the pivot total columns too and does not call a custom aggFunc', async () => {
        const calls = { n: 0 };
        const countingSum = (params: IAggFuncParams) => {
            ++calls.n;
            let total = 0;
            for (const value of params.values) {
                total += value ?? 0;
            }
            return total;
        };
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'year', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: countingSum }),
            pivotMode: true,
            pivotColumnGroupTotals: 'before',
            rowData: olympicLikeRows,
        });
        const before = headerSnapshot(api);
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        expect(colsBefore.some((col) => col.getColDef().pivotTotalColumnIds !== undefined)).toBe(true);
        expect(calls.n).toBeGreaterThan(0);
        calls.n = 0;

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const after = headerSnapshot(api);
        const same = sameInstances(api.getPivotResultColumns(), colsBefore);
        const callsInTheCall = calls.n;
        await asyncSetTimeout(0);
        const callsAfterATurn = calls.n;
        gridsManager.reset();

        const control = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: countingSum, headerName: 'Medals' }),
            pivotMode: true,
            pivotColumnGroupTotals: 'before',
            rowData: olympicLikeRows,
        });
        const expected = headerSnapshot(control);

        expect(after).toEqual(expected);
        expect(after.names).not.toEqual(before.names);
        expect({ same, callsInTheCall, callsAfterATurn }).toEqual({
            same: colsBefore.map(() => true),
            callsInTheCall: 0,
            callsAfterATurn: 0,
        });
    });

    test('renaming the only value column leaves the pivot key headers of removePivotHeaderRowWhenSingleValueColumn unchanged and keeps the columns', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const options = { pivotMode: true, removePivotHeaderRowWhenSingleValueColumn: true, rowData: olympicLikeRows };
        const api = await gridsManager.createGridAndWait('myGrid', {
            ...options,
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
        });
        const leafTexts = () =>
            ['Russia', 'USA'].map(
                (key) =>
                    getGridElement(api)!.querySelector(
                        `.ag-header-cell[col-id="pivot_country_${key}_gold"] .ag-header-cell-text`
                    )?.textContent
            );
        const before = headerSnapshot(api);
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        expect(leafTexts()).toEqual(['Russia', 'USA']);

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const after = headerSnapshot(api);
        const afterState = { leafTexts: leafTexts(), same: sameInstances(api.getPivotResultColumns(), colsBefore) };
        gridsManager.reset();

        const control = await gridsManager.createGridAndWait('myGrid', {
            ...options,
            columnDefs: defs({ field: 'gold', aggFunc: 'sum', headerName: 'Medals' }),
        });

        expect(afterState).toEqual({ leafTexts: ['Russia', 'USA'], same: [true, true] });
        expect(after).toEqual(before);
        expect(after).toEqual(headerSnapshot(control));
    });

    test('renaming a value column and changing its aggFunc in one applyColumnState shows the new name with the new function', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        const before = headerSnapshot(api);

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals', aggFunc: 'avg' }] });

        const after = headerSnapshot(api);
        gridsManager.reset();

        const control = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'avg', headerName: 'Medals' }),
            pivotMode: true,
            rowData: olympicLikeRows,
        });

        expect(after).toEqual(headerSnapshot(control));
        expect(after.names).not.toEqual(before.names);
    });

    test('renaming the value column from the columns tool panel renames every pivot result header as a grid named so from the start, each pivot result column reporting a colDefChanged from uiColumnHeaderEdit', async () => {
        const uiGridsManager = new TestGridsManager({
            modules: [
                ClientSideRowModelModule,
                RowGroupingModule,
                PivotModule,
                ColumnsToolPanelModule,
                ColumnMenuModule,
                ColumnHeaderEditModule,
            ],
        });
        onTestFinished(() => uiGridsManager.reset());
        const options = (gold: ColDef): GridOptions => ({
            columnDefs: [{ field: 'country', pivot: true }, { field: 'sport', rowGroup: true }, gold],
            pivotMode: true,
            rowData: olympicLikeRows,
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columns',
                        toolPanel: 'agColumnsToolPanel',
                    },
                ],
                defaultToolPanel: 'columns',
            },
        });
        const api = await uiGridsManager.createGridAndWait(
            'myGrid',
            options({ field: 'gold', aggFunc: 'sum', headerNameEditable: true })
        );
        const toolPanel = await waitFor(() => {
            const instance = api.getToolPanelInstance('columns');
            if (!instance) {
                throw new Error('the columns tool panel is not attached yet');
            }
            return instance;
        });
        const gridDiv = getGridElement(api);
        if (!(gridDiv instanceof HTMLElement)) {
            throw new Error('the grid element is not an HTMLElement');
        }
        const before = headerSnapshot(api);
        expect(before.names).toEqual(['pivot_country_Russia_gold: Gold', 'pivot_country_USA_gold: Gold']);
        const sources = new Map<string, ColumnEventType[]>();
        for (const col of api.getPivotResultColumns() ?? []) {
            sources.set(col.getColId(), []);
            col.addEventListener('colDefChanged', (event) => sources.get(col.getColId())!.push(event.source));
        }

        // the panel names a value column with its aggregation function, as the column header does
        await openToolPanelContextMenu(toolPanel, gridDiv, 'sum(Gold)');
        await userEvent.click(await findByText(gridDiv, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            if (!el) {
                throw new Error('the column name editor is not open');
            }
            return el;
        });
        await userEvent.clear(input);
        await userEvent.type(input, 'Medals');
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await waitFor(() => expect(document.querySelector('.ag-column-header-edit-popup-editor')).toBeNull());

        await waitFor(() =>
            expect(Object.fromEntries([...sources].map(([id, list]) => [id, [...new Set(list)]]))).toEqual({
                pivot_country_Russia_gold: ['uiColumnHeaderEdit'],
                pivot_country_USA_gold: ['uiColumnHeaderEdit'],
            })
        );
        const after = headerSnapshot(api);
        uiGridsManager.reset();

        const control = await uiGridsManager.createGridAndWait(
            'myGrid',
            options({ field: 'gold', aggFunc: 'sum', headerName: 'Medals', headerNameEditable: true })
        );

        expect(after).toEqual(headerSnapshot(control));
        expect(after.names).toEqual(['pivot_country_Russia_gold: Medals', 'pivot_country_USA_gold: Medals']);
    });

    test('renaming a value column while pivot mode is off creates no pivot result columns, and turning pivot mode on shows the new name as a grid named so from the start', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: false,
            rowData: olympicLikeRows,
        });
        const state = () => ({
            pivotResultColumns: (api.getPivotResultColumns() ?? []).map((col) => col.getColId()),
            displayed: api.getAllDisplayedColumns().map((col) => col.getColId()),
        });
        const before = state();
        expect(before.displayed).toContain('gold');

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });
        await asyncSetTimeout(0);

        expect(state()).toEqual(before);

        api.setGridOption('pivotMode', true);
        await waitFor(() =>
            expect(headerSnapshot(api).names).toEqual([
                'pivot_country_Russia_gold: Medals',
                'pivot_country_USA_gold: Medals',
            ])
        );
        const after = headerSnapshot(api);
        gridsManager.reset();

        const control = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum', headerName: 'Medals' }),
            pivotMode: true,
            rowData: olympicLikeRows,
        });

        expect(after).toEqual(headerSnapshot(control));
    });

    test('renaming a value column leaves the headers and the instances of application-supplied pivot result columns as supplied', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'sport', rowGroup: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        const gold = api.getColumn('gold')!;
        api.setPivotResultColumns(
            ['Russia', 'USA'].map((country) => ({
                colId: `${country}_gold`,
                field: `${country}_gold`,
                headerName: `${country} Gold (app)`,
                pivotKeys: [country],
                pivotValueColumn: gold,
            }))
        );
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        const supplied = ['Russia_gold: Russia Gold (app)', 'USA_gold: USA Gold (app)'];
        const before = headerSnapshot(api);
        expect(before.names).toEqual(supplied);
        expect(before.dom.join('|')).toContain('Russia Gold (app)');
        expect(before.dom.join('|')).toContain('USA Gold (app)');

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        expect({
            valueColumnName: api.getDisplayNameForColumn(api.getColumn('gold')!, 'header'),
            same: sameInstances(api.getPivotResultColumns(), colsBefore),
            after: headerSnapshot(api),
        }).toEqual({ valueColumnName: 'Medals', same: [true, true], after: before });
    });

    test('application-supplied pivot result columns of one field keep their columns when cleared and supplied again as copies', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'sport', rowGroup: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        const supplied = (): ColDef[] => [
            { field: 'a', headerName: 'one' },
            { field: 'a', headerName: 'two' },
        ];
        api.setPivotResultColumns(supplied());
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        api.setColumnWidths([{ key: 'a_1', newWidth: 321 }]);

        api.setPivotResultColumns(null);
        api.setPivotResultColumns(supplied());

        expect({
            ids: api.getPivotResultColumns()!.map((col) => col.getColId()),
            same: sameInstances(api.getPivotResultColumns(), colsBefore),
            width: api.getColumn('a_1')!.getActualWidth(),
        }).toEqual({ ids: ['a', 'a_1'], same: [true, true], width: 321 });
    });

    test('an application-supplied pivot result group without groupId whose id a primary column now has is supplied again as a new group with its open state', async () => {
        const primaryDefs: ColDef[] = [
            { field: 'country', pivot: true },
            { field: 'sport', rowGroup: true },
            { field: 'gold', aggFunc: 'sum' },
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: primaryDefs,
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        const supplied = (): ColGroupDef[] => [
            {
                headerName: 'G',
                children: [
                    { colId: 'x', field: 'gold' },
                    { colId: 'y', field: 'gold', columnGroupShow: 'open' },
                ],
            },
        ];
        api.setPivotResultColumns(supplied());
        const before = api.getColumn('x')!.getOriginalParent()!;
        api.setColumnGroupOpened(before.getGroupId(), true);
        // primary columns without colId or field take ids by position, the first the group's
        api.setGridOption('columnDefs', [{ headerName: 'K' }, ...primaryDefs]);
        await asyncSetTimeout(0);
        expect(api.getColumns()![0].getColId()).toBe(before.getGroupId());

        api.setPivotResultColumns(supplied());

        const after = api.getColumn('x')!.getOriginalParent()!;
        expect({
            same: after === before,
            sameId: after.getGroupId() === before.getGroupId(),
            open: after.isExpanded(),
        }).toEqual({ same: false, sameId: false, open: true });
    });

    test('renaming a value column keeps the pivot result columns, totals included, and does not call a custom aggFunc', async () => {
        const calls = { n: 0 };
        const countingSum = (params: IAggFuncParams) => {
            ++calls.n;
            let total = 0;
            for (const value of params.values) {
                total += value ?? 0;
            }
            return total;
        };
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'year', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: countingSum }),
            pivotMode: true,
            pivotColumnGroupTotals: 'before',
            rowData: olympicLikeRows,
        });
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        expect(colsBefore.some((col) => col.getColDef().pivotTotalColumnIds !== undefined)).toBe(true);
        expect(calls.n).toBeGreaterThan(0);
        calls.n = 0;

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const same = sameInstances(api.getPivotResultColumns(), colsBefore);
        const callsInTheCall = calls.n;
        await asyncSetTimeout(0);
        const callsAfterATurn = calls.n;
        expect({ same, callsInTheCall, callsAfterATurn }).toEqual({
            same: colsBefore.map(() => true),
            callsInTheCall: 0,
            callsAfterATurn: 0,
        });
    });

    test('renaming a value column with applyColumnState keeps the pivot result columns and a width the user set', async () => {
        const defs = (gold: ColDef): ColDef[] => [
            { field: 'country', pivot: true },
            { field: 'sport', rowGroup: true },
            gold,
        ];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: defs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: true,
            rowData: olympicLikeRows,
        });
        api.setColumnWidths([{ key: 'pivot_country_USA_gold', newWidth: 333 }]);
        const widths = () =>
            (api.getPivotResultColumns() ?? []).map((col) => `${col.getColId()} ${col.getActualWidth()}`);

        const before = headerSnapshot(api);
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        const widthsBefore = widths();
        expect(before.names).toEqual(['pivot_country_Russia_gold: Gold', 'pivot_country_USA_gold: Gold']);
        expect(widthsBefore).toEqual(['pivot_country_Russia_gold 200', 'pivot_country_USA_gold 333']);

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const afterState = {
            same: sameInstances(api.getPivotResultColumns(), colsBefore),
            widths: widths(),
        };
        expect(afterState).toEqual({ same: [true, true], widths: widthsBefore });
    });

    test('a value column given a new headerName keeps its pivot result columns', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        const refreshes: { instance: IFilterComp; headerName: unknown }[] = [];
        class RecordingFilter implements IFilterComp {
            public readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return false;
            }
            public doesFilterPass(): boolean {
                return true;
            }
            public getModel(): null {
                return null;
            }
            public setModel(): void {}
            public refresh(params: IFilterParams): boolean {
                refreshes.push({ instance: this, headerName: params.colDef.headerName });
                return true;
            }
        }
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum', headerName: 'Gold', filter: RecordingFilter },
            ],
            pivotMode: true,
            pivotRowTotals: 'after',
            rowData: [
                { country: 'A', sport: 'S1', gold: 1 },
                { country: 'B', sport: 'S2', gold: 3 },
            ],
        });
        const pivotCols = [...api.getPivotResultColumns()!];
        const [s1] = pivotCols;
        expect(
            pivotCols.map((col) => (col.getColDef().pivotTotalColumnIds == null ? col.getColId() : 'total'))
        ).toEqual(['pivot_sport_S1_gold', 'pivot_sport_S2_gold', 'total']);
        const instance = await api.getColumnFilterInstance<RecordingFilter>(s1);
        expect(instance).toBeInstanceOf(RecordingFilter);
        expect(s1.getColDef().headerName).toBe('Gold');
        expect(refreshes).toEqual([]);

        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'gold', aggFunc: 'sum', headerName: 'Gold Medals', filter: RecordingFilter },
        ]);

        // the filter ends refreshed with the new header; how often it is refreshed is outside the contract
        await waitFor(() => expect(refreshes.at(-1)?.headerName).toBe('Gold Medals'));
        expect({
            sameFilter: refreshes.map((r) => r.instance === instance),
            kept: api.getPivotResultColumns()!.map((col, i) => col === pivotCols[i]),
        }).toEqual({ sameFilter: refreshes.map(() => true), kept: [true, true, true] });
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test('a row adding a pivot key adds its pivot result column and keeps the others', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [{ id: '1', country: 'A', sport: 'S1', gold: 1 }],
            getRowId: (params) => params.data.id,
        });
        await asyncSetTimeout(0);
        const [s1] = api.getPivotResultColumns()!;

        applyTransactionChecked(api, { add: [{ id: '2', country: 'B', sport: 'S2', gold: 3 }] });
        await asyncSetTimeout(0);

        expect(api.getPivotResultColumns()!.map((col) => col.getColId())).toEqual([
            'pivot_sport_S1_gold',
            'pivot_sport_S2_gold',
        ]);
        expect(api.getPivotResultColumns()![0]).toBe(s1);
    });

    test.each([
        ['an aggFunc', { aggFunc: 'sum' }, {}],
        ['an initialAggFunc', { initialAggFunc: 'sum' }, {}],
        ['an aggFunc and pivot column group totals', { aggFunc: 'sum' }, { pivotColumnGroupTotals: 'after' as const }],
    ])('a value column with %s given a new hide keeps the pivot result columns', async (_, aggDef: ColDef, options) => {
        const defs = (hide: boolean): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'sport', pivot: true },
            { field: 'year', pivot: true },
            { field: 'gold', hide, ...aggDef },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs(false),
            pivotMode: true,
            rowData: [
                { country: 'A', sport: 'S1', year: 2000, gold: 1 },
                { country: 'B', sport: 'S1', year: 2004, gold: 3 },
            ],
            ...options,
        });
        await asyncSetTimeout(0);
        const pivotCols = [...api.getPivotResultColumns()!];

        api.setGridOption('columnDefs', defs(true));
        await asyncSetTimeout(0);

        expect(
            api.getPivotResultColumns()!.map((col, i) => ({
                kept: col === pivotCols[i],
                total: col.getColDef().pivotTotalColumnIds != null,
            }))
        ).toEqual([
            { kept: true, total: false },
            { kept: true, total: false },
            { kept: true, total: true },
        ]);
    });
});

describe('pivot result column definitions written again for a value column change', () => {
    const formsGridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellStyleModule, RowGroupingModule, PivotModule, CalculatedColumnsModule],
    });

    afterEach(() => {
        formsGridsManager.reset();
    });

    function defaultAggValueGetter() {
        return 1000;
    }
    function callbackAggValueGetter() {
        return 7;
    }

    const rows = [
        { id: '1', country: 'A', sport: 'S1', gold: 1 },
        { id: '2', country: 'A', sport: 'S2', gold: 3 },
        { id: '3', country: 'B', sport: 'S1', gold: 5 },
    ];

    /** A column's definition: functions by name, the value column by id, undefined keys kept. */
    const formOf = (column: Column): Record<string, unknown> => {
        const colDef = column.getColDef();
        const form: Record<string, unknown> = Object.create(null);
        for (const [key, value] of Object.entries(colDef).sort(([a], [b]) => a.localeCompare(b))) {
            let read: unknown = value;
            if (typeof value === 'function') {
                read = `function ${value.name}`;
            } else if (key === 'pivotValueColumn') {
                read = colDef.pivotValueColumn?.getColId();
            } else if (value === undefined) {
                read = '<undefined>';
            }
            form[key] = read;
        }
        return { ...form };
    };

    const cases: {
        name: string;
        options: GridOptions;
        valueColDef: ColDef;
        otherColDefs?: ColDef[];
        /** What the decided keys read on a pivot result column's definition; absent reads undefined. */
        decided: Record<string, unknown>;
        /** Row grouping refuses the formula column, logging warning #295. */
        formulaRefused?: true;
    }[] = [
        {
            name: 'defaultColDef and a column type',
            options: {
                defaultColDef: { width: 123, cellStyle: { color: 'red' }, aggValueGetter: defaultAggValueGetter },
                columnTypes: { valueType: { cellClass: 'value', headerClass: 'value-header' } },
            },
            valueColDef: { field: 'gold', aggFunc: 'sum', type: 'valueType' },
            decided: { aggValueGetter: undefined, cellClass: 'value', width: 123 },
        },
        {
            name: 'a column type giving aggValueGetter',
            options: { columnTypes: { valueType: { cellClass: 'value', aggValueGetter: defaultAggValueGetter } } },
            valueColDef: { field: 'gold', aggFunc: 'sum', type: 'valueType' },
            decided: { aggValueGetter: undefined, cellClass: 'value' },
        },
        {
            name: 'processPivotResultColDef giving a column type and an undefined key',
            options: {
                columnTypes: { pivotType: { cellClass: 'pivot', headerClass: 'pivot-header' } },
                processPivotResultColDef: (colDef) => {
                    colDef.type = 'pivotType';
                    colDef.headerTooltip = undefined;
                },
            },
            valueColDef: { field: 'gold', aggFunc: 'sum' },
            // a key the callback sets to undefined is left out, as the build leaves it
            decided: { cellClass: 'pivot', headerClass: 'pivot-header', headerTooltip: undefined },
        },
        {
            name: 'processPivotResultColDef giving aggValueGetter over a default one',
            options: {
                defaultColDef: { aggValueGetter: defaultAggValueGetter },
                processPivotResultColDef: (colDef) => {
                    colDef.aggValueGetter = callbackAggValueGetter;
                },
            },
            valueColDef: { field: 'gold', aggFunc: 'sum' },
            decided: { aggValueGetter: 'function callbackAggValueGetter' },
        },
        {
            name: 'defaultColDef allowFormula over a calculated value column',
            options: { calculatedColumns: true, defaultColDef: { allowFormula: true } },
            valueColDef: { colId: 'doubled', calculatedExpression: '[gold] * 2', aggFunc: 'sum' },
            otherColDefs: [{ field: 'gold' }],
            decided: { allowFormula: undefined },
            formulaRefused: true,
        },
    ];

    test.each(cases)(
        'a pivot result column shows the definition and the aggregated cells of a grid created with the final options through value column changes and a new pivot key, and raises colDefChanged only for a real change, with $name',
        async ({ options, valueColDef, otherColDefs = [], decided, formulaRefused }) => {
            enableDevValidations({ suppress: [295] });
            const warned = captureWarnings();
            const columnDefs = (hide: boolean, minWidth = 33): ColDef[] => [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                ...otherColDefs,
                { ...valueColDef, hide, minWidth },
            ];
            const rowsWithNewKey = [...rows, { id: '4', country: 'B', sport: 'S3', gold: 2 }];
            const gridOptions = (defs: ColDef[], rowData: typeof rows): GridOptions => ({
                ...options,
                columnDefs: defs,
                pivotMode: true,
                rowData,
                getRowId: (params) => params.data.id,
            });
            const api = formsGridsManager.createGrid('myGrid', gridOptions(columnDefs(false), rows));
            await asyncSetTimeout(0);
            const keptCols = api.getPivotResultColumns()!;
            const keptIds = keptCols.map((column) => column.getColId());
            const changed = new Map(keptCols.map((column) => [column, 0]));
            for (const column of keptCols) {
                column.addEventListener('colDefChanged', () => changed.set(column, changed.get(column)! + 1));
            }

            /** The definitions and group row cells of the pivot result columns with the kept colIds. */
            const read = (grid: GridApi) => {
                const columns = keptIds.map((id) => grid.getPivotResultColumns()!.find((c) => c.getColId() === id)!);
                const groupRows: Parameters<GridApi['getCellValue']>[0]['rowNode'][] = [];
                grid.forEachNode((node) => {
                    if (node.group) {
                        groupRows.push(node);
                    }
                });
                return {
                    forms: columns.map(formOf),
                    cells: columns.map((colKey) => groupRows.map((rowNode) => grid.getCellValue({ rowNode, colKey }))),
                };
            };
            let created = 0;
            /** A grid created with the final options, read and destroyed. */
            const createdWith = async (defs: ColDef[], rowData: typeof rows) => {
                const grid = formsGridsManager.createGrid(`expected${++created}`, gridOptions(defs, rowData));
                await asyncSetTimeout(0);
                const expected = read(grid);
                grid.destroy();
                return expected;
            };
            const step = async (run: () => void) => {
                changed.forEach((_, column) => changed.set(column, 0));
                run();
                await asyncSetTimeout(0);
                return { ...read(api), colDefChanged: [...changed.values()] };
            };

            const built = read(api);
            const hidden = await step(() => api.setGridOption('columnDefs', columnDefs(true)));
            const shown = await step(() => api.setGridOption('columnDefs', columnDefs(false)));
            const newKey = await step(() =>
                applyTransactionChecked(api, { add: [rowsWithNewKey[rowsWithNewKey.length - 1]] })
            );
            // control: a value column change the pivot result columns take
            const minWidth = await step(() => api.setGridOption('columnDefs', columnDefs(false, 77)));

            const warnedByUpdates = warned(295);

            const none = keptCols.map(() => 0);
            expect({
                decided: Object.fromEntries(Object.keys(decided).map((key) => [key, built.forms[0][key]])),
                hidden,
                shown,
                newKey,
                minWidth,
            }).toEqual({
                decided,
                hidden: { ...(await createdWith(columnDefs(true), rows)), colDefChanged: none },
                shown: { ...(await createdWith(columnDefs(false), rows)), colDefChanged: none },
                newKey: { ...(await createdWith(columnDefs(false), rowsWithNewKey)), colDefChanged: none },
                minWidth: {
                    ...(await createdWith(columnDefs(false, 77), rowsWithNewKey)),
                    colDefChanged: keptCols.map(() => 1),
                },
            });
            expect(warnedByUpdates).toEqual(
                formulaRefused
                    ? [expect.stringContaining('`colDef.allowFormula` is not supported with Row Groups')]
                    : []
            );
        }
    );
});
