import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import { isColumn } from '../entities/agColumn';
import type { AgColumnGroup } from '../entities/agColumnGroup';
import type { ColDef, ColGroupDef } from '../entities/colDef';
import type { AgColumnHeader } from '../headerRendering/cells/column/agColumnHeader';
import type { HeaderCellCtrl } from '../headerRendering/cells/column/headerCellCtrl';
import type { AgColumnGroupHeader } from '../headerRendering/cells/columnGroup/agColumnGroupHeader';
import type { HeaderGroupCellCtrl } from '../headerRendering/cells/columnGroup/headerGroupCellCtrl';
import type { ComponentTooltip, HeaderTooltipSourceParams } from './columnHeaderTooltipSource';
import { ColumnHeaderTooltipSource } from './columnHeaderTooltipSource';

export class HeaderTooltipSource extends ColumnHeaderTooltipSource {
    constructor(
        beans: BeanCollection,
        private readonly ctrl: HeaderCellCtrl | HeaderGroupCellCtrl
    ) {
        super(beans, isColumn(ctrl.column) ? 'header' : 'headerGroup');
    }

    protected override getComponentTooltip(): ComponentTooltip | undefined {
        return this.ctrl.componentTooltip;
    }

    public getGui(): HTMLElement {
        return this.ctrl.eGui;
    }

    /** The text a default header component shows; none for a custom one. */
    public override getTextElement(): HTMLElement | undefined {
        const ctrl = this.ctrl;
        const headerComp = ctrl.getUserCompInstance();
        const compDetails = ctrl.userCompDetails;
        const innerKey = isColumn(ctrl.column) ? 'innerHeaderComponent' : 'innerHeaderGroupComponent';
        // A pending replacement must not expose the previous component's text.
        if (
            !compDetails ||
            compDetails.componentFromFramework ||
            compDetails.componentClass !== headerComp?.constructor ||
            compDetails.params[innerKey]
        ) {
            return undefined;
        }
        return (headerComp as AgColumnHeader | AgColumnGroupHeader).getTooltipTextElement?.();
    }

    public override getTooltipComponentDefinition(): ColDef | ColGroupDef | undefined {
        return getDefinition(this.ctrl.column);
    }

    protected createTooltipParams(): HeaderTooltipSourceParams {
        const beans = this.beans;
        const column = this.ctrl.column;
        const displayName = isColumn(column)
            ? beans.colNames.getDisplayNameForColumn(column, 'header', true)
            : beans.colNames.getDisplayNameForColumnGroup(column, 'header');
        // The label getter can have destroyed the header: the column read before it holds.
        return { colDef: getDefinition(column), column, value: displayName, valueFormatted: displayName };
    }
}

function getDefinition(column: AgColumn | AgColumnGroup): ColDef | ColGroupDef | undefined {
    return (isColumn(column) ? column.colDef : column.getColGroupDef()) ?? undefined;
}
