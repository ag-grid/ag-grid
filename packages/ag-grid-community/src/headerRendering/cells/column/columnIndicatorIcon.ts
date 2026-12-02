import { _setDisplayed } from 'ag-stack';

import type { BeanStub } from '../../../context/beanStub';
import type { BeanCollection } from '../../../context/context';
import type { AgColumn } from '../../../entities/agColumn';
import type { ColumnIndicatorIcon } from '../../../interfaces/iColumnIndicatorIcon';
import type { TooltipLocation } from '../../../tooltip/tooltipComponent';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _setupColumnIndicatorIcon(
    owner: Pick<BeanStub, 'createOptionalManagedBean' | 'addManagedListeners' | 'addManagedEventListeners'>,
    beans: BeanCollection,
    column: AgColumn,
    icon: ColumnIndicatorIcon,
    eIcon: HTMLElement,
    location: TooltipLocation
): void {
    const tooltipFeature = owner.createOptionalManagedBean(
        beans.tooltipSvc?.createTooltip({
            getGui: () => eIcon,
            getLocation: () => location,
            getTooltip: () => ({ value: icon.getTooltip(column), params: { colDef: column.colDef, column } }),
        })
    );
    const refresh = () => {
        _setDisplayed(eIcon, icon.refresh(column, eIcon), { skipAriaHidden: true });
        if (tooltipFeature) {
            tooltipFeature.refreshTooltip();
        } else {
            eIcon.title = icon.getTooltip(column) ?? '';
        }
    };
    icon.addRefreshListeners(owner, column, refresh);
    refresh();
}
