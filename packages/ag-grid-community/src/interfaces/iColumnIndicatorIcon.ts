import type { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import type { TooltipLocation } from '../tooltip/tooltipComponent';
import type { IconName } from '../utils/icon';

/** A marker that follows changes to its column and shows a tooltip.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ColumnIndicatorIcon {
    iconName: IconName;
    cls: string;
    tooltipLocation: TooltipLocation;
    /** Calls `refresh` whenever the icon may change for `column`, with listeners owned by `bean`. */
    addRefreshListeners(
        bean: Pick<BeanStub, 'addManagedListeners' | 'addManagedEventListeners'>,
        column: AgColumn,
        refresh: () => void
    ): void;
    /** Updates `eIcon` for `column` and returns whether it shows. */
    refresh(column: AgColumn, eIcon: HTMLElement): boolean;
    getTooltip(column: AgColumn): string | null;
}
