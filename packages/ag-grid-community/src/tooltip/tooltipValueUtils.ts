import { _TOOLTIP_POSITION_ALIGNMENTS, _exists, _getValueUsingDotField, _hasOwn } from 'ag-stack';
import type { TooltipPosition } from 'ag-stack';

import type { ColDef } from '../entities/colDef';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface TooltipDefinitionSource<TParams> {
    /** What a `true` definition shows. */
    getTooltipSourceValue(): any;
    /** A new object per call, as it goes to user code. */
    getTooltipCallbackParams(): TParams;
}

/**
 * A `tooltip` or `headerTooltip` definition's value; only a function builds callback params.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _evaluateTooltipDefinition<TParams>(
    definition: boolean | string | ((params: TParams) => any) | null | undefined,
    source: TooltipDefinitionSource<TParams>
): any {
    if (typeof definition === 'function') {
        return definition(source.getTooltipCallbackParams());
    }
    if (definition === true) {
        return source.getTooltipSourceValue();
    }
    return definition === false ? undefined : definition;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _isCellTooltipConfigured(colDef: ColDef): boolean {
    if (colDef.tooltip !== undefined) {
        return colDef.tooltip !== false;
    }
    return _exists(colDef.tooltipField) || colDef.tooltipValueGetter != null;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getLegacyTooltipFieldValue(data: any, field: string, containsDots: boolean): any {
    if (data == null) {
        return undefined;
    }
    return containsDots ? _getValueUsingDotField(data, field) : (data as Record<string, unknown>)[field];
}

export function isTooltipPosition(value: unknown): value is TooltipPosition {
    return typeof value === 'string' && _hasOwn(_TOOLTIP_POSITION_ALIGNMENTS, value);
}
