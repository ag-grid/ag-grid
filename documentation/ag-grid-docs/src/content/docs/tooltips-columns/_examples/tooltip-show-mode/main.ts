import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    ModuleRegistry,
    TooltipModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import {
    ColumnsToolPanelModule,
    FiltersToolPanelModule,
    RowGroupingModule,
    RowGroupingPanelModule,
    SetFilterModule,
} from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    TooltipModule,
    ClientSideRowModelModule,
    GridStateModule,
    ColumnsToolPanelModule,
    FiltersToolPanelModule,
    RowGroupingModule,
    RowGroupingPanelModule,
    SetFilterModule,
]);

const columnDefs: ColDef[] = [
    {
        field: 'athlete',
        width: 130,
        filter: 'agSetColumnFilter',
    },
    {
        field: 'country',
        headerName: 'Country of Athlete',
        width: 100,
        filter: 'agSetColumnFilter',
    },
    {
        field: 'sport',
        tooltip: ({ value }) => `Sport: ${value}`,
        headerTooltip: 'Sport played by the athlete',
        filter: 'agSetColumnFilter',
        floatingFilter: true,
    },
    {
        field: 'year',
        headerName: 'Year of the Summer Olympic Games',
        rowGroup: true,
        hide: true,
    },
];

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs,
    tooltipShowMode: 'auto',
    tooltipShowDelay: 500,
    autoGroupColumnDef: { width: 120 },
    groupDefaultExpanded: -1,
    sideBar: {
        toolPanels: [
            {
                id: 'columns',
                labelDefault: 'Columns',
                labelKey: 'columns',
                iconKey: 'columns',
                toolPanel: 'agColumnsToolPanel',
                width: 180,
            },
            {
                id: 'filters',
                labelDefault: 'Filters',
                labelKey: 'filters',
                iconKey: 'filter',
                toolPanel: 'agFiltersToolPanel',
                width: 180,
            },
        ],
        defaultToolPanel: 'columns',
    },
    initialState: {
        filter: {
            filterModel: {
                sport: { filterType: 'set', values: ['Swimming', 'Gymnastics', 'Rowing'] },
            },
        },
    },
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data) => {
            gridApi!.setGridOption('rowData', data);
        });
});
