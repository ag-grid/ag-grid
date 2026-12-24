import React, { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { ColDef, IErrorValidationParams, ValueFormatterParams, _IBryntumStore } from 'ag-grid-community';
import { AllCommunityModule, _BryntumStoreModule } from 'ag-grid-community';
import { RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';

const sharedModules = [AllCommunityModule, RowGroupingModule, RowGroupingPanelModule];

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
    eventStore: _IBryntumStore;
    resourceStore: { records: BryntumResource[] };
    destroy(): void;
}

declare const bryntum: {
    scheduler: { Scheduler: new (config: object) => BryntumScheduler };
};

// An empty value would clear the field on the Bryntum record, so editors report it as invalid
const required = ({ value, internalErrors }: IErrorValidationParams) => (value ? internalErrors : ['Required']);

const formatDateTime = ({ value }: ValueFormatterParams) =>
    value ? value.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const GridExample = () => {
    const schedulerElement = useRef<HTMLDivElement>(null);
    const [scheduler, setScheduler] = useState<BryntumScheduler>();

    // The Scheduler needs its element, so it is created after the first render and the grid waits for it
    useEffect(() => {
        const instance = new bryntum.scheduler.Scheduler({
            appendTo: schedulerElement.current,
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
                {
                    id: 1,
                    resourceId: 1,
                    name: 'Boiler service',
                    startDate: '2026-03-16T08:00',
                    endDate: '2026-03-16T10:00',
                },
                {
                    id: 2,
                    resourceId: 2,
                    name: 'Air filter swap',
                    startDate: '2026-03-16T09:00',
                    endDate: '2026-03-16T12:00',
                },
                {
                    id: 3,
                    resourceId: 3,
                    name: 'Lift inspection',
                    startDate: '2026-03-16T11:00',
                    endDate: '2026-03-16T13:00',
                },
                {
                    id: 4,
                    resourceId: 1,
                    name: 'Meter reading',
                    startDate: '2026-03-16T13:00',
                    endDate: '2026-03-16T14:00',
                },
            ],
        });
        setScheduler(instance);

        return () => {
            setScheduler(undefined);
            instance.destroy();
        };
    }, []);

    // The module sets rowData and getRowId from the event store and keeps the rows in sync with it
    const modules = useMemo(() => scheduler && [_BryntumStoreModule.with(scheduler.eventStore)], [scheduler]);

    const columnDefs = useMemo<ColDef<BryntumEvent>[]>(
        () => [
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
                cellEditorParams: () => ({ values: scheduler?.resourceStore.records.map((resource) => resource.name) }),
                valueGetter: ({ data }) => data?.resource?.name,
                valueSetter({ data, newValue }) {
                    const resource = scheduler?.resourceStore.records.find((record) => record.name === newValue);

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
        [scheduler]
    );

    const defaultColDef = useMemo<ColDef>(() => ({ editable: true, enableCellChangeFlash: true }), []);
    const autoGroupColumnDef = useMemo<ColDef>(() => ({ headerName: 'Technician', width: 170 }), []);

    return (
        <AgGridProvider modules={sharedModules}>
            <div className="example-wrapper">
                <div style={{ height: '340px' }}>
                    {modules && (
                        <AgGridReact<BryntumEvent>
                            modules={modules}
                            columnDefs={columnDefs}
                            defaultColDef={defaultColDef}
                            autoGroupColumnDef={autoGroupColumnDef}
                            groupDefaultExpanded={-1}
                            rowGroupPanelShow="always"
                            rowDragManaged
                            suppressMoveWhenRowDragging
                            refreshAfterGroupEdit
                        />
                    )}
                </div>
                <div ref={schedulerElement} style={{ flex: 1, minHeight: 0 }}></div>
            </div>
        </AgGridProvider>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(
    <StrictMode>
        <GridExample />
    </StrictMode>
);
