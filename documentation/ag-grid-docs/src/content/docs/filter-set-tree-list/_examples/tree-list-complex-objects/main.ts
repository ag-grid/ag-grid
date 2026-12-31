import type {
    GridApi,
    GridOptions,
    GroupCellRendererUserParams,
    KeyCreatorParams,
    SetFilterUserParams,
    ValueFormatterParams,
} from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import {
    ColumnMenuModule,
    ColumnsToolPanelModule,
    ContextMenuModule,
    FiltersToolPanelModule,
    SetFilterModule,
    TreeDataModule,
} from 'ag-grid-enterprise';

import { getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnsToolPanelModule,
    FiltersToolPanelModule,
    ColumnMenuModule,
    ContextMenuModule,
    SetFilterModule,
    TreeDataModule,
]);

const pathLookup: { [key: string]: string } = getData().reduce((pathMap, row) => {
    pathMap[row.path.key] = row.path.displayValue;
    return pathMap;
}, {});

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [{ field: 'employmentType' }, { field: 'jobTitle' }],
    defaultColDef: {
        flex: 1,
        minWidth: 200,
        filter: true,
        floatingFilter: true,
        cellDataType: false,
    },
    autoGroupColumnDef: {
        headerName: 'Employee',
        field: 'path',
        cellRendererParams: {
            suppressCount: true,
        } as GroupCellRendererUserParams,
        filter: 'agSetColumnFilter',
        filterParams: {
            treeList: true,
            keyCreator: (params: KeyCreatorParams) => params.value.join('.'),
            treeListFormatter: treeListFormatter,
            valueFormatter: valueFormatter,
        } as SetFilterUserParams<any, string[]>,
        minWidth: 280,
        valueFormatter: (params: ValueFormatterParams) => params.value.displayValue,
    },
    treeData: true,
    groupDefaultExpanded: -1,
    getDataPath: (data) => data.path.key.split('.'),
    rowData: getData(),
};

function treeListFormatter(pathKey: string | null, _level: number, parentPathKeys: (string | null)[]): string {
    return pathLookup[[...parentPathKeys, pathKey].join('.')];
}

function valueFormatter(params: ValueFormatterParams): string {
    return params.value ? pathLookup[params.value.join('.')] : '(Blanks)';
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
