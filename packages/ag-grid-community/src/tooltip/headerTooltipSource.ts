import type { BeanCollection } from '../context/context';
import { isColumn } from '../entities/agColumn';
import type { ColDef, ColGroupDef } from '../entities/colDef';
import type { AgColumnHeader } from '../headerRendering/cells/column/agColumnHeader';
import type { HeaderCellCtrl } from '../headerRendering/cells/column/headerCellCtrl';
import type { AgColumnGroupHeader } from '../headerRendering/cells/columnGroup/agColumnGroupHeader';
import type { HeaderGroupCellCtrl } from '../headerRendering/cells/columnGroup/headerGroupCellCtrl';
import type { HeaderTooltipSourceParams } from './columnHeaderTooltipSource';
import { ColumnHeaderTooltipSource } from './columnHeaderTooltipSource';

/** The tooltip source of a column or column group header cell. */
export class HeaderTooltipSource extends ColumnHeaderTooltipSource {
    constructor(
        beans: BeanCollection,
        private readonly ctrl: HeaderCellCtrl | HeaderGroupCellCtrl
    ) {
        super(beans, isColumn(ctrl.column) ? 'header' : 'headerGroup', ctrl.componentTooltip);
    }

    public getGui(): HTMLElement {
        return this.ctrl.eGui;
    }

    /** The text a default header component shows, whose truncation decides a text preview. */
    public getTextElement(): HTMLElement | undefined {
        const ctrl = this.ctrl;
        const headerComp = ctrl.comp.getUserCompInstance();
        const compDetails = ctrl.userCompDetails;
        // A pending replacement must not expose the previous component's text.
        if (
            !compDetails ||
            compDetails.componentFromFramework ||
            compDetails.componentClass !== headerComp?.constructor ||
            compDetails.params[this.location === 'header' ? 'innerHeaderComponent' : 'innerHeaderGroupComponent']
        ) {
            return undefined;
        }
        return (headerComp as AgColumnHeader | AgColumnGroupHeader).getTooltipTextElement?.();
    }

    public override getTooltipComponentDefinition(): ColDef | ColGroupDef | undefined {
        const column = this.ctrl.column;
        return (isColumn(column) ? column.colDef : column.getColGroupDef()) ?? undefined;
    }

    protected createTooltipParams(): HeaderTooltipSourceParams {
        const beans = this.beans;
        const column = this.ctrl.column;
        const displayName = isColumn(column)
            ? beans.colNames.getDisplayNameForColumn(column, 'header', true)
            : beans.colNames.getDisplayNameForColumnGroup(column, 'header');
        const colDef = this.getTooltipComponentDefinition();
        return { colDef, column, value: displayName, valueFormatted: displayName };
    }
}
