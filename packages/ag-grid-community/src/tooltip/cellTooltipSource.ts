import type { LocaleTextFunc } from 'ag-stack';
import { _getLocaleTextFunc } from 'ag-stack';

import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef } from '../entities/colDef';
import { _addGridCommonParams } from '../gridOptionsUtils';
import type { IFormulaService } from '../interfaces/formulas';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { IsEditingParams } from '../interfaces/iEditService';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import { getCellEditErrors } from './cellEditorTooltipSource';
import { TextTooltipSource } from './textTooltipSource';
import type { TooltipCallbackParams, TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipCallbackValues, TooltipSourceParams } from './tooltipFeature';
import type { TooltipDefinitionSource } from './tooltipValueUtils';
import { _evaluateTooltipDefinition, _getLegacyTooltipFieldValue, _isCellTooltipConfigured } from './tooltipValueUtils';

type LocalisableError = Error & {
    getTranslatedMessage?: (translate: LocaleTextFunc) => string;
};

/** Shared, as a browser title refresh would allocate one per cell. */
const WITH_OPEN_EDITOR: IsEditingParams = { withOpenEditor: true };

/** A cell's tooltip; it is its own resolved tooltip, rewritten by each resolution. */
export class CellTooltipSource extends TextTooltipSource implements TooltipDefinitionSource<TooltipCallbackParams> {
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
        return ctrl.hasConfiguredCellRenderer()
            ? getGroupTooltipTextElement(overflowTarget, ':scope > ')
            : overflowTarget;
    }

    public getTooltip(): ResolvedTooltip {
        const { beans, ctrl } = this;
        const { column, rowNode } = ctrl;
        const colDef = column.colDef;
        const { editSvc, formula } = beans;

        if (isFormulaCell(column, formula)) {
            const error: LocalisableError | null | undefined = formula.getFormulaError(column, rowNode);
            if (error) {
                const message = error.getTranslatedMessage?.(_getLocaleTextFunc(beans.localeSvc)) ?? error.message;
                return this.setMessage(message, 'cellFormula');
            }
        }

        if (!editSvc?.isEditing(ctrl)) {
            const errors = getCellEditErrors(beans, ctrl);
            if (errors) {
                return this.setMessage(errors, 'cellEditor');
            }
        }

        const rendererTooltipValue = ctrl.rendererTooltipValue;
        if (rendererTooltipValue != null) {
            this.location = 'cell';
            return this.resolveText(rendererTooltipValue, false);
        }

        const tooltipColDef = beans.autoColSvc?.getTooltipColDef(column, rowNode) ?? colDef;
        if (tooltipColDef.tooltip === false) {
            return this.setMessage(undefined, 'cell');
        }

        this.location = 'cell';
        return this.resolveText(this.resolveTooltipValue(colDef), !_isCellTooltipConfigured(tooltipColDef));
    }

    public getTooltipParams(): TooltipSourceParams {
        const ctrl = this.ctrl;
        const { column, rowNode } = ctrl;
        return {
            column,
            colDef: column.colDef,
            rowIndex: ctrl.cellPosition.rowIndex,
            node: rowNode,
            data: rowNode.data,
            value: ctrl.value,
            valueFormatted: ctrl.valueFormatted,
        };
    }

    /** An error's callbacks receive its message as the value. */
    public getTooltipCallbackValues(): TooltipCallbackValues | undefined {
        return this.location === 'cell' ? undefined : { value: this.value, valueFormatted: undefined };
    }

    public getTooltipComponentDefinition(): ColDef {
        return this.ctrl.column.colDef;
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

    private setMessage(message: string | undefined, location: TooltipLocation): ResolvedTooltip {
        this.location = location;
        return this.setValue(message);
    }

    private resolveTooltipValue(colDef: ColDef): any {
        const definition = colDef.tooltip;
        if (definition !== undefined) {
            return _evaluateTooltipDefinition(definition, this);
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
        return _getLegacyTooltipFieldValue(data, tooltipField, column.isTooltipFieldContainsDots());
    }
}

function isFormulaCell(column: AgColumn, formula: IFormulaService | undefined): formula is IFormulaService {
    return !!formula && (column.calculated || (column.allowFormula && formula.active));
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function getGroupTooltipTextElement(element: HTMLElement | undefined, scope = ''): HTMLElement | undefined {
    return (
        element?.querySelector<HTMLElement>(
            `${scope}.ag-cell-wrapper.ag-group-default-inner-renderer > .ag-group-value`
        ) ?? undefined
    );
}
