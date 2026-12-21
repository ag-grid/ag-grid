import type { _SpaceKeyAction } from 'ag-stack';
import { _getActiveDomElement, _getAriaCheckboxStateName, _getAriaLabelWithState, _setAriaRole } from 'ag-stack';

import { AgCheckbox } from '../agWidgets/agCheckbox';
import { isColumnGroupAutoCol, isColumnSelectionCol } from '../columns/columnUtils';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { GridOptions, SelectAllMode } from '../entities/gridOptions';
import type { SelectionEventSourceType } from '../events';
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
import type { ControlTooltipHost } from '../tooltip/controlTooltipSource';
import type { TooltipLocation } from '../tooltip/tooltipComponent';
import type { TooltipSourceParams } from '../tooltip/tooltipFeature';
import type { GridCheckbox } from '../widgets/gridWidgetTypes';

export class SelectAllFeature extends BeanStub implements ControlTooltipHost {
    private cbSelectAllVisible = false;
    private processingEventFromCheckbox = false;
    /** The state and mode its tooltip was last refreshed for, so it refreshes only as they change. */
    private tooltipSelected: boolean | undefined = undefined;
    private tooltipSelectAllMode: SelectAllMode | undefined = undefined;
    private headerCellCtrl: HeaderCellCtrl;

    private cbSelectAll: GridCheckbox;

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
        this.beans.selectionSvc!.registerSelectAllFeature(this);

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
        this.beans.tooltipSourceSvc?.addControlTooltip(this, cbSelectAll.getGui(), 'selectAll');
        this.refreshSelectAllLabel();
    }

    /** Called by the header cell as its column is redefined or the displayed columns change. */
    public showOrHideSelectAll(fromColumnMoved: boolean = false): void {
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

    /** Called by the selection service as the selection or the page changes, once per call. */
    public updateStateOfCheckbox(): void {
        if (!this.cbSelectAllVisible || this.processingEventFromCheckbox) {
            return;
        }

        this.processingEventFromCheckbox = true;

        const cbSelectAll = this.cbSelectAll;
        const state = this.beans.selectionSvc!.getSelectAllState(this.getSelectAllMode());
        cbSelectAll.setValue(state.selected!);
        cbSelectAll.setDisabled(!state.selectable);

        this.refreshSelectAllLabel();

        this.processingEventFromCheckbox = false;
    }

    public getTooltipLocation(): TooltipLocation {
        return 'header';
    }

    public getControlTooltip(): string {
        const translate = this.getLocaleTextFunc();
        const selected = this.cbSelectAll.getValue() === true;
        switch (this.getSelectAllMode()) {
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

    public getTooltipParams(): TooltipSourceParams {
        return { column: this.column };
    }

    public getTooltipAriaElement(): HTMLElement {
        return this.cbSelectAll.getInputElement();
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
            this.beans.tooltipSourceSvc?.refreshControlTooltip(cbSelectAll.getGui());
        }

        // skip repetitive announcements during column move
        if (!fromColumnMoved) {
            headerCellCtrl.announceAriaDescription();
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
        const beans = this.beans;
        beans.selectionSvc?.unregisterSelectAllFeature(this);
        beans.tooltipSourceSvc?.removeTooltip(this.cbSelectAll?.getGui());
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
