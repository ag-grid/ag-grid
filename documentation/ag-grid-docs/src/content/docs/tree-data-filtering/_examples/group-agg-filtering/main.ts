import type { GridApi, GridOptions, GroupCellRendererUserParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    NumberFilterModule,
    TextFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { TreeDataModule } from 'ag-grid-enterprise';

import { getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([TextFilterModule, ClientSideRowModelModule, TreeDataModule, NumberFilterModule]);

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [
        { field: 'created' },
        { field: 'modified' },
        {
            field: 'size',
            aggFunc: 'sum',
            filter: 'agNumberColumnFilter',
            valueFormatter: (params) => {
                if (params.value == null) {
                    return ''; // params.value can be null/undefined here (e.g. no size for this row)
                }

                const sizeInKb = params.value / 1024;

                if (sizeInKb > 1024) {
                    return `${+(sizeInKb / 1024).toFixed(2)} MB`;
                } else {
                    return `${+sizeInKb.toFixed(2)} KB`;
                }
            },
        },
    ],
    defaultColDef: {
        flex: 1,
    },
    autoGroupColumnDef: {
        headerName: 'File Explorer',
        minWidth: 150,

        cellRendererParams: {
            suppressCount: true,
        } as GroupCellRendererUserParams,
    },
    rowData: getData(),
    treeData: true,
    groupDefaultExpanded: 1,
    suppressAggFilteredOnly: true,
    getDataPath: (data) => data.path,
    onGridReady: (event) => {
        gridApi.setFilterModel({
            size: {
                filterType: 'number',
                type: 'equals',
                filter: 5193728,
            },
        });
    },
};

function toggleCheckbox() {
    const checkbox = document.querySelector<HTMLInputElement>('#suppressAggFilteredOnly')!;
    gridApi.setGridOption('suppressAggFilteredOnly', checkbox.checked);
}

// wait for the document to be loaded, otherwise
// AG Grid will not find the div in the document.
document.addEventListener('DOMContentLoaded', function () {
    // lookup the container we want the Grid to use
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;

    // create the grid passing in the div to use together with the columns & data we want to use
    gridApi = createGrid(gridDiv, gridOptions);
});
