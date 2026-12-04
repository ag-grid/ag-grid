import type { AgColumn, ColumnIndicatorIcon } from 'ag-grid-community';
import { BeanStub, _createElement, _createIconNoSpan, _setupColumnIndicatorIcon } from 'ag-grid-community';

/** Wraps a column's name, outside the header, with the ƒx icon before it and the Show Values As icon after it. */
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
        if (calculatedColsSvc && this.column.isCalculatedCol) {
            eName.before(this.createIcon(calculatedColsSvc.indicatorIcon));
        }
        if (showValuesAsSvc) {
            eName.after(this.createIcon(showValuesAsSvc.indicatorIcon));
        }
    }

    private createIcon(icon: ColumnIndicatorIcon): HTMLElement {
        const { beans, column } = this;
        const eIcon = _createElement({
            tag: 'span',
            cls: icon.cls,
            attrs: { 'aria-hidden': 'true' },
        });
        const eIconContent = _createIconNoSpan(icon.iconName, beans, column);
        if (eIconContent) {
            eIcon.appendChild(eIconContent);
        }
        icon.addRefreshListeners(this, column, _setupColumnIndicatorIcon(this, beans, column, icon, eIcon));
        return eIcon;
    }
}
