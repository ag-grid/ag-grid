import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef } from 'ag-grid-community';
import {
    ModuleRegistry,
    enableDevValidations,
    themeMaterial,
    themeOpal,
    themeQuartz,
    themeQuartzAA,
} from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

@Component({
    standalone: true,
    imports: [AgGridAngular, FormsModule, CommonModule],
    selector: 'my-app',
    template: `
        <div class="example-wrapper">
            <div class="example-controls">
                <div class="controls-row">
                    Theme:
                    <select [(ngModel)]="theme">
                        <option *ngFor="let theme of themes" [ngValue]="theme.theme">
                            {{ theme.label }}
                        </option>
                    </select>
                </div>
            </div>
            <div style="flex: 1 1 0%">
                <ag-grid-angular
                    style="height: 100%;"
                    [columnDefs]="columnDefs"
                    [defaultColDef]="defaultColDef"
                    [rowData]="rowData"
                    [theme]="theme"
                    [loadThemeGoogleFonts]="true"
                    [sideBar]="true"
                />
            </div>
        </div>
    `,
})
export class AppComponent {
    themes = [
        { label: 'themeQuartzAA', theme: themeQuartzAA },
        { label: 'themeQuartz', theme: themeQuartz },
        { label: 'themeMaterial', theme: themeMaterial },
        { label: 'themeOpal', theme: themeOpal },
    ];
    theme = themeQuartzAA;

    columnDefs: ColDef[] = [{ field: 'make' }, { field: 'model' }, { field: 'price' }];

    defaultColDef: ColDef = {
        editable: true,
        flex: 1,
        minWidth: 100,
        filter: true,
    };

    rowData: any[] = (() => {
        const rowData: any[] = [];
        for (let i = 0; i < 10; i++) {
            rowData.push({ make: 'Toyota', model: 'Celica', price: 35000 + i * 1000 });
            rowData.push({ make: 'Ford', model: 'Mondeo', price: 32000 + i * 1000 });
            rowData.push({ make: 'Porsche', model: 'Boxster', price: 72000 + i * 1000 });
        }
        return rowData;
    })();
}
