import type { AgColumn, ColumnIndicatorIcon, TooltipLocation } from 'ag-grid-community';
import { BeanStub, _createElement, _createIconNoSpan, _setupColumnIndicatorIcon } from 'ag-grid-community';

/** Wraps a column's name, outside the header, with the indicator icons that modules supply for it. */
export class ColumnIndicatorIconsFeature extends BeanStub {
    public readonly eWrapper: HTMLElement = _createElement({ tag: 'span', cls: 'ag-column-indicator-label' });
    private readonly eText: HTMLElement = _createElement({ tag: 'span', cls: 'ag-column-indicator-text' });

    constructor(
        private readonly column: AgColumn,
        private readonly eName: HTMLElement,
        private readonly tooltipLocation: TooltipLocation
    ) {
        super();
    }

    public postConstruct(): void {
        const { eWrapper, eText, eName } = this;
        eName.replaceWith(eWrapper);
        eName.classList.add('ag-column-indicator-name');
        eText.appendChild(eName);
        eWrapper.appendChild(eText);

        const { calculatedColsSvc, showValuesAsSvc } = this.beans;
        for (const icon of [calculatedColsSvc?.indicatorIcon, showValuesAsSvc?.indicatorIcon]) {
            if (icon) {
                this.addIcon(icon);
            }
        }
    }

    private addIcon(icon: ColumnIndicatorIcon): void {
        const eText = this.eText;
        const eIcon = this.createIcon(icon);
        if (icon.position === 'after') {
            eText.appendChild(eIcon);
        } else {
            eText.before(eIcon);
        }
        _setupColumnIndicatorIcon(this, this.beans, this.column, icon, eIcon, this.tooltipLocation);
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
