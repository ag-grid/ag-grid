import type { GridApi, GridOptions, GroupCellRendererUserParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    ModuleRegistry,
    NumberFilterModule,
    RowApiModule,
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

ModuleRegistry.registerModules([
    RowApiModule,
    ClientSideRowModelModule,
    TreeDataModule,
    TextFilterModule,
    NumberFilterModule,
    DateFilterModule,
]);

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [
        { field: 'created', filter: 'agDateColumnFilter' },
        { field: 'modified', filter: 'agDateColumnFilter' },
        {
            field: 'size',
            filter: 'agNumberColumnFilter',
            aggFunc: 'sum',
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
        minWidth: 100,
    },
    autoGroupColumnDef: {
        headerName: 'File Explorer',
        minWidth: 280,
        filter: 'agTextColumnFilter',

        cellRendererParams: {
            suppressCount: true,
        } as GroupCellRendererUserParams,
    },
    rowData: getData(),
    treeData: true,
    getDataPath: (data) => data.path,
    getRowId: (params) => params.data.path[params.data.path.length - 1],
    onGridReady: () => {
        const node = gridApi.getRowNode('Proposal.docx');
        if (node) {
            gridApi.setRowNodeExpanded(node, true, true);
        }
    },
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
