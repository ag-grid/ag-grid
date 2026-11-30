import { _setDisplayed } from 'ag-stack';

import type { AgColumn, ColumnIndicatorIcon } from 'ag-grid-community';
import { BeanStub, _createElement, _createIconNoSpan } from 'ag-grid-community';

/** Shows the indicator icons that modules supply for a column, before and after its name, outside the header. */
export class ColumnIndicatorIconsFeature extends BeanStub {
    constructor(
        private readonly column: AgColumn,
        private readonly eName: HTMLElement
    ) {
        super();
    }

    public postConstruct(): void {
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
        const isAfter = icon.position === 'after';
        if (isAfter) {
            eName.after(eIcon);
        } else {
            eName.before(eIcon);
        }

        const refresh = () => {
            const show = icon.refresh(column, eIcon);
            _setDisplayed(eIcon, show, { skipAriaHidden: true });
            if (isAfter) {
                eName.classList.toggle('ag-column-indicator-name', show);
            }
        };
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
