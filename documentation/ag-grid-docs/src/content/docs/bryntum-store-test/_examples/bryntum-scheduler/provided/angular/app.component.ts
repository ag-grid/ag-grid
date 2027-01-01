import type { AfterViewInit, OnDestroy } from '@angular/core';
import { Component, ElementRef, ViewChild, signal } from '@angular/core';

import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, IErrorValidationParams, Module, ValueFormatterParams, _IBryntumStore } from 'ag-grid-community';
import { AllCommunityModule, ModuleRegistry, _BryntumStoreModule } from 'ag-grid-community';
import { RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';

import './styles.css';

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

@Component({
    selector: 'my-app',
    standalone: true,
    imports: [AgGridAngular],
    template: `
        <div class="example-wrapper">
            <div class="grid-container">
                @if (modules(); as modules) {
                    <ag-grid-angular
                        [modules]="modules"
                        [columnDefs]="columnDefs"
                        [defaultColDef]="defaultColDef"
                        [autoGroupColumnDef]="autoGroupColumnDef"
                        [groupDefaultExpanded]="-1"
                        [rowGroupPanelShow]="'always'"
                        [rowDragManaged]="true"
                        [suppressMoveWhenRowDragging]="true"
                        [refreshAfterGroupEdit]="true"
                    />
                }
            </div>
            <div #scheduler style="flex: 1; min-height: 0"></div>
        </div>
    `,
})
export class AppComponent implements AfterViewInit, OnDestroy {
    @ViewChild('scheduler') schedulerElement!: ElementRef<HTMLElement>;

    private scheduler?: BryntumScheduler;

    // The module sets rowData and getRowId from the event store and keeps the rows in sync with it
    modules = signal<Module[] | undefined>(undefined);

    columnDefs: ColDef<BryntumEvent>[] = [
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
            cellEditorParams: () => ({
                values: this.scheduler?.resourceStore.records.map((resource) => resource.name),
            }),
            valueGetter: ({ data }) => data?.resource?.name,
            valueSetter: ({ data, newValue }) => {
                const resource = this.scheduler?.resourceStore.records.find((record) => record.name === newValue);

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
    ];

    defaultColDef: ColDef = { editable: true, enableCellChangeFlash: true };

    autoGroupColumnDef: ColDef = { headerName: 'Technician', width: 170 };

    // The Scheduler needs its element, so it is created after the view and the grid waits for it
    ngAfterViewInit() {
        this.scheduler = new bryntum.scheduler.Scheduler({
            appendTo: this.schedulerElement.nativeElement,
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
        this.modules.set([_BryntumStoreModule.with(this.scheduler.eventStore)]);
    }

    ngOnDestroy() {
        this.scheduler?.destroy();
    }
}
