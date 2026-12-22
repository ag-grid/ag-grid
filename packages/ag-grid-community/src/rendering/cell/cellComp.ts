import type { AgComponentPopupPositionParams } from 'ag-stack';
import {
    CssClassManager,
    _addStylesToElement,
    _clearElement,
    _getActiveDomElement,
    _missing,
    _removeFromParent,
    _toString,
} from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { RowDragComp } from '../../dragAndDrop/rowDragComp';
import type { PopupEditorWrapper } from '../../edit/cellEditors/popupEditorWrapper';
import type { AgColumn } from '../../entities/agColumn';
import type { CellStyle } from '../../entities/colDef';
import type { RowNode } from '../../entities/rowNode';
import type { ICellEditorComp, ICellEditorParams } from '../../interfaces/iCellEditor';
import type { PopupPositionParams } from '../../interfaces/iPopupPositionParams';
import type { UserCompDetails } from '../../interfaces/iUserCompDetails';
import type { CheckboxSelectionComponent } from '../../selection/checkboxSelectionComponent';
import { _createElement } from '../../utils/element';
import { Component } from '../../widgets/component';
import type { ICellRendererComp } from './../cellRenderers/iCellRenderer';
import type { DndSourceComp } from './../dndSourceComp';
import type { CellCtrl, ICellComp } from './cellCtrl';
import type { CellPrefixComp } from './cellPrefixComp';

export class CellComp extends Component {
    /** The row's cell pass that last drew this cell. */
    public drawnInPass = 0;

    private readonly eCell: HTMLElement;
    private eCellWrapper: HTMLElement | undefined;
    private eCellValue: HTMLElement | undefined;

    private readonly cellCssManager: CssClassManager;

    private readonly column: AgColumn;
    private readonly rowNode: RowNode;
    private readonly eRow: HTMLElement;

    private includeSelection: boolean;
    private includeRowDrag: boolean;
    private includeDndSource: boolean;
    private includePrefix: boolean;

    private readonly forceWrapper: boolean;

    private checkboxSelectionComp: CheckboxSelectionComponent | undefined;
    private dndSourceComp: DndSourceComp | undefined;
    private cellPrefixComp: CellPrefixComp | undefined;
    private rowDraggingComp: RowDragComp | undefined;
    private rowResizerElement: HTMLElement | null = null;

    private hideEditorPopup: ((...args: any[]) => any) | null | undefined;
    private cellEditorPopupWrapper: PopupEditorWrapper | undefined;
    private cellEditor: ICellEditorComp | null | undefined;
    private cellEditorGui: HTMLElement | null;

    private cellRenderer: ICellRendererComp | null | undefined;
    private cellRendererGui: HTMLElement | null;
    private cellRendererClass: any;

    private firstRender: boolean;

    // every time we go into edit mode, or back again, this gets incremented.
    // it's the components way of dealing with the async nature of framework components,
    // so if a framework component takes a while to be created, we know if the object
    // is still relevant when creating is finished. eg we could click edit / un-edit 20
    // times before the first React edit component comes back - we should discard
    // the first 19.
    private rendererVersion = 0;
    private editorVersion = 0;

    constructor(
        beans: BeanCollection,
        public readonly cellCtrl: CellCtrl,
        printLayout: boolean,
        eRow: HTMLElement,
        editingCell: boolean
    ) {
        super();
        this.beans = beans;
        this.gos = beans.gos;
        this.column = cellCtrl.column;
        this.rowNode = cellCtrl.rowNode;
        this.eRow = eRow;

        const cellDiv = _createElement({
            tag: 'div',
            role: cellCtrl.getCellAriaRole() as any,
            attrs: {
                'comp-id': `${this.getCompId()}`,
                'col-id': cellCtrl.column.colIdSanitised,
            },
        });

        this.eCell = cellDiv;

        let wrapperDiv: HTMLElement | undefined;

        // if doing a cell span, need to wrap the cell in a container with background-color to avoid
        // transparent cells displaying row lines
        if (cellCtrl.cellSpan !== null) {
            wrapperDiv = _createElement({
                tag: 'div',
                cls: 'ag-spanned-cell-wrapper',
                role: 'presentation',
            });
            wrapperDiv.appendChild(cellDiv);

            this.setTemplateFromElement(wrapperDiv);
        } else {
            this.setTemplateFromElement(cellDiv);
        }

        this.cellCssManager = new CssClassManager(() => cellDiv);

        this.forceWrapper = cellCtrl.isForceWrapper();

        this.refreshWrapper(false);

        const compProxy: ICellComp = {
            toggleCss: (cssClassName, on) => this.cellCssManager.toggleCss(cssClassName, on),
            setUserStyles: (styles: CellStyle) => _addStylesToElement(cellDiv, styles),
            getFocusableElement: () => cellDiv,

            setIncludeSelection: (include) => (this.includeSelection = include),
            setIncludeRowDrag: (include) => (this.includeRowDrag = include),
            setIncludeDndSource: (include) => (this.includeDndSource = include),
            setIncludePrefix: (include) => (this.includePrefix = include),
            setRowResizerElement: (element) => this.setRowResizerElement(element),

            setRenderDetails: (compDetails, valueToDisplay, force) =>
                this.setRenderDetails(compDetails, valueToDisplay, force),
            setEditDetails: (compDetails, popup, position) => this.setEditDetails(compDetails, popup, position),

            getCellEditor: () => this.cellEditor ?? null,
            getCellRenderer: () => this.cellRenderer ?? null,
            getParentOfValue: () => this.getParentOfValue(),
            refreshEditStyles: (editing, isPopup) => this.refreshEditStyles(editing, isPopup),
        };

        cellCtrl.setComp(compProxy, cellDiv, wrapperDiv, this.eCellWrapper, printLayout, editingCell, undefined);
    }

    private getParentOfValue(): HTMLElement {
        // if not editing, and using wrapper, then value goes in eCellValue
        // if editing, and using wrapper, value (cell editor) goes in eCellWrapper
        // if editing or rendering, and not using wrapper, value (or comp) is directly inside cell
        return this.eCellValue ?? this.eCellWrapper ?? this.eCell;
    }

    private setRowResizerElement(element: HTMLElement | null): void {
        if (this.rowResizerElement) {
            _removeFromParent(this.rowResizerElement);
        }
        this.rowResizerElement = element;
        if (element) {
            this.eCell.appendChild(element);
        }
    }

    private setRenderDetails(
        compDetails: UserCompDetails | undefined,
        valueToDisplay: any,
        forceNewCellRendererInstance: boolean
    ): void {
        // this can happen if the users asks for the cell to refresh, but we are not showing the vale as we are editing
        const isInlineEditing = this.cellEditor && !this.cellEditorPopupWrapper;
        if (isInlineEditing) {
            return;
        }

        // this means firstRender will be true for one pass only, as it's initialised to undefined
        this.firstRender = this.firstRender == null;

        // if display template has changed, means any previous Cell Renderer is in the wrong location
        const controlWrapperChanged = this.refreshWrapper(false);
        this.refreshEditStyles(false);

        // all of these have dependencies on the eGui, so only do them after eGui is set
        if (compDetails) {
            const neverRefresh = forceNewCellRendererInstance || controlWrapperChanged;
            const cellRendererRefreshSuccessful = neverRefresh ? false : this.refreshCellRenderer(compDetails);
            if (!cellRendererRefreshSuccessful) {
                if (!this.firstRender) {
                    this.destroyRenderer();
                }
                this.createCellRendererInstance(compDetails);
            }
        } else {
            if (!this.firstRender) {
                this.destroyRenderer();
            }
            this.insertValueWithoutCellRenderer(valueToDisplay);
        }

        this.rowDraggingComp?.refreshVisibility();
    }

    private setEditDetails(
        compDetails: UserCompDetails | undefined,
        popup?: boolean,
        position?: 'over' | 'under'
    ): void {
        if (compDetails) {
            this.createCellEditorInstance(compDetails, popup, position);
        } else {
            this.destroyEditor();
        }
    }

    private removeControls(): void {
        const context = this.beans.context;
        this.checkboxSelectionComp = context.destroyBean(this.checkboxSelectionComp);
        this.dndSourceComp = context.destroyBean(this.dndSourceComp);
        this.cellPrefixComp = context.destroyBean(this.cellPrefixComp);
        this.rowDraggingComp = context.destroyBean(this.rowDraggingComp);
    }

    // returns true if wrapper was changed
    private refreshWrapper(editing: boolean): boolean {
        const providingControls =
            this.includeRowDrag || this.includeDndSource || this.includeSelection || this.includePrefix;
        const usingWrapper = providingControls || this.forceWrapper;

        const putWrapperIn = usingWrapper && this.eCellWrapper == null;
        if (putWrapperIn) {
            this.eCellWrapper = _createElement({ tag: 'div', cls: 'ag-cell-wrapper', role: 'presentation' });
            this.eCell.appendChild(this.eCellWrapper);
        }
        const takeWrapperOut = !usingWrapper && this.eCellWrapper != null;
        if (takeWrapperOut) {
            _removeFromParent(this.eCellWrapper);
            this.eCellWrapper = undefined;
        }

        this.cellCssManager.toggleCss('ag-cell-value', !usingWrapper);

        const usingCellValue = !editing && usingWrapper;
        const putCellValueIn = usingCellValue && this.eCellValue == null;
        if (putCellValueIn) {
            const cls = this.cellCtrl.getCellValueClass();
            this.eCellValue = _createElement({ tag: 'span', cls, role: 'presentation' });
            this.eCellWrapper!.appendChild(this.eCellValue);
        }
        const takeCellValueOut = !usingCellValue && this.eCellValue != null;
        if (takeCellValueOut) {
            _removeFromParent(this.eCellValue);
            this.eCellValue = undefined;
        }

        const templateChanged = putWrapperIn || takeWrapperOut || putCellValueIn || takeCellValueOut;

        if (templateChanged) {
            this.removeControls();
        }

        if (!editing && providingControls) {
            this.addControls();
        }

        return templateChanged;
    }

    private addControls(): void {
        const {
            cellCtrl,
            eCellWrapper,
            eCellValue,
            includeRowDrag,
            includeDndSource,
            includeSelection,
            includePrefix,
        } = this;
        const insertBefore = (comp: Component | undefined) => {
            if (comp) {
                eCellWrapper!.insertBefore(comp.getGui(), eCellValue!);
            }
        };

        if (includeRowDrag && this.rowDraggingComp == null) {
            this.rowDraggingComp = cellCtrl.createRowDragComp();
            insertBefore(this.rowDraggingComp);
        }

        if (includeDndSource && this.dndSourceComp == null) {
            this.dndSourceComp = cellCtrl.createDndSource();
            insertBefore(this.dndSourceComp);
        }

        if (includeSelection && this.checkboxSelectionComp == null) {
            this.checkboxSelectionComp = cellCtrl.createSelectionCheckbox();
            insertBefore(this.checkboxSelectionComp);
        }

        // last, so it sits next to the value
        if (includePrefix && this.cellPrefixComp == null) {
            this.cellPrefixComp = cellCtrl.createCellPrefixComp();
            insertBefore(this.cellPrefixComp);
        }
    }

    private createCellEditorInstance(compDetails: UserCompDetails, popup?: boolean, position?: 'over' | 'under'): void {
        const versionCopy = this.editorVersion;

        const cellEditorPromise = compDetails.newAgStackInstance();

        const { params } = compDetails;
        cellEditorPromise.then((c) => this.afterCellEditorCreated(versionCopy, c, params, popup, position));

        // if we don't do this, and editor component is async, then there will be a period
        // when the component isn't present and keyboard navigation won't work - so example
        // of user hitting tab quickly (more quickly than renderers getting created) won't work
        const cellEditorAsync = _missing(this.cellEditor);
        if (cellEditorAsync && params.cellStartedEdit) {
            this.cellCtrl.focusCell({ forceBrowserFocus: true });
        }
    }

    private insertValueWithoutCellRenderer(valueToDisplay: any): void {
        const eParent = this.getParentOfValue();
        _clearElement(eParent);

        const escapedValue = _toString(valueToDisplay);
        if (escapedValue != null) {
            eParent.textContent = escapedValue;
        }
        this.reattachDecorations(eParent);
    }

    /** Showing the value clears its parent, which holds the range handle, and without a wrapper the row resizer. */
    private reattachDecorations(eParent: HTMLElement): void {
        this.cellCtrl.rangeFeature?.reattachHandle(eParent);
        const rowResizer = this.rowResizerElement;
        if (rowResizer && !rowResizer.parentElement) {
            this.eCell.appendChild(rowResizer);
        }
    }

    private destroyRenderer(resetTooltip = true): void {
        const { context } = this.beans;
        this.cellRenderer = context.destroyBean(this.cellRenderer);
        _removeFromParent(this.cellRendererGui);
        this.cellRendererGui = null;
        this.rendererVersion++;

        if (!resetTooltip) {
            return;
        }

        this.cellCtrl.resetCellRendererTooltip();
    }

    private destroyEditor(): void {
        const { context } = this.beans;

        // if leaving editor & editor is focused, move focus to the cell
        const recoverFocus =
            this.cellEditorPopupWrapper?.getGui().contains(_getActiveDomElement(this.beans)) ||
            this.cellCtrl.hasBrowserFocus();
        if (recoverFocus) {
            this.eCell.focus({ preventScroll: true });
        }

        this.hideEditorPopup?.();

        this.hideEditorPopup = undefined;

        this.cellEditor = context.destroyBean(this.cellEditor);
        this.cellEditorPopupWrapper = context.destroyBean(this.cellEditorPopupWrapper);

        _removeFromParent(this.cellEditorGui);
        this.cellCtrl.disableEditorTooltipFeature();
        this.cellEditorGui = null;

        this.editorVersion++;
    }

    private refreshCellRenderer(compClassAndParams: UserCompDetails): boolean {
        if (this.cellRenderer?.refresh == null) {
            return false;
        }

        // if different Cell Renderer configured this time (eg user is using selector, and
        // returns different component) then don't refresh, force recreate of Cell Renderer
        if (this.cellRendererClass !== compClassAndParams.componentClass) {
            return false;
        }

        // take any custom params off of the user
        const result: unknown = this.cellRenderer.refresh(compClassAndParams.params);

        // NOTE on undefined: previous version of the cellRenderer.refresh() interface
        // returned nothing, if the method existed, we assumed it refreshed. so for
        // backwards compatibility, we assume if method exists and returns nothing,
        // that it was successful.
        return result === true || result === undefined;
    }

    private createCellRendererInstance(compDetails: UserCompDetails): void {
        const displayComponentVersionCopy = this.rendererVersion;

        const createCellRendererFunc = (details: UserCompDetails) => (_?: boolean) => {
            const staleTask = this.rendererVersion !== displayComponentVersionCopy || !this.isAlive();
            if (staleTask) {
                return;
            }

            // this can return null in the event that the user has switched from a renderer component to nothing, for example
            // when using a cellRendererSelect to return a component or null depending on row data etc
            const componentPromise = details.newAgStackInstance();
            const callback = this.afterCellRendererCreated.bind(
                this,
                displayComponentVersionCopy,
                details.componentClass
            );
            componentPromise?.then(callback);
        };
        // we only use task service when rendering for first time, which means it is not used when doing edits.
        // if we changed this (always use task service) would make sense, however it would break tests, possibly
        // test of users.
        const { animationFrameSvc } = this.beans;

        let createTask: ((details: UserCompDetails, isDeferred?: boolean) => void) | undefined;
        if (animationFrameSvc?.active && this.firstRender) {
            createTask = (details, isDeferred = false) => {
                animationFrameSvc.createTask(
                    createCellRendererFunc(details),
                    this.rowNode.rowIndex!,
                    'p2',
                    details.componentFromFramework,
                    isDeferred
                );
            };
        } else {
            createTask = (details: UserCompDetails) => createCellRendererFunc(details)();
        }
        if (compDetails.params?.deferRender && !this.cellCtrl.rowNode.group) {
            // show loading cell and then pass the task to the animationFrameSvc
            const { loadingComp, onReady } = this.cellCtrl.getDeferLoadingCellRenderer();

            if (loadingComp) {
                // Render the loading component and setup the task to create the actual cell renderer
                // Still use the animationFrameSvc (if active) to ensure the loading component is rendered after group rows
                createTask(loadingComp);
                onReady.then(() => createTask!(compDetails, true));
            }
        } else {
            createTask(compDetails);
        }
    }

    private afterCellRendererCreated(
        cellRendererVersion: number,
        cellRendererClass: any,
        cellRenderer: ICellRendererComp
    ): void {
        const staleTask = !this.isAlive() || cellRendererVersion !== this.rendererVersion;

        if (staleTask) {
            this.beans.context.destroyBean(cellRenderer);
            return;
        }

        this.cellRenderer = cellRenderer;
        this.cellRendererClass = cellRendererClass;
        const cellGui = cellRenderer.getGui();
        this.cellRendererGui = cellGui;

        if (cellGui != null) {
            const eParent = this.getParentOfValue();
            _clearElement(eParent);
            eParent.appendChild(cellGui);
            this.reattachDecorations(eParent);
        }
    }

    private afterCellEditorCreated(
        requestVersion: number,
        cellEditor: ICellEditorComp,
        params: ICellEditorParams,
        popup?: boolean,
        position?: 'over' | 'under'
    ): void {
        // if editingCell=false, means user cancelled the editor before component was ready.
        // if versionMismatch, then user cancelled the edit, then started the edit again, and this
        //   is the first editor which is now stale.
        const staleComp = requestVersion !== this.editorVersion;
        const { context } = this.beans;

        if (staleComp) {
            context.destroyBean(cellEditor);
            return;
        }

        const editingCancelledByUserComp = cellEditor.isCancelBeforeStart?.();
        if (editingCancelledByUserComp) {
            context.destroyBean(cellEditor);
            this.cellCtrl.stopEditing(true);
            return;
        }

        if (!cellEditor.getGui) {
            this.beans.log.warn(97, { colId: this.column.getId() });
            context.destroyBean(cellEditor);
            return;
        }

        this.cellEditor = cellEditor;
        this.cellEditorGui = cellEditor.getGui();

        const cellEditorInPopup = popup || cellEditor.isPopup?.();
        if (cellEditorInPopup) {
            this.addPopupCellEditor(params, position);
        } else {
            this.addInCellEditor();
        }

        this.refreshEditStyles(true, cellEditorInPopup);

        cellEditor.afterGuiAttached?.();
        this.cellCtrl.enableEditorTooltipFeature(cellEditor);
        this.beans.editSvc?.onEditorAttached(this.cellCtrl);
    }

    public refreshEditStyles(editing: boolean, isPopup?: boolean): void {
        const { cellCssManager } = this;
        cellCssManager.toggleCss('ag-cell-inline-editing', editing && !isPopup);
        cellCssManager.toggleCss('ag-cell-popup-editing', editing && !!isPopup);
        cellCssManager.toggleCss('ag-cell-not-inline-editing', !editing || !!isPopup);
    }

    private addInCellEditor(): void {
        const { eCell } = this;

        // if focus is inside the cell, we move focus to the cell itself
        // before removing it's contents, otherwise errors could be thrown.
        if (eCell.contains(_getActiveDomElement(this.beans))) {
            eCell.focus();
        }

        this.destroyRenderer();
        this.refreshWrapper(true);
        // clear the parent of value element
        _clearElement(this.getParentOfValue());
        if (this.cellEditorGui) {
            const eParent = this.getParentOfValue();
            eParent.appendChild(this.cellEditorGui);
        }
    }

    private addPopupCellEditor(params: ICellEditorParams, position?: 'over' | 'under'): void {
        const { gos, context, popupSvc, editSvc } = this.beans;
        if (gos.get('editType') === 'fullRow') {
            //popup cellEditor does not work with fullRowEdit
            this.beans.log.warn(98);
        }

        // if a popup, then we wrap in a popup editor and return the popup
        const cellEditorPopupWrapper = (this.cellEditorPopupWrapper = context.createBean(
            editSvc!.createPopupEditorWrapper(params)
        ));

        const { cellEditor, cellEditorGui, eCell, rowNode, column, cellCtrl } = this;
        const ePopupGui = cellEditorPopupWrapper.getGui();

        if (cellEditorGui) {
            ePopupGui.appendChild(cellEditorGui);
        }

        const useModelPopup = gos.get('stopEditingWhenCellsLoseFocus');

        // see if position provided by colDef, if not then check old way of method on cellComp
        const positionToUse: 'over' | 'under' | undefined = position ?? cellEditor!.getPopupPosition?.() ?? 'over';
        const isRtl = gos.get('enableRtl');

        const positionParams: AgComponentPopupPositionParams<PopupPositionParams> = {
            ePopup: ePopupGui,
            additionalParams: {
                column,
                rowNode,
            },
            type: 'popupCellEditor',
            eventSource: eCell,
            position: positionToUse,
            alignSide: isRtl ? 'right' : 'left',
            keepWithinBounds: true,
        };

        const positionCallback = popupSvc!.positionPopupByComponent.bind(popupSvc, positionParams);

        const addPopupRes = popupSvc!.addPopup({
            modal: useModelPopup,
            eChild: ePopupGui,
            closeOnEsc: true,
            closedCallback: (e) => {
                editSvc!.onPopupEditorClosed(cellCtrl, e);
            },
            anchorToElement: eCell,
            positionCallback,
            ariaOwns: eCell,
        });
        if (addPopupRes) {
            this.hideEditorPopup = addPopupRes.hideFunc;
        }
    }

    public detach(): void {
        this.getGui().remove();
    }

    // if the row is also getting destroyed, then we don't need to remove from dom,
    // as the row will also get removed, so no need to take out the cells from the row
    // if the row is going (removing is an expensive operation, so only need to remove
    // the top part)
    //
    // note - this is NOT called by context, as we don't wire / unwire the CellComp for performance reasons.
    public override destroy(): void {
        this.destroyRenderer(false);
        this.destroyEditor();
        this.removeControls();

        super.destroy();
    }
}
