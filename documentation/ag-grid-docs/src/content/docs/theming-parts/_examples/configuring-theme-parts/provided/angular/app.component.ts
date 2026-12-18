import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef } from 'ag-grid-community';
import {
    ModuleRegistry,
    colorSchemeDark,
    colorSchemeDarkBlue,
    colorSchemeDarkWarm,
    colorSchemeLight,
    colorSchemeLightCold,
    colorSchemeLightWarm,
    colorSchemeOpalDark,
    colorSchemeOpalDarkBlue,
    colorSchemeOpalLight,
    colorSchemeOpalVariable,
    colorSchemeVariable,
    enableDevValidations,
    iconSetMaterial,
    iconSetOpal,
    iconSetQuartzBold,
    iconSetQuartzLight,
    iconSetQuartzRegular,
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
                    <select [(ngModel)]="baseTheme">
                        <option *ngFor="let baseTheme of baseThemes" [ngValue]="baseTheme.value">
                            {{ baseTheme.id }}
                        </option>
                    </select>
                    Icons:
                    <select [(ngModel)]="iconSet">
                        <option *ngFor="let iconSet of iconSets" [ngValue]="iconSet.value">
                            {{ iconSet.id }}
                        </option>
                    </select>
                    Color scheme:
                    <select [(ngModel)]="colorScheme">
                        <option *ngFor="let colorScheme of colorSchemes" [ngValue]="colorScheme.value">
                            {{ colorScheme.id }}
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
    baseThemes = [
        { id: 'themeQuartzAA', value: themeQuartzAA },
        { id: 'themeQuartz', value: themeQuartz },
        { id: 'themeOpal', value: themeOpal },
        { id: 'themeMaterial', value: themeMaterial },
    ];
    baseTheme = themeQuartzAA;

    colorSchemes = [
        { id: '(unchanged)', value: null },
        { id: 'colorSchemeLight', value: colorSchemeLight },
        { id: 'colorSchemeLightCold', value: colorSchemeLightCold },
        { id: 'colorSchemeLightWarm', value: colorSchemeLightWarm },
        { id: 'colorSchemeDark', value: colorSchemeDark },
        { id: 'colorSchemeDarkWarm', value: colorSchemeDarkWarm },
        { id: 'colorSchemeDarkBlue', value: colorSchemeDarkBlue },
        { id: 'colorSchemeVariable', value: colorSchemeVariable },
        { id: 'colorSchemeOpalLight', value: colorSchemeOpalLight },
        { id: 'colorSchemeOpalDark', value: colorSchemeOpalDark },
        { id: 'colorSchemeOpalDarkBlue', value: colorSchemeOpalDarkBlue },
        { id: 'colorSchemeOpalVariable', value: colorSchemeOpalVariable },
    ];
    colorScheme = null;

    iconSets = [
        { id: '(unchanged)', value: null },
        { id: 'iconSetQuartzLight', value: iconSetQuartzLight },
        { id: 'iconSetQuartzRegular', value: iconSetQuartzRegular },
        { id: 'iconSetQuartzBold', value: iconSetQuartzBold },
        { id: 'iconSetOpal', value: iconSetOpal },
        { id: 'iconSetMaterial', value: iconSetMaterial },
    ];
    iconSet = null;

    get theme() {
        let theme = this.baseTheme;
        if (this.iconSet) {
            theme = theme.withPart(this.iconSet);
        }
        if (this.colorScheme) {
            theme = theme.withPart(this.colorScheme);
        }
        return theme;
    }

    columnDefs: ColDef[] = [{ field: 'make' }, { field: 'model' }, { field: 'price' }];

    defaultColDef: ColDef = {
        editable: true,
        flex: 1,
        minWidth: 100,
        filter: true,
        enableRowGroup: true,
        enablePivot: true,
        enableValue: true,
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
