import { _setDisplayed } from 'ag-stack';

import type { AgColumn, ColumnIndicatorIcon } from 'ag-grid-community';
import { BeanStub, _createElement, _createIconNoSpan } from 'ag-grid-community';

/** Wraps a column's name, outside the header, with the indicator icons that modules supply for it. */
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
        for (const icon of [calculatedColsSvc?.indicatorIcon, showValuesAsSvc?.indicatorIcon]) {
            if (icon) {
                this.addIcon(icon);
            }
        }
    }

    private addIcon(icon: ColumnIndicatorIcon): void {
        const { column, eName } = this;
        const eIcon = this.createIcon(icon);
        if (icon.position === 'after') {
            eName.after(eIcon);
        } else {
            eName.before(eIcon);
        }

        const refresh = () => _setDisplayed(eIcon, icon.refresh(column, eIcon), { skipAriaHidden: true });
        icon.addRefreshListeners(this, column, refresh);
        refresh();
    }

    private createIcon({ iconName, cls }: ColumnIndicatorIcon): HTMLElement {
        const eIcon = _createElement({
            tag: 'span',
            cls: `ag-column-indicator-icon ${cls}`,
            attrs: { 'aria-hidden': 'true' },
        });
        const eIconContent = _createIconNoSpan(iconName, this.beans, this.column);
        if (eIconContent) {
            eIcon.appendChild(eIconContent);
        }
        return eIcon;
    }
}
