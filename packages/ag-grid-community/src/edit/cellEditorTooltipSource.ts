import { CellMessageTooltipSource } from '../tooltip/cellMessageTooltipSource';
import type { ResolvedTooltip } from '../tooltip/tooltipFeature';

/** An open editor's validation errors. */
export class CellEditorTooltipSource extends CellMessageTooltipSource {
    public override getTooltip(): ResolvedTooltip {
        this.value = this.beans.editModelSvc?.getValidationMessage(this.ctrl);
        return this;
    }
}
