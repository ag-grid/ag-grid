import type { DoesFilterPassParams, GridApi, GridOptions, SelectableFilterUserParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    ModuleRegistry,
    NumberFilterModule,
    TextFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import {
    ColumnMenuModule,
    ContextMenuModule,
    MultiFilterModule,
    NewFiltersToolPanelModule,
    SetFilterModule,
} from 'ag-grid-enterprise';

import { YearFilter } from './yearFilter_typescript';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    NumberFilterModule,
    DateFilterModule,
    ClientSideRowModelModule,
    NewFiltersToolPanelModule,
    ColumnMenuModule,
    ContextMenuModule,
    SetFilterModule,
    TextFilterModule,
    MultiFilterModule,
]);

function doesFilterPass({ model, node, handlerParams }: DoesFilterPassParams<any, any, boolean>): boolean {
    return model ? handlerParams.getValue(node) > 2010 : true;
}

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs: [
        { field: 'athlete', filter: 'agSetColumnFilter' },
        { field: 'age' },
        {
            field: 'country',
            filterParams: {
                filters: [
                    {
                        filter: 'agSetColumnFilter',
                    },
                    {
                        filter: true, // default filter based on cell data type
                    },
                ],
            } as SelectableFilterUserParams,
        },
        {
            field: 'year',
            filterParams: {
                filters: [
                    {
                        filter: { component: YearFilter, doesFilterPass: doesFilterPass },
                        name: 'Custom Filter',
                    },
                    {
                        filter: 'agSetColumnFilter',
                    },
                ],
            } as SelectableFilterUserParams,
        },
        { field: 'date', minWidth: 180, suppressFiltersToolPanel: true },
        { field: 'total', filter: false },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 100,
        filter: 'agSelectableColumnFilter',
    },
    sideBar: 'filters-new',
    enableFilterHandlers: true,
    suppressSetFilterByDefault: true,
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) =>
            gridApi!.setGridOption(
                'rowData',
                data.map((rowData) => {
                    const dateParts = rowData.date.split('/');
                    const [year, month, day] = dateParts.reverse().map((e) => parseInt(e, 10));
                    const paddedDateTimeStrings = [month, day].map((e) => e.toString().padStart(2, '0'));
                    const date = `${year}-${paddedDateTimeStrings[0]}-${paddedDateTimeStrings[1]}`;
                    return {
                        ...rowData,
                        date,
                    };
                })
            )
        );
});
