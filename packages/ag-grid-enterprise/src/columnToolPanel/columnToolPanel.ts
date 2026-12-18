import { _areEqual, _clearElement, _findNextFocusableElement, _getActiveDomElement, _last } from 'ag-stack';

import type {
    BeanCollection,
    ColAggFunc,
    ColDef,
    ColGroupDef,
    ColumnToolPanelAction,
    ColumnToolPanelState,
    IColumnToolPanel,
    IToolPanelColumnCompParams,
    IToolPanelComp,
    IToolPanelParams,
} from 'ag-grid-community';
import { Component, FilterButtonComp, _addGridCommonParams, _resetColumnState } from 'ag-grid-community';

import type { TDropZone } from '../rowGrouping/columnDropZones/baseDropZonePanel';
import type { PivotDropZonePanel } from '../rowGrouping/columnDropZones/pivotDropZonePanel';
import type { RowGroupDropZonePanel } from '../rowGrouping/columnDropZones/rowGroupDropZonePanel';
import type { ValuesDropZonePanel } from '../rowGrouping/columnDropZones/valueDropZonePanel';
import { AgPrimaryCols } from './agPrimaryCols';
import columnToolPanelCSS from './columnToolPanel.css';
import type { ColumnToolPanelFactory } from './columnToolPanelFactory';
import type { PivotModePanel } from './pivotModePanel';
import { isDeferredMode } from './toolPanelDeferredUiUtils';
import type { ColumnStateUpdateParams } from './updates/columnStateUpdateTypes';

export interface ColumnToolPanelChildParams extends ColumnStateUpdateParams {
    eWrapperPanel?: HTMLElement;
}

export interface ToolPanelColumnCompParams<TData = any, TContext = any>
    extends
        IToolPanelParams<TData, TContext, ColumnToolPanelState>,
        IToolPanelColumnCompParams,
        ColumnToolPanelChildParams {}

/** Captures full grid state for no-op detection (includes width to distinguish from resize). */
interface GridStateSnapshot {
    rowGroupColIds: string[];
    valueColIds: string[];
    pivotColIds: string[];
    pivotMode: boolean;
    columnOrder: string[];
    visibleColIds: string[];
    sortState: string[];
    aggFuncState: ColAggFunc[];
    widthState: string[];
}

const DEFERRED_TOOL_PANEL_CLASS = 'ag-column-panel-deferred';

const BUTTON_LOCALE: Record<ColumnToolPanelAction, [key: string, defaultValue: string]> = {
    apply: ['applyColumnToolPanel', 'Apply'],
    cancel: ['cancelColumnToolPanel', 'Cancel'],
    reset: ['resetColumnToolPanel', 'Reset'],
};

export class ColumnToolPanel extends Component implements IColumnToolPanel, IToolPanelComp {
    private initialised = false;
    /** The params object state was last applied from, to tell a refresh apart from a restore. */
    private appliedParams: ToolPanelColumnCompParams | undefined;
    private params: ToolPanelColumnCompParams;

    private readonly childDestroyFuncs: (() => void)[] = [];

    private pivotModePanel?: PivotModePanel;
    private primaryColsPanel: AgPrimaryCols;
    private rowGroupDropZonePanel?: RowGroupDropZonePanel;
    private valuesDropZonePanel?: ValuesDropZonePanel;
    private pivotDropZonePanel?: PivotDropZonePanel;
    private colToolPanelFactory?: ColumnToolPanelFactory;
    private buttonsComp?: FilterButtonComp;
    private isDeferModeEnabled = false;
    private lastKnownGridState?: GridStateSnapshot;

    constructor() {
        super({ tag: 'div', cls: 'ag-column-panel' });
        this.registerCSS(columnToolPanelCSS);
    }

    public wireBeans(beans: BeanCollection): void {
        this.colToolPanelFactory = beans.colToolPanelFactory as ColumnToolPanelFactory;
    }

    // lazy initialise the panel
    public override setVisible(visible: boolean): void {
        super.setDisplayed(visible);
        if (visible && !this.initialised) {
            this.init(this.params);
        }
    }

    public init(params: ToolPanelColumnCompParams): void {
        const defaultParams: Partial<ToolPanelColumnCompParams> = _addGridCommonParams(this.gos, {
            suppressColumnMove: false,
            suppressColumnSelectAll: false,
            suppressColumnFilter: false,
            suppressColumnExpandAll: false,
            contractColumnSelection: false,
            suppressPivotMode: false,
            suppressRowGroups: false,
            suppressValues: false,
            suppressPivots: false,
            suppressSyncLayoutWithGrid: false,
        });
        const mergedParams = {
            ...defaultParams,
            ...params,
            eWrapperPanel: this.getGui(),
        };
        this.params = mergedParams;
        this.appliedParams = params;

        const { childDestroyFuncs, colToolPanelFactory, gos } = this;

        const hasPivotModule = gos.isModuleRegistered('SharedPivot');
        const hasRowGroupingModule = hasPivotModule || gos.isModuleRegistered('SharedRowGrouping');

        this.isDeferModeEnabled = isDeferredMode(mergedParams);
        this.toggleCss(DEFERRED_TOOL_PANEL_CLASS, this.isDeferModeEnabled);

        if (!mergedParams.suppressPivotMode && colToolPanelFactory && hasPivotModule) {
            this.pivotModePanel = colToolPanelFactory.createPivotModePanel(
                this,
                childDestroyFuncs,
                mergedParams,
                this.onPivotModePanelValueChanged
            );
        }

        // DO NOT CHANGE TO createManagedBean
        const primaryColsPanel = this.createBean(new AgPrimaryCols());
        this.primaryColsPanel = primaryColsPanel;
        childDestroyFuncs.push(() => this.destroyBean(this.primaryColsPanel));

        primaryColsPanel.init(true, mergedParams, 'toolPanelUi', 'columnsToolPanel');
        primaryColsPanel.addCss('ag-column-panel-column-select');
        this.appendChild(primaryColsPanel);

        if (colToolPanelFactory) {
            if (!mergedParams.suppressRowGroups && hasRowGroupingModule) {
                this.rowGroupDropZonePanel = colToolPanelFactory.createRowGroupPanel(
                    this,
                    childDestroyFuncs,
                    mergedParams
                );
            }

            if (!mergedParams.suppressValues && hasRowGroupingModule) {
                this.valuesDropZonePanel = colToolPanelFactory.createValuesPanel(this, childDestroyFuncs, mergedParams);
            }

            if (!mergedParams.suppressPivots && hasPivotModule) {
                this.pivotDropZonePanel = colToolPanelFactory.createPivotPanel(this, childDestroyFuncs, mergedParams);
            }

            this.setLastVisible();
            const [pivotModeListener] = this.addManagedEventListeners({
                columnPivotModeChanged: () => {
                    this.resetChildrenHeight();
                    this.setLastVisible();
                },
            });
            childDestroyFuncs.push(() => pivotModeListener());
        }

        if (this.isDeferModeEnabled) {
            const resetListener = this.onExternalGridChange;

            childDestroyFuncs.push(
                ...this.addManagedEventListeners({
                    columnEverythingChanged: this.onColumnEverythingChanged,
                    sortChanged: resetListener,
                    columnVisible: resetListener,
                    columnRowGroupChanged: resetListener,
                    columnValueChanged: resetListener,
                    columnPivotChanged: resetListener,
                    columnPivotModeChanged: resetListener,
                    newColumnsLoaded: resetListener,
                    ...(mergedParams.suppressSyncLayoutWithGrid ? {} : { columnMoved: resetListener }),
                })
            );
        }

        const buttons = mergedParams.buttons;
        if (buttons?.length) {
            if (buttons.includes('cancel') && !this.isDeferModeEnabled) {
                this.beans.log.warn(298);
            }
            this.initButtons(buttons);
        }

        this.initialised = true;
    }

    private initButtons(buttons: ColumnToolPanelAction[]): void {
        const buttonComp = this.createBean(new FilterButtonComp({ className: 'ag-column-panel-buttons' }));
        this.buttonsComp = buttonComp;
        this.childDestroyFuncs.push(() => {
            this.buttonsComp = this.destroyBean(this.buttonsComp);
        });

        const translate = this.getLocaleTextFunc();

        const buttonDefs = buttons.map((type) => ({ type, label: translate(...BUTTON_LOCALE[type]) }));
        buttonComp.updateButtons(buttonDefs);
        buttonComp.updateValidity(false);
        buttonComp.addManagedListeners(buttonComp, {
            apply: this.onDeferredApply,
            cancel: this.onDeferredCancel,
            reset: this.onReset,
        });

        this.appendChild(buttonComp);
    }

    private readonly onDeferredApply = (): void => {
        const applyHadFocus = _getActiveDomElement(this.beans) === this.buttonsComp?.getApplyButton();
        // Found while Apply still has focus: disabling it below drops focus to the page body.
        const eApplyNeighbour = applyHadFocus ? this.findApplyNeighbour() : null;
        this.beans.columnStateUpdateStrategy.commit(this.isDeferModeEnabled);
        this.buttonsComp?.updateValidity(false);
        if (eApplyNeighbour) {
            eApplyNeighbour.focus();
        } else if (applyHadFocus) {
            this.primaryColsPanel.focusList();
        }
        this.lastKnownGridState = this.captureGridState();
    };

    /** The focusable button left of the focused Apply button, else the one to its right. */
    private findApplyNeighbour(): HTMLElement | null {
        const rootNode = this.buttonsComp?.getGui();
        if (!rootNode) {
            return null;
        }
        const beans = this.beans;
        return (
            _findNextFocusableElement({ beans, rootNode, backwards: true }) ??
            _findNextFocusableElement({ beans, rootNode })
        );
    }

    private readonly onDeferredCancel = (): void => {
        this.beans.columnStateUpdateStrategy.reset(this.isDeferModeEnabled);
        this.buttonsComp?.updateValidity(false);
        this.refreshToolPanelLayouts();
        this.pivotModePanel?.refreshEditStrategy();
        this.lastKnownGridState = this.captureGridState();
    };

    /** Unlike Cancel, Reset applies immediately, including when changes are deferred. */
    private readonly onReset = (): void => {
        _resetColumnState(this.beans, 'toolPanelUi');
        // Any pending changes predate the reset, so they are discarded rather than left to apply over it.
        this.onDeferredCancel();
    };

    private readonly onPivotModePanelValueChanged = (): void => {
        this.refreshToolPanelLayouts();
        this.setLastVisible();
        this.refreshApply();
    };

    /** Recaptures the grid state at every columnEverythingChanged; resets staged changes on an outside no-op. */
    private readonly onColumnEverythingChanged = (): void => {
        if (!this.isDeferModeEnabled) {
            return;
        }
        const lastKnownGridState = this.lastKnownGridState;
        const currentState = this.captureGridState();
        this.lastKnownGridState = currentState;
        const updateStrategy = this.beans.columnStateUpdateStrategy;
        if (
            lastKnownGridState &&
            !updateStrategy.isApplyingChanges() &&
            updateStrategy.hasPendingChanges(this.isDeferModeEnabled) &&
            this.isGridStateEqual(lastKnownGridState, currentState)
        ) {
            this.resetDeferredState();
        }
    };

    public readonly onExternalGridChange = (): void => {
        if (!this.isDeferModeEnabled || this.beans.columnStateUpdateStrategy.isApplyingChanges()) {
            return;
        }
        if (!this.beans.columnStateUpdateStrategy.hasPendingChanges(this.isDeferModeEnabled)) {
            return;
        }
        this.resetDeferredState();
        this.lastKnownGridState = this.captureGridState();
    };

    private resetDeferredState(): void {
        this.beans.columnStateUpdateStrategy.reset(this.isDeferModeEnabled);
        this.buttonsComp?.updateValidity(false);
        this.refreshToolPanelLayouts();
        this.pivotModePanel?.refreshEditStrategy();
    }

    private captureGridState(): GridStateSnapshot {
        const { beans } = this;
        const getColIds = (cols: { getColId(): string }[] | undefined) => (cols ?? []).map((c) => c.getColId());
        return {
            rowGroupColIds: getColIds(beans.rowGroupColsSvc?.columns),
            valueColIds: getColIds(beans.valueColsSvc?.columns),
            pivotColIds: getColIds(beans.pivotColsSvc?.columns),
            pivotMode: beans.colModel.pivotMode,
            columnOrder: beans.colModel.getCols().map((c) => c.colId),
            visibleColIds: beans.colModel
                .getCols()
                .filter((c) => c.isVisible())
                .map((c) => c.colId),
            sortState: beans.colModel
                .getCols()
                .filter((c) => c.getSort())
                .map((c) => `${c.colId}:${c.getSort()}:${c.getSortIndex()}`),
            aggFuncState: (beans.valueColsSvc?.columns ?? []).map((c) => c.aggFunc),
            widthState: beans.colModel.getCols().map((c) => `${c.colId}:${c.getActualWidth()}`),
        };
    }

    private isGridStateEqual(a: GridStateSnapshot, b: GridStateSnapshot): boolean {
        return (
            _areEqual(a.rowGroupColIds, b.rowGroupColIds) &&
            _areEqual(a.valueColIds, b.valueColIds) &&
            _areEqual(a.pivotColIds, b.pivotColIds) &&
            a.pivotMode === b.pivotMode &&
            _areEqual(a.columnOrder, b.columnOrder) &&
            _areEqual(a.visibleColIds, b.visibleColIds) &&
            _areEqual(a.sortState, b.sortState) &&
            _areEqual(a.aggFuncState, b.aggFuncState) &&
            _areEqual(a.widthState, b.widthState)
        );
    }

    public refreshDeferredUi(): void {
        this.refreshToolPanelLayouts();
        this.setLastVisible();
        this.pivotModePanel?.refreshEditStrategy();
        this.refreshApply();
    }

    public refreshDeferredNames(): void {
        this.primaryColsPanel.refreshNames();
        this.rowGroupDropZonePanel?.refreshNames();
        this.valuesDropZonePanel?.refreshNames();
        this.pivotDropZonePanel?.refreshNames();
        this.refreshApply();
    }

    private refreshApply(): void {
        this.buttonsComp?.updateValidity(
            this.beans.columnStateUpdateStrategy.hasPendingChanges(this.isDeferModeEnabled)
        );
    }

    private refreshToolPanelLayouts(): void {
        this.primaryColsPanel.syncLayoutWithGrid();
        this.rowGroupDropZonePanel?.refreshGui();
        this.valuesDropZonePanel?.refreshGui();
        this.pivotDropZonePanel?.refresh();
    }

    /** Whether `zone`'s section is shown, or `undefined` before the panel first opens. */
    public isDropZoneSectionShown(zone: TDropZone): boolean | undefined {
        if (!this.initialised) {
            return undefined;
        }
        const panels = {
            rowGroup: this.rowGroupDropZonePanel,
            aggregation: this.valuesDropZonePanel,
            pivot: this.pivotDropZonePanel,
        };
        return !!panels[zone]?.isDisplayed();
    }

    public setPivotModeSectionVisible(visible: boolean): void {
        const colToolPanelFactory = this.colToolPanelFactory;
        if (!colToolPanelFactory) {
            return;
        }

        this.pivotModePanel = colToolPanelFactory.setPanelVisible(
            this.pivotModePanel,
            visible,
            colToolPanelFactory.createPivotModePanel.bind(
                colToolPanelFactory,
                this,
                this.childDestroyFuncs,
                this.params,
                this.onPivotModePanelValueChanged,
                true
            )
        );
        this.setLastVisible();
    }

    public setRowGroupsSectionVisible(visible: boolean): void {
        const colToolPanelFactory = this.colToolPanelFactory;
        if (!colToolPanelFactory) {
            return;
        }

        this.rowGroupDropZonePanel = colToolPanelFactory.setPanelVisible(
            this.rowGroupDropZonePanel,
            visible,
            colToolPanelFactory.createRowGroupPanel.bind(colToolPanelFactory, this, this.childDestroyFuncs, this.params)
        );
        this.setLastVisible();
    }

    public setValuesSectionVisible(visible: boolean): void {
        const colToolPanelFactory = this.colToolPanelFactory;
        if (!colToolPanelFactory) {
            return;
        }

        this.valuesDropZonePanel = colToolPanelFactory.setPanelVisible(
            this.valuesDropZonePanel,
            visible,
            colToolPanelFactory.createValuesPanel.bind(colToolPanelFactory, this, this.childDestroyFuncs, this.params)
        );
        this.setLastVisible();
    }

    public setPivotSectionVisible(visible: boolean): void {
        const colToolPanelFactory = this.colToolPanelFactory;
        if (!colToolPanelFactory) {
            return;
        }

        this.pivotDropZonePanel = colToolPanelFactory.setPanelVisible(
            this.pivotDropZonePanel,
            visible,
            colToolPanelFactory.createPivotPanel.bind(colToolPanelFactory, this, this.childDestroyFuncs, this.params)
        );
        this.pivotDropZonePanel?.setDisplayed(visible);
        this.setLastVisible();
    }

    private setResizers(): void {
        for (const panel of [
            this.primaryColsPanel,
            this.rowGroupDropZonePanel,
            this.valuesDropZonePanel,
            this.pivotDropZonePanel,
        ]) {
            if (!panel) {
                continue;
            }
            const eGui = panel.getGui();
            panel.toggleResizable(
                !eGui.classList.contains('ag-last-column-drop') &&
                    !eGui.classList.contains('ag-hidden') &&
                    !eGui.classList.contains('ag-last-visible-child')
            );
        }
    }

    private setLastVisible(): void {
        const eGui = this.getGui();

        const columnDrops: HTMLElement[] = Array.prototype.slice.call(eGui.querySelectorAll('.ag-column-drop'));

        for (const columnDrop of columnDrops) {
            columnDrop.classList.remove('ag-last-column-drop');
        }

        const columnDropEls = eGui.querySelectorAll('.ag-column-drop:not(.ag-hidden)');
        const lastVisible = _last(columnDropEls) as HTMLElement;

        if (lastVisible) {
            lastVisible.classList.add('ag-last-column-drop');
        }

        this.primaryColsPanel.getGui().classList.toggle('ag-last-visible-child', !lastVisible);
        this.setResizers();
    }

    private resetChildrenHeight(): void {
        const eGui = this.getGui();
        const children = eGui.children;

        for (let i = 0; i < children.length; i++) {
            const style = (children[i] as HTMLElement | undefined)?.style;
            style?.removeProperty('height');
            style?.removeProperty('flex');
        }
    }

    public expandColumnGroups(groupIds?: string[]): void {
        this.primaryColsPanel.expandGroups(groupIds);
    }

    public collapseColumnGroups(groupIds?: string[]): void {
        this.primaryColsPanel.collapseGroups(groupIds);
    }

    public setColumnLayout(colDefs: (ColDef | ColGroupDef)[]): void {
        this.primaryColsPanel.setColumnLayout(colDefs);
    }

    public syncLayoutWithGrid(): void {
        this.primaryColsPanel.syncLayoutWithGrid();
    }

    public destroyChildren(): void {
        const childDestroyFuncs = this.childDestroyFuncs;
        for (const func of childDestroyFuncs) {
            func();
        }
        childDestroyFuncs.length = 0;
        // init() only recreates the sections its params don't suppress.
        this.pivotModePanel = undefined;
        this.rowGroupDropZonePanel = undefined;
        this.valuesDropZonePanel = undefined;
        this.pivotDropZonePanel = undefined;
        _clearElement(this.getGui());
    }

    public refresh(params: ToolPanelColumnCompParams): boolean {
        // A restore hands over fresh params; `api.refreshToolPanel()` re-presents the applied ones, so
        // the live expansion must survive it. The state object can be the same on repeat restores.
        const isRestoringState = !!params.initialState && params !== this.appliedParams;
        const stateToApply = isRestoringState ? params.initialState : this.getState();

        this.destroyChildren();
        this.init({ ...params, initialState: stateToApply });
        this.appliedParams = params;
        return true;
    }

    public getState(): ColumnToolPanelState {
        return {
            expandedGroupIds: this.primaryColsPanel.getExpandedGroups(),
        };
    }

    public override destroy(): void {
        this.destroyChildren();
        super.destroy();
    }
}
