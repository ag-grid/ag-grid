import {
    Direction,
    _findTabbableParent,
    _focusInto,
    _focusIntoTabbableFirst,
    _getActiveDomElement,
    _last,
    _observeIntersection,
    _observeResize,
} from 'ag-stack';

import { BeanStub } from '../context/beanStub';
import type { GridContainerNavigation } from '../focusService';
import { isHeaderPosition } from '../headerRendering/headerUtils';
import type { GridContainerName, TabToNextGridContainerTarget } from '../interfaces/iCallbackParams';
import type { FocusableContainer } from '../interfaces/iFocusableContainer';
import type { LayoutView } from '../styling/layoutFeature';
import { LayoutFeature } from '../styling/layoutFeature';
import { _isCellFocusSuppressed, _isHeaderFocusSuppressed, _runWithContainerFocusAllowed } from '../utils/gridFocus';
import { _consoleWarn } from '../utils/log';
import type { Component, ComponentSelector } from '../widgets/component';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IGridComp extends LayoutView {
    destroyGridUi(): void;
    forceFocusOutOfContainer(up: boolean): void;
    focusNextElementOutsideContainer(up: boolean, eExcludeContainers: HTMLElement[]): boolean;
    getFocusableContainers(): FocusableContainer[];
    setCursor(value: string | null): void;
    setUserSelect(value: string | null): void;
}

export interface OptionalGridComponents {
    paginationSelector?: ComponentSelector<Component>;
    gridHeaderDropZonesSelector?: ComponentSelector<Component>;
    sideBarSelector?: ComponentSelector<Component>;
    statusBarSelector?: ComponentSelector<Component>;
    toolbarSelector?: ComponentSelector<Component & FocusableContainer>;
    watermarkSelector?: ComponentSelector<Component>;
}

const focusContainer = (comp: FocusableContainer, up?: boolean): boolean => {
    return _runWithContainerFocusAllowed(comp, () => _focusIntoTabbableFirst(comp.getGui(), up, true));
};

const getGridContainerName = (container?: FocusableContainer): GridContainerName => {
    return container?.getFocusableContainerName() ?? 'external';
};

const findContainerIndex = (containers: FocusableContainer[], name: GridContainerName): number => {
    return containers.findIndex((container) => container.getFocusableContainerName() === name);
};

const getDefaultTabToNextGridContainerTargetName = (target: TabToNextGridContainerTarget | null): GridContainerName => {
    if (target == null) {
        return 'external';
    }

    return typeof target === 'string' ? target : 'gridBody';
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class GridCtrl extends BeanStub {
    private view: IGridComp;
    private eGui: HTMLElement;

    private readonly additionalFocusableContainers: Set<FocusableContainer> = new Set();

    public setComp(view: IGridComp, eGui: HTMLElement, eAriaDescription: HTMLElement): void {
        this.view = view;
        this.eGui = eGui;

        this.eGui.setAttribute('grid-id', this.beans.context.getId());

        const { dragAndDrop, ctrlsSvc, ariaAnnounce } = this.beans;

        dragAndDrop?.registerGridDropTarget(() => this.eGui, this);

        ariaAnnounce.setDescriptionContainer(eAriaDescription);

        this.createManagedBean(new LayoutFeature(this.view));

        // enableContentVisibilityAuto takes precedence; the deprecated suppressContentVisibilityAuto
        // is only consulted when the former is unset (suppress=false is equivalent to enable=true).
        const contentVisibilityAutoEnabled =
            this.gos.get('enableContentVisibilityAuto') ?? !this.gos.get('suppressContentVisibilityAuto');
        if (contentVisibilityAutoEnabled) {
            const [removeListener] = this.addManagedEventListeners({
                firstDataRendered: () => {
                    removeListener();
                    const timer = setTimeout(() => {
                        const cleanup = _observeIntersection(
                            this.beans,
                            eGui,
                            (change) => {
                                if (!change.isIntersecting) {
                                    eGui.style.setProperty('content-visibility', 'auto');
                                } else {
                                    eGui.style.removeProperty('content-visibility');
                                }
                            },
                            { rootMargin: '200px' }
                        );
                        this.addDestroyFunc(() => cleanup());
                    }, this.gos.get('contentVisibilityAutoDelay'));
                    this.addDestroyFunc(() => clearTimeout(timer));
                },
            });
        }

        const unsubscribeFromResize = _observeResize(this.beans, this.eGui, this.onGridSizeChanged.bind(this));
        this.addDestroyFunc(() => unsubscribeFromResize());

        ctrlsSvc.register('gridCtrl', this);
    }

    public isDetailGrid(): boolean {
        const el = _findTabbableParent(this.getGui());

        return el?.getAttribute('row-id')?.startsWith('detail') || false;
    }

    public getOptionalSelectors(): OptionalGridComponents {
        const beans = this.beans;
        const registry = beans.registry;
        return {
            paginationSelector: beans.pagination?.getPaginationSelector(),
            gridHeaderDropZonesSelector: registry?.getSelector('AG-GRID-HEADER-DROP-ZONES'),
            sideBarSelector: beans.sideBar?.getSelector(),
            statusBarSelector: registry?.getSelector('AG-STATUS-BAR'),
            toolbarSelector: registry?.getSelector('AG-TOOLBAR'),
            watermarkSelector: beans.licenseManager?.getWatermarkSelector(),
        };
    }

    private onGridSizeChanged(): void {
        const eGui = this.eGui;
        this.eventSvc.dispatchEvent({
            type: 'gridSizeChanged',
            clientWidth: eGui.clientWidth,
            clientHeight: eGui.clientHeight,
        });
    }

    public destroyGridUi(): void {
        this.view.destroyGridUi();
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public setResizeCursor(direction: Direction | false, isColumn: boolean = false): void {
        const { view } = this;

        if (direction === false) {
            view.setCursor(null);
        } else if (isColumn) {
            view.setCursor(direction === Direction.Horizontal ? 'col-resize' : 'row-resize');
        } else {
            view.setCursor(direction === Direction.Horizontal ? 'ew-resize' : 'ns-resize');
        }
    }

    public disableUserSelect(on: boolean): void {
        this.view.setUserSelect(on ? 'none' : null);
    }

    public focusNextInnerContainer(backwards: boolean): boolean | undefined {
        const focusableContainers = this.getFocusableContainers();
        const { indexWithFocus, nextIndex } = this.getNextFocusableIndex(focusableContainers, backwards);
        const startIndex = backwards ? focusableContainers.length - 1 : 0;
        const params: GridContainerNavigation & { indexWithFocus: number } = {
            backwards,
            focusableContainers,
            indexWithFocus,
            nextIndex: indexWithFocus === -1 ? startIndex : nextIndex,
        };
        const {
            gos,
            beans: { focusSvc, navigation },
        } = this;
        const userCallbackFunction = gos.getCallback('tabToNextGridContainer');

        if (userCallbackFunction) {
            const defaultTarget = focusSvc.getDefaultTabToNextGridContainerTarget(params);

            const nextContainerName = getGridContainerName(focusableContainers[params.nextIndex]);
            const nextContainer =
                defaultTarget == null && nextContainerName === 'gridBody'
                    ? 'gridBody'
                    : getDefaultTabToNextGridContainerTargetName(defaultTarget);

            // a synchronous grid change inside the callback can invalidate the preview.
            const events = params.nextTabCell === undefined ? undefined : this.eventSvc;
            const invalidate = () => {
                params.nextTabCell = undefined;
            };
            let userResult;
            events?.addGlobalListener(invalidate);
            try {
                userResult = userCallbackFunction({
                    backwards,
                    previousContainer: getGridContainerName(focusableContainers[indexWithFocus]),
                    nextContainer,
                    defaultTarget,
                });
            } finally {
                events?.removeGlobalListener(invalidate);
            }

            if (userResult !== undefined) {
                if (typeof userResult === 'boolean') {
                    return userResult;
                }

                if (typeof userResult === 'string') {
                    if (userResult === 'gridBody') {
                        return this.focusGridBodyDefault(params) || undefined;
                    }

                    const targetContainer = focusableContainers[findContainerIndex(focusableContainers, userResult)];
                    if (!targetContainer) {
                        _consoleWarn(`tabToNextGridContainer - ${userResult} container not found`);
                        return undefined;
                    }

                    return focusContainer(targetContainer, backwards) || undefined;
                }

                if (isHeaderPosition(userResult)) {
                    return focusSvc.focusHeaderPosition({ headerPosition: userResult }) || undefined;
                }

                navigation?.ensureCellVisible(userResult);
                focusSvc.setFocusedCell({ ...userResult, forceBrowserFocus: true });
                return focusSvc.isCellFocused(userResult) || undefined;
            }
        }

        return this.focusNextInnerContainerDefault(params) || undefined;
    }

    public focusInnerElement(fromBottom?: boolean): boolean {
        const {
            gos,
            beans,
            beans: { focusSvc, visibleCols },
        } = this;
        const userCallbackFunction = gos.getCallback('focusGridInnerElement');
        if (userCallbackFunction?.({ fromBottom: !!fromBottom })) {
            return true;
        }

        const focusableContainers = this.getFocusableContainers();

        if (fromBottom) {
            if (
                this.focusNextInnerContainerDefault({
                    backwards: true,
                    focusableContainers,
                    indexWithFocus: focusableContainers.length,
                    nextIndex: focusableContainers.length - 1,
                })
            ) {
                return true;
            }

            // preserve previous bottom-entry fallback for async row model timing.
            return focusSvc.focusGridView({ column: _last(visibleCols.allCols), backwards: true });
        }

        const allColumns = visibleCols.allCols;

        const sideBarIndex = findContainerIndex(focusableContainers, 'sideBar');
        const gridBodyIndex = findContainerIndex(focusableContainers, 'gridBody');
        if (sideBarIndex >= 0 && sideBarIndex < gridBodyIndex && focusContainer(focusableContainers[sideBarIndex])) {
            return true;
        }

        if (gos.get('headerHeight') === 0 || _isHeaderFocusSuppressed(beans)) {
            if (focusSvc.focusGridView({ column: allColumns[0], backwards: fromBottom })) {
                return true;
            }

            for (let i = 1; i < focusableContainers.length; i++) {
                if (_focusInto(focusableContainers[i].getGui(), fromBottom)) {
                    return true;
                }
            }
            return false;
        }

        return focusSvc.focusFirstHeader();
    }

    public forceFocusOutOfContainer(up = false): void {
        this.view.forceFocusOutOfContainer(up);
    }

    public focusNextElementOutsideContainer(up = false): boolean {
        const eExcludeContainers = [...this.additionalFocusableContainers].map((container) => container.getGui());
        return this.view.focusNextElementOutsideContainer(up, eExcludeContainers);
    }

    public isFocusInsideGridBody(): boolean {
        const focusableContainers = this.getFocusableContainers();
        const { indexWithFocus } = this.getNextFocusableIndex(focusableContainers);
        return focusableContainers[indexWithFocus]?.getFocusableContainerName() === 'gridBody';
    }

    public addFocusableContainer(container: FocusableContainer): void {
        this.additionalFocusableContainers.add(container);
    }

    public removeFocusableContainer(container: FocusableContainer): void {
        this.additionalFocusableContainers.delete(container);
    }

    /** @returns `true` if focus moved into a core container, `false` if it was pushed out of the grid. */
    public allowFocusForNextCoreContainer(up?: boolean): boolean {
        const coreContainers = this.inTabOrder(this.view.getFocusableContainers());
        const { indexWithFocus, nextIndex } = this.getNextFocusableIndex(coreContainers, up);

        // browser default tabbing can focus unmanaged scrollable elements and lose focus context.
        // move focus to the next reachable core container first; if none can take focus, push focus out.
        if (
            this.focusNextInnerContainerDefault({
                backwards: !!up,
                focusableContainers: coreContainers,
                indexWithFocus,
                nextIndex,
            })
        ) {
            return true;
        }

        this.forceFocusOutOfContainer(up);
        return false;
    }

    public isFocusable(): boolean {
        const beans = this.beans;
        return (
            !_isCellFocusSuppressed(beans) || !_isHeaderFocusSuppressed(beans) || !!beans.sideBar?.comp?.isDisplayed()
        );
    }

    private getNextFocusableIndex(
        focusableContainers: FocusableContainer[],
        backwards?: boolean
    ): {
        indexWithFocus: number;
        nextIndex: number;
    } {
        const activeEl = _getActiveDomElement(this.beans);
        const indexWithFocus = focusableContainers.findIndex((container) => container.getGui().contains(activeEl));

        return { indexWithFocus, nextIndex: indexWithFocus + (backwards ? -1 : 1) };
    }

    private focusGridBodyDefault({ backwards, nextTabCell }: GridContainerNavigation): boolean {
        const {
            gos,
            beans,
            beans: {
                focusSvc,
                visibleCols: { allCols },
            },
        } = this;
        if (backwards || gos.get('headerHeight') === 0 || _isHeaderFocusSuppressed(beans)) {
            return focusSvc.focusGridView({ column: backwards ? _last(allCols) : allCols[0], backwards, nextTabCell });
        }

        return focusSvc.focusFirstHeader();
    }

    private focusNextInnerContainerDefault(params: GridContainerNavigation & { indexWithFocus: number }): boolean {
        const { backwards, focusableContainers, indexWithFocus } = params;
        const step = backwards ? -1 : 1;

        // walk container order in tab direction and focus the first target that can accept focus.
        for (let index = params.nextIndex; index >= 0 && index < focusableContainers.length; index += step) {
            const container = focusableContainers[index];
            const containerName = container.getFocusableContainerName();

            // grid body transitions should restore a real grid target, not focus structural wrappers.
            if (containerName === 'gridBody') {
                const enteringGridBody =
                    indexWithFocus === -1 || (backwards ? indexWithFocus > index : indexWithFocus < index);
                if (enteringGridBody) {
                    if (this.focusGridBodyDefault(params)) {
                        return true;
                    }
                    continue;
                }
            }

            if (focusContainer(container, backwards)) {
                return true;
            }
        }

        return false;
    }

    private getFocusableContainers(): FocusableContainer[] {
        return this.inTabOrder([...this.view.getFocusableContainers(), ...this.additionalFocusableContainers]);
    }

    private inTabOrder(containers: FocusableContainer[]): FocusableContainer[] {
        const sideBarIndex = findContainerIndex(containers, 'sideBar');
        const gridBodyIndex = findContainerIndex(containers, 'gridBody');
        if (gridBodyIndex < 0 || sideBarIndex < gridBodyIndex || !this.beans.sideBar?.comp?.isDrawnOnLeft()) {
            return containers;
        }

        const ordered = [...containers];
        ordered.splice(gridBodyIndex, 0, ...ordered.splice(sideBarIndex, 1));
        return ordered;
    }

    public override destroy(): void {
        this.additionalFocusableContainers.clear();
        super.destroy();
    }
}
