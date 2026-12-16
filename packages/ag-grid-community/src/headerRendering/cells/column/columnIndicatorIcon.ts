import { _setDisplayed } from 'ag-stack';

import type { BeanStub } from '../../../context/beanStub';
import type { BeanCollection } from '../../../context/context';
import type { AgColumn } from '../../../entities/agColumn';
import type { ColumnIndicatorIcon } from '../../../interfaces/iColumnIndicatorIcon';
import type { Component } from '../../../widgets/component';

/** Shows `icon` for `column` in `eIcon` with its tooltip; returns the refresh its owner calls as they change.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _setupColumnIndicatorIcon(
    owner: BeanStub | Component,
    beans: BeanCollection,
    column: AgColumn,
    icon: ColumnIndicatorIcon,
    eIcon: HTMLElement
): () => void {
    const tooltipSourceSvc = beans.tooltipSourceSvc;
    const tooltipFeature = tooltipSourceSvc?.addTooltip(
        owner,
        new tooltipSourceSvc.ColumnIndicatorTooltipSource(eIcon, icon, column)
    );
    const refresh = () => {
        _setDisplayed(eIcon, icon.refresh(column, eIcon), { skipAriaHidden: true });
        if (tooltipFeature) {
            tooltipFeature.refreshTooltip();
        } else {
            eIcon.title = icon.getTooltip(column) ?? '';
        }
    };
    refresh();
    return refresh;
}
