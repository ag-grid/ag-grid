import type {
    DateCellEditorUserParams,
    DateStringCellEditorUserParams,
    GridApi,
    GridOptions,
    NumberCellEditorUserParams,
    TextCellEditorUserParams,
    ValueFormatterParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    DateEditorModule,
    ModuleRegistry,
    NumberEditorModule,
    TextEditorModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    NumberEditorModule,
    TextEditorModule,
    DateEditorModule,
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
]);

interface IModifiedOlympicData extends IOlympicData {
    dateObj: Date | null;
}

let gridApi: GridApi<IModifiedOlympicData>;

const stringToDate = (date: string): Date | null => {
    const [day, month, year] = (date || '').split('/');
    if (day == null || month == null || year == null) {
        return null;
    }
    return new Date(Number(year), Number(month) - 1, Number(day));
};

const dateToIso = (date: string | null): string => {
    const [day, month, year] = (date || '').split('/');
    if (day == null || month == null || year == null) {
        return '';
    }
    return `${year}-${month}-${day}`;
};
const gridOptions: GridOptions<IModifiedOlympicData> = {
    columnDefs: [
        {
            field: 'athlete',
            headerName: 'Athlete (maxLength 10)',
            cellEditor: 'agTextCellEditor',
            cellEditorParams: {
                maxLength: 10,
            } as TextCellEditorUserParams,
        },
        {
            field: 'age',
            headerName: 'Age (>= 0 and <= 100)',
            cellEditor: 'agNumberCellEditor',
            cellEditorParams: {
                min: 0,
                max: 100,
            } as NumberCellEditorUserParams,
        },
        {
            field: 'dateObj',
            headerName: 'Date (< 2009)',
            cellEditor: 'agDateCellEditor',
            valueFormatter: (params: ValueFormatterParams<any, Date>) => {
                if (!params.value) {
                    return '';
                }
                const month = params.value.getMonth() + 1;
                const day = params.value.getDate();
                return `${params.value.getFullYear()}-${month < 10 ? '0' + month : month}-${day < 10 ? '0' + day : day}`;
            },
            cellEditorParams: {
                max: new Date('2008-12-31'),
            } as DateCellEditorUserParams,
        },
        {
            field: 'date',
            headerName: 'Date as String (> 2008)',
            cellEditor: 'agDateStringCellEditor',
            cellEditorParams: {
                min: '2008-12-31',
            } as DateStringCellEditorUserParams,
        },
    ],
    defaultColDef: {
        editable: true,
        cellDataType: false,
    },
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) =>
            gridApi!.setGridOption(
                'rowData',
                data.map((rec: IOlympicData) => ({
                    ...rec,
                    date: dateToIso(rec.date),
                    dateObj: stringToDate(rec.date),
                }))
            )
        );
});
