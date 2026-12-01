import type { ITooltipFeature, _SpaceKeyAction } from 'ag-stack';
import { _getActiveDomElement, _getAriaCheckboxStateName, _getAriaLabelWithState, _setAriaRole } from 'ag-stack';

import { AgCheckbox } from '../agWidgets/agCheckbox';
import { isColumnGroupAutoCol, isColumnSelectionCol } from '../columns/columnUtils';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { GridOptions, SelectAllMode } from '../entities/gridOptions';
import type { DisplayedColumnsChangedEvent, SelectionEventSourceType } from '../events';
import {
    _addGridCommonParams,
    _getCheckboxLocation,
    _getHeaderCheckbox,
    _getSelectAll,
    _isClientSideRowModel,
    _isMultiRowSelection,
    _isServerSideRowModel,
} from '../gridOptionsUtils';
import type { HeaderCellCtrl } from '../headerRendering/cells/column/headerCellCtrl';
import type { GridCheckbox } from '../widgets/gridWidgetTypes';

export class SelectAllFeature extends BeanStub {
    private cbSelectAllVisible = false;
    private processingEventFromCheckbox = false;
    private headerCellCtrl: HeaderCellCtrl;

    private cbSelectAll: GridCheckbox;
    private selectionTooltip?: ITooltipFeature;
    private tooltipSelected = false;
    private tooltipSelectAllMode: SelectAllMode = 'all';

    constructor(private readonly column: AgColumn) {
        super();
    }

    public onSpaceKeyDown(e: KeyboardEvent, spaceKeyAction: _SpaceKeyAction): void {
        const checkbox = this.cbSelectAll;

        if (checkbox.isDisplayed() && !checkbox.getGui().contains(_getActiveDomElement(this.beans))) {
            spaceKeyAction.arm(e, () => checkbox.setValue(!checkbox.getValue()));
        }
    }

    public getCheckboxGui(): HTMLElement {
        return this.cbSelectAll.getGui();
    }

    public setComp(ctrl: HeaderCellCtrl): void {
        this.headerCellCtrl = ctrl;
        const cbSelectAll = this.createManagedBean<GridCheckbox>(new AgCheckbox());
        this.cbSelectAll = cbSelectAll;
        cbSelectAll.addCss('ag-header-select-all');
        _setAriaRole(cbSelectAll.getGui(), 'presentation');
        this.showOrHideSelectAll();

        const updateStateOfCheckbox = this.updateStateOfCheckbox.bind(this);

        this.addManagedEventListeners({
            newColumnsLoaded: () => this.showOrHideSelectAll(),
            displayedColumnsChanged: this.onDisplayedColumnsChanged.bind(this),
            selectionChanged: updateStateOfCheckbox,
            paginationChanged: updateStateOfCheckbox,
            modelUpdated: updateStateOfCheckbox,
        });

        this.addManagedPropertyListener('rowSelection', ({ currentValue, previousValue }) => {
            const getSelectAll = (rowSelection: GridOptions['rowSelection']) =>
                typeof rowSelection === 'string' || !rowSelection || rowSelection.mode === 'singleRow'
                    ? undefined
                    : rowSelection.selectAll;
            if (getSelectAll(currentValue) !== getSelectAll(previousValue)) {
                this.showOrHideSelectAll();
            }
            this.updateStateOfCheckbox();
        });

        this.addManagedListeners(cbSelectAll, { fieldValueChanged: this.onCbSelectAll.bind(this) });
        cbSelectAll.getInputElement().setAttribute('tabindex', '-1');
        this.refreshSelectAllLabel();
        const eInput = cbSelectAll.getInputElement();
        this.selectionTooltip = cbSelectAll.addTooltip({
            control: 'selectAll',
            getAriaElement: () => eInput,
            getLocation: () => 'header',
            getTooltip: () => ({
                value: this.getTooltipText(),
                params: { column: this.column },
            }),
        });
    }

    private onDisplayedColumnsChanged(e: DisplayedColumnsChangedEvent): void {
        if (!this.isAlive()) {
            return;
        }
        this.showOrHideSelectAll(e.source === 'uiColumnMoved');
    }

    private showOrHideSelectAll(fromColumnMoved: boolean = false): void {
        const cbSelectAllVisible = this.isCheckboxSelection();
        this.cbSelectAllVisible = cbSelectAllVisible;
        this.cbSelectAll.setDisplayed(cbSelectAllVisible);
        if (cbSelectAllVisible) {
            // in case user is trying this feature with the wrong model type
            this.checkRightRowModelType('selectAllCheckbox');
            // in case user is trying this feature with the wrong model type
            this.checkSelectionType('selectAllCheckbox');
            // make sure checkbox is showing the right state
            this.updateStateOfCheckbox();
        }
        this.refreshSelectAllLabel(fromColumnMoved);
    }

    private updateStateOfCheckbox(): void {
        if (!this.cbSelectAllVisible || this.processingEventFromCheckbox) {
            return;
        }

        this.processingEventFromCheckbox = true;

        const selectAllMode = this.getSelectAllMode();
        const selectionSvc = this.beans.selectionSvc!;
        const cbSelectAll = this.cbSelectAll;

        const allSelected = selectionSvc.getSelectAllState(selectAllMode);
        cbSelectAll.setValue(allSelected!);

        const hasNodesToSelect = selectionSvc.hasNodesToSelect(selectAllMode);
        cbSelectAll.setDisabled(!hasNodesToSelect);

        this.refreshSelectAllLabel();

        this.processingEventFromCheckbox = false;
    }

    private refreshSelectAllLabel(fromColumnMoved: boolean = false): void {
        const translate = this.getLocaleTextFunc();
        const { headerCellCtrl, cbSelectAll, cbSelectAllVisible } = this;
        const checked = cbSelectAll.getValue();
        const ariaStatus = _getAriaCheckboxStateName(translate, checked);
        const ariaLabel = translate('ariaRowSelectAll', 'Press Space to toggle all rows selection');

        headerCellCtrl.setAriaDescriptionProperty(
            'selectAll',
            cbSelectAllVisible ? _getAriaLabelWithState(translate, ariaLabel, ariaStatus) : null
        );

        cbSelectAll.setInputAriaLabel(translate('ariaHeaderSelection', 'Column with Header Selection'));
        const selected = checked === true;
        const selectAllMode = this.getSelectAllMode();
        if (this.tooltipSelected !== selected || this.tooltipSelectAllMode !== selectAllMode) {
            this.tooltipSelected = selected;
            this.tooltipSelectAllMode = selectAllMode;
            this.selectionTooltip?.refreshTooltip();
        }

        // skip repetitive announcements during column move
        if (!fromColumnMoved) {
            headerCellCtrl.announceAriaDescription();
        }
    }

    private getTooltipText(): string {
        const translate = this.getLocaleTextFunc();
        const selected = this.tooltipSelected;
        switch (this.tooltipSelectAllMode) {
            case 'filtered':
                return selected
                    ? translate('tooltipDeselectAllFilteredRows', 'Deselect all filtered rows')
                    : translate('tooltipSelectAllFilteredRows', 'Select all filtered rows');
            case 'currentPage':
                return selected
                    ? translate('tooltipDeselectAllPageRows', 'Deselect all rows on this page')
                    : translate('tooltipSelectAllPageRows', 'Select all rows on this page');
            default:
                return selected
                    ? translate('tooltipDeselectAllRows', 'Deselect all rows')
                    : translate('tooltipSelectAllRows', 'Select all rows');
        }
    }

    private checkSelectionType(feature: string): boolean {
        const isMultiSelect = _isMultiRowSelection(this.gos);

        if (!isMultiSelect) {
            this.warn(128, { feature });
            return false;
        }
        return true;
    }

    private checkRightRowModelType(feature: string): boolean {
        const { gos, rowModel } = this.beans;
        const rowModelMatches = _isClientSideRowModel(gos) || _isServerSideRowModel(gos);

        if (!rowModelMatches) {
            this.warn(129, { feature, rowModel: rowModel.getType() });
            return false;
        }
        return true;
    }

    private onCbSelectAll(): void {
        if (this.processingEventFromCheckbox) {
            return;
        }
        if (!this.cbSelectAllVisible) {
            return;
        }

        const value = this.cbSelectAll.getValue();
        const selectAll = this.getSelectAllMode();

        let source: SelectionEventSourceType = 'uiSelectAll';
        if (selectAll === 'currentPage') {
            source = 'uiSelectAllCurrentPage';
        } else if (selectAll === 'filtered') {
            source = 'uiSelectAllFiltered';
        }

        const params = { source, selectAll };
        const selectionSvc = this.beans.selectionSvc!;
        if (value) {
            selectionSvc.selectAllRowNodes(params);
        } else {
            selectionSvc.deselectAllRowNodes(params);
        }
    }

    /**
     * Checkbox is enabled when either the `headerCheckbox` option is enabled in the new selection API
     * or `headerCheckboxSelection` is enabled in the legacy API.
     */
    private isCheckboxSelection(): boolean {
        const { column, gos, beans } = this;
        const rowSelection = gos.get('rowSelection');
        const newHeaderCheckbox = typeof rowSelection === 'object';
        const featureName = newHeaderCheckbox ? 'headerCheckbox' : 'headerCheckboxSelection';

        return (
            isCheckboxSelection(beans, column) &&
            this.checkRightRowModelType(featureName) &&
            this.checkSelectionType(featureName)
        );
    }

    private getSelectAllMode(): SelectAllMode {
        const selectAll = _getSelectAll(this.gos, false);
        if (selectAll) {
            return selectAll;
        }
        const { headerCheckboxSelectionCurrentPageOnly, headerCheckboxSelectionFilteredOnly } = this.column.colDef;
        if (headerCheckboxSelectionCurrentPageOnly) {
            return 'currentPage';
        }
        if (headerCheckboxSelectionFilteredOnly) {
            return 'filtered';
        }
        return 'all';
    }

    public override destroy(): void {
        super.destroy();
        (this.cbSelectAll as any) = undefined;
        (this.headerCellCtrl as any) = undefined;
    }
}

export function isCheckboxSelection({ gos, selectionColSvc }: BeanCollection, column: AgColumn): boolean {
    const rowSelection = gos.get('rowSelection');
    const colDef = column.colDef;
    const { headerCheckboxSelection } = colDef;

    let result = false;
    const newHeaderCheckbox = typeof rowSelection === 'object';
    if (newHeaderCheckbox) {
        // new selection config
        const isSelectionCol = isColumnSelectionCol(column);
        const isAutoCol = isColumnGroupAutoCol(column);
        // default to displaying header checkbox in the selection column
        const location = _getCheckboxLocation(rowSelection);
        if ((location === 'autoGroupColumn' && isAutoCol) || (isSelectionCol && selectionColSvc?.isEnabled())) {
            result = _getHeaderCheckbox(rowSelection);
        }
    }
    // legacy selection config
    else if (typeof headerCheckboxSelection === 'function') {
        result = headerCheckboxSelection(_addGridCommonParams(gos, { column, colDef }));
    } else {
        result = !!headerCheckboxSelection;
    }

    return result;
}
