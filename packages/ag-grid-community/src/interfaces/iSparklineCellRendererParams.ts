import type { AgChartInstance, AgSparklineOptions } from 'ag-charts-types';

import type { ICellRendererParams } from '../rendering/cellRenderers/iCellRenderer';

/** To type the options you set in `colDef.cellRendererParams`, use `SparklineCellRendererUserParams`. */
export interface ISparklineCellRendererParams<TData = any, TContext = any> extends ICellRendererParams<
    TData,
    any,
    TContext
> {
    sparklineOptions?: AgSparklineOptions;
    createSparkline?: (options: AgSparklineOptions) => AgChartInstance<AgSparklineOptions>;
}

/**
 * Options for the provided sparkline cell renderer that you set in `colDef.cellRendererParams`.
 * The renderer receives these, merged with the grid-supplied fields, as `ISparklineCellRendererParams`.
 */
export interface SparklineCellRendererUserParams {
    /** Options for the sparkline drawn in each cell. */
    sparklineOptions?: AgSparklineOptions;
}
