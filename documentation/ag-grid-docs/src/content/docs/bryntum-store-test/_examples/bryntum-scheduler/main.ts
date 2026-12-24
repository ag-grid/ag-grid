import type { GridOptions, IErrorValidationParams, ValueFormatterParams, _IBryntumStore } from 'ag-grid-community';
import { AllCommunityModule, ModuleRegistry, _BryntumStoreModule, createGrid } from 'ag-grid-community';
import { RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';

ModuleRegistry.registerModules([AllCommunityModule, RowGroupingModule, RowGroupingPanelModule]);

// The Bryntum Scheduler is loaded as a script, which defines the global `bryntum`
interface BryntumResource {
    name: string;
}

interface BryntumEvent {
    id: number;
    name: string;
    startDate: Date;
    endDate: Date;
    resource?: BryntumResource;
}

interface BryntumScheduler {
    eventStore: _IBryntumStore & {
        records: BryntumEvent[];
        add(event: object): void;
        remove(events: BryntumEvent[]): void;
    };
    resourceStore: { records: BryntumResource[] };
}

declare const bryntum: {
    scheduler: { Scheduler: new (config: object) => BryntumScheduler };
};

const scheduler = new bryntum.scheduler.Scheduler({
    appendTo: 'scheduler',
    startDate: new Date(2026, 2, 16, 7),
    endDate: new Date(2026, 2, 16, 19),
    viewPreset: 'hourAndDay',
    columns: [{ text: 'Technician', field: 'name', width: 150 }],
    resources: [
        { id: 1, name: 'Alex Morgan', eventColor: 'red' },
        { id: 2, name: 'Dana Fischer', eventColor: 'orange' },
        { id: 3, name: 'Kim Larsen', eventColor: 'green' },
    ],
    events: [
        { id: 1, resourceId: 1, name: 'Boiler service', startDate: '2026-03-16T08:00', endDate: '2026-03-16T10:00' },
        { id: 2, resourceId: 2, name: 'Air filter swap', startDate: '2026-03-16T09:00', endDate: '2026-03-16T12:00' },
        { id: 3, resourceId: 3, name: 'Lift inspection', startDate: '2026-03-16T11:00', endDate: '2026-03-16T13:00' },
        { id: 4, resourceId: 1, name: 'Meter reading', startDate: '2026-03-16T13:00', endDate: '2026-03-16T14:00' },
    ],
});

const { eventStore, resourceStore } = scheduler;

// An empty value would clear the field on the Bryntum record, so editors report it as invalid
const required = ({ value, internalErrors }: IErrorValidationParams) => (value ? internalErrors : ['Required']);

const formatDateTime = ({ value }: ValueFormatterParams) =>
    value ? value.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const gridOptions: GridOptions<BryntumEvent> = {
    columnDefs: [
        {
            field: 'name',
            headerName: 'Service call',
            flex: 1,
            minWidth: 160,
            rowDrag: true,
            cellEditorParams: { getValidationErrors: required },
        },
        {
            colId: 'technician',
            headerName: 'Technician',
            rowGroup: true,
            hide: true,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: () => ({ values: resourceStore.records.map((resource) => resource.name) }),
            valueGetter: ({ data }) => data?.resource?.name,
            valueSetter({ data, newValue }) {
                const resource = resourceStore.records.find((record) => record.name === newValue);

                if (!resource || resource === data.resource) {
                    return false;
                }
                data.resource = resource;
                return true;
            },
        },
        {
            field: 'startDate',
            headerName: 'Start',
            cellDataType: 'dateTime',
            width: 150,
            valueFormatter: formatDateTime,
            cellEditorParams: { getValidationErrors: required },
        },
        {
            field: 'endDate',
            headerName: 'End',
            cellDataType: 'dateTime',
            width: 150,
            valueFormatter: formatDateTime,
            cellEditorParams: { getValidationErrors: required },
        },
    ],
    defaultColDef: { editable: true, enableCellChangeFlash: true },
    autoGroupColumnDef: { headerName: 'Technician', width: 170 },
    groupDefaultExpanded: -1,
    rowGroupPanelShow: 'always',
    // Managed row dragging: dropping a row on a technician group sets its technician through the column's valueSetter
    rowDragManaged: true,
    suppressMoveWhenRowDragging: true,
    refreshAfterGroupEdit: true,
};

// The module sets rowData and getRowId from the event store and keeps the rows in sync with it
createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions, {
    modules: [_BryntumStoreModule.with(eventStore)],
});
