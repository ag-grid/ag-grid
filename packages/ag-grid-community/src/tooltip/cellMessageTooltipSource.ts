import type { BeanCollection } from '../context/context';
import type { ColDef } from '../entities/colDef';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import type { TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSource, TooltipSourceParams } from './tooltipFeature';

/** A cell's formula error, else its validation errors while not editing; shown without the default tooltips. */
export class CellMessageTooltipSource implements TooltipSource, ResolvedTooltip {
    public value: string | undefined = undefined;
    public location: TooltipLocation = 'cellEditor';

    constructor(
        protected readonly beans: BeanCollection,
        protected readonly ctrl: CellCtrl,
        private readonly eGui: HTMLElement
    ) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getTooltip(): ResolvedTooltip {
        this.value = _getCellMessage(this.beans, this.ctrl, this);
        return this;
    }

    public getTooltipParams(): TooltipSourceParams {
        return _getCellTooltipParams(this.ctrl);
    }

    public getTooltipComponentDefinition(): ColDef {
        return this.ctrl.column.colDef;
    }
}

/** The cell's formula error, else its validation errors while not editing; `target.location` takes the kind sought. */
export function _getCellMessage(
    beans: BeanCollection,
    ctrl: CellCtrl,
    target: { location: TooltipLocation | undefined }
): string | undefined {
    const formulaError = beans.formula?.getFormulaErrorMessage(ctrl.column, ctrl.rowNode);
    if (formulaError) {
        target.location = 'cellFormula';
        return formulaError;
    }
    target.location = 'cellEditor';
    return beans.editSvc?.isEditing(ctrl) ? undefined : beans.editModelSvc?.getValidationMessage(ctrl);
}

/** The cell's tooltip params without its value. */
export function _getCellTooltipParams(ctrl: CellCtrl): TooltipSourceParams {
    const { column, rowNode } = ctrl;
    return {
        column,
        colDef: column.colDef,
        rowIndex: ctrl.cellPosition.rowIndex,
        node: rowNode,
        data: rowNode.data,
    };
}
