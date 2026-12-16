import type { IComponent, ITooltipFeature } from 'ag-stack';
import { RefPlaceholder, _addManagedElementListeners, _exists, _setDisplayed, _toString } from 'ag-stack';

import { _setColGroupOpen } from '../../../columns/columnGroups/columnGroupState';
import { _getInnerHeaderGroupCompDetails } from '../../../components/framework/userCompUtils';
import type { UserComponentFactory } from '../../../components/framework/userComponentFactory';
import type { AgColumnGroup } from '../../../entities/agColumnGroup';
import type { ColumnGroup } from '../../../interfaces/iColumn';
import type { AgGridCommon } from '../../../interfaces/iCommon';
import type { ElementParams } from '../../../utils/element';
import { _isStopPropagationForAgGrid, _stopPropagationForAgGrid } from '../../../utils/gridEvent';
import type { IconName } from '../../../utils/icon';
import { _createIconNoSpan } from '../../../utils/icon';
import { Component } from '../../../widgets/component';
import { GroupStickyLabelFeature } from './groupStickyLabelFeature';

/** To type the options you set in `colGroupDef.headerGroupComponentParams` for the provided header group, use `HeaderGroupUserParams`. */
export interface IHeaderGroupParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /** The column group the header is for. */
    columnGroup: ColumnGroup;
    /**
     * The text label to render.
     * If the column is using a headerValueGetter, the displayName will take this into account.
     */
    displayName: string;
    /** Opens / closes the column group */
    setExpanded: (expanded: boolean) => void;
    /**
     * Sets a tooltip to the main element of this component.
     * @param value The value to be displayed by the tooltip
     * @param shouldDisplayTooltip A function returning a boolean that allows the tooltip to be displayed conditionally.
     */
    setTooltip: (value: string, shouldDisplayTooltip?: () => boolean) => void;
    /**
     * Callback to request the grid to show the column menu.
     * Pass in an html element to have the
     * grid position the menu over the element.
     * If provided, the grid will call `onClosedCallback` when the menu is closed.
     * Note that this only works with the new column menu.
     */
    showColumnMenu: (source: HTMLElement, onClosedCallback?: () => void) => void;
    /**
     * Callback to request the grid to show the column menu.
     * Similar to `showColumnMenu`, but will position the menu next to the provided `mouseEvent`.
     * If provided, the grid will call `onClosedCallback` when the menu is closed.
     * Note that this only works with the new column menu.
     */
    showColumnMenuAfterMouseClick: (mouseEvent: MouseEvent | Touch, onClosedCallback?: () => void) => void;

    /** The component to use for inside the header group (replaces the text value and leaves the remainder of the Grid's original component). */
    innerHeaderGroupComponent?: any;
    /** Additional params to customise to the `innerHeaderGroupComponent`. */
    innerHeaderGroupComponentParams?: any;
    /**
     * The header the grid provides.
     * The custom group header component is a child of the grid provided header.
     * The grid's header component is what contains the grid managed functionality such as resizing, keyboard navigation etc.
     * This is provided should you want to make changes to this cell,
     * eg add ARIA tags, or add keyboard event listener (as focus goes here when navigating to the header).
     */
    eGridHeader: HTMLElement;
}

/**
 * Options for the provided header group component that you set in `colGroupDef.headerGroupComponentParams`.
 * A custom `innerHeaderGroupComponent` receives these merged with the grid-supplied fields, as `IHeaderGroupParams`.
 */
export interface HeaderGroupUserParams {
    /** The component to use for inside the header group (replaces the text value and leaves the remainder of the Grid's original component). */
    innerHeaderGroupComponent?: any;
    /** Additional params to customise to the `innerHeaderGroupComponent`. */
    innerHeaderGroupComponentParams?: any;
}

export interface IHeaderGroup<TData = any, TContext = any> {
    /**
     * Optional: update the component in place instead of recreating it (e.g. when the group header name
     * is edited). Return `true` if the update was handled, `false` to have the grid recreate the component.
     */
    refresh?(params: IHeaderGroupParams<TData, TContext>): boolean;
}

export interface IHeaderGroupComp<TData = any, TContext = any>
    extends IHeaderGroup<TData, TContext>, IComponent<IHeaderGroupParams<TData, TContext>> {}

export interface IInnerHeaderGroupComponent<
    TData = any,
    TContext = any,
    TParams extends Readonly<IHeaderGroupParams<TData, TContext>> = IHeaderGroupParams<TData, TContext>,
>
    extends IComponent<TParams>, IHeaderGroup<TData, TContext> {}

const HeaderGroupCompElement: ElementParams = {
    tag: 'div',
    cls: 'ag-header-group-cell-label',
    role: 'presentation',
    children: [
        { tag: 'span', ref: 'agLabel', cls: 'ag-header-group-text', role: 'presentation' },
        { tag: 'span', ref: 'agOpened', cls: `ag-header-icon ag-header-expand-icon ag-header-expand-icon-expanded` },
        { tag: 'span', ref: 'agClosed', cls: `ag-header-icon ag-header-expand-icon ag-header-expand-icon-collapsed` },
    ],
};

export class AgColumnGroupHeader extends Component implements IHeaderGroupComp {
    public params: IHeaderGroupParams;

    private readonly agOpened: HTMLElement = RefPlaceholder;
    private readonly agClosed: HTMLElement = RefPlaceholder;
    private readonly agLabel: HTMLElement = RefPlaceholder;

    private innerHeaderGroupComponent: IInnerHeaderGroupComponent | undefined;
    private innerHeaderGroupComponentClass: unknown;
    private isLoadingInnerComponent: boolean = false;
    private expandTooltips?: ITooltipFeature[];
    private tooltipExpanded?: boolean;

    constructor() {
        super(HeaderGroupCompElement);
    }

    public getTooltipTextElement(): HTMLElement | undefined {
        return this.innerHeaderGroupComponent || this.isLoadingInnerComponent ? undefined : this.agLabel;
    }

    public init(params: IHeaderGroupParams): void {
        const { userCompFactory, touchSvc } = this.beans;
        this.params = params;

        this.checkWarnings();
        this.workOutInnerHeaderGroupComponent(userCompFactory, params);
        this.setupLabel(params);
        this.addGroupExpandIcon(params);
        this.setupExpandIcons();
        touchSvc?.setupForHeaderGroup(this);
    }

    public refresh(params: IHeaderGroupParams): boolean {
        const innerHeaderGroupComponent = this.innerHeaderGroupComponent;
        // resolved as init resolves it; one still loading, added, removed, swapped or not refreshed is recreated
        const details = _getInnerHeaderGroupCompDetails(this.beans.userCompFactory, params, params);
        if (
            this.isLoadingInnerComponent ||
            details?.componentClass !== this.innerHeaderGroupComponentClass ||
            (innerHeaderGroupComponent && !innerHeaderGroupComponent.refresh?.(details!.params))
        ) {
            return false;
        }
        this.params = params;
        if (!innerHeaderGroupComponent) {
            this.agLabel.textContent = _toString(params.displayName) ?? '';
        }
        return true;
    }

    private checkWarnings(): void {
        const paramsAny = this.params as any;

        if (paramsAny.template) {
            this.beans.log.warn(89);
        }
    }

    private workOutInnerHeaderGroupComponent(userCompFactory: UserComponentFactory, params: IHeaderGroupParams): void {
        const userCompDetails = _getInnerHeaderGroupCompDetails(userCompFactory, params, params);

        if (!userCompDetails) {
            return;
        }

        this.innerHeaderGroupComponentClass = userCompDetails.componentClass;
        this.isLoadingInnerComponent = true;
        userCompDetails.newAgStackInstance().then((comp) => {
            this.isLoadingInnerComponent = false;
            if (!comp) {
                return;
            }

            if (this.isAlive()) {
                this.innerHeaderGroupComponent = comp;
                this.agLabel.appendChild(comp.getGui());
            } else {
                this.destroyBean(comp);
            }
        });
    }

    private setupExpandIcons(): void {
        const {
            agOpened,
            agClosed,
            params: { columnGroup },
        } = this;
        this.addInIcon('columnGroupOpened', agOpened);
        this.addInIcon('columnGroupClosed', agClosed);

        const expandAction = (event: MouseEvent) => {
            if (_isStopPropagationForAgGrid(event)) {
                return;
            }

            const newExpandedValue = !columnGroup.isExpanded();
            _setColGroupOpen(
                this.beans,
                (columnGroup as AgColumnGroup).getProvidedColumnGroup(),
                newExpandedValue,
                'uiColumnExpanded'
            );
        };

        this.addTouchAndClickListeners(agClosed, expandAction);
        this.addTouchAndClickListeners(agOpened, expandAction);

        const stopPropagationAction = (event: MouseEvent) => {
            _stopPropagationForAgGrid(event);
        };

        // adding stopPropagation to the double click for the icons prevents double click action happening
        // when the icons are clicked. if the icons are double clicked, then the groups should open and
        // then close again straight away. if we also listened to double click, then the group would open,
        // close, then open, which is not what we want. double click should only action if the user double
        // clicks outside of the icons.
        _addManagedElementListeners(this, agClosed, { dblclick: stopPropagationAction });
        _addManagedElementListeners(this, agOpened, { dblclick: stopPropagationAction });

        _addManagedElementListeners(this, this.getGui(), { dblclick: expandAction });

        this.updateIconVisibility();
        for (const { element, expanded, key, defaultValue } of [
            { element: agOpened, expanded: true, key: 'tooltipCollapseGroup', defaultValue: 'Collapse column group' },
            { element: agClosed, expanded: false, key: 'tooltipExpandGroup', defaultValue: 'Expand column group' },
        ]) {
            const tooltip = this.addTooltip({
                control: 'groupExpand',
                getGui: () => element,
                getLocation: () => 'headerGroup',
                getTooltip: () => ({
                    value: this.tooltipExpanded === expanded ? this.getLocaleTextFunc()(key, defaultValue) : undefined,
                    params: { column: this.params.columnGroup },
                }),
            });
            if (tooltip) {
                this.expandTooltips ??= [];
                this.expandTooltips.push(tooltip);
            }
        }

        const providedColumnGroup = columnGroup.getProvidedColumnGroup();
        const updateIcon = this.updateIconVisibility.bind(this);
        this.addManagedListeners(providedColumnGroup, {
            expandedChanged: updateIcon,
            expandableChanged: updateIcon,
        });
    }

    private addTouchAndClickListeners(eElement: HTMLElement, action: (event: MouseEvent) => void): void {
        this.beans.touchSvc?.setupForHeaderGroupElement(this, eElement, action);
        _addManagedElementListeners(this, eElement, { click: action });
    }

    private updateIconVisibility(): void {
        const {
            agOpened,
            agClosed,
            params: { columnGroup },
        } = this;
        const expanded = columnGroup.isExpandable() ? columnGroup.isExpanded() : undefined;
        _setDisplayed(agOpened, expanded === true);
        _setDisplayed(agClosed, expanded === false);
        if (this.tooltipExpanded !== expanded) {
            this.tooltipExpanded = expanded;
            for (const tooltip of this.expandTooltips ?? []) {
                tooltip.attemptToHideTooltip();
                tooltip.refreshTooltip();
            }
        }
    }

    private addInIcon(iconName: IconName, element: HTMLElement): void {
        const eIcon = _createIconNoSpan(iconName, this.beans, null);
        if (eIcon) {
            element.appendChild(eIcon);
        }
    }

    private addGroupExpandIcon(params: IHeaderGroupParams) {
        if (!params.columnGroup.isExpandable()) {
            const { agOpened, agClosed } = this;
            _setDisplayed(agOpened, false);
            _setDisplayed(agClosed, false);
        }
    }

    private setupLabel(params: IHeaderGroupParams): void {
        // no renderer, default text render
        const { displayName, columnGroup } = params;
        const { innerHeaderGroupComponent, isLoadingInnerComponent } = this;

        const hasInnerComponent = innerHeaderGroupComponent ?? isLoadingInnerComponent;

        if (_exists(displayName) && !hasInnerComponent) {
            this.agLabel.textContent = _toString(displayName);
        }

        if (!columnGroup.getColGroupDef()?.suppressStickyLabel) {
            this.createManagedBean(new GroupStickyLabelFeature(this.getGui(), columnGroup as AgColumnGroup));
        }
    }

    public override destroy(): void {
        super.destroy();

        if (this.innerHeaderGroupComponent) {
            this.destroyBean(this.innerHeaderGroupComponent);
            this.innerHeaderGroupComponent = undefined;
        }
    }
}
