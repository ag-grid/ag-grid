import { KeyCode, _getActiveDomElement, _last, _setAriaColSpan } from 'ag-stack';

import type { GroupResizeFeature } from '../../../columnResize/groupResizeFeature';
import { _setColGroupOpen } from '../../../columns/columnGroups/columnGroupState';
import { EmptyBean, setupCompBean } from '../../../components/emptyBean';
import { ComponentInstanceGuard } from '../../../components/framework/componentInstanceGuard';
import { _getHeaderGroupCompDetails } from '../../../components/framework/userCompUtils';
import type { BeanStub } from '../../../context/beanStub';
import type { AgColumn } from '../../../entities/agColumn';
import type { AgColumnGroup } from '../../../entities/agColumnGroup';
import { edgeLeafColumn } from '../../../entities/agColumnGroup';
import type { HeaderClassParams } from '../../../entities/colDef';
import type { ColumnEventType } from '../../../events';
import { _addGridCommonParams, _getEnableColumnSelection } from '../../../gridOptionsUtils';
import { ColumnHighlightPosition } from '../../../interfaces/iColumn';
import type { UserCompDetails } from '../../../interfaces/iUserCompDetails';
import { CSS_COLUMN_HEADER_EDIT_HIGHLIGHTED } from '../../../styling/columnHeaderEditCss';
import type { ComponentTooltip } from '../../../tooltip/headerTooltipSource';
import type { TooltipFeature } from '../../../tooltip/tooltipFeature';
import { ManagedFocusFeature } from '../../../widgets/managedFocusFeature';
import { createHeaderMenuSource } from '../../headerUtils';
import type { IAbstractHeaderCellComp } from '../abstractCell/abstractHeaderCellCtrl';
import { AbstractHeaderCellCtrl } from '../abstractCell/abstractHeaderCellCtrl';
import { _getHeaderClassesFromColDef } from '../cssClassApplier';
import type { AgColumnGroupHeader, IHeaderGroupComp, IHeaderGroupParams } from './agColumnGroupHeader';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IHeaderGroupCellComp extends IAbstractHeaderCellComp {
    setResizableDisplayed(displayed: boolean): void;
    setHeaderWrapperMaxHeight(value: number | null): void;
    setHeaderWrapperHidden(value: boolean): void;
    setAriaExpanded(expanded: 'true' | 'false' | undefined): void;
    setUserCompDetails(compDetails: UserCompDetails): void;
    getUserCompInstance(): IHeaderGroupComp | undefined;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function applyHeaderWrapperHidden(el: HTMLElement, hidden: boolean): void {
    if (hidden) {
        el.style.setProperty('display', 'none');
    } else {
        el.style.removeProperty('display');
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function applyHeaderWrapperMaxHeight(el: HTMLElement, value: number | null): void {
    if (value == null) {
        el.style.removeProperty('max-height');
    } else {
        el.style.setProperty('max-height', `${value}px`);
    }
    el.classList.toggle('ag-header-cell-comp-wrapper-limited-height', value != null);
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class HeaderGroupCellCtrl extends AbstractHeaderCellCtrl<
    IHeaderGroupCellComp,
    AgColumnGroup,
    GroupResizeFeature
> {
    private expandable: boolean;
    private displayName: string | null;
    private userCompDetails: UserCompDetails | undefined;
    private tooltipFeature: TooltipFeature | undefined;
    /** Tooltip supplied by a custom header component via `setTooltip`. */
    private componentTooltip: ComponentTooltip = {};
    private readonly headerCompGuard = new ComponentInstanceGuard();
    /** The features {@link wireLeafFeatures} wired for the leaves at `leavesVersion`, with their resize decision. */
    private leafBean: EmptyBean | undefined;
    private leavesVersion = 0;
    private leafResizable = false;
    private eResize: HTMLElement | null = null;
    private ariaAnnouncement?: string;
    /** Where `aria-colspan` goes: a header comp's own column header, else the cell. */
    private ariaEl: HTMLElement | null = null;
    /** The colspan last written to `ariaEl`; null for a new one. */
    private drawnAriaColSpan: number | null = null;

    public override wireComp(
        comp: IHeaderGroupCellComp,
        eGui: HTMLElement,
        eResize: HTMLElement,
        eHeaderCompWrapper: HTMLElement,
        compBean: BeanStub<any> | undefined
    ): void {
        const { column, beans } = this;
        const { colNames, rangeSvc } = beans;
        this.comp = comp;
        compBean = setupCompBean(this, compBean);
        // ahead of `setGui`, whose displayed-columns refresh writes `aria-colspan`
        this.ariaEl = eGui.querySelector<HTMLElement>('[role=columnheader]') ?? eGui;
        this.drawnAriaColSpan = null;
        this.setGui(eGui, compBean);
        this.setupPosition();

        this.displayName = colNames.getDisplayNameForColumnGroup(column, 'header');

        this.refreshHeaderStyles();
        this.addClasses();
        this.setupExpandable(compBean);
        this.setupTooltip();
        this.refreshAnnouncement();

        this.setupAutoHeight({
            wrapperElement: eHeaderCompWrapper,
            compBean,
        });

        this.setupUserComp(_getHeaderGroupCompDetails(this.beans.userCompFactory, this.createUserCompParams()));
        this.addHeaderMouseListeners(compBean, eHeaderCompWrapper);

        compBean.addManagedPropertyListener('groupHeaderHeight', this.refreshMaxHeaderHeight.bind(this));
        this.refreshMaxHeaderHeight();

        rangeSvc?.createRangeHighlightFeature(compBean, column, comp);
        this.eResize = eResize;
        this.wireLeafFeatures();
        compBean.addDestroyFunc(() => {
            this.leafBean = this.destroyBean(this.leafBean);
        });
        // a column update can make a kept leaf unmovable
        compBean.addManagedEventListeners({ newColumnsLoaded: this.onSuppressColMoveChange });

        compBean.createManagedBean(
            new ManagedFocusFeature(eGui, {
                shouldStopEventPropagation: this.shouldStopEventPropagation.bind(this),
                onTabKeyDown: () => undefined,
                handleKeyDown: this.handleKeyDown.bind(this),
                onFocusIn: this.onFocusIn.bind(this),
            })
        );

        compBean.addManagedPropertyListener('cellSelection', () => {
            this.refreshSelectableCss();
            this.refreshAnnouncement();
        });
        compBean.addManagedPropertyListener('suppressMovableColumns', this.onSuppressColMoveChange);
        this.addResizeAndMoveKeyboardListeners(compBean);
        // Make sure this is the last destroy func as it clears the gui and comp
        compBean.addDestroyFunc(() => {
            this.headerCompGuard.invalidate();
            this.clearComponentTooltip();
            this.userCompDetails = undefined;
            this.clearComponent();
        });
    }

    /** Wires what follows the group's leaf columns: their pin, moving and highlight listeners, hover and resize. */
    private wireLeafFeatures(): void {
        const { column, comp, eGui, eResize, beans } = this;
        const { colHover, colResize } = beans;
        const providedGroup = column.getProvidedColumnGroup();
        const leafCols = providedGroup.getLeafColumns();
        const leafBean = this.createBean(new EmptyBean());
        this.leafBean = leafBean;
        this.leavesVersion = providedGroup.leavesVersion;
        this.leafResizable = column.isResizable();

        this.addLeafColumnListeners(leafBean, leafCols);
        this.setupMovingCss(leafBean, leafCols);
        colHover?.createHoverFeature(leafBean, leafCols, eGui);
        if (colResize) {
            this.resizeFeature = leafBean.createManagedBean(colResize.createGroupResizeFeature(comp, eResize!, column));
        } else {
            comp.setResizableDisplayed(false);
        }
        this.addHighlightListeners(leafBean, leafCols);
    }

    /** Wires the leaf features again once a rebuild changed the group's leaf columns or whether they resize it. */
    private refreshLeafFeatures(): void {
        const { column, leafBean } = this;
        if (
            leafBean === undefined ||
            (column.getProvidedColumnGroup().leavesVersion === this.leavesVersion &&
                column.isResizable() === this.leafResizable)
        ) {
            return;
        }
        this.destroyBean(leafBean);
        this.wireLeafFeatures();
        this.onSuppressColMoveChange();
    }

    protected getHeaderClassParams(): HeaderClassParams {
        const { column, beans } = this;
        const colDef = column.getDefinition()!;

        return _addGridCommonParams(beans.gos, {
            colDef,
            columnGroup: column,
            floatingFilter: false,
        });
    }

    private refreshMaxHeaderHeight(): void {
        const { gos, comp } = this;

        const groupHeaderHeight = gos.get('groupHeaderHeight');

        if (groupHeaderHeight != null) {
            if (groupHeaderHeight === 0) {
                comp.setHeaderWrapperHidden(true);
            } else {
                comp.setHeaderWrapperMaxHeight(groupHeaderHeight);
            }
        } else {
            comp.setHeaderWrapperHidden(false);
            comp.setHeaderWrapperMaxHeight(null);
        }
    }

    private addLeafColumnListeners(compBean: BeanStub, leafCols: AgColumn[]): void {
        compBean.addManagedEventListeners({
            columnPinned: ({ columns }) => {
                // All fragments can be reused for different pinned sections when the group splits or merges.
                if (columns && leafCols.some((col) => columns.includes(col))) {
                    this.refreshHeaderStyles();
                }
            },
        });
    }

    private addHighlightListeners(compBean: BeanStub, columns: AgColumn[]): void {
        if (!this.beans.gos.get('suppressMoveWhenColumnDragging')) {
            return;
        }

        for (const column of columns) {
            compBean.addManagedListeners(column, {
                headerHighlightChanged: this.onLeafColumnHighlightChanged.bind(this, column),
            });
        }
    }

    private onLeafColumnHighlightChanged(column: AgColumn): void {
        const displayedColumns = this.column.getDisplayedLeafColumns();
        const isFirst = displayedColumns[0] === column;
        const isLast = _last(displayedColumns) === column;

        if (!isFirst && !isLast) {
            return;
        }

        const highlighted = column.getHighlighted();
        const isColumnMoveAtThisLevel = this.rowCtrl.getHeaderCellCtrls().some((ctrl) => {
            return ctrl.column.isMoving();
        });

        let beforeOn = false;
        let afterOn = false;

        if (isColumnMoveAtThisLevel) {
            const isRtl = this.beans.gos.get('enableRtl');
            const isHighlightAfter = highlighted === ColumnHighlightPosition.After;
            const isHighlightBefore = highlighted === ColumnHighlightPosition.Before;

            if (isFirst) {
                if (isRtl) {
                    afterOn = isHighlightAfter;
                } else {
                    beforeOn = isHighlightBefore;
                }
            }

            if (isLast) {
                if (isRtl) {
                    beforeOn = isHighlightBefore;
                } else {
                    afterOn = isHighlightAfter;
                }
            }
        }

        this.comp.toggleCss('ag-header-highlight-before', beforeOn);
        this.comp.toggleCss('ag-header-highlight-after', afterOn);
    }

    protected override onDisplayedColumnsChanged(): void {
        super.onDisplayedColumnsChanged();
        this.refreshLeafFeatures();
        const ariaEl = this.ariaEl;
        if (ariaEl === null) {
            return;
        }
        // hidden columns keep their aria slots, so the group spans from its first leaf's slot to its last's
        const column = this.column;
        const last = edgeLeafColumn(column, false, true);
        const colSpan = last ? last.ariaColIndex - column.ariaColIndex + 1 : 1;
        if (colSpan !== this.drawnAriaColSpan) {
            this.drawnAriaColSpan = colSpan;
            _setAriaColSpan(ariaEl, colSpan > 1 ? colSpan : undefined);
        }
    }

    protected override setWidth(width: number): void {
        super.setWidth(width);
        this.comp.toggleCss('ag-hidden', width === 0);
    }

    protected resizeHeader(delta: number, takeFromAdjacent: boolean): void {
        this.resizeFeature?.resizeByKey(delta, takeFromAdjacent); // optional: a component not set up yet has none (React 18)
    }

    public resizeLeafColumnsToFit(source: ColumnEventType): void {
        // check to avoid throwing when a component has not been setup yet (React 18)
        this.resizeFeature?.resizeLeafColumnsToFit(source);
    }

    private createUserCompParams(): IHeaderGroupParams {
        const beans = this.beans;
        const { gos, enterpriseMenuFactory } = beans;
        const columnGroup = this.column;
        const providedColumnGroup = columnGroup.getProvidedColumnGroup();
        const componentClaim = this.headerCompGuard.provisionalClaim();
        return _addGridCommonParams(gos, {
            displayName: this.displayName!,
            columnGroup,
            setExpanded: (expanded: boolean) => {
                _setColGroupOpen(this.beans, providedColumnGroup, expanded, 'gridInitializing');
            },
            setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => {
                gos.assertModuleRegistered('Tooltip', 3);
                if (componentClaim.isCurrent()) {
                    this.setComponentTooltip(value, shouldDisplayTooltip);
                }
            },
            showColumnMenu: (buttonElement, onClosedCallback) =>
                enterpriseMenuFactory?.showMenuAfterButtonClick(
                    providedColumnGroup,
                    buttonElement,
                    'columnMenu',
                    onClosedCallback,
                    { getEventSource: createHeaderMenuSource(beans, columnGroup, buttonElement) }
                ),
            showColumnMenuAfterMouseClick: (mouseEvent, onClosedCallback) =>
                enterpriseMenuFactory?.showMenuAfterMouseEvent(
                    providedColumnGroup,
                    mouseEvent,
                    'columnMenu',
                    onClosedCallback,
                    undefined,
                    createHeaderMenuSource(beans, columnGroup, mouseEvent.target as HTMLElement)
                ),
            eGridHeader: this.eGui,
        });
    }

    private setupUserComp(compDetails: UserCompDetails | undefined): void {
        if (compDetails) {
            // Adopting a new component supersedes every earlier claim; a kept component's claims stay live.
            this.headerCompGuard.supersede();
            this.userCompDetails = compDetails;
            this.comp.setUserCompDetails(compDetails);
        }
    }

    private addHeaderMouseListeners(compBean: BeanStub, eHeaderCompWrapper: HTMLElement): void {
        const {
            column,
            beans: { rangeSvc },
        } = this;

        const listener = (e: MouseEvent) => this.handleMouseOverChange(e.type === 'mouseenter');
        const clickListener = () =>
            this.dispatchColumnMouseEvent('columnHeaderClicked', column.getProvidedColumnGroup());
        const contextMenuListener = (event: MouseEvent) =>
            this.handleContextMenuMouseEvent(event, undefined, column.getProvidedColumnGroup());

        compBean.addManagedListeners(this.eGui, {
            mouseenter: listener,
            mouseleave: listener,
            click: clickListener,
            contextmenu: contextMenuListener,
        });

        this.refreshSelectableCss();
        const mouseListener = rangeSvc?.createHeaderGroupCellMouseListenerFeature(this.column, eHeaderCompWrapper);
        if (mouseListener) {
            compBean.createManagedBean(mouseListener);
        }
    }

    private refreshSelectableCss(): void {
        this.comp.toggleCss('ag-header-group-cell-selectable', _getEnableColumnSelection(this.gos));
    }

    private handleMouseOverChange(isMouseOver: boolean): void {
        this.eventSvc.dispatchEvent({
            type: isMouseOver ? 'columnHeaderMouseOver' : 'columnHeaderMouseLeave',
            column: this.column.getProvidedColumnGroup(),
        });
    }

    public getTooltipTextElement(): HTMLElement | undefined {
        const headerComp = this.comp?.getUserCompInstance();
        const compDetails = this.userCompDetails;
        if (
            !compDetails ||
            compDetails.componentFromFramework ||
            compDetails.componentClass !== headerComp?.constructor ||
            compDetails.params.innerHeaderGroupComponent
        ) {
            return undefined;
        }
        return (headerComp as AgColumnGroupHeader).getTooltipTextElement?.();
    }

    private setupTooltip(): void {
        this.tooltipFeature = this.beans.tooltipSvc?.setupHeaderGroupTooltip(
            this,
            this.tooltipFeature,
            () => this.componentTooltip
        );
    }

    private setComponentTooltip(value?: string, shouldDisplayTooltip?: () => boolean): void {
        this.componentTooltip = { value, shouldDisplay: shouldDisplayTooltip };
        this.tooltipFeature?.refreshTooltip();
    }

    private clearComponentTooltip(): void {
        this.componentTooltip = {};
    }

    private setupExpandable(compBean: BeanStub): void {
        const providedColGroup = this.column.getProvidedColumnGroup();

        this.refreshExpanded();

        const listener = this.refreshExpanded.bind(this);
        compBean.addManagedListeners(providedColGroup, {
            expandedChanged: listener,
            expandableChanged: listener,
            headerNameChanged: () => this.refreshDisplayName(),
        });
        const groupId = providedColGroup.groupId;
        compBean.addManagedEventListeners({
            // A group's headerValueGetter may read its columns' names, so column renames refresh it too.
            columnHeaderNameChanged: (event) => {
                if (event.column) {
                    this.refreshDisplayName();
                }
            },
            // a headerValueGetter may read pivot mode
            columnPivotModeChanged: () => {
                if (this.displayName === this.beans.colNames.getDisplayNameForColumnGroup(this.column, 'header')) {
                    return;
                }
                this.refreshDisplayName();
            },
            // Toggle the edit highlight in place (no header component recreation).
            columnHeaderEditHighlightChanged: (event) => {
                if (!event.groupId || event.groupId === groupId) {
                    this.refreshEditHighlight();
                }
            },
        });
        this.refreshEditHighlight();
    }

    private refreshEditHighlight(): void {
        this.comp.toggleCss(
            CSS_COLUMN_HEADER_EDIT_HIGHLIGHTED,
            !!this.beans.colHeaderEditSvc?.isHighlightedGroup(this.column.getProvidedColumnGroup())
        );
    }

    private refreshDisplayName(): void {
        const displayName = this.beans.colNames.getDisplayNameForColumnGroup(this.column, 'header');
        this.displayName = displayName;
        const dragSource = this.dragSource;
        if (dragSource) {
            dragSource.dragItemName = displayName;
        }
        const compDetails = _getHeaderGroupCompDetails(this.beans.userCompFactory, this.createUserCompParams());
        // refresh in place with the params init got; recreate only if it cannot
        if (!compDetails || !this.comp.getUserCompInstance()?.refresh?.(compDetails.params)) {
            this.clearComponentTooltip();
            this.setupUserComp(compDetails);
        }
        this.tooltipFeature?.refreshTooltip();
        this.refreshAnnouncement();
    }

    private refreshExpanded(): void {
        const { column } = this;
        this.expandable = column.isExpandable();
        const expanded = column.isExpanded();

        if (this.expandable) {
            this.comp.setAriaExpanded(expanded ? 'true' : 'false');
        } else {
            this.comp.setAriaExpanded(undefined);
        }

        this.refreshHeaderStyles();
        this.refreshAnnouncement();
    }

    private addClasses(): void {
        const { column } = this;
        const colGroupDef = column.getColGroupDef();
        const classes = _getHeaderClassesFromColDef(colGroupDef, this.beans, null, column);

        // having different classes below allows the style to not have a bottom border
        // on the group header, if no group is specified
        if (column.isPadding()) {
            classes.push('ag-header-group-cell-no-group');
            const leafCols = column.getLeafColumns();
            if (leafCols.every((col) => col.isSpanHeaderHeight())) {
                classes.push('ag-header-span-height');
            }
        } else {
            classes.push('ag-header-group-cell-with-group');
            if (colGroupDef?.wrapHeaderText) {
                classes.push('ag-header-cell-wrap-text');
            }
        }

        for (const c of classes) {
            this.comp.toggleCss(c, true);
        }
    }

    private setupMovingCss(compBean: BeanStub, leafColumns: AgColumn[]): void {
        const { column } = this;

        // function adds or removes the moving css, based on if the col is moving.
        // this is what makes the header go dark when it is been moved (gives impression to
        // user that the column was picked up).
        const listener = () => this.comp.toggleCss('ag-header-cell-moving', column.isMoving());

        for (const col of leafColumns) {
            compBean.addManagedListeners(col, { movingChanged: listener });
        }

        listener();
    }

    private readonly onSuppressColMoveChange = () => {
        if (!this.isAlive() || this.isSuppressMoving()) {
            this.removeDragSource();
        } else if (!this.dragSource) {
            this.setDragSource(this.eGui);
        }
    };

    private onFocusIn(e: FocusEvent) {
        if (!this.eGui.contains(e.relatedTarget as HTMLElement)) {
            this.focusThis();
            this.announceAriaDescription();
        }
    }

    protected override handleKeyDown(e: KeyboardEvent): void {
        super.handleKeyDown(e);

        const wrapperHasFocus = this.getWrapperHasFocus();

        if (!wrapperHasFocus) {
            return;
        }

        const { column, expandable, gos, beans } = this;
        const enableColumnSelection = _getEnableColumnSelection(gos);

        if (e.key != KeyCode.ENTER) {
            return;
        }

        if (enableColumnSelection && !e.altKey) {
            beans.rangeSvc?.handleColumnSelection(column, e);
        } else if (expandable) {
            const newExpandedValue = !column.isExpanded();
            const providedColumnGroup = column.getProvidedColumnGroup();
            _setColGroupOpen(beans, providedColumnGroup, newExpandedValue, 'uiColumnExpanded');

            if (!column.isEmptyGroup()) {
                return;
            }

            const nextGroup = providedColumnGroup.displayInstances?.find((group) => !group.isEmptyGroup());
            if (nextGroup) {
                beans.focusSvc.focusHeaderPosition({
                    headerPosition: { headerRowIndex: providedColumnGroup.getLevel(), column: nextGroup },
                });
            }
        }
    }

    private refreshAnnouncement(): void {
        let description: string | undefined;
        const { gos, expandable } = this;
        const enableColumnSelection = _getEnableColumnSelection(gos);
        const translate = this.getLocaleTextFunc();

        if (enableColumnSelection && expandable) {
            description = translate(
                'ariaColumnGroupCellSelectionAndExpansion',
                'Press Enter to toggle selection for all visible cells in this column group. Press ALT ENTER to expand or collapse this column group'
            );
        } else if (enableColumnSelection) {
            description = translate(
                'ariaColumnGroupCellSelection',
                'Press Enter to toggle selection for all visible cells in this column group'
            );
        } else if (expandable) {
            description = translate('ariaColumnGroupExpansion', 'Press ENTER to expand or collapse this column group');
        }

        this.ariaAnnouncement = description;
    }

    private announceAriaDescription(): void {
        const { beans, eGui, ariaAnnouncement } = this;
        if (!ariaAnnouncement || !eGui.contains(_getActiveDomElement(beans))) {
            return;
        }

        beans.ariaAnnounce?.announceValue(ariaAnnouncement, 'columnHeader');
    }

    // a kept header follows its leaves' movability through onSuppressColMoveChange, and its name in refreshDisplayName
    public setDragSource(eHeaderGroup: HTMLElement): void {
        if (!this.isAlive() || this.isSuppressMoving()) {
            return;
        }

        this.removeDragSource();

        if (!eHeaderGroup) {
            return;
        }

        this.dragSource =
            this.beans.colMoves?.setDragSourceForHeader(eHeaderGroup, this.column, this.displayName) ?? null;
    }

    private isSuppressMoving(): boolean {
        // if any child is fixed, then don't allow moving
        return (
            this.gos.get('suppressMovableColumns') ||
            this.column.getLeafColumns().some((column) => column.colDef.suppressMovable || column.colDef.lockPosition)
        );
    }

    public override destroy(): void {
        this.tooltipFeature = this.destroyBean(this.tooltipFeature);
        super.destroy();
    }
}
