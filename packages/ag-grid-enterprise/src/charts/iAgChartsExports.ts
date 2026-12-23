import type { AgChartThemePalette, IntegratedModule } from 'ag-charts-types';

/**
 * The subset of the AG Charts Integrated module that the grid uses. `_Theme` is only needed to resolve a theme to its
 * palette, until AG Charts exposes that as plain data (AG-18821).
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface IAgChartsExports {
    readonly beanName: 'agChartsExports';
    isEnterprise: boolean;
    create: IntegratedModule['create'];
    _Theme: {
        getChartTheme(value: unknown): { palette: AgChartThemePalette };
    };
}
