import type {
    FilterChangedEvent,
    FirstDataRenderedEvent,
    GridApi,
    GridOptions,
    ValueFormatterParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    GridStateModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, DateFilterModule, GridStateModule]);

interface IEvent {
    timestamp: string;
}

let gridApi: GridApi<IEvent>;

const gridOptions: GridOptions<IEvent> = {
    enableTimezoneConversion: true,
    columnDefs: [
        { colId: 'raw', field: 'timestamp', headerName: 'Raw Value', cellDataType: 'text' },
        {
            colId: 'local',
            field: 'timestamp',
            headerName: 'Local Time',
            cellDataType: 'dateTimeString',
            valueFormatter: (params: ValueFormatterParams<IEvent, string>) => toLocalTime(params.value),
            filter: 'agDateColumnFilter',
            floatingFilter: true,
        },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 200,
    },
    rowData: [
        // The same instant, written in four timezones
        { timestamp: '2024-03-10T09:00:00Z' },
        { timestamp: '2024-03-10T11:00:00+02:00' },
        { timestamp: '2024-03-10T14:30:00+0530' },
        { timestamp: '2024-03-10T04:00:00-05' },
        // No timezone: local time
        { timestamp: '2024-03-10T09:00:00' },
        // Date only: local midnight
        { timestamp: '2024-03-10' },
        { timestamp: '2024-03-10T18:00:00Z' },
    ],
    initialState: {
        filter: {
            filterModel: {
                local: {
                    filterType: 'date',
                    type: 'inRange',
                    dateFrom: '2024-03-10T08:00:00.000Z',
                    dateTo: '2024-03-10T10:00:00.000Z',
                },
            },
        },
    },
    onFirstDataRendered: onFirstDataRendered,
    onFilterChanged: onFilterChanged,
};

const DATE_TIME = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?)(Z|[+-]\d{2}(?::?\d{2})?)?)?$/;

// Shows a datetime string as local time, 'YYYY-MM-DD hh:mm:ss'
function toLocalTime(value: string | null | undefined): string {
    const match = value ? DATE_TIME.exec(value) : null;
    if (!match) {
        return '';
    }
    const [, date, time = '00:00', zone = ''] = match;
    // `Date` only parses '+02' or '+0200' offsets in the '+02:00' form
    const digits = zone.slice(1).replace(':', '');
    const offset = zone.length > 1 ? `${zone[0]}${digits.slice(0, 2)}:${digits.slice(2) || '00'}` : zone;
    const parsed = new Date(`${date}T${time}${offset}`);
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
        `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ` +
        `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}:${pad(parsed.getSeconds())}`
    );
}

function showFilterModel(api: GridApi<IEvent>) {
    document.querySelector<HTMLElement>('#filterModel')!.textContent = JSON.stringify(api.getFilterModel());
}

function onFirstDataRendered(params: FirstDataRenderedEvent<IEvent>) {
    showFilterModel(params.api);
}

function onFilterChanged(params: FilterChangedEvent<IEvent>) {
    showFilterModel(params.api);
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
