import type { AgTooltipFeature, TooltipCtrl, TooltipDetails } from 'ag-stack';

import type { BeanCollection } from '../context/context';
import type { ColDef, ColGroupDef } from '../entities/colDef';
import type { AgEventTypeParams } from '../events';
import type { GridOptionsWithDefaults } from '../gridOptionsDefault';
import type { GridOptionsService } from '../gridOptionsService';
import type { AgGridCommon } from '../interfaces/iCommon';
import type { TooltipCallbackParams, TooltipLocation } from './tooltipComponent';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type TooltipSourceParams = Pick<
    TooltipCallbackParams,
    'column' | 'colDef' | 'rowIndex' | 'node' | 'data' | 'value' | 'valueFormatted'
>;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type ResolvedTooltip = TooltipDetails<TooltipLocation>;

/**
 * The value and formatted value tooltip callbacks receive, where they differ from the component's params.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export type TooltipCallbackValues = Pick<TooltipSourceParams, 'value' | 'valueFormatted'>;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface TooltipSource extends TooltipCtrl<TooltipLocation, ResolvedTooltip> {
    getTooltipParams?(): TooltipSourceParams | undefined;
    getTooltipCallbackValues?(): TooltipCallbackValues | undefined;
    /** The definition whose `tooltipComponent` shows the tooltip. */
    getTooltipComponentDefinition?(): ColDef | ColGroupDef | undefined;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type TooltipFeature = AgTooltipFeature<
    BeanCollection,
    GridOptionsWithDefaults,
    AgEventTypeParams,
    AgGridCommon<any, any>,
    GridOptionsService,
    ResolvedTooltip,
    TooltipLocation
>;
