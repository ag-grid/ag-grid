import { _getLocaleTextFunc } from 'ag-stack';

import type { BeanCollection } from '../context/context';
import { _formatValidationMessages } from '../edit/utils/validationMessages';
import type { ColDef } from '../entities/colDef';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import type { TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSource, TooltipSourceParams } from './tooltipFeature';

export const getCellEditErrors = (beans: BeanCollection, cellCtrl: CellCtrl): string | undefined => {
    const cellErrors = beans.editModelSvc?.getCellValidationModel()?.getCellValidation(cellCtrl)?.errorMessages;
    const rowErrors = beans.editModelSvc?.getRowValidationModel().getRowValidation(cellCtrl)?.errorMessages;
    const errors = cellErrors?.length ? cellErrors : rowErrors;
    return errors?.length
        ? _formatValidationMessages(errors, _getLocaleTextFunc(beans.localeSvc), 'inline')
        : undefined;
};

export class CellEditorTooltipSource implements TooltipSource, ResolvedTooltip {
    public value: string | undefined = undefined;

    constructor(
        private readonly beans: BeanCollection,
        private readonly ctrl: CellCtrl,
        private readonly eGui: HTMLElement
    ) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getTooltip(): ResolvedTooltip {
        this.value = getCellEditErrors(this.beans, this.ctrl);
        return this;
    }

    public getTooltipParams(): TooltipSourceParams {
        const ctrl = this.ctrl;
        const column = ctrl.column;
        return {
            column,
            colDef: column.colDef,
            rowIndex: ctrl.cellPosition.rowIndex,
            node: ctrl.rowNode,
            data: ctrl.rowNode.data,
        };
    }

    public getTooltipComponentDefinition(): ColDef {
        return this.ctrl.column.colDef;
    }

    public getLocation(): TooltipLocation {
        return 'cellEditor';
    }
}
