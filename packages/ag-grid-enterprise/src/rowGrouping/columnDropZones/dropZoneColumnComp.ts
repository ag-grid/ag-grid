import { RefPlaceholder, _addManagedElementListeners, _translateTokens } from 'ag-stack';

import type {
    AgColumn,
    ColAggFunc,
    DragAndDropIcon,
    DragItem,
    DropTarget,
    HeaderTooltipCallbackParams,
    ResolvedTooltip,
    SortDef,
    SortDirection,
    SortIndicatorComp,
    TooltipLocation,
} from 'ag-grid-community';
import {
    Component,
    DragSourceType,
    KeyCode,
    _createElement,
    _resolveHeaderTooltip,
    _resolvePivotSort,
} from 'ag-grid-community';

import { _getAggFuncColumnName } from '../../aggregation/aggColumnNameService';
import type { ColumnToolPanelChildParams } from '../../columnToolPanel/columnToolPanel';
import { isDeferredMode, refreshDeferredToolPanelUi } from '../../columnToolPanel/toolPanelDeferredUiUtils';
import { ColumnIndicatorIconsFeature } from '../../widgets/columnIndicatorIconsFeature';
import { PillDragComp } from '../../widgets/pillDragComp';
import { VirtualList } from '../../widgets/virtualList';
import { isRowGroupColLocked } from '../rowGroupingUtils';
import type { TDropZone } from './baseDropZonePanel';

export class DropZoneColumnComp extends PillDragComp<AgColumn> {
    private readonly eSortIndicator: SortIndicatorComp = RefPlaceholder;
    private readonly deferApply: boolean;

    private displayName: string | null;
    private popupShowing = false;

    constructor(
        private readonly column: AgColumn,
        dragSourceDropTarget: DropTarget,
        ghost: boolean,
        private readonly dropZonePurpose: TDropZone,
        horizontal: boolean,
        private readonly updateParams?: ColumnToolPanelChildParams
    ) {
        super(dragSourceDropTarget, ghost, horizontal);
        this.deferApply = isDeferredMode(updateParams);
    }

    public override postConstruct(): void {
        const { sortSvc, colNames } = this.beans;
        this.template = {
            tag: 'span',
            role: 'option',
            children: [
                {
                    tag: 'span',
                    ref: 'eDragHandle',
                    cls: 'ag-drag-handle ag-column-drop-cell-drag-handle',
                    role: 'presentation',
                },
                { tag: 'span', ref: 'eText', cls: 'ag-column-drop-cell-text', attrs: { 'aria-hidden': 'true' } },
                sortSvc ? { tag: 'ag-sort-indicator', ref: 'eSortIndicator' } : undefined,
                { tag: 'span', ref: 'eButton', cls: 'ag-column-drop-cell-button', role: 'presentation' },
            ],
        };
        if (sortSvc) {
            this.agComponents = [sortSvc.SortIndicatorSelector];
        }

        this.displayName = colNames.getDisplayNameForColumn(this.column, 'columnDrop');

        super.postConstruct();

        this.createManagedBean(new ColumnIndicatorIconsFeature(this.column, this.eText));

        if (this.deferApply) {
            this.eDragHandle.dataset.columnToolPanelDeferred = '';
        }

        // A rename leaves the drop zone's column lists unchanged, so the panel won't rebuild this pill.
        this.addManagedListeners(this.column, {
            headerNameChanged: () => {
                this.displayName = colNames.getDisplayNameForColumn(this.column, 'columnDrop');
                this.refreshDisplay();
            },
        });

        if (sortSvc) {
            this.setupSort();

            this.addManagedEventListeners({
                sortChanged: () => {
                    this.setupAria();
                },
            });
        }

        if (this.isGroupingZone()) {
            this.addManagedPropertyListener('groupLockGroupColumns', () => {
                this.refreshRemove();
                this.refreshDraggable();
                this.setupAria();
            });
        }
    }

    public getItem(): AgColumn {
        return this.column;
    }

    protected getDisplayName(): string {
        return this.displayName!;
    }

    protected getTooltip(params: HeaderTooltipCallbackParams): ResolvedTooltip {
        return _resolveHeaderTooltip(this.gos, params);
    }

    protected override getTooltipLocation(): TooltipLocation {
        switch (this.dropZonePurpose) {
            case 'rowGroup':
                return 'rowGroupColumnsList';
            case 'pivot':
                return 'pivotColumnsList';
            case 'aggregation':
                return 'valueColumnsList';
        }
    }

    protected override getTooltipParams() {
        return {
            colDef: this.column.colDef,
            column: this.column,
            valueFormatted: this.getDisplayValue(),
        };
    }

    protected override addAdditionalAriaInstructions(
        ariaInstructions: string[],
        translate: (key: string, defaultValue: string) => string
    ): void {
        const isFunctionsReadOnly = this.gos.get('functionsReadOnly');
        if (this.isAggregationZone() && !isFunctionsReadOnly) {
            const aggregationMenuAria = translate(
                'ariaDropZoneColumnValueItemDescription',
                'Press ENTER to change the aggregation type'
            );
            ariaInstructions.push(aggregationMenuAria);
        }

        const isSortable = this.column.isSortable();
        const isGroupSortable = isSortable && this.isGroupingZone() && !this.gos.get('rowGroupPanelSuppressSort');
        const isPivotSortable = isSortable && this.isPivotZone() && !this.gos.get('pivotPanelSuppressSort');
        if (isGroupSortable || isPivotSortable) {
            const sortProgressAria = translate('ariaDropZoneColumnGroupItemDescription', 'Press ENTER to sort');
            ariaInstructions.push(sortProgressAria);
        }

        super.addAdditionalAriaInstructions(ariaInstructions, translate);
    }

    public override isMovable(): boolean {
        if (!this.isDraggable() || !this.column.primary) {
            return false;
        }
        switch (this.dropZonePurpose) {
            case 'rowGroup':
                return this.column.isAllowRowGroup();
            case 'pivot':
                return this.column.isAllowPivot();
            case 'aggregation':
                return this.column.isAllowValue();
        }
    }

    protected override isDraggable(): boolean {
        return this.isEditable();
    }

    protected override isRemovable(): boolean {
        return this.isEditable();
    }

    /** Whether the chip can be moved or removed: not under `functionsReadOnly` and not a locked group column. */
    public isEditable(): boolean {
        return !this.isGroupingAndLocked() && !this.gos.get('functionsReadOnly');
    }

    /** The sort direction the chip's sort indicator shows: the pivot sort on Column Labels chips, else the sort. */
    public getSortDirection(): SortDirection {
        if (this.isPivotZone()) {
            return this.getPivotSortDefOverride()?.direction ?? null;
        }
        return this.getCurrentSortDirection(this.column);
    }

    protected getAriaDisplayName(): string {
        const translate = this.getLocaleTextFunc();

        const { name, aggFuncName } = this.getColumnAndAggFuncName();
        const aggSeparator = translate('ariaDropZoneColumnComponentAggFuncSeparator', ' of ');
        const sortDirection = {
            asc: translate('ariaDropZoneColumnComponentSortAscending', 'ascending'),
            desc: translate('ariaDropZoneColumnComponentSortDescending', 'descending'),
        };
        const columnSort = this.getCurrentSortDirection(this.column);
        const isGroupSortShown = this.isGroupingZone() && !this.gos.get('rowGroupPanelSuppressSort');
        // Built from the existing separator so a localeText without this key reads as before.
        const label = aggFuncName
            ? _translateTokens(translate, 'ariaDropZoneColumnAggFunc', `\${aggFunc}${aggSeparator}\${column}`, {
                  aggFunc: aggFuncName,
                  column: name,
              })
            : name;
        const isSortShown = isGroupSortShown || (this.isAggregationZone() && this.isValueSortShown());
        const sort = isSortShown && columnSort ? sortDirection[columnSort] : null;
        return sort
            ? _translateTokens(translate, 'ariaDropZoneColumnSorted', '${column}, ${sort}', { column: label, sort })
            : label;
    }

    private getColumnAndAggFuncName(): { name: string; aggFuncName: string } {
        const name = this.displayName as string;
        let aggFuncName: string = '';

        if (this.isAggregationZone()) {
            const aggFunc = this.beans.columnStateUpdateStrategy.getColumnAggFunc(this.deferApply, this.column);
            // if aggFunc is a string, we can use it, but if it's a function, then we swap with 'func'
            const aggFuncString = typeof aggFunc === 'string' ? aggFunc : 'agg';
            const localeTextFunc = this.getLocaleTextFunc();
            aggFuncName = localeTextFunc(aggFuncString, aggFuncString);
        }

        return { name, aggFuncName };
    }

    private setupSort(): void {
        if (!this.column.isSortable()) {
            return;
        }
        if (this.isGroupingZone()) {
            this.setupGroupSort();
        } else if (this.isPivotZone()) {
            this.setupPivotSort();
        } else if (this.isAggregationZone() && this.isValueSortShown()) {
            // Not `bindSort`: click and ENTER on a Values chip open the aggregation function popup.
            this.eSortIndicator.setupSort(
                this.column,
                true,
                this.getSortDefOverride.bind(this),
                this.getTooltipLocation()
            );
        }
    }

    private isValueSortShown(): boolean {
        const { sortSvc, columnStateUpdateStrategy } = this.beans;
        return !!sortSvc && this.column.isSortable() && !columnStateUpdateStrategy.getPivotMode(this.deferApply);
    }

    private setupGroupSort(): void {
        if (this.gos.get('rowGroupPanelSuppressSort')) {
            return;
        }
        this.bindSort(this.getSortDefOverride.bind(this), (column, event) =>
            this.beans.columnStateUpdateStrategy.progressSortFromEvent(this.deferApply, column, event)
        );
    }

    private setupPivotSort(): void {
        if (this.gos.get('pivotPanelSuppressSort')) {
            return;
        }
        this.bindSort(this.getPivotSortDefOverride.bind(this), (column) =>
            this.beans.columnStateUpdateStrategy.progressPivotSortFromEvent(this.deferApply, column)
        );
        // What an unset pivotSort displays depends on whether the pivot result columns are application-supplied,
        // which `setPivotResultColumns` can change while this pill lives.
        this.addManagedEventListeners({
            gridColumnsChanged: () => {
                this.eSortIndicator.refresh();
                this.setupAria();
            },
        });
    }

    private bindSort(
        override: () => SortDef | null | undefined,
        progress: (column: AgColumn, event: MouseEvent | KeyboardEvent) => void
    ): void {
        const { column, eSortIndicator } = this;
        eSortIndicator.setupSort(column, true, override, this.getTooltipLocation());

        const performSort = (event: MouseEvent | KeyboardEvent) => {
            event.preventDefault();
            progress(column, event);
            // In synchronous mode, the strategy dispatches events that can destroy this component, nulling this.column
            if (!this.column) {
                return;
            }
            eSortIndicator.refresh();
            this.setupAria();
            refreshDeferredToolPanelUi(this.beans, this.updateParams);
        };

        this.addGuiEventListener('click', performSort);
        this.addGuiEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === KeyCode.ENTER) {
                performSort(e);
            }
        });
    }

    private getCurrentSortDirection(column: AgColumn): SortDirection {
        return this.beans.columnStateUpdateStrategy.getSortDef(this.deferApply, column)?.direction ?? null;
    }

    private getSortDefOverride(): SortDef | null | undefined {
        if (!this.deferApply) {
            return undefined;
        }

        return this.beans.columnStateUpdateStrategy.getSortDef(this.deferApply, this.column);
    }

    // Pivot sort is isolated from the column's own sort: `null` is an explicit "no sort" and shows no icon,
    // and the unset default resolves via `_resolvePivotSort`. Never falls back to the column's sort.
    private getPivotSortDefOverride(): SortDef | null {
        const beans = this.beans;
        const direction = _resolvePivotSort(
            beans,
            beans.columnStateUpdateStrategy.getPivotSort(this.deferApply, this.column)
        );
        if (direction === null) {
            return null;
        }
        return { type: 'default', direction };
    }

    protected override getDefaultIconName(): DragAndDropIcon {
        return 'hide';
    }

    protected createGetDragItem(): () => DragItem {
        const { column } = this;
        return () => {
            const visibleState: { [key: string]: boolean } = {};
            visibleState[column.getId()] = column.isVisible();
            return {
                columns: [column],
                visibleState: visibleState,
            };
        };
    }

    protected override setupComponents(): void {
        super.setupComponents();

        if (this.isAggregationZone() && !this.gos.get('functionsReadOnly')) {
            this.addGuiEventListener('click', this.onShowAggFuncSelection.bind(this));
        }
    }

    protected override onKeyDown(e: KeyboardEvent): void {
        super.onKeyDown(e);

        const isEnter = e.key === KeyCode.ENTER;
        if (isEnter && this.isAggregationZone() && !this.gos.get('functionsReadOnly')) {
            e.preventDefault();
            this.onShowAggFuncSelection();
        }
    }

    protected override getDisplayValue(): string {
        const { name, aggFuncName } = this.getColumnAndAggFuncName();
        return this.isAggregationZone() ? _getAggFuncColumnName(this.getLocaleTextFunc(), aggFuncName, name) : name;
    }

    private onShowAggFuncSelection(): void {
        if (this.popupShowing) {
            return;
        }

        this.popupShowing = true;

        const { aggFuncSvc, popupSvc } = this.beans;

        const virtualList = new VirtualList({ cssIdentifier: 'select-agg-func' });
        const rows = aggFuncSvc!.getFuncNames(this.column);
        const eGui = this.getGui();
        const virtualListGui = virtualList.getGui();

        virtualList.setModel({
            getRow: function (index: number) {
                return rows[index];
            },
            getRowCount: function () {
                return rows.length;
            },
        });

        this.createBean(virtualList);

        const ePopup = _createElement({ tag: 'div', cls: 'ag-select-agg-func-popup' });
        ePopup.style.top = '0px';
        ePopup.style.left = '0px';
        ePopup.appendChild(virtualListGui);
        ePopup.style.width = `${eGui.clientWidth}px`;

        const [focusoutListener] = _addManagedElementListeners(this, ePopup, {
            focusout: (e: FocusEvent) => {
                if (!ePopup.contains(e.relatedTarget as HTMLElement) && addPopupRes) {
                    addPopupRes.hideFunc();
                }
            },
        });

        const popupHiddenFunc = (callbackEvent?: KeyboardEvent) => {
            this.destroyBean(virtualList);
            this.popupShowing = false;

            if (callbackEvent?.key === 'Escape') {
                eGui.focus();
            }

            if (focusoutListener) {
                focusoutListener();
            }
        };

        const translate = this.getLocaleTextFunc();

        const addPopupRes = popupSvc!.addPopup({
            modal: true,
            eChild: ePopup,
            closeOnEsc: true,
            closedCallback: popupHiddenFunc,
            ariaLabel: translate('ariaLabelAggregationFunction', 'Aggregation Function'),
        });

        if (addPopupRes) {
            virtualList.setComponentCreator(this.createAggSelect.bind(this, addPopupRes.hideFunc));
        }

        virtualList.addGuiEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === KeyCode.ENTER || e.key === KeyCode.SPACE) {
                const row = virtualList.getLastFocusedRow();

                if (row == null) {
                    return;
                }

                const comp = virtualList.getComponentAt(row) as AggItemComp;

                if (comp) {
                    comp.selectItem();
                }
            }
        });

        popupSvc!.positionPopupByComponent({
            type: 'aggFuncSelect',
            eventSource: eGui,
            ePopup: ePopup,
            keepWithinBounds: true,
            additionalParams: {
                column: this.column,
            },
            position: 'under',
        });

        virtualList.refresh();

        const currentAggFunc = this.beans.columnStateUpdateStrategy.getColumnAggFunc(this.deferApply, this.column);
        let rowToFocus = rows.findIndex((r) => r === currentAggFunc);
        if (rowToFocus === -1) {
            rowToFocus = 0;
        }

        virtualList.focusRow(rowToFocus);
    }

    private createAggSelect(hidePopup: () => void, value: ColAggFunc): Component {
        const itemSelected = () => {
            hidePopup();
            this.getGui().focus();
            this.beans.columnStateUpdateStrategy.setColumnAggFunc(
                this.deferApply,
                this.column,
                value,
                'toolPanelDragAndDrop'
            );
            // In synchronous mode, setColumnAggFunc dispatches events that can destroy this component, nulling this.column
            if (this.column) {
                this.refreshDisplay();
            }
            refreshDeferredToolPanelUi(this.beans, this.updateParams);
        };

        const localeTextFunc = this.getLocaleTextFunc();
        const aggFuncString = (value || '').toString();
        const aggFuncStringTranslated = localeTextFunc(aggFuncString, aggFuncString);
        const comp = new AggItemComp(itemSelected, aggFuncStringTranslated);

        return comp;
    }

    private isGroupingAndLocked(): boolean {
        return (
            this.isGroupingZone() &&
            isRowGroupColLocked(
                this.column,
                this.beans,
                this.beans.columnStateUpdateStrategy.getRowGroupColumns(this.deferApply)
            )
        );
    }

    private isAggregationZone() {
        return this.dropZonePurpose === 'aggregation';
    }

    private isGroupingZone() {
        return this.dropZonePurpose === 'rowGroup';
    }

    private isPivotZone() {
        return this.dropZonePurpose === 'pivot';
    }

    protected getDragSourceType(): DragSourceType {
        return DragSourceType.ToolPanel;
    }

    public override destroy(): void {
        super.destroy();
        (this.column as any) = null;
    }
}

class AggItemComp extends Component {
    public selectItem: () => void;

    constructor(itemSelected: () => void, value: string) {
        super({ tag: 'div', cls: 'ag-select-agg-func-item', children: value });
        this.selectItem = itemSelected;
        this.addGuiEventListener('click', this.selectItem);
    }
}
