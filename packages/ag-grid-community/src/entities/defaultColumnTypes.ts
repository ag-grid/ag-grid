import type { ColDef } from './colDef';

export const DefaultColumnTypes: { [key: string]: ColDef } = {
    numericColumn: {
        headerClass: 'ag-right-aligned-header',
        cellClass: ['ag-right-aligned-cell', 'ag-numeric-cell'],
    },
    rightAligned: {
        headerClass: 'ag-right-aligned-header',
        cellClass: 'ag-right-aligned-cell',
    },
};
