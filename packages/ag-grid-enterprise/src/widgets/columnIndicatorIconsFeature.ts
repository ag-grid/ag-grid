import type { AgColumn, ColumnIndicatorIcon, IconName } from 'ag-grid-community';
import { BeanStub, _createElement, _createIconNoSpan, _setupColumnIndicatorIcon } from 'ag-grid-community';

/** Wraps a column's name outside the header: its kind's icon (ƒx, duplicate) before, Show Values As after. */
export class ColumnIndicatorIconsFeature extends BeanStub {
    public readonly eWrapper: HTMLElement = _createElement({ tag: 'span', cls: 'ag-column-indicator-label' });

    constructor(
        private readonly column: AgColumn,
        private readonly eName: HTMLElement
    ) {
        super();
    }

    public postConstruct(): void {
        const { eWrapper, eName } = this;
        eName.replaceWith(eWrapper);
        eName.classList.add('ag-column-indicator-name');
        eWrapper.appendChild(eName);

        const { calculatedColsSvc, showValuesAsSvc } = this.beans;
        const column = this.column;
        // one marker: a calculated column shows ƒx, even when it is a copy
        if (column.isCalculatedCol) {
            eName.before(this.createIcon(calculatedColsSvc!.indicatorIcon));
        } else if (column.isDuplicate()) {
            eName.before(this.createMarker('columnDuplicate', 'ag-duplicate-column-icon'));
        }
        if (showValuesAsSvc) {
            eName.after(this.createIcon(showValuesAsSvc.indicatorIcon));
        }
    }

    private createIcon(icon: ColumnIndicatorIcon): HTMLElement {
        const { beans, column } = this;
        const eIcon = this.createMarker(icon.iconName, icon.cls);
        icon.addRefreshListeners(this, column, _setupColumnIndicatorIcon(this, beans, column, icon, eIcon));
        return eIcon;
    }

    private createMarker(iconName: IconName, cls: string): HTMLElement {
        const { beans, column } = this;
        const eIcon = _createElement({
            tag: 'span',
            cls,
            attrs: { 'aria-hidden': 'true' },
        });
        const eIconContent = _createIconNoSpan(iconName, beans, column);
        if (eIconContent) {
            eIcon.appendChild(eIconContent);
        }
        return eIcon;
    }
}
