import type { ColDef } from '../entities/colDef';
import type { RowNode } from '../entities/rowNode';
import type { GridOptionsService } from '../gridOptionsService';
import { _addGridCommonParams } from '../gridOptionsUtils';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import { _hasCellTooltip, _isCellTooltipConfigured, _resolveGroupTooltipValue } from './cellTooltipOptions';
import { FullWidthRowTooltipSource } from './fullWidthRowTooltipSource';
import type { TooltipCallbackParams } from './tooltipComponent';
import type { ResolvedTooltip, TooltipCallbackValues, TooltipSourceParams } from './tooltipFeature';

/** A full-width group row's tooltip: the value its renderer set, else its group column's tooltip. */
export class GroupRowTooltipSource extends FullWidthRowTooltipSource {
    /** The display last read; none for a renderer's title under `enableBrowserTooltips` in `standard` mode. */
    private groupDisplay: TooltipCallbackValues | undefined = undefined;

    public override getTextElement(): HTMLElement | undefined {
        const renderer = this.beans.gos.get('groupRowRenderer');
        return renderer && renderer !== 'agGroupCellRenderer' ? undefined : _getGroupTextElement(this.getGui());
    }

    public override getTooltip(): ResolvedTooltip {
        const { beans, rowNode, rendererValue } = this;
        const gos = beans.gos;
        if (rendererValue != null) {
            const readsDisplay = !gos.get('enableBrowserTooltips') || gos.get('tooltipShowMode') !== 'standard';
            this.groupDisplay = readsDisplay ? this.readDisplay() : undefined;
            return this.resolveText(rendererValue, false);
        }
        const display = this.readDisplay();
        this.groupDisplay = display;
        const groupColDef = _getGroupRowColDef(gos, rowNode) ?? {};
        const value = _isCellTooltipConfigured(groupColDef)
            ? _resolveGroupTooltipValue(this, gos, groupColDef, rowNode.data, display.value)
            : display.value;
        return this.resolveText(value, !_hasCellTooltip(groupColDef));
    }

    public override getTooltipParams(): TooltipSourceParams {
        const { rowNode, groupDisplay } = this;
        const params = super.getTooltipParams();
        params.colDef = _getGroupRowColDef(this.beans.gos, rowNode);
        params.column = rowNode.rowGroupColumn ?? undefined;
        if (groupDisplay) {
            params.value = groupDisplay.value;
            const valueFormatted = groupDisplay.valueFormatted;
            // a renderer's tooltip gets the display as read; the group column's drops an unformatted null
            params.valueFormatted = this.rendererValue == null ? (valueFormatted ?? undefined) : valueFormatted;
        }
        return params;
    }

    public getTooltipCallbackValues(): TooltipCallbackValues | undefined {
        return this.groupDisplay;
    }

    public getTooltipComponentDefinition(): ColDef | undefined {
        return _getGroupRowColDef(this.beans.gos, this.rowNode);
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
}

/** The definition a group row's tooltip reads: its grouped column's, else the auto group column's, as in tree data. */
export function _getGroupRowColDef(gos: GridOptionsService, rowNode: RowNode): ColDef | undefined {
    return rowNode.rowGroupColumn?.colDef ?? gos.get('autoGroupColumnDef');
}

/** The text element of a default group cell renderer inside `element`, read for truncation. */
export function _getGroupTextElement(element: HTMLElement | undefined, scope = ''): HTMLElement | undefined {
    return (
        element?.querySelector<HTMLElement>(
            `${scope}.ag-cell-wrapper.ag-group-default-inner-renderer > .ag-group-value`
        ) ?? undefined
    );
}
