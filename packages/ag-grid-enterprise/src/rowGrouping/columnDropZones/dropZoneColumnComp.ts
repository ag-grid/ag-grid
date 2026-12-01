import type { ITooltipFeature } from 'ag-stack';
import { RefPlaceholder, _translateTokens } from 'ag-stack';

import type {
    AgColumn,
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
    DragSourceType,
    KeyCode,
    _createIconNoSpan,
    _isLegacyMenuEnabled,
    _resolveHeaderTooltip,
    _resolvePivotSort,
} from 'ag-grid-community';

import { _getAggFuncColumnName } from '../../aggregation/aggColumnNameService';
import type { ColumnToolPanelChildParams } from '../../columnToolPanel/columnToolPanel';
import { isDeferredMode, refreshDeferredToolPanelUi } from '../../columnToolPanel/toolPanelDeferredUiUtils';
import { PillDragComp } from '../../widgets/pillDragComp';
import { isRowGroupColLocked } from '../rowGroupingUtils';
import type { TDropZone } from './baseDropZonePanel';

const OPEN_MENU_CLASS = 'ag-has-menu-open';

export class DropZoneColumnComp extends PillDragComp<AgColumn> {
    private readonly eSortIndicator: SortIndicatorComp = RefPlaceholder;
    private readonly eMenuButton?: HTMLElement = RefPlaceholder;
    private menuButtonTooltip?: ITooltipFeature;
    private readonly deferApply: boolean;

    private displayName: string | null;

    constructor(
        private readonly column: AgColumn,
        dragSourceDropTarget: DropTarget,
        private readonly isGhost: boolean,
        private readonly dropZonePurpose: TDropZone,
        horizontal: boolean,
        private readonly updateParams?: ColumnToolPanelChildParams
    ) {
        super(dragSourceDropTarget, isGhost, horizontal);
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
                this.isGhost
                    ? undefined
                    : {
                          tag: 'span',
                          ref: 'eMenuButton',
                          cls: 'ag-column-drop-cell-menu-button',
                          attrs: { 'aria-hidden': 'true' },
                      },
            ],
        };
        if (sortSvc) {
            this.agComponents = [sortSvc.SortIndicatorSelector];
        }

        this.displayName = colNames.getDisplayNameForColumn(this.column, 'columnDrop');

        super.postConstruct();

        if (this.deferApply) {
            this.eDragHandle.dataset.columnToolPanelDeferred = '';
        }

        this.setupMenuButton();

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

    /** The button that opens the chip's menu; ghost chips have none. */
    public getMenuButton(): HTMLElement | undefined {
        return this.eMenuButton;
    }

    /** Marks the menu button as having its menu open, hiding the button's tooltip while it is. */
    public setMenuOpen(open: boolean): void {
        this.eMenuButton?.classList.toggle(OPEN_MENU_CLASS, open);
        if (open) {
            this.menuButtonTooltip?.attemptToHideTooltip();
        }
    }

    private setupMenuButton(): void {
        const { eMenuButton, beans } = this;
        if (!eMenuButton) {
            return;
        }
        const iconName = _isLegacyMenuEnabled(this.gos) ? 'menu' : 'menuAlt';
        eMenuButton.appendChild(_createIconNoSpan(iconName, beans, this.column)!);
        this.menuButtonTooltip = this.addTooltip({
            control: 'columnMenu',
            getGui: () => eMenuButton,
            // A hover that started before the menu opened would otherwise show the tooltip over it.
            shouldDisplayTooltip: () => !eMenuButton.classList.contains(OPEN_MENU_CLASS),
            getLocation: () => this.getTooltipLocation(),
            getTooltip: () => ({
                value: this.getLocaleTextFunc()('tooltipColumnMenu', 'Open column menu'),
                params: this.getTooltipParams(),
            }),
        });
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

    protected override hasRemoveButton(): boolean {
        return false;
    }

    protected override addAdditionalAriaInstructions(
        ariaInstructions: string[],
        translate: (key: string, defaultValue: string) => string
    ): void {
        const phrases: string[] = [];
        if (this.isSortOnClick()) {
            phrases.push(translate('ariaDropZoneColumnSortInstruction', 'press ENTER to sort'));
        }
        phrases.push(translate('ariaDropZoneColumnMenuInstruction', 'press ALT+DOWN to open menu'));
        if (this.isRemovable()) {
            phrases.push(translate('ariaDropZoneColumnRemoveInstruction', 'press DELETE to remove'));
        }
        const instructions = phrases.join(translate('ariaDropZoneColumnInstructionSeparator', ', '));
        ariaInstructions.push(instructions.charAt(0).toLocaleUpperCase() + instructions.slice(1));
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
        // Built from the existing separator so a localeText without this key reads as before.
        const label = aggFuncName
            ? _translateTokens(translate, 'ariaDropZoneColumnAggFunc', `\${aggFunc}${aggSeparator}\${column}`, {
                  aggFunc: aggFuncName,
                  column: name,
              })
            : name;
        const columnSort = this.isSortOnClick() ? this.getSortDirection() : null;
        const sort = columnSort ? sortDirection[columnSort] : null;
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
        if (!this.isSortOnClick()) {
            return;
        }
        if (this.isPivotZone()) {
            this.setupPivotSort();
        } else {
            this.bindSort(this.getSortDefOverride.bind(this), (column, event) =>
                this.beans.columnStateUpdateStrategy.progressSortFromEvent(this.deferApply, column, event)
            );
        }
    }

    /** Whether click and ENTER on the chip progress its sort. */
    private isSortOnClick(): boolean {
        const { beans, gos, column } = this;
        if (!beans.sortSvc || !column.isSortable()) {
            return false;
        }
        switch (this.dropZonePurpose) {
            case 'rowGroup':
                return !gos.get('rowGroupPanelSuppressSort');
            case 'pivot':
                return !gos.get('pivotPanelSuppressSort');
            case 'aggregation':
                return !beans.columnStateUpdateStrategy.getPivotMode(this.deferApply);
        }
    }

    private setupPivotSort(): void {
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

    protected override getDisplayValue(): string {
        const { name, aggFuncName } = this.getColumnAndAggFuncName();
        return this.isAggregationZone() ? _getAggFuncColumnName(this.getLocaleTextFunc(), aggFuncName, name) : name;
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
