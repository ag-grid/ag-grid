import type { LocaleTextFunc } from 'ag-stack';
import { _addManagedElementListeners } from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { AgColumn } from '../../entities/agColumn';
import type { IFilter } from '../../interfaces/iFilter';
import type { Component } from '../../widgets/component';
import { translateColumnFilterLabel } from '../filterAriaLabels';
import { _legacyFilterMethods } from '../legacyFilterMode';
import type { FloatingFilterDisplayParams, IFloatingFilterParams } from './floatingFilter';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getFloatingFilterAriaLabel(
    beans: BeanCollection,
    column: AgColumn,
    translate: LocaleTextFunc
): string {
    return translateColumnFilterLabel(beans, column, translate, 'filterInput');
}

/** A grid-provided filter, whose `setModel` does nothing. */
function isClearedFromFloatingFilter(filter: object): filter is { onFloatingFilterCleared(): void } {
    return typeof (filter as { onFloatingFilterCleared?: unknown }).onFloatingFilterCleared === 'function';
}

function isLegacyFilter(filter: object): filter is IFilter {
    return typeof (filter as { setModel?: unknown }).setModel === 'function';
}

/**
 * Removes the model of the filter behind a floating filter. Inside a multi filter, that is the child's model only.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _clearFloatingFilterModel<P extends object>(
    beans: BeanCollection,
    params: IFloatingFilterParams<P> | FloatingFilterDisplayParams
): void {
    if ('onModelChange' in params) {
        params.onModelChange(null);
        return;
    }
    params.parentFilterInstance((filter: object) => {
        if (isClearedFromFloatingFilter(filter)) {
            filter.onFloatingFilterCleared();
            return;
        }
        if (!isLegacyFilter(filter)) {
            return;
        }
        void Promise.resolve(_legacyFilterMethods(filter).setModel(null)).then(() => {
            const filterManager = beans.filterManager;
            if (!filterManager?.isAlive()) {
                return;
            }
            filterManager.onFilterChanged({ columns: [params.column as AgColumn], source: 'columnFilter' });
        });
    });
}

/**
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 * Clicking a read-only input inside `eContainer` opens the filter popup. The keyboard still focuses the input,
 * with the caret at the start so the arrow keys can read a summary wider than the input.
 */
export function _addReadOnlyFilterInputListeners(
    comp: Component,
    eContainer: HTMLElement,
    showParentFilter: () => void
): void {
    const isReadOnlyInput = (target: EventTarget | null): target is HTMLInputElement => {
        const element = target as HTMLInputElement | null;
        return element?.tagName === 'INPUT' && element.readOnly;
    };
    _addManagedElementListeners(comp, eContainer, {
        focusin: (event: FocusEvent) => {
            const target = event.target;
            if (isReadOnlyInput(target)) {
                target.setSelectionRange(0, 0);
            }
        },
        // Focusing on mouse-down would flash the input's focus style before the popup opens.
        mousedown: (event: MouseEvent) => {
            if (isReadOnlyInput(event.target)) {
                event.preventDefault();
            }
        },
        click: (event: MouseEvent) => {
            if (isReadOnlyInput(event.target)) {
                showParentFilter();
            }
        },
    });
}
