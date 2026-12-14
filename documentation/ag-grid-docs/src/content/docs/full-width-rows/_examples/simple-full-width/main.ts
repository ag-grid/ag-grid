import type {
    GridApi,
    GridOptions,
    ICellRendererComp,
    ICellRendererParams,
    IsFullWidthRowParams,
    RowHeightParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    TextFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

import { getData } from './data';
import { FullWidthCellRenderer } from './fullWidthCellRenderer_typescript';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([TextFilterModule, ClientSideRowModelModule]);

class CountryCellRenderer implements ICellRendererComp {
    eGui!: HTMLElement;

    init(params: ICellRendererParams) {
        const eTemp = document.createElement('div');
        eTemp.innerHTML =
            '<span style="cursor: default;"><img data-ref="eFlag" border="0" width="15" height="10"> <span data-ref="eValue"></span></span>';
        this.eGui = eTemp.firstElementChild as HTMLElement;

        this.eGui.querySelector<HTMLImageElement>('[data-ref="eFlag"]')!.src =
            `https://www.ag-grid.com/example-assets/flags/${params.data.code}.png`;
        this.eGui.querySelector('[data-ref="eValue"]')!.textContent = params.value;
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [{ field: 'name', cellRenderer: CountryCellRenderer }, { field: 'continent' }, { field: 'language' }],
    defaultColDef: {
        flex: 1,
        filter: true,
    },
    rowData: getData(),
    getRowHeight: (params: RowHeightParams) => {
        // return 100px height for full width rows
        if (isFullWidth(params.data)) {
            return 100;
        }
    },
    isFullWidthRow: (params: IsFullWidthRowParams) => {
        return isFullWidth(params.rowNode.data);
    },
    // see AG Grid docs cellRenderer for details on how to build cellRenderers
    fullWidthCellRenderer: FullWidthCellRenderer,
};

function isFullWidth(data: any) {
    // return true when country is Peru, France or Italy
    return ['Peru', 'France', 'Italy'].indexOf(data.name) >= 0;
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
