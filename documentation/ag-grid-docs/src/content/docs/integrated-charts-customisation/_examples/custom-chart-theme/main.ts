import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import type { AgThemeOverrides } from 'ag-charts-enterprise';

import type { FirstDataRenderedEvent, GridApi, GridOptions, GridReadyEvent } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ColumnMenuModule, ContextMenuModule, IntegratedChartsModule, RowGroupingModule } from 'ag-grid-enterprise';

import { deepMerge, getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    IntegratedChartsModule.with(AgChartsEnterpriseModule),
    ColumnMenuModule,
    ContextMenuModule,
    RowGroupingModule,
]);

let gridApi: GridApi;

const commonThemeProperties: { overrides: AgThemeOverrides } = {
    overrides: {
        common: {
            legend: {
                position: 'top',
                spacing: 25,
                item: {
                    label: {
                        fontStyle: 'italic',
                        fontWeight: 'bold',
                        fontSize: 18,
                        fontFamily: 'Palatino, serif',
                    },
                    marker: {
                        shape: 'circle',
                        size: 14,
                        padding: 8,
                        strokeWidth: 2,
                    },
                },
            },
        },
        bar: {
            axes: {
                number: {
                    line: {
                        strokeWidth: 4,
                    },
                },
                category: {
                    line: {
                        strokeWidth: 2,
                    },
                    label: {
                        rotation: 0,
                    },
                },
            },
        },
    },
};

const myCustomOverridesLight: { overrides: AgThemeOverrides } = {
    overrides: {
        common: {
            background: {
                fill: '#f4f4f4',
            },
            legend: {
                item: {
                    label: {
                        color: '#333333',
                    },
                },
            },
        },
        bar: {
            axes: {
                number: {
                    bottom: {
                        line: {
                            stroke: '#424242',
                        },
                        label: {
                            color: '#555555',
                            fontStyle: 'italic',
                            fontWeight: 'bold',
                            fontSize: 12,
                            spacing: 5,
                        },
                    },
                },
                category: {
                    left: {
                        line: {
                            stroke: '#424242',
                        },
                        label: {
                            color: '#555555',
                            fontStyle: 'italic',
                            fontWeight: 'bold',
                            fontSize: 14,
                            spacing: 8,
                        },
                    },
                },
            },
        },
    },
};

const myCustomThemeLight = deepMerge(commonThemeProperties, {
    palette: {
        fills: ['#42a5f5', '#ffa726', '#81c784'],
        strokes: ['#000000', '#424242'],
    },
    ...myCustomOverridesLight,
});

const myCustomOverridesDark: { overrides: AgThemeOverrides } = {
    overrides: {
        common: {
            background: {
                fill: '#15181c',
            },
            legend: {
                item: {
                    label: {
                        color: '#ECEFF1',
                    },
                },
            },
        },
        bar: {
            axes: {
                number: {
                    bottom: {
                        line: {
                            stroke: '#757575',
                        },
                        label: {
                            color: '#B0BEC5',
                            fontStyle: 'italic',
                            fontWeight: 'bold',
                            fontSize: 12,
                            spacing: 5,
                        },
                    },
                },
                category: {
                    left: {
                        line: {
                            stroke: '#757575',
                        },
                        label: {
                            color: '#B0BEC5',
                            fontStyle: 'italic',
                            fontWeight: 'bold',
                            fontSize: 14,
                            spacing: 8,
                        },
                    },
                },
            },
        },
    },
};

const myCustomThemeDark = deepMerge(commonThemeProperties, {
    palette: {
        fills: ['#42a5f5', '#ffa726', '#81c784'],
        strokes: ['#ffffff', '#B0BEC5'],
    },
    ...myCustomOverridesDark,
});

const gridOptions: GridOptions = {
    columnDefs: [
        { field: 'country', width: 150, chartDataType: 'category' },
        { field: 'gold', chartDataType: 'series' },
        { field: 'silver', chartDataType: 'series' },
        { field: 'bronze', chartDataType: 'series' },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 100,
    },
    popupParent: document.body,
    cellSelection: true,
    enableCharts: true,
    chartThemes: ['my-custom-theme-light', 'my-custom-theme-dark'],
    customChartThemes: {
        'my-custom-theme-light': myCustomThemeLight,
        'my-custom-theme-dark': myCustomThemeDark,
    },
    onGridReady: (params: GridReadyEvent) => {
        /** DARK INTEGRATED START **/
        const applyThemeMode = () => {
            if (params.api.isDestroyed()) {
                return;
            }
            const isDark = !!document.documentElement.dataset.agThemeMode?.includes('dark');
            params.api.setGridOption(
                'chartThemes',
                isDark
                    ? ['my-custom-theme-dark', 'my-custom-theme-light']
                    : ['my-custom-theme-light', 'my-custom-theme-dark']
            );
        };
        applyThemeMode();
        new MutationObserver(applyThemeMode).observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-ag-theme-mode'],
        });
        /** DARK INTEGRATED END **/
        getData().then((rowData) => params.api.setGridOption('rowData', rowData));
    },
    onFirstDataRendered,
};

function onFirstDataRendered(params: FirstDataRenderedEvent) {
    params.api.createRangeChart({
        cellRange: {
            rowStartIndex: 0,
            rowEndIndex: 4,
            columns: ['country', 'gold', 'silver', 'bronze'],
        },
        chartType: 'groupedBar',
    });
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
