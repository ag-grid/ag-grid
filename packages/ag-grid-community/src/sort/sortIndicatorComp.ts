import { RefPlaceholder, _clearElement, _setDisplayed } from 'ag-stack';

import type { AgColumn } from '../entities/agColumn';
import { _getDisplaySortForColumn } from '../entities/agColumn';
import type { SortDef } from '../interfaces/iSort';
import type { ControlTooltipHost } from '../tooltip/controlTooltipSource';
import type { BuiltInTooltipControl, TooltipLocation } from '../tooltip/tooltipComponent';
import type { TooltipSourceParams } from '../tooltip/tooltipFeature';
import type { ElementParams } from '../utils/element';
import type { IconName } from '../utils/icon';
import { _createIconNoSpan } from '../utils/icon';
import type { ComponentSelector } from '../widgets/component';
import { Component } from '../widgets/component';

const makeIconParams = (dataRefSuffix: string, classSuffix: string): ElementParams => ({
    tag: 'span',
    ref: `eSort${dataRefSuffix}`,
    cls: `ag-sort-indicator-icon ag-sort-${classSuffix} ag-hidden`,
    attrs: { 'aria-hidden': 'true' },
});
const SortIndicatorElement: ElementParams = {
    tag: 'span',
    cls: 'ag-sort-indicator-container',
    children: [
        makeIconParams('Asc', 'ascending-icon'),
        makeIconParams('Desc', 'descending-icon'),
        makeIconParams('Mixed', 'mixed-icon'),
        makeIconParams('AbsoluteAsc', 'absolute-ascending-icon'),
        makeIconParams('AbsoluteDesc', 'absolute-descending-icon'),
        makeIconParams('None', 'none-icon'),
        // the sort index sits on the far side of the sort icon from the header text
        makeIconParams('Order', 'order'),
    ],
};

export class SortIndicatorComp extends Component implements ControlTooltipHost {
    // Elements might by undefined when the user provides a custom template
    private eSortOrder?: HTMLElement = RefPlaceholder;
    private eSortAsc?: HTMLElement = RefPlaceholder;
    private eSortDesc?: HTMLElement = RefPlaceholder;
    private eSortMixed?: HTMLElement = RefPlaceholder;
    private eSortNone?: HTMLElement = RefPlaceholder;
    private eSortAbsoluteAsc?: HTMLElement = RefPlaceholder;
    private eSortAbsoluteDesc?: HTMLElement = RefPlaceholder;
    private column: AgColumn;
    private suppressOrder: boolean;
    private getSortDefOverride?: () => SortDef | null | undefined;
    private tooltipLocation: TooltipLocation;
    /** The drawn sort's icon, which its tooltip names. */
    private sortIcon: HTMLElement | undefined;

    constructor(skipTemplate?: boolean) {
        super();

        if (!skipTemplate) {
            this.setTemplate(SortIndicatorElement);
        }
    }

    public attachCustomElements(
        eSortOrder: HTMLElement | undefined,
        eSortAsc: HTMLElement | undefined,
        eSortDesc: HTMLElement | undefined,
        eSortMixed: HTMLElement | undefined,
        eSortNone: HTMLElement | undefined,
        eSortAbsoluteAsc: HTMLElement | undefined,
        eSortAbsoluteDesc: HTMLElement | undefined
    ) {
        this.eSortOrder = eSortOrder;
        this.eSortAsc = eSortAsc;
        this.eSortDesc = eSortDesc;
        this.eSortMixed = eSortMixed;
        this.eSortNone = eSortNone;
        this.eSortAbsoluteAsc = eSortAbsoluteAsc;
        this.eSortAbsoluteDesc = eSortAbsoluteDesc;
    }

    public setupSort(
        column: AgColumn,
        suppressOrder: boolean = false,
        getSortDefOverride?: () => SortDef | null | undefined,
        tooltipLocation: TooltipLocation = 'header'
    ): void {
        this.column = column;
        this.suppressOrder = suppressOrder;
        this.getSortDefOverride = getSortDefOverride;

        this.setupMultiSortIndicator();

        if (!column.isSortable() && !column.showRowGroup) {
            return;
        }

        this.addInIcon('sortAscending', this.eSortAsc, column);
        this.addInIcon('sortDescending', this.eSortDesc, column);
        this.addInIcon('sortUnSort', this.eSortNone, column);
        this.addInIcon('sortAbsoluteAscending', this.eSortAbsoluteAsc, column);
        this.addInIcon('sortAbsoluteDescending', this.eSortAbsoluteDesc, column);

        this.tooltipLocation = tooltipLocation;
        this.setupTooltips();
        this.updateSort();
    }

    private setupTooltips(): void {
        const eGui = this.getGui();
        if (eGui) {
            this.addSortTooltip(eGui);
            return;
        }
        // A custom template has no element of its own, so each of its direction icons gets a tooltip.
        this.addSortTooltip(this.eSortAsc);
        this.addSortTooltip(this.eSortDesc);
        this.addSortTooltip(this.eSortAbsoluteAsc);
        this.addSortTooltip(this.eSortAbsoluteDesc);
    }

    private addSortTooltip(element: HTMLElement | undefined): void {
        if (!element) {
            return;
        }
        this.beans.tooltipSourceSvc?.addControlTooltip(this, element, 'sort');
    }

    public getTooltipLocation(): TooltipLocation {
        return this.tooltipLocation;
    }

    public getTooltipParams(): TooltipSourceParams {
        return { column: this.column };
    }

    public getControlTooltip(_control: BuiltInTooltipControl, element: HTMLElement): string | undefined {
        const icon = this.sortIcon;
        if (!icon || (element !== icon && element !== this.getGui())) {
            return undefined;
        }
        const translate = this.getLocaleTextFunc();
        return icon === this.eSortAsc || icon === this.eSortAbsoluteAsc
            ? translate('tooltipSortedAscending', 'Sorted ascending')
            : translate('tooltipSortedDescending', 'Sorted descending');
    }

    private addInIcon(iconName: IconName, eParent: HTMLElement | undefined, column: AgColumn): void {
        if (eParent == null) {
            return;
        }

        const eIcon = _createIconNoSpan(iconName, this.beans, column);
        if (eIcon) {
            eParent.appendChild(eIcon);
        }
    }

    private updateSort(): void {
        this.updateIcons();
        if (!this.suppressOrder) {
            this.updateSortOrder();
        }
    }

    private updateIcons(): void {
        const { eSortAsc, eSortDesc, eSortAbsoluteAsc, eSortAbsoluteDesc, eSortNone, column, gos, beans } = this;

        const { isAbsoluteSort, isDefaultSort, isAscending, isDescending, direction } = _getDisplaySortForColumn(
            column,
            beans,
            this.getSortDefOverride
        );

        if (eSortAsc) {
            _setDisplayed(eSortAsc, isAscending && isDefaultSort, { skipAriaHidden: true });
        }

        if (eSortDesc) {
            _setDisplayed(eSortDesc, isDescending && isDefaultSort, { skipAriaHidden: true });
        }

        if (eSortNone) {
            const alwaysHideNoSort = !column.colDef.unSortIcon && !gos.get('unSortIcon');
            _setDisplayed(eSortNone, !alwaysHideNoSort && !direction, { skipAriaHidden: true });
        }

        if (eSortAbsoluteAsc) {
            _setDisplayed(eSortAbsoluteAsc, isAscending && isAbsoluteSort, { skipAriaHidden: true });
        }

        if (eSortAbsoluteDesc) {
            _setDisplayed(eSortAbsoluteDesc, isDescending && isAbsoluteSort, { skipAriaHidden: true });
        }

        let icon: HTMLElement | undefined;
        if (isAscending) {
            icon = isAbsoluteSort ? eSortAbsoluteAsc : eSortAsc;
        } else if (isDescending) {
            icon = isAbsoluteSort ? eSortAbsoluteDesc : eSortDesc;
        }
        const previousIcon = this.sortIcon;
        if (previousIcon === icon) {
            return;
        }
        this.sortIcon = icon;
        const tooltipSourceSvc = beans.tooltipSourceSvc;
        const eGui = this.getGui();
        if (eGui) {
            tooltipSourceSvc?.refreshControlTooltip(eGui);
        } else {
            tooltipSourceSvc?.refreshControlTooltip(previousIcon);
            tooltipSourceSvc?.refreshControlTooltip(icon);
        }
    }

    private setupMultiSortIndicator() {
        const { eSortMixed, column } = this;
        this.addInIcon('sortUnSort', eSortMixed, column);
        if (column.showRowGroup) {
            this.updateMultiSortIndicator();
        }
    }

    private updateMultiSortIndicator() {
        const { eSortMixed, beans, column } = this;
        if (eSortMixed) {
            const isMixedSort = beans.sortSvc.getDisplaySort(column)?.direction === 'mixed';
            _setDisplayed(eSortMixed, isMixedSort, { skipAriaHidden: true });
        }
    }

    private updateSortOrder(): void {
        const {
            eSortOrder,
            column,
            beans: { sortSvc },
        } = this;
        if (!eSortOrder) {
            return;
        }

        const indexThisCol = sortSvc.getDisplaySortIndex(column) ?? -1;
        const showIndex = indexThisCol >= 0 && sortSvc.isMultiSort();
        _setDisplayed(eSortOrder, showIndex, { skipAriaHidden: true });

        if (indexThisCol >= 0) {
            eSortOrder.textContent = (indexThisCol + 1).toString();
        } else {
            _clearElement(eSortOrder);
        }
    }

    /** Called by its host as the column or the options its icons read change; the sort shown stays. */
    public refreshIcons(): void {
        const column = this.column;
        if (!column.showRowGroup && !column.isSortable()) {
            return; // no sort shown, as `setupSort` set up none
        }
        this.updateIcons();
    }

    /** Shows the sort the column displays: its host calls it as the sorts, the row grouping or the coupling change. */
    public refresh(): void {
        const column = this.column;
        const showRowGroup = column.showRowGroup;
        if (!showRowGroup && !column.isSortable()) {
            return; // no sort shown, as `setupSort` set up none
        }
        this.updateSort();
        if (showRowGroup) {
            this.updateMultiSortIndicator();
        }
    }

    public override destroy(): void {
        // every element setupTooltips may have given a tooltip
        const tooltipSourceSvc = this.beans.tooltipSourceSvc;
        tooltipSourceSvc?.removeTooltip(this.getGui());
        tooltipSourceSvc?.removeTooltip(this.eSortAsc);
        tooltipSourceSvc?.removeTooltip(this.eSortDesc);
        tooltipSourceSvc?.removeTooltip(this.eSortAbsoluteAsc);
        tooltipSourceSvc?.removeTooltip(this.eSortAbsoluteDesc);
        super.destroy();
    }
}

export const SortIndicatorSelector: ComponentSelector = {
    selector: 'AG-SORT-INDICATOR',
    component: SortIndicatorComp,
};
