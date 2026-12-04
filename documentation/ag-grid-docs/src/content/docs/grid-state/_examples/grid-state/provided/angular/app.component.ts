import { HttpClient } from '@angular/common/http';
import { Component, signal } from '@angular/core';

import { AgGridAngular } from 'ag-grid-angular';
import type {
    AutoGroupColumnDef,
    ColDef,
    ColGroupDef,
    GridApi,
    GridOptions,
    GridPreDestroyedEvent,
    GridReadyEvent,
    GridState,
    RowSelectionOptions,
    StateUpdatedEvent,
    Toolbar,
} from 'ag-grid-community';
import { ModuleRegistry, enableDevValidations } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import type { IOlympicData } from './interfaces';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

@Component({
    standalone: true,
    imports: [AgGridAngular],
    selector: 'my-app',
    template: `
        <div class="example-wrapper">
            <div class="example-controls">
                <div class="controls-row">
                    <button (click)="recreateWithCurrentState()">Recreate with Current State</button>
                    <button (click)="saveState()">Save State</button>
                    <button (click)="recreateWithNoState()">Recreate without State</button>
                    <button (click)="setState()">Set State</button>
                    <button (click)="printState()">Print State</button>
                </div>
            </div>
            @if (gridVisible()) {
                <ag-grid-angular
                    style="width: 100%; height: 100%;"
                    gridId="gridState"
                    [columnDefs]="columnDefs"
                    [defaultColDef]="defaultColDef"
                    [defaultColGroupDef]="defaultColGroupDef"
                    [autoGroupColumnDef]="autoGroupColumnDef"
                    [sideBar]="true"
                    [toolbar]="toolbar"
                    [pagination]="true"
                    [rowSelection]="rowSelection"
                    [cellSelection]="true"
                    [calculatedColumns]="true"
                    [enableRowPinning]="true"
                    [suppressColumnMoveAnimation]="true"
                    [ensureDomOrder]="true"
                    [rowData]="rowData()"
                    [initialState]="initialState"
                    [gridOptions]="gridOptions"
                    (stateUpdated)="onStateUpdated($event)"
                    (gridReady)="onGridReady($event)"
                />
            }
        </div>
    `,
})
export class AppComponent {
    private gridApi!: GridApi<IOlympicData>;

    public columnDefs: (ColDef | ColGroupDef)[] = [
        { field: 'athlete', minWidth: 150 },
        { field: 'age' },
        { field: 'country', minWidth: 150 },
        {
            headerName: 'Competition',
            groupId: 'competition',
            children: [{ field: 'year' }, { field: 'date', minWidth: 150 }, { field: 'sport', minWidth: 150 }],
        },
        {
            headerName: 'Medals',
            groupId: 'medals',
            children: [
                { field: 'gold' },
                { field: 'silver', columnGroupShow: 'open' },
                { field: 'bronze', columnGroupShow: 'open' },
                { field: 'total', columnGroupShow: 'closed' },
            ],
        },
    ];
    public defaultColDef: ColDef = {
        flex: 1,
        minWidth: 100,
        filter: true,
        enableRowGroup: true,
        enablePivot: true,
        enableValue: true,
        enableDuplicate: true,
        headerNameEditable: true,
    };
    public defaultColGroupDef: Partial<ColGroupDef> = { headerNameEditable: true };
    public autoGroupColumnDef: AutoGroupColumnDef = { minWidth: 200 };
    public rowSelection: RowSelectionOptions = {
        mode: 'multiRow',
    };
    public toolbar: Toolbar = { items: ['agQuickFilterToolbarItem', 'agFindToolbarItem'] };
    public rowData = signal<IOlympicData[] | undefined>(undefined);
    public gridVisible = signal(true);
    public initialState?: GridState;
    public gridOptions: GridOptions = {
        onGridPreDestroyed: (params: GridPreDestroyedEvent<IOlympicData>) => {
            console.log('Grid state on destroy (can be persisted)', params.state);
        },
    };

    constructor(private http: HttpClient) {}

    private savedState?: GridState;

    recreateWithCurrentState(): void {
        this.recreateGrid(this.gridApi.getState());
    }

    recreateWithNoState(): void {
        this.recreateGrid();
    }

    saveState(): void {
        this.savedState = this.gridApi.getState();
        console.log('Saved state', this.savedState);
    }

    setState(): void {
        if (this.savedState) {
            this.gridApi.setState(this.savedState);
            console.log('Set state', this.savedState);
        }
    }

    private recreateGrid(initialState?: GridState): void {
        this.gridVisible.set(false);
        this.initialState = initialState;
        this.rowData.set(undefined);
        setTimeout(() => {
            this.gridVisible.set(true);
        });
    }

    printState(): void {
        console.log('Grid state', this.gridApi.getState());
    }

    onStateUpdated(params: StateUpdatedEvent<IOlympicData>): void {
        console.log('State updated', params.state);
    }

    onGridReady(params: GridReadyEvent<IOlympicData>): void {
        this.gridApi = params.api;
        this.http
            .get<IOlympicData[]>('https://www.ag-grid.com/example-assets/olympic-winners.json')
            .subscribe((data) => this.rowData.set(data));
    }
}
