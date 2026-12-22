import {
    KeyCode,
    _findNextFocusableElement,
    _focusInto,
    _getActiveDomElement,
    _isElementChildOfClass,
    _setAriaLabel,
} from 'ag-stack';

import { isRowNumberCol } from '../../../columns/columnUtils';
import { setupCompBean } from '../../../components/emptyBean';
import type { BeanStub } from '../../../context/beanStub';
import type { AgColumn } from '../../../entities/agColumn';
import type { HeaderClassParams } from '../../../entities/colDef';
import type { ColumnEvent, FilterChangedEvent } from '../../../events';
import { _getFilterModel } from '../../../filter/columnFilterUtils';
import { translateFilterLabelForName } from '../../../filter/filterAriaLabels';
import type { HeaderChanges } from '../../../gridChanges';
import { _addGridCommonParams, _isLegacyMenuEnabled } from '../../../gridOptionsUtils';
import type { UserCompDetails } from '../../../interfaces/iUserCompDetails';
import type { PopupToggleResult } from '../../../misc/menu/menuService';
import type { ControlTooltipHost } from '../../../tooltip/controlTooltipSource';
import type { TooltipLocation } from '../../../tooltip/tooltipComponent';
import type { TooltipSourceParams } from '../../../tooltip/tooltipFeature';
import { _stopPropagationForAgGrid } from '../../../utils/gridEvent';
import { _createIconNoSpan } from '../../../utils/icon';
import { ManagedFocusFeature } from '../../../widgets/managedFocusFeature';
import { getFloatingFilterMenuAnchor } from '../../headerUtils';
import { AbstractHeaderCellCtrl } from '../abstractCell/abstractHeaderCellCtrl';
import { _getHeaderClassesFromColDef, _refreshCssClasses } from '../cssClassApplier';
import { _addPopupToggleButtonListeners } from '../popupToggleButton';
import type { IHeaderFilterCellComp } from './iHeaderFilterCellComp';

const NO_ARROW_KEY_INPUT_TYPES = new Set(['checkbox', 'button', 'submit', 'reset', 'image', 'color', 'file']);

function consumesArrowKeys(element: HTMLElement): boolean {
    switch (element.tagName) {
        case 'INPUT':
            return !NO_ARROW_KEY_INPUT_TYPES.has((element as HTMLInputElement).type);
        case 'TEXTAREA':
        case 'SELECT':
            return true;
        default:
            return element.isContentEditable;
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class HeaderFilterCellCtrl
    extends AbstractHeaderCellCtrl<IHeaderFilterCellComp, AgColumn>
    implements ControlTooltipHost
{
    private eButtonShowMainFilter: HTMLElement;
    private eFloatingFilterBody: HTMLElement;

    private suppressFilterButton: boolean;
    private highlightFilterButtonWhenActive: boolean;
    private active: boolean;
    private buttonWrapperDisplayed: boolean | undefined;

    private userCompDetails?: UserCompDetails | null;
    private destroySyncListener: () => null;
    private destroyFilterChangedListener: () => null;
    private userHeaderClasses: Set<string> | undefined;
    /** The column display name the button was last labelled with. */
    private labelName: string | null | undefined;
    /** The column display name at the floating filter component's last creation, redefinition or name pass. */
    private builtName: string | null | undefined;
    /** That name's part a rename changes, without the aggregation function. */
    private builtHeaderName: string | null = null;

    public override wireComp(
        comp: IHeaderFilterCellComp,
        eGui: HTMLElement,
        eButtonShowMainFilter: HTMLElement,
        eFloatingFilterBody: HTMLElement,
        compBeanInput: BeanStub | undefined
    ): void {
        this.comp = comp;
        this.buttonWrapperDisplayed = undefined;
        const compBean = setupCompBean(this, compBeanInput);
        this.eButtonShowMainFilter = eButtonShowMainFilter;
        this.eFloatingFilterBody = eFloatingFilterBody;

        this.setGui(eGui, compBean);
        this.setupActive();

        this.refreshHeaderStyles();
        this.refreshHeaderClasses();
        comp.toggleCss('ag-row-number-floating-filter', isRowNumberCol(this.column));
        this.setupPosition();
        this.setupHover(compBean);
        this.setupFocus(compBean);
        this.builtHeaderName = this.refreshButtonLabel();
        this.builtName = this.labelName;
        this.setupFilterButton();
        this.setupUserComp();
        this.setupSyncWithFilter(compBean);
        this.setupUi();

        _addPopupToggleButtonListeners(compBean, this.eButtonShowMainFilter, () => this.toggleParentFilter());
        this.setupFilterChangedListener(compBean);
        this.beans.tooltipSourceSvc?.addControlTooltip(this, this.eButtonShowMainFilter, 'filter', compBean);
    }

    public getTooltipLocation(): TooltipLocation {
        return 'floatingFilter';
    }

    public getControlTooltip(): string {
        return this.getLocaleTextFunc()('tooltipFilter', 'Open filter');
    }

    public getTooltipParams(): TooltipSourceParams {
        return { column: this.column };
    }

    protected override releaseComp(): void {
        this.beans.tooltipSourceSvc?.removeTooltip(this.eButtonShowMainFilter);
        (this.eButtonShowMainFilter as any) = null;
        (this.eFloatingFilterBody as any) = null;
        (this.userCompDetails as any) = null;
        this.userHeaderClasses?.clear();
        super.releaseComp();
    }

    protected resizeHeader(): void {
        // empty abstract method
    }

    protected override moveHeader(): void {
        // doesn't support move
    }

    protected getHeaderClassParams(): HeaderClassParams {
        const { column, beans } = this;
        const colDef = column.colDef;

        return _addGridCommonParams(beans.gos, {
            colDef,
            column,
            floatingFilter: true,
        });
    }

    private setupActive(): void {
        const colDef = this.column.colDef;
        const filterExists = !!colDef.filter;
        const floatingFilterExists = !!colDef.floatingFilter;
        this.active = filterExists && floatingFilterExists;
    }

    private setupUi(): void {
        this.setButtonWrapperDisplayed(!this.suppressFilterButton && this.active);

        this.comp.addOrRemoveBodyCssClass('ag-floating-filter-full-body', this.suppressFilterButton);
        this.comp.addOrRemoveBodyCssClass('ag-floating-filter-body', !this.suppressFilterButton);

        if (!this.active || this.eButtonShowMainFilter.firstElementChild) {
            return;
        }

        const eMenuIcon = _createIconNoSpan('filter', this.beans, this.column);

        if (eMenuIcon) {
            this.eButtonShowMainFilter.appendChild(eMenuIcon);
        }
    }

    private setupFocus(compBean: BeanStub): void {
        compBean.createManagedBean(
            new ManagedFocusFeature(this.eGui, {
                shouldStopEventPropagation: this.shouldStopEventPropagation.bind(this),
                onTabKeyDown: this.onTabKeyDown.bind(this),
                handleKeyDown: this.handleKeyDown.bind(this),
                onFocusIn: this.onFocusIn.bind(this),
            })
        );
    }

    /** Names the button after the column's display name; returns that name without the aggregation function. */
    private refreshButtonLabel(): string | null {
        const headerName = this.beans.colNames.getDisplayNameForColumn(this.column, 'header');
        const name = this.decorated(headerName);
        _setAriaLabel(
            this.eButtonShowMainFilter,
            translateFilterLabelForName(name, this.getLocaleTextFunc(), 'filterMenuOpen')
        );
        this.labelName = name;
        return headerName;
    }

    protected override refreshPinnedStyles(): void {
        this.refreshHeaderStyles();
        this.refreshHeaderClasses();
    }

    public refresh(redefined: boolean): void {
        const headerName = this.refreshButtonLabel();
        if (redefined) {
            this.builtHeaderName = headerName;
            this.builtName = this.labelName;
            this.onColDefChanged(this.compBean ?? this);
        }
    }

    public override onGridChanges(changes: HeaderChanges): void {
        if (!changes.columnCellOptions && !changes.displayNames) {
            return;
        }
        const headerName = this.refreshButtonLabel();
        const { builtName, builtHeaderName, labelName } = this;
        this.builtName = labelName;
        this.builtHeaderName = headerName;
        // `headerNameChanged` tells a rename, nothing a new aggregation part: built again then, as a new cell's is
        if (this.active && labelName !== builtName && this.decorated(builtHeaderName) !== builtName) {
            const { beans, column } = this;
            const compDetails = beans.colFilter?.getFloatingFilterCompDetails(column, () => this.showParentFilter());
            this.updateCompDetails(this.compBean ?? this, compDetails, false);
        }
    }

    /** The display name `headerName` gets with the column's aggregation part as it is now. */
    private decorated(headerName: string | null): string | null {
        const aggColNameSvc = this.beans.aggColNameSvc;
        return aggColNameSvc ? aggColNameSvc.getHeaderName(this.column, headerName) : headerName;
    }

    private onTabKeyDown(e: KeyboardEvent) {
        const { beans } = this;
        const activeEl = _getActiveDomElement(beans);
        const wrapperHasFocus = activeEl === this.eGui;

        if (wrapperHasFocus) {
            return;
        }

        const nextFocusableEl = _findNextFocusableElement({ beans, rootNode: this.eGui, backwards: e.shiftKey });

        if (nextFocusableEl) {
            beans.headerNavigation?.scrollToColumn(this.column);
            e.preventDefault();
            nextFocusableEl.focus();
            return;
        }

        const nextFocusableColumn = this.findNextColumnWithFloatingFilter(e.shiftKey);

        if (!nextFocusableColumn) {
            return;
        }

        if (
            beans.focusSvc.focusHeaderPosition({
                headerPosition: {
                    headerRowIndex: this.rowCtrl.rowIndex,
                    column: nextFocusableColumn,
                },
                event: e,
            })
        ) {
            e.preventDefault();
        }
    }

    private findNextColumnWithFloatingFilter(backwards: boolean): AgColumn | null {
        const presentedColsService = this.beans.visibleCols;
        let nextCol: AgColumn | null = this.column;

        do {
            nextCol = backwards
                ? presentedColsService.getColBefore(nextCol)
                : presentedColsService.getColAfter(nextCol);

            if (!nextCol) {
                break;
            }
        } while (!nextCol.colDef.filter || !nextCol.colDef.floatingFilter);

        return nextCol;
    }

    protected override handleKeyDown(e: KeyboardEvent): void {
        super.handleKeyDown(e);

        const wrapperHasFocus = this.getWrapperHasFocus();

        switch (e.key) {
            case KeyCode.UP:
            case KeyCode.DOWN:
            case KeyCode.LEFT:
            case KeyCode.RIGHT:
                if (wrapperHasFocus) {
                    return;
                }
                _stopPropagationForAgGrid(e);
                if (!consumesArrowKeys(e.target as HTMLElement)) {
                    // the header sits inside the scrolling viewport, which the browser would otherwise scroll
                    e.preventDefault();
                }
            // eslint-disable-next-line no-fallthrough
            case KeyCode.ENTER:
                if (wrapperHasFocus) {
                    if (_focusInto(this.eGui)) {
                        e.preventDefault();
                    }
                }
                break;
            case KeyCode.ESCAPE:
                if (!wrapperHasFocus) {
                    this.eGui.focus();
                }
        }
    }

    private onFocusIn(e: FocusEvent): void {
        const isRelatedWithin = this.eGui.contains(e.relatedTarget as HTMLElement);

        // when the focus is already within the component,
        // we default to the browser's behavior
        if (isRelatedWithin) {
            return;
        }

        const notFromHeaderWrapper =
            !!e.relatedTarget && !(e.relatedTarget as HTMLElement).classList.contains('ag-floating-filter');
        const fromWithinHeader =
            !!e.relatedTarget && _isElementChildOfClass(e.relatedTarget as HTMLElement, 'ag-floating-filter');

        if (notFromHeaderWrapper && fromWithinHeader && e.target === this.eGui) {
            const lastFocusEvent = this.lastFocusEvent;
            const fromTab = lastFocusEvent?.key === KeyCode.TAB;

            if (lastFocusEvent && fromTab) {
                const shouldFocusLast = lastFocusEvent.shiftKey;

                _focusInto(this.eGui, shouldFocusLast);
            }
        }

        this.focusThis();
    }

    private setupHover(compBean: BeanStub): void {
        this.beans.colHover?.addHeaderFilterColumnHoverListener(compBean, this.comp, this.column, this.eGui);
    }

    private setupFilterButton(): void {
        this.suppressFilterButton = !this.beans.menuSvc?.isFloatingFilterButtonEnabled(this.column);
        this.highlightFilterButtonWhenActive = !_isLegacyMenuEnabled(this.gos);
    }

    private setupUserComp(): void {
        if (!this.active) {
            return;
        }

        const compDetails = this.beans.colFilter?.getFloatingFilterCompDetails(this.column, () =>
            this.showParentFilter()
        );

        if (compDetails) {
            this.setCompDetails(compDetails);
        }
    }

    public refreshHeaderClasses(): void {
        const { column, beans } = this;
        const classes = _getHeaderClassesFromColDef(column.colDef, beans, column, null, true);

        this.userHeaderClasses = _refreshCssClasses(this.comp, this.userHeaderClasses, classes);
    }

    private setCompDetails(compDetails?: UserCompDetails | null): void {
        this.userCompDetails = compDetails;
        this.comp.setCompDetails(compDetails);
    }

    public getAnchorElementForMenu(): HTMLElement {
        return this.suppressFilterButton ? this.eFloatingFilterBody : this.eButtonShowMainFilter;
    }

    private showParentFilter() {
        const { beans, column } = this;
        beans.menuSvc?.showFilterMenu({
            column,
            buttonElement: this.getAnchorElementForMenu(),
            getButtonElement: () => getFloatingFilterMenuAnchor(beans, column),
            containerType: 'floatingFilter',
            positionBy: 'button',
        });
    }

    private toggleParentFilter(): PopupToggleResult {
        const { beans, column } = this;
        return (
            beans.menuSvc?.toggleFilterMenu({
                column,
                buttonElement: this.eButtonShowMainFilter,
                getButtonElement: () => getFloatingFilterMenuAnchor(beans, column),
                containerType: 'floatingFilter',
                positionBy: 'button',
            }) ?? 'declined'
        );
    }

    private setupSyncWithFilter(compBean: BeanStub): void {
        if (!this.active) {
            return;
        }
        const column = this.column;
        [this.destroySyncListener] = compBean.addManagedListeners(column, {
            filterChanged: (event: ColumnEvent) => this.syncWithFilter(event),
        });

        if (this.beans.colFilter?.isFilterActive(column)) {
            this.syncWithFilter(null);
        }
    }

    private syncWithFilter(event: ColumnEvent | null): void {
        const {
            beans: { colFilter },
            column,
            gos,
        } = this;
        if (event?.source === 'filterDestroyed' && (!this.isAlive() || !colFilter?.isAlive())) {
            return;
        }
        const compPromise = this.comp.getFloatingFilterComp();

        if (!compPromise) {
            return;
        }

        compPromise.then((comp) => {
            if (comp) {
                if (gos.get('enableFilterHandlers')) {
                    const eventWithParams = event as FilterChangedEvent | null;
                    let source = 'filter';
                    if (eventWithParams?.afterFloatingFilter) {
                        source = 'ui';
                    } else if (eventWithParams?.afterDataChange) {
                        source = 'dataChanged';
                    } else if (event?.source === 'api') {
                        source = 'api';
                    }
                    this.updateFloatingFilterParams(this.userCompDetails, source);
                    return;
                }
                const parentModel = colFilter?.getCurrentFloatingFilterParentModel(column);
                const filterChangedEvent: FilterChangedEvent | null = event
                    ? {
                          // event can have additional params like `afterDataChange` which need to be passed through
                          ...event,
                          columns: event.columns ?? [],
                          source: event.source === 'api' ? 'api' : 'columnFilter',
                      }
                    : null;
                comp.onParentModelChanged(parentModel, filterChangedEvent);
            }
        });
    }

    private setupFilterChangedListener(compBean: BeanStub): void {
        if (this.active) {
            [this.destroyFilterChangedListener] = compBean.addManagedListeners(this.column, {
                filterChanged: this.updateFilterButton.bind(this),
            });
            this.updateFilterButton();
        }
    }

    private setButtonWrapperDisplayed(displayed: boolean): void {
        if (displayed === this.buttonWrapperDisplayed) {
            return;
        }
        this.buttonWrapperDisplayed = displayed;
        this.comp.setButtonWrapperDisplayed(displayed);
    }

    private updateFilterButton(): void {
        if (!this.suppressFilterButton && this.comp) {
            const isFilterAllowed = !!this.beans.filterManager?.isFilterAllowed(this.column);
            this.setButtonWrapperDisplayed(isFilterAllowed);
            if (this.highlightFilterButtonWhenActive && isFilterAllowed) {
                this.eButtonShowMainFilter.classList.toggle('ag-filter-active', this.column.isFilterActive());
            }
        }
    }

    /** Called through the header container as the filters tool panel switches or removes the column's filter. */
    public onFilterSwitched(): void {
        if (!this.eGui) {
            return;
        }
        this.onColDefChanged(this.compBean ?? this);
    }

    private onColDefChanged(compBean: BeanStub): void {
        const wasActive = this.active;
        this.setupActive();
        this.refreshHeaderStyles();
        this.refreshHeaderClasses();
        const becomeActive = !wasActive && this.active;
        if (wasActive && !this.active) {
            this.destroySyncListener();
            this.destroyFilterChangedListener();
        }

        const colFilter = this.beans.colFilter;
        const newCompDetails = this.active
            ? colFilter?.getFloatingFilterCompDetails(this.column, () => this.showParentFilter())
            : null;

        const compPromise = this.comp.getFloatingFilterComp();
        if (!compPromise || !newCompDetails) {
            this.updateCompDetails(compBean, newCompDetails, becomeActive);
        } else {
            compPromise.then((compInstance) => {
                if (!compInstance || colFilter?.areFilterCompsDifferent(this.userCompDetails ?? null, newCompDetails)) {
                    this.updateCompDetails(compBean, newCompDetails, becomeActive);
                } else {
                    this.updateFloatingFilterParams(newCompDetails, 'colDef');
                }
            });
        }
    }

    private updateCompDetails(
        compBean: BeanStub,
        compDetails: UserCompDetails | null | undefined,
        becomeActive: boolean
    ): void {
        if (!this.isAlive()) {
            return;
        }
        this.setCompDetails(compDetails);
        // filter button and UI can change based on params, so always want to update
        this.setupFilterButton();
        this.setupUi();
        if (becomeActive) {
            this.setupSyncWithFilter(compBean);
            this.setupFilterChangedListener(compBean);
        } else if (compDetails && this.beans.colFilter?.isFilterActive(this.column)) {
            // a replacing comp syncs with the filter's current model, as a first one does at setup
            this.syncWithFilter(null);
        }
    }

    private updateFloatingFilterParams(userCompDetails?: UserCompDetails | null, source?: string): void {
        if (!userCompDetails) {
            return;
        }

        let params = userCompDetails.params;

        this.comp.getFloatingFilterComp()?.then((floatingFilter) => {
            if (typeof floatingFilter?.refresh === 'function') {
                if (this.gos.get('enableFilterHandlers')) {
                    params = {
                        ...params,
                        model: _getFilterModel(this.beans.colFilter?.model ?? {}, this.column.colId),
                        source,
                    };
                }
                floatingFilter.refresh(params);
            }
        });
    }

    protected override addResizeAndMoveKeyboardListeners(): void {
        // do nothing
    }

    public override destroy(): void {
        super.destroy();

        (this.destroySyncListener as any) = null;
        (this.destroyFilterChangedListener as any) = null;
    }
}
