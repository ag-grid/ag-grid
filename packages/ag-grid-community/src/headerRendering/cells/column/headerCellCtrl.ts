import type { AriaSortState, _SpaceKeyAction } from 'ag-stack';
import {
    KeyCode,
    _addSpaceKeyAction,
    _getActiveDomElement,
    _isKeyboardMode,
    _setDisplayed,
    _translateTokens,
} from 'ag-stack';

import type { ResizeFeature } from '../../../columnResize/resizeFeature';
import { _getKindColumn, isRowNumberCol } from '../../../columns/columnUtils';
import { setupCompBean } from '../../../components/emptyBean';
import type { ComponentInstanceClaim } from '../../../components/framework/componentInstanceGuard';
import { ComponentInstanceGuard } from '../../../components/framework/componentInstanceGuard';
import { _getHeaderCompDetails } from '../../../components/framework/userCompUtils';
import type { BeanStub } from '../../../context/beanStub';
import type { AgColumn } from '../../../entities/agColumn';
import { getSortDefFromInput } from '../../../entities/agColumn';
import type { HeaderClassParams } from '../../../entities/colDef';
import type { HeaderChanges } from '../../../gridChanges';
import { _addGridCommonParams, _getEnableColumnSelection, _isLegacyMenuEnabled } from '../../../gridOptionsUtils';
import type { IRangeHighlightFeature } from '../../../interfaces/IRangeService';
import { ColumnHighlightPosition } from '../../../interfaces/iColumn';
import type { IHeader, IHeaderParams } from '../../../interfaces/iHeader';
import type { DisplaySortDef, SortDef, SortDirection } from '../../../interfaces/iSort';
import type { UserCompDetails } from '../../../interfaces/iUserCompDetails';
import type { SelectAllFeature } from '../../../selection/selectAllFeature';
import { CSS_COLUMN_HEADER_EDIT_HIGHLIGHTED } from '../../../styling/columnHeaderEditCss';
import type { ComponentTooltip } from '../../../tooltip/headerTooltipSource';
import type { TooltipFeature } from '../../../tooltip/tooltipFeature';
import { ManagedFocusFeature } from '../../../widgets/managedFocusFeature';
import {
    createHeaderMenuSource,
    getColumnHeaderMenuAnchor,
    getColumnHeaderRowHeight,
    getGroupRowsHeight,
} from '../../headerUtils';
import type { IAbstractHeaderCellComp } from '../abstractCell/abstractHeaderCellCtrl';
import { AbstractHeaderCellCtrl } from '../abstractCell/abstractHeaderCellCtrl';
import { _getHeaderClassesFromColDef, _refreshCssClasses } from '../cssClassApplier';
import type { AgColumnHeader } from './agColumnHeader';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IHeaderCellComp extends IAbstractHeaderCellComp {
    setAriaSort(sort?: AriaSortState): void;
    setUserCompDetails(compDetails: UserCompDetails): void;
    getUserCompInstance(): IHeader | undefined;
    refreshSelectAllGui(): void;
    removeSelectAllGui(): void;
}

type HeaderAriaDescriptionKey =
    'filter' | 'menu' | 'sort' | 'selectAll' | 'filterButton' | 'cellSelection' | 'showValuesAs' | 'calculatedColumn';
type RefreshFunction =
    'updateSortable' | 'tooltip' | 'headerClasses' | 'headerStyles' | 'wrapText' | 'measuring' | 'resize';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class HeaderCellCtrl extends AbstractHeaderCellCtrl<IHeaderCellComp, AgColumn, ResizeFeature> {
    private refreshFunctions: { [key in RefreshFunction]?: () => void } = {};
    private selectAllFeature?: SelectAllFeature;
    private rangeHighlight?: IRangeHighlightFeature;
    private spaceKeyAction: _SpaceKeyAction;

    private sortable: boolean | null | undefined;
    private displayName: string | null;
    private draggable: boolean;
    private menuEnabled: boolean;
    private openFilterEnabled: boolean;
    private dragSourceElement: HTMLElement | undefined;

    private userCompDetails: UserCompDetails;

    private userHeaderClasses: Set<string> | undefined;
    private readonly ariaDescriptionProperties = new Map<HeaderAriaDescriptionKey, string>();
    private tooltipFeature: TooltipFeature | undefined;
    /** Tooltip supplied by a custom header component via `setTooltip`. */
    private componentTooltip: ComponentTooltip = {};
    private readonly headerCompGuard = new ComponentInstanceGuard();

    public override wireComp(
        comp: IHeaderCellComp,
        eGui: HTMLElement,
        eResize: HTMLElement,
        eHeaderCompWrapper: HTMLElement,
        compBeanInput: BeanStub | undefined
    ): void {
        this.comp = comp;

        const { column, beans } = this;
        const { colResize, colHover, rangeSvc } = beans;
        const compBean = setupCompBean(this, compBeanInput);

        this.setGui(eGui, compBean);
        this.updateState();
        this.setupPosition();
        this.setupMovingCss(compBean);
        this.refreshPinnedEdges();
        this.setupMenuClass(compBean);
        this.setupSortableClass();
        this.setupWrapTextClass();
        // only a spanning cell reads the column row height, a walk of every displayed column
        const headerHeight = this.column.isSpanHeaderHeight() ? getColumnHeaderRowHeight(beans) : 0;
        this.refreshSpanHeaderHeight(getGroupRowsHeight(beans), headerHeight);

        this.setupAutoHeight({
            wrapperElement: eHeaderCompWrapper,
            checkMeasuringCallback: (checkMeasuring) => this.setRefreshFunction('measuring', checkMeasuring),
            compBean,
        });

        this.addColumnHoverListener(compBean);
        this.setupFilterClass(compBean);
        this.setupStylesFromColDef();
        this.setupClassesFromColDef();
        this.setupTooltip();
        this.addActiveHeaderMouseListeners(compBean);
        this.setupSelectAll(compBean);
        this.setupUserComp();
        this.refreshAria();

        if (colResize) {
            this.resizeFeature = compBean.createManagedBean(colResize.createResizeFeature(column, eResize, comp, this));
        } else {
            _setDisplayed(eResize, false);
        }
        colHover?.createHoverFeature(compBean, [column], eGui);
        this.rangeHighlight = rangeSvc?.createRangeHighlightFeature(compBean, column, comp);
        this.spaceKeyAction = _addSpaceKeyAction(compBean, eGui);
        compBean.createManagedBean(
            new ManagedFocusFeature(eGui, {
                shouldStopEventPropagation: (e) => this.shouldStopEventPropagation(e),
                onTabKeyDown: () => null,
                handleKeyDown: this.handleKeyDown.bind(this),
                onFocusIn: this.onFocusIn.bind(this),
                onFocusOut: this.onFocusOut.bind(this),
            })
        );

        this.addResizeAndMoveKeyboardListeners(compBean);

        compBean.addManagedListeners(column, { headerHighlightChanged: this.onHeaderHighlightChanged.bind(this) });

        this.refreshEditHighlight();
    }

    protected override releaseComp(): void {
        this.headerCompGuard.invalidate();
        this.clearComponentTooltip();
        this.refreshFunctions = {};
        (this.selectAllFeature as any) = null;
        this.dragSourceElement = undefined;
        (this.userCompDetails as any) = null;
        this.userHeaderClasses?.clear();
        this.ariaDescriptionProperties.clear();
        super.releaseComp();
    }

    protected resizeHeader(delta: number, takeFromAdjacent: boolean): void {
        const column = this.column;
        this.beans.colResize?.resizeColumn(column, column.actualWidth + delta, takeFromAdjacent, true);
    }

    protected getHeaderClassParams(): HeaderClassParams {
        const { column, beans } = this;
        const colDef = column.colDef;

        return _addGridCommonParams(beans.gos, {
            colDef,
            column,
            floatingFilter: false,
        });
    }

    private setupUserComp(): void {
        const compDetails = this.lookupUserCompDetails();
        if (compDetails) {
            this.setCompDetails(compDetails);
        }
    }

    private setCompDetails(compDetails: UserCompDetails): void {
        // Adopting a new component supersedes every earlier claim; a kept component's claims stay live.
        this.headerCompGuard.supersede();
        this.userCompDetails = compDetails;
        this.comp.setUserCompDetails(compDetails);
    }

    private lookupUserCompDetails(): UserCompDetails | undefined {
        const componentClaim = this.headerCompGuard.provisionalClaim();
        const params = this.createParams(componentClaim);
        const colDef = this.column.colDef;
        return _getHeaderCompDetails(this.beans.userCompFactory, colDef, params)!;
    }

    private createParams(componentClaim: ComponentInstanceClaim): IHeaderParams {
        const { beans, column } = this;
        const { menuSvc, sortSvc, colFilter, gos } = beans;
        const params: IHeaderParams = _addGridCommonParams(gos, {
            column: this.column,
            displayName: this.displayName!,
            enableSorting: this.column.isSortable(),
            enableMenu: this.menuEnabled,
            enableFilterButton: this.openFilterEnabled && !!menuSvc?.isHeaderFilterButtonEnabled(this.column),
            enableFilterIcon: !!colFilter && (!this.openFilterEnabled || _isLegacyMenuEnabled(this.gos)),
            showColumnMenu: (buttonElement: HTMLElement, onClosedCallback?: () => void) => {
                menuSvc?.showColumnMenu({
                    column: this.column,
                    buttonElement,
                    getButtonElement: () => getColumnHeaderMenuAnchor(beans, column),
                    positionBy: 'button',
                    onClosedCallback,
                });
            },
            showColumnMenuAfterMouseClick: (mouseEvent: MouseEvent | Touch, onClosedCallback?: () => void) => {
                menuSvc?.showColumnMenu({
                    column: this.column,
                    mouseEvent,
                    getEventSource: createHeaderMenuSource(beans, column, mouseEvent.target as HTMLElement),
                    positionBy: 'mouse',
                    onClosedCallback,
                });
            },
            showFilter: (buttonElement: HTMLElement) => {
                menuSvc?.showFilterMenu({
                    column: this.column,
                    buttonElement: buttonElement,
                    getButtonElement: () => getColumnHeaderMenuAnchor(beans, column, true),
                    containerType: 'columnFilter',
                    positionBy: 'button',
                });
            },
            progressSort: (multiSort?: boolean) => {
                sortSvc.progressSort(this.column, !!multiSort, 'uiColumnSorted');
            },
            setSort: (sort: SortDirection | SortDef, multiSort?: boolean) => {
                sortSvc.setSortForColumn(this.column, getSortDefFromInput(sort), !!multiSort, 'uiColumnSorted');
            },
            eGridHeader: this.eGui,
            setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => {
                gos.assertModuleRegistered('Tooltip', 3);
                if (componentClaim.isCurrent()) {
                    this.setComponentTooltip(value, shouldDisplayTooltip);
                }
            },
        });

        return params;
    }

    private setupSelectAll(compBean: BeanStub): void {
        const { selectionSvc } = this.beans;
        if (!selectionSvc) {
            return;
        }
        this.selectAllFeature = compBean.createOptionalManagedBean(selectionSvc.createSelectAllFeature(this.column));
        this.selectAllFeature?.setComp(this);
    }

    public override onGridChanges(changes: HeaderChanges): void {
        const names = changes.displayNames;
        // display name can change if aggFunc different, eg sum(Gold) is now max(Gold)
        const redrawn =
            changes.columnCellOptions ||
            changes.enableAdvancedFilter ||
            (names && this.displayName !== this.calculateDisplayName());
        // the redraw refreshes the aria parts; a header component it keeps shows its old sort and show-values parts
        const compKept = redrawn ? this.refresh() : true;
        if (changes.selectionOptions) {
            if (!redrawn) {
                this.refreshAria();
            }
            const selectAllFeature = this.beans.selectionSvc?.createSelectAllFeature(this.column);
            if (selectAllFeature && !this.selectAllFeature) {
                this.selectAllFeature = (this.compBean ?? this).createManagedBean(selectAllFeature);
                this.selectAllFeature?.setComp(this);
                this.comp.refreshSelectAllGui();
            } else if (this.selectAllFeature && !selectAllFeature) {
                this.comp.removeSelectAllGui();
                this.selectAllFeature = this.destroyBean(this.selectAllFeature);
            }
            this.rangeHighlight?.refreshActive();
        }
        const sort = changes.sort;
        const rowGroups = changes.rowGroups;
        // a group column shows the sort of the columns it groups by
        const sortShown = sort || (rowGroups && !!this.column.showRowGroup);
        const showValuesAs = changes.showValuesAs && this.beans.showValuesAsSvc !== undefined;
        if (!redrawn) {
            if (showValuesAs) {
                this.refreshAriaShowValuesAs();
            }
            if (sortShown) {
                this.refreshAriaSort();
            }
        }
        if (sort) {
            this.announceAriaDescription();
        }
        const measure = sortShown ? this.measureAutoHeight : undefined;
        if (measure) {
            // after the sort styles: the cell's own padding and border are measured, and no resize reports them
            window.setTimeout(measure);
        }
        const sortIndicator = sort || rowGroups;
        const sortStyles = names || sortIndicator;
        const sortIcons = changes.sortIcons && !sortIndicator; // a refreshed indicator re-reads its icons too
        const headerComp =
            compKept && (sortStyles || sortIcons || showValuesAs) ? this.comp.getUserCompInstance() : undefined;
        if (headerComp === undefined || !isHeaderComp(headerComp)) {
            return;
        }
        if (showValuesAs) {
            headerComp.refreshShowValuesAs();
        }
        if (sortStyles) {
            // the header component restyles its sort, as after a name change too
            headerComp.refreshSortStyles(sortIndicator);
        }
        if (sortIcons) {
            headerComp.eSortIndicator?.refreshIcons();
        }
    }

    /** Called by the header row as its column is redefined: the sort icons re-read it. */
    public refreshSortIcons(): void {
        const headerComp = this.comp.getUserCompInstance();
        if (isHeaderComp(headerComp)) {
            headerComp.eSortIndicator?.refreshIcons();
        }
    }

    /** Called as its column's show-values mode or definition changes. */
    public refreshShowValuesAs(): void {
        this.refreshAriaShowValuesAs();
        const headerComp = this.comp.getUserCompInstance();
        if (isHeaderComp(headerComp)) {
            headerComp.refreshShowValuesAs();
        }
    }

    public getSelectAllGui(): HTMLElement | undefined {
        return this.selectAllFeature?.getCheckboxGui();
    }

    protected override handleKeyDown(e: KeyboardEvent): void {
        super.handleKeyDown(e);

        const spaceKeyAction = this.spaceKeyAction;
        if (e.key === KeyCode.SPACE) {
            this.selectAllFeature?.onSpaceKeyDown(e, spaceKeyAction);
        } else if (e.key === KeyCode.ENTER) {
            this.onEnterKeyDown(e);
        } else if (e.key === KeyCode.DOWN && e.altKey) {
            this.showMenuOnKeyPress(e, false);
        }
        const rowNumbersSvc = this.beans.rowNumbersSvc;
        if (rowNumbersSvc && this.getWrapperHasFocus()) {
            rowNumbersSvc.handleKeyDownOnHeader(this.column, e, spaceKeyAction);
        }
    }

    private onEnterKeyDown(e: KeyboardEvent): void {
        const { column, gos, sortable, beans } = this;

        let actioned = false;
        if (e.ctrlKey || e.metaKey) {
            actioned = this.showMenuOnKeyPress(e, true);
        }

        if (!actioned) {
            if (!e.altKey && _getEnableColumnSelection(gos)) {
                beans.rangeSvc?.handleColumnSelection(column, e);
            } else if (sortable) {
                beans.sortSvc.progressSort(column, e.shiftKey, 'uiColumnSorted');
            }
        }
    }

    private showMenuOnKeyPress(e: KeyboardEvent, isFilterShortcut: boolean): boolean {
        const headerComp = this.comp.getUserCompInstance();
        if (!isHeaderComp(headerComp)) {
            return false;
        }

        // the header comp knows what features are enabled, so let it handle the shortcut
        if (headerComp.onMenuKeyboardShortcut(isFilterShortcut)) {
            e.preventDefault();
            return true;
        }

        return false;
    }

    private onFocusIn(e: FocusEvent) {
        if (!this.eGui.contains(e.relatedTarget as HTMLElement)) {
            this.focusThis();
            this.announceAriaDescription();
        }

        if (_isKeyboardMode()) {
            this.setActiveHeader(true);
        }
    }

    private onFocusOut(e: FocusEvent) {
        if (this.eGui.contains(e.relatedTarget as HTMLElement)) {
            return;
        }

        this.setActiveHeader(false);
    }

    public getTooltipTextElement(): HTMLElement | undefined {
        const headerComp = this.comp?.getUserCompInstance();
        const compDetails = this.userCompDetails;
        // A pending replacement must not expose the previous component's text.
        if (
            !compDetails ||
            compDetails.componentFromFramework ||
            compDetails.componentClass !== headerComp?.constructor ||
            compDetails.params.innerHeaderComponent
        ) {
            return undefined;
        }
        return (headerComp as AgColumnHeader).getTooltipTextElement?.();
    }

    private setupTooltip(): void {
        const feature = this.beans.tooltipSvc?.setupHeaderTooltip(
            this,
            this.tooltipFeature,
            () => this.componentTooltip
        );
        this.tooltipFeature = feature;
        if (feature) {
            this.setRefreshFunction('tooltip', () => feature.refreshTooltip());
        }
    }

    private setComponentTooltip(value?: string, shouldDisplayTooltip?: () => boolean): void {
        this.componentTooltip = { value, shouldDisplay: shouldDisplayTooltip };
        this.tooltipFeature?.refreshTooltip();
    }

    private clearComponentTooltip(): void {
        this.componentTooltip = {};
    }

    private setupStylesFromColDef(): void {
        this.setRefreshFunction('headerStyles', this.refreshHeaderStyles.bind(this));
        this.refreshHeaderStyles();
    }

    private setupClassesFromColDef(): void {
        const refreshHeaderClasses = () => {
            const colDef = this.column.colDef;
            const classes = _getHeaderClassesFromColDef(colDef, this.beans, this.column, null);

            this.userHeaderClasses = _refreshCssClasses(this.comp, this.userHeaderClasses, classes);
        };

        this.setRefreshFunction('headerClasses', refreshHeaderClasses);
        refreshHeaderClasses();
    }

    public setDragSource(eSource: HTMLElement | undefined): void {
        this.dragSourceElement = eSource;
        this.removeDragSource();

        if (!eSource || !this.draggable) {
            return;
        }

        this.dragSource = this.beans.colMoves?.setDragSourceForHeader(eSource, this.column, this.displayName) ?? null;
    }

    private updateState(): void {
        const { menuSvc } = this.beans;
        this.menuEnabled = !!menuSvc?.isColumnMenuInHeaderEnabled(this.column);
        this.openFilterEnabled = !!menuSvc?.isFilterMenuInHeaderEnabled(this.column);
        this.sortable = this.column.isSortable();
        this.displayName = this.calculateDisplayName();
        this.draggable = this.workOutDraggable();
    }

    public setRefreshFunction(name: RefreshFunction, func: () => void): void {
        this.refreshFunctions[name] = func;
    }

    /** Redraws the cell; returns whether it kept its header component, whose sort and show-values parts it leaves. */
    public refresh(): boolean {
        this.updateState();
        const compKept = this.refreshHeaderComp();
        this.refreshAria();
        for (const f of Object.values(this.refreshFunctions)) {
            f();
        }
        return compKept;
    }

    public refreshHeaderClasses(): void {
        this.refreshFunctions.headerClasses?.();
    }

    /** Called by the header row as a formula cell edit starts or stops. */
    public setFormulaRefShown(shown: boolean): void {
        const headerComp = this.comp?.getUserCompInstance();
        if (isHeaderComp(headerComp)) {
            headerComp.setFormulaRefShown(shown);
        }
    }

    public refreshEditHighlight(): void {
        this.comp.toggleCss(
            CSS_COLUMN_HEADER_EDIT_HIGHLIGHTED,
            !!this.beans.colHeaderEditSvc?.isHighlightedColumn(this.column)
        );
    }

    private refreshHeaderComp(): boolean {
        const newCompDetails = this.lookupUserCompDetails();
        if (!newCompDetails) {
            return true;
        }

        const compInstance = this.comp.getUserCompInstance();

        // only try refresh if old comp exists adn it is the correct type
        const attemptRefresh =
            compInstance != null && this.userCompDetails.componentClass == newCompDetails.componentClass;

        const headerCompRefreshed = attemptRefresh ? this.attemptHeaderCompRefresh(newCompDetails.params) : false;

        if (headerCompRefreshed) {
            this.userCompDetails = newCompDetails;
            // we do this as a refresh happens after colDefs change, and it's possible the column has had it's
            // draggable property toggled. no need to call this if not refreshing, as setDragSource is done
            // as part of appendHeaderComp
            this.setDragSource(this.dragSourceElement);
        } else {
            this.clearComponentTooltip();
            this.setCompDetails(newCompDetails);
        }
        return headerCompRefreshed;
    }

    private attemptHeaderCompRefresh(params: IHeaderParams): boolean {
        const headerComp = this.comp.getUserCompInstance();
        if (!headerComp) {
            return false;
        }

        // if no refresh method, then we want to replace the headerComp
        if (!headerComp.refresh) {
            return false;
        }

        const res = headerComp.refresh(params);

        return res;
    }

    private calculateDisplayName(): string | null {
        return this.beans.colNames.getDisplayNameForColumn(this.column, 'header', true);
    }

    private workOutDraggable(): boolean {
        const colDef = this.column.colDef;
        const isSuppressMovableColumns = this.gos.get('suppressMovableColumns');

        const colCanMove = !isSuppressMovableColumns && !colDef.suppressMovable && !colDef.lockPosition;

        // we should still be allowed drag the column, even if it can't be moved, if the column
        // can be dragged to a rowGroup or pivot drop zone
        return !!colCanMove || !!colDef.enableRowGroup || !!colDef.enablePivot;
    }

    private setupMovingCss(compBean: BeanStub): void {
        const listener = () => {
            // this is what makes the header go dark when it is been moved (gives impression to
            // user that the column was picked up).
            this.comp.toggleCss('ag-header-cell-moving', this.column.isMoving());
        };

        compBean.addManagedListeners(this.column, { movingChanged: listener });
        listener();
    }

    /** The visible columns call this as the column reaches or leaves a pinned edge. */
    public refreshPinnedEdges(): void {
        const { comp, column } = this;
        if (!comp) {
            return;
        }
        comp.toggleCss('ag-header-cell-last-left-pinned', column.isLastLeftPinned());
        comp.toggleCss('ag-header-cell-first-right-pinned', column.isFirstRightPinned());
    }

    private setupMenuClass(compBean: BeanStub): void {
        const listener = () => {
            this.comp?.toggleCss('ag-column-menu-visible', this.column.isMenuVisible());
        };

        compBean.addManagedListeners(this.column, { menuVisibleChanged: listener });
        listener();
    }

    private setupSortableClass(): void {
        const updateSortableCssClass = () => {
            this.comp.toggleCss('ag-header-cell-sortable', !!this.sortable);
        };

        updateSortableCssClass();

        this.setRefreshFunction('updateSortable', updateSortableCssClass);
    }

    private setupFilterClass(compBean: BeanStub): void {
        const listener = () => {
            const isFilterActive = this.column.isFilterActive();
            this.comp.toggleCss('ag-header-cell-filtered', isFilterActive);
            this.refreshAria();
        };

        compBean.addManagedListeners(this.column, { filterActiveChanged: listener });
        listener();
    }

    private setupWrapTextClass() {
        const listener = () => {
            const wrapText = !!this.column.colDef.wrapHeaderText;
            this.comp.toggleCss('ag-header-cell-wrap-text', wrapText);
        };
        listener();
        this.setRefreshFunction('wrapText', listener);
    }

    private onHeaderHighlightChanged(): void {
        const highlighted = this.column.getHighlighted();
        const beforeOn = highlighted === ColumnHighlightPosition.Before;
        const afterOn = highlighted === ColumnHighlightPosition.After;

        this.comp.toggleCss('ag-header-highlight-before', beforeOn);
        this.comp.toggleCss('ag-header-highlight-after', afterOn);
    }

    protected override refreshPinnedStyles(): void {
        this.refreshHeaderStyles();
        this.refreshFunctions.headerClasses?.();
    }

    /** `getGroupRowsHeight` and `getColumnHeaderRowHeight`, read once by the caller for all the cells it refreshes. */
    public refreshSpanHeaderHeight(groupHeaderHeight: number[], headerHeight: number): void {
        const { eGui, column, comp } = this;
        const isZeroGroupHeight = groupHeaderHeight.reduce((total, next) => total + next, 0) === 0;

        comp.toggleCss('ag-header-parent-hidden', isZeroGroupHeight);

        if (!column.isSpanHeaderHeight()) {
            eGui.style.removeProperty('top');
            eGui.style.removeProperty('height');
            comp.toggleCss('ag-header-span-height', false);
            comp.toggleCss('ag-header-span-total', false);
            return;
        }

        const { numberOfParents, isSpanningTotal } = this.column.getColumnGroupPaddingInfo();

        comp.toggleCss('ag-header-span-height', numberOfParents > 0);

        if (numberOfParents === 0) {
            // if spanning has stopped then need to reset these values.
            comp.toggleCss('ag-header-span-total', false);
            eGui.style.setProperty('top', `0px`);
            eGui.style.setProperty('height', `${headerHeight}px`);
            return;
        }

        comp.toggleCss('ag-header-span-total', isSpanningTotal);

        // span to this level
        const indexToStartSpanning = (this.column.getFirstRealParent()?.getLevel() ?? -1) + 1;
        const rowsToSpan = groupHeaderHeight.length - indexToStartSpanning;
        let extraHeight = 0;
        for (let i = 0; i < rowsToSpan; i++) {
            extraHeight += groupHeaderHeight[groupHeaderHeight.length - 1 - i];
        }

        eGui.style.setProperty('top', `${-extraHeight}px`);
        eGui.style.setProperty('height', `${headerHeight + extraHeight}px`);
    }

    private refreshAriaSort(): void {
        let description: string | null = null;
        const { beans, column, comp, sortable, gos } = this;
        const translate = this.getLocaleTextFunc();
        const sortSvc = beans.sortSvc;
        if (sortable) {
            const sortDef = sortSvc.getDisplaySort(column);
            comp.setAriaSort(_getAriaSortState(sortDef));
            description = _getEnableColumnSelection(gos)
                ? translate('ariaSortableColumnWithCellSelection', 'Press ALT ENTER to sort')
                : translate('ariaSortableColumn', 'Press ENTER to sort');
        } else {
            comp.setAriaSort();
        }
        const sortIndex = sortSvc.getDisplaySortIndex(column);
        const sortCount = sortSvc.getDisplaySortCount();
        if (sortIndex != null && sortCount > 1) {
            const priority = String(sortIndex + 1);
            const count = String(sortCount);
            const sortPriority = _translateTokens(
                translate,
                'ariaSortPriority',
                'Sort priority ${priority} of ${count}',
                {
                    priority,
                    count,
                }
            );
            description = description
                ? `${sortPriority}${translate('ariaAnnouncementSeparator', '. ')}${description}`
                : sortPriority;
        }
        this.setAriaDescriptionProperty('sort', description);
    }

    private refreshAriaMenu(): void {
        let description: string | null = null;
        if (this.menuEnabled) {
            const translate = this.getLocaleTextFunc();
            description = translate('ariaMenuColumn', 'Press ALT DOWN to open column menu');
        }
        this.setAriaDescriptionProperty('menu', description);
    }

    private refreshAriaFilterButton(): void {
        let description: string | null = null;
        const { openFilterEnabled, gos } = this;
        if (openFilterEnabled && !_isLegacyMenuEnabled(gos)) {
            const translate = this.getLocaleTextFunc();
            description = translate('ariaFilterColumn', 'Press CTRL ENTER to open filter');
        }
        this.setAriaDescriptionProperty('filterButton', description);
    }

    private refreshAriaFiltered(): void {
        let description: string | null = null;
        if (this.column.isFilterActive()) {
            const translate = this.getLocaleTextFunc();
            description = translate('ariaColumnFiltered', 'Column Filtered');
        }
        this.setAriaDescriptionProperty('filter', description);
    }

    private refreshAriaShowValuesAs(): void {
        const translate = this.getLocaleTextFunc();
        const label = this.beans.showValuesAsSvc?.getActiveModeLabel(this.column);
        this.setAriaDescriptionProperty(
            'showValuesAs',
            label
                ? _translateTokens(
                      translate,
                      'ariaColumnShowValuesAsMode',
                      // Built from the existing words so a localeText without this key reads as before.
                      `${translate('ariaColumnShowValuesAs', 'Showing Values As')} \${label}`,
                      { label }
                  )
                : null
        );
    }

    private refreshAriaCellSelection(): void {
        let description: string | null = null;
        const { gos, column } = this;
        const enableColumnSelection = _getEnableColumnSelection(gos);

        if (enableColumnSelection && !isRowNumberCol(column)) {
            const translate = this.getLocaleTextFunc();
            description = translate(
                'ariaColumnCellSelection',
                'Press Enter to toggle selection for all visible cells in this column'
            );
        }

        this.setAriaDescriptionProperty('cellSelection', description);
    }

    private refreshAriaCalculatedColumn(): void {
        let description: string | null = null;
        if (_getKindColumn(this.column)?.calculated) {
            const translate = this.getLocaleTextFunc();
            description = translate('ariaCalculatedColumn', 'Calculated column');
        }

        this.setAriaDescriptionProperty('calculatedColumn', description);
    }

    public setAriaDescriptionProperty(property: HeaderAriaDescriptionKey, value: string | null): void {
        const props = this.ariaDescriptionProperties;
        if (value != null) {
            props.set(property, value);
        } else {
            props.delete(property);
        }
    }

    public announceAriaDescription(): void {
        const { beans, eGui, ariaDescriptionProperties } = this;
        if (!eGui.contains(_getActiveDomElement(beans))) {
            return;
        }
        const ariaDescription = Array.from(ariaDescriptionProperties.keys())
            // always announce the filter description first
            .sort((a, b) => (a === 'filter' ? -1 : b.charCodeAt(0) - a.charCodeAt(0)))
            .map((key) => ariaDescriptionProperties.get(key))
            .join(this.getLocaleTextFunc()('ariaAnnouncementSeparator', '. '));

        beans.ariaAnnounce?.announceValue(ariaDescription, 'columnHeader');
    }

    private refreshAria(): void {
        this.refreshAriaSort();
        this.refreshAriaMenu();
        this.refreshAriaFilterButton();
        this.refreshAriaFiltered();
        this.refreshAriaShowValuesAs();
        this.refreshAriaCellSelection();
        this.refreshAriaCalculatedColumn();
    }

    private addColumnHoverListener(compBean: BeanStub): void {
        this.beans.colHover?.addHeaderColumnHoverListener(compBean, this.comp, this.column);
    }

    private addActiveHeaderMouseListeners(compBean: BeanStub): void {
        const listener = (e: MouseEvent) => this.handleMouseOverChange(e.type === 'mouseenter');
        const clickListener = () => {
            const {
                column,
                beans: { headerNavigation },
            } = this;
            this.setActiveHeader(true);
            headerNavigation?.onHeaderClicked(column);
            this.dispatchColumnMouseEvent('columnHeaderClicked', column);
        };
        const contextMenuListener = (event: MouseEvent) =>
            this.handleContextMenuMouseEvent(event, undefined, this.column);

        compBean.addManagedListeners(this.eGui, {
            mouseenter: listener,
            mouseleave: listener,
            click: clickListener,
            contextmenu: contextMenuListener,
        });
    }

    private handleMouseOverChange(isMouseOver: boolean): void {
        this.setActiveHeader(isMouseOver);

        this.eventSvc.dispatchEvent({
            type: isMouseOver ? 'columnHeaderMouseOver' : 'columnHeaderMouseLeave',
            column: this.column,
        });
    }

    private setActiveHeader(active: boolean): void {
        this.comp.toggleCss('ag-header-active', active);
    }

    public getAnchorElementForMenu(isFilter?: boolean): HTMLElement {
        const headerComp = this.comp.getUserCompInstance();
        if (isHeaderComp(headerComp)) {
            return headerComp.getAnchorElementForMenu(isFilter);
        }
        return this.eGui;
    }

    public override destroy(): void {
        this.tooltipFeature = this.destroyBean(this.tooltipFeature);
        super.destroy();
    }
}

function isHeaderComp(headerComp: IHeader | undefined): headerComp is AgColumnHeader {
    // can't use `instanceof` here as it prevents tree shaking of `AgColumnHeader`
    return (
        typeof (headerComp as AgColumnHeader)?.getAnchorElementForMenu === 'function' &&
        typeof (headerComp as AgColumnHeader).onMenuKeyboardShortcut === 'function'
    );
}

function _getAriaSortState(directionOrDef: DisplaySortDef | null): AriaSortState {
    const direction = directionOrDef?.direction;

    if (direction === 'asc') {
        return 'ascending';
    } else if (direction === 'desc') {
        return 'descending';
    } else if (direction === 'mixed') {
        return 'other';
    }

    return 'none';
}
