import type { GridApi, GridOptions, GroupCellRendererUserParams, RowGroupOpenedEvent } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    ModuleRegistry,
    NumberFilterModule,
    ScrollApiModule,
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
    ScrollApiModule,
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
    animateRows: false,
    onRowGroupOpened: onRowGroupOpened,
};

function onRowGroupOpened(event: RowGroupOpenedEvent<IOlympicData>) {
    if (event.expanded) {
        const rowNodeIndex = event.node.rowIndex!;
        // factor in child nodes so we can scroll to correct position
        const childCount = event.node.childrenAfterSort ? event.node.childrenAfterSort.length : 0;
        const newIndex = rowNodeIndex + childCount;
        gridApi!.ensureIndexVisible(newIndex);
    }
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
