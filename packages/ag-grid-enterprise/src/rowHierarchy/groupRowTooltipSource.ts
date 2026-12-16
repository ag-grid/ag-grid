import type {
    BeanCollection,
    ColDef,
    ResolvedTooltip,
    RowNode,
    TooltipCallbackParams,
    TooltipCallbackValues,
    TooltipDefinitionSource,
    TooltipSourceParams,
    WithoutGridCommon,
} from 'ag-grid-community';
import {
    _FullWidthRowTooltipSource,
    _addGridCommonParams,
    _evaluateTooltipDefinition,
    _getGroupTooltipTextElement,
    _getLegacyTooltipFieldValue,
    _isCellTooltipConfigured,
} from 'ag-grid-community';

/** A full-width group row's tooltip: the value its renderer set, else its group column's tooltip. */
export class GroupRowTooltipSource extends _FullWidthRowTooltipSource implements GroupTooltipDefinitionSource {
    /** The group's displayed value as the last resolution read it, as reading it can run user code. */
    private groupDisplay: TooltipCallbackValues | undefined = undefined;

    constructor(
        beans: BeanCollection,
        eGui: HTMLElement,
        rowNode: RowNode,
        private readonly colDef: ColDef | undefined,
        rendererValue: string | undefined,
        rendererShouldDisplay: (() => boolean) | undefined
    ) {
        super(beans, eGui, rowNode, rendererValue, rendererShouldDisplay);
    }

    public override getTextElement(): HTMLElement | undefined {
        const renderer = this.beans.gos.get('groupRowRenderer');
        return renderer && renderer !== 'agGroupCellRenderer' ? undefined : _getGroupTooltipTextElement(this.getGui());
    }

    public override getTooltip(): ResolvedTooltip {
        const { beans, colDef, rendererValue } = this;
        const gos = beans.gos;
        if (rendererValue != null) {
            const readsDisplay = !gos.get('enableBrowserTooltips') || gos.get('tooltipShowMode') !== 'standard';
            this.groupDisplay = readsDisplay ? this.readDisplay() : undefined;
            return this.resolveText(rendererValue, false);
        }
        const display = this.readDisplay();
        this.groupDisplay = display;
        const groupColDef = colDef ?? {};
        const hasTooltipValue = _isCellTooltipConfigured(groupColDef);
        const value = hasTooltipValue ? resolveGroupTooltipValue(groupColDef, this) : display.value;
        return this.resolveText(
            value,
            !hasTooltipValue && !groupColDef.tooltipComponent && !groupColDef.tooltipComponentSelector
        );
    }

    public override getTooltipParams(): TooltipSourceParams {
        const { rowNode, groupDisplay } = this;
        const params = super.getTooltipParams();
        params.colDef = this.colDef;
        params.column = rowNode.rowGroupColumn ?? undefined;
        if (groupDisplay) {
            params.value = groupDisplay.value;
            params.valueFormatted =
                this.rendererValue == null ? (groupDisplay.valueFormatted ?? undefined) : groupDisplay.valueFormatted;
        }
        return params;
    }

    public getTooltipCallbackValues(): TooltipCallbackValues | undefined {
        return this.groupDisplay;
    }

    public getTooltipComponentDefinition(): ColDef | undefined {
        return this.colDef;
    }

    public override getTooltipSourceValue(): any {
        const display = this.groupDisplay;
        return display?.valueFormatted ?? display?.value;
    }

    public getTooltipCallbackParams(): TooltipCallbackParams {
        const params = this.getTooltipParams() as WithoutGridCommon<TooltipCallbackParams>;
        params.location = 'fullWidthRow';
        return _addGridCommonParams(this.beans.gos, params);
    }

    private readDisplay(): TooltipCallbackValues {
        return this.beans.valueSvc.getValueForDisplay({
            node: this.rowNode,
            includeValueFormatted: true,
            from: 'edit',
        });
    }

    public getTooltipFieldValue(field: string): any {
        const { data, rowGroupColumn } = this.rowNode;
        // Regular row-grouping group nodes carry no `data`; use the group display value.
        if (!data) {
            return this.groupDisplay?.value;
        }
        const containsDots = rowGroupColumn
            ? rowGroupColumn.isTooltipFieldContainsDots()
            : !this.beans.gos.get('suppressFieldDotNotation') && field.includes('.');
        return _getLegacyTooltipFieldValue(data, field, containsDots);
    }
}

/** What a grouped column's tooltip definitions read. */
export interface GroupTooltipDefinitionSource extends TooltipDefinitionSource<TooltipCallbackParams> {
    /** What a `tooltipField` shows. */
    getTooltipFieldValue(field: string): any;
}

/** Group rows keep the inverse legacy precedence: `tooltipValueGetter` before `tooltipField`. */
export function resolveGroupTooltipValue(colDef: ColDef, source: GroupTooltipDefinitionSource): any {
    const { tooltip, tooltipField, tooltipValueGetter } = colDef;
    if (tooltip !== undefined) {
        return _evaluateTooltipDefinition(tooltip, source);
    }
    if (tooltipValueGetter) {
        return tooltipValueGetter(source.getTooltipCallbackParams());
    }
    return tooltipField ? source.getTooltipFieldValue(tooltipField) : undefined;
}
