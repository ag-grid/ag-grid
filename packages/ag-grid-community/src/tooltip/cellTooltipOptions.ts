import { _getValueUsingDotField } from 'ag-stack';

import type { ColDef } from '../entities/colDef';
import type { GridOptionsService } from '../gridOptionsService';
import type { TooltipCallbackParams } from './tooltipComponent';

interface TooltipDefinitionSource<TParams> {
    getTooltipCallbackParams(): TParams;
    getTooltipSourceValue?(): any;
}

export function _isCellTooltipConfigured(colDef: ColDef): boolean {
    if (colDef.tooltip !== undefined) {
        return colDef.tooltip !== false;
    }
    return !!colDef.tooltipField || colDef.tooltipValueGetter != null;
}

/** A `tooltip`, `tooltipField`, `tooltipValueGetter` or tooltip component, unless `tooltip: false` turns it off. */
export function _hasCellTooltip(colDef: ColDef): boolean {
    return (
        _isCellTooltipConfigured(colDef) ||
        (colDef.tooltip !== false && (colDef.tooltipComponent != null || colDef.tooltipComponentSelector != null))
    );
}

/** What the deprecated `tooltipField` names in `data`: a dotted path when `containsDots`, else one key. */
export function _getTooltipFieldValue(data: any, field: string, containsDots: boolean): any {
    return containsDots ? _getValueUsingDotField(data, field) : data[field];
}

/** A `tooltip` or `headerTooltip` definition's value; only a function builds callback params. */
export function _evaluateTooltipDefinition<TParams>(
    source: TooltipDefinitionSource<TParams>,
    definition: boolean | string | ((params: TParams) => any) | null | undefined
): any {
    if (typeof definition === 'function') {
        return definition(source.getTooltipCallbackParams());
    }
    if (definition === true) {
        return source.getTooltipSourceValue?.();
    }
    return definition === false ? undefined : definition;
}

/** A group's `tooltip`, else `tooltipValueGetter`, else `tooltipField`, from `data` or else `groupValue`. */
export function _resolveGroupTooltipValue(
    source: TooltipDefinitionSource<TooltipCallbackParams>,
    gos: GridOptionsService,
    colDef: ColDef,
    data: any,
    groupValue: any
): any {
    const definition = colDef.tooltip;
    if (definition !== undefined) {
        return _evaluateTooltipDefinition(source, definition);
    }
    const getter = colDef.tooltipValueGetter;
    if (getter) {
        return getter(source.getTooltipCallbackParams());
    }
    const tooltipField = colDef.tooltipField;
    if (!tooltipField) {
        return undefined;
    }
    if (data == null) {
        return groupValue;
    }
    // read at hover, as the definition may have no column holding the flag; plain JavaScript can pass a number
    const containsDots =
        typeof tooltipField === 'string' && tooltipField.includes('.') && !gos.get('suppressFieldDotNotation');
    return _getTooltipFieldValue(data, tooltipField, containsDots);
}
