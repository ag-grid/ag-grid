import type { BeanCollection } from '../context/context';
import type { ColDef } from '../entities/colDef';
import { _addGridCommonParams } from '../gridOptionsUtils';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { IsEditingParams } from '../interfaces/iEditService';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import { _getCellMessage, _getCellTooltipParams } from './cellMessageTooltipSource';
import {
    _evaluateTooltipDefinition,
    _getTooltipFieldValue,
    _hasCellTooltip,
    _isCellTooltipConfigured,
    _resolveGroupTooltipValue,
} from './cellTooltipOptions';
import { _getGroupTextElement } from './groupRowTooltipSource';
import { TextTooltipSource } from './textTooltipSource';
import type { TooltipCallbackParams, TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipCallbackValues, TooltipSourceParams } from './tooltipFeature';

/** Shared, as a browser title refresh would allocate one per cell. */
const WITH_OPEN_EDITOR: IsEditingParams = { withOpenEditor: true };

export class CellTooltipSource extends TextTooltipSource {
    public location: TooltipLocation | undefined = undefined;

    constructor(
        beans: BeanCollection,
        private readonly ctrl: CellCtrl
    ) {
        super(beans);
    }

    public getGui(): HTMLElement {
        return this.ctrl.eGui;
    }

    public getTextElement(): HTMLElement | undefined {
        const ctrl = this.ctrl;
        const eCell = ctrl.eGui;
        const overflowTarget = eCell.classList.contains('ag-cell-value')
            ? eCell
            : (eCell.querySelector<HTMLElement>('.ag-cell-value') ?? undefined);
        return ctrl.hasConfiguredCellRenderer() ? _getGroupTextElement(overflowTarget, ':scope > ') : overflowTarget;
    }

    public getTooltip(): ResolvedTooltip {
        const { beans, ctrl } = this;
        const { column, rowNode } = ctrl;
        const colDef = column.colDef;

        const message = _getCellMessage(beans, ctrl, this);
        if (message) {
            return this.setValue(message);
        }

        this.location = 'cell';
        const rendererTooltipValue = ctrl.rendererTooltipValue;
        if (rendererTooltipValue != null) {
            return this.resolveText(rendererTooltipValue, false);
        }

        const groupColDef = this.getGroupColDef();
        const tooltipColDef = groupColDef ?? colDef;
        if (tooltipColDef.tooltip === false) {
            return this.setValue(undefined);
        }

        let value: any;
        if (groupColDef) {
            // the auto column's own field reads the row's data; a grouped column's shows the group's value
            const ownColDef = groupColDef === colDef;
            value = _resolveGroupTooltipValue(
                this,
                beans.gos,
                groupColDef,
                ownColDef ? rowNode.data : undefined,
                ownColDef ? undefined : ctrl.value
            );
        } else {
            value = this.resolveTooltipValue(colDef);
        }
        return this.resolveText(value, !_isCellTooltipConfigured(tooltipColDef));
    }

    public getTooltipParams(): TooltipSourceParams {
        const ctrl = this.ctrl;
        const params = _getCellTooltipParams(ctrl);
        params.value = ctrl.value;
        params.valueFormatted = ctrl.valueFormatted;
        return params;
    }

    public isValueParamUnchanged(shown: unknown, latest: unknown): boolean {
        return !!this.ctrl.column.colDef.equals?.(shown, latest);
    }

    /** An error's callbacks receive its message as the value. */
    public getTooltipCallbackValues(): TooltipCallbackValues | undefined {
        return this.location === 'cell' ? undefined : { value: this.value, valueFormatted: undefined };
    }

    public getTooltipComponentDefinition(): ColDef {
        return this.getGroupColDef() ?? this.ctrl.column.colDef;
    }

    public override getTooltipDisplayOverride(): (() => boolean) | undefined {
        const ctrl = this.ctrl;
        return this.location === 'cell' && ctrl.rendererTooltipValue != null
            ? ctrl.rendererTooltipShouldDisplay
            : undefined;
    }

    public override getTooltipSourceValue(): any {
        const ctrl = this.ctrl;
        return ctrl.valueFormatted ?? ctrl.value;
    }

    public getTooltipCallbackParams(): TooltipCallbackParams {
        const params = this.getTooltipParams() as WithoutGridCommon<TooltipCallbackParams>;
        params.location = 'cell';
        return _addGridCommonParams(this.beans.gos, params);
    }

    /** A value tooltip hides while the cell's editor is open. */
    public override shouldDisplayTooltip(): boolean {
        const editing = this.location === 'cell' && this.beans.editSvc?.isEditing(this.ctrl, WITH_OPEN_EDITOR);
        return !editing && super.shouldDisplayTooltip();
    }

    /** The single auto column shows each group row's grouped column, so it shows that column's tooltip there. */
    private getGroupColDef(): ColDef | undefined {
        const { column, rowNode } = this.ctrl;
        if (column.colKind !== 'auto-group' || column.derivedFromCol !== null) {
            return undefined;
        }
        const colDef = column.colDef;
        const groupColDef = rowNode.group ? rowNode.rowGroupColumn?.colDef : undefined;
        // its own `tooltip: false` holds unless the grouped column has a tooltip
        return groupColDef && (colDef.tooltip !== false || _hasCellTooltip(groupColDef)) ? groupColDef : colDef;
    }

    private resolveTooltipValue(colDef: ColDef): any {
        const definition = colDef.tooltip;
        if (definition !== undefined) {
            return _evaluateTooltipDefinition(this, definition);
        }
        const tooltipField = colDef.tooltipField;
        const rowNode = this.ctrl.rowNode;
        // without data only a group's aggregate can answer, else `tooltipValueGetter` decides
        if (tooltipField && (rowNode.group || rowNode.data != null)) {
            return this.getLegacyTooltipFieldValue(tooltipField);
        }
        const getter = colDef.tooltipValueGetter;
        return getter ? getter(this.getTooltipCallbackParams()) : undefined;
    }

    /** The deprecated `tooltipField`: a group's aggregate, a pending batch edit, or the row data's field. */
    private getLegacyTooltipFieldValue(tooltipField: string): any {
        const { beans, ctrl } = this;
        const { column, rowNode } = ctrl;
        const data = rowNode.data;
        const usesAggregate =
            rowNode.group &&
            (!data ||
                (!beans.valueSvc.displayIgnoresAggData(rowNode) && rowNode.aggData?.[column.colId] !== undefined));
        if (usesAggregate) {
            return beans.valueSvc.getValueForDisplay({ column, node: rowNode, from: 'edit', transformValues: false })
                .value;
        }
        const tooltipColumn = beans.colModel.getCol(tooltipField);
        if (tooltipColumn) {
            const pendingValue = beans.editSvc?.getPendingEditValue(rowNode, tooltipColumn, 'batch');
            if (pendingValue !== undefined) {
                return pendingValue;
            }
        }
        return _getTooltipFieldValue(data, tooltipField, column.isTooltipFieldContainsDots());
    }
}
