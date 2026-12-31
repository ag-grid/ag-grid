import { RefPlaceholder, _loadTemplate, _missing } from 'ag-stack';

import type {
    BeanCollection,
    Context,
    ElementParams,
    GridApi,
    GridOptions,
    GridParams,
    ICellRenderer,
    IDetailCellRenderer,
    IDetailCellRendererParams,
} from 'ag-grid-community';
import { Component, _getGridRegisteredModules, createGrid } from 'ag-grid-community';

import { DetailCellRendererCtrl } from './detailCellRendererCtrl';
import { DetailFrameworkComponentWrapper } from './detailFrameworkComponentWrapper';

const PinnedDetailCellRendererElement: ElementParams = { tag: 'div', cls: 'ag-details-row' };
const DetailCellRendererElement: ElementParams = {
    tag: 'div',
    cls: 'ag-details-row',
    role: 'gridcell',
    children: [{ tag: 'div', ref: 'eDetailGrid', cls: 'ag-details-grid', role: 'presentation' }],
};
export class DetailCellRenderer extends Component implements ICellRenderer {
    private readonly eDetailGrid: HTMLElement = RefPlaceholder;

    private detailApi?: GridApi;
    private params: IDetailCellRendererParams;
    private ctrl?: DetailCellRendererCtrl;
    private context: Context;

    public wireBeans(beans: BeanCollection): void {
        this.context = beans.context;
    }

    public init(params: IDetailCellRendererParams): void {
        this.params = params;
        this.selectAndSetTemplate();

        const compProxy: IDetailCellRenderer = {
            toggleCss: (cssClassName: string, on: boolean) => this.toggleCss(cssClassName, on),
            toggleDetailGridCss: (cssClassName: string, on: boolean) =>
                this.eDetailGrid.classList.toggle(cssClassName, on),
            setDetailGrid: (gridOptions) => this.setDetailGrid(gridOptions),
            setRowData: (rowData) => this.setRowData(rowData),
            getGui: () => this.eDetailGrid,
        };

        this.ctrl = this.createManagedBean(new DetailCellRendererCtrl());
        this.ctrl.init(compProxy, params);
    }

    public refresh(): boolean {
        return this.ctrl?.refresh() ?? false;
    }

    private selectAndSetTemplate(): void {
        const params = this.params;
        if (params.pinned) {
            this.setTemplate(PinnedDetailCellRendererElement);
            return;
        }

        const setDefaultTemplate = () => {
            this.setTemplate(DetailCellRendererElement);
        };

        if (_missing(params.template)) {
            // use default template
            setDefaultTemplate();
        } else if (typeof params.template === 'string') {
            // use user provided template
            this.setTemplateFromElement(_loadTemplate(params.template), []);
        } else if (typeof params.template === 'function') {
            const templateFunc = params.template;
            this.setTemplateFromElement(_loadTemplate(templateFunc(params)), []);
        } else {
            this.beans.log.warn(168);
            setDefaultTemplate();
        }

        if (this.eDetailGrid == null) {
            this.beans.log.warn(169);
        }
    }

    private setDetailGrid(gridOptions: GridOptions): void {
        if (!this.eDetailGrid) {
            return;
        }

        // when we create detail grid, the detail grid needs frameworkCompWrapper so that
        // it created child components correctly, ie  Angular detail grid can have Angular cell renderer.
        // this is only used by Angular and Vue, as React uses native React AG Grid detail grids
        const parentFrameworkComponentWrapper = this.context.getBean('frameworkCompWrapper');
        const frameworkCompWrapper = new DetailFrameworkComponentWrapper(parentFrameworkComponentWrapper);
        const { frameworkOverrides } = this.beans;

        const api = createGrid(this.eDetailGrid, gridOptions, {
            frameworkOverrides,
            providedBeanInstances: { frameworkCompWrapper },
            modules: _getGridRegisteredModules(this.params.api.getGridId(), gridOptions.rowModelType ?? 'clientSide'),
            hasAncestorStyledRoot: true,
        } as GridParams);

        this.detailApi = api;
        this.ctrl?.registerDetailWithMaster(api);

        this.addDestroyFunc(() => {
            api.destroy();
        });
    }

    private setRowData(rowData: any[]): void {
        // ensure detail grid api still exists (grid may be destroyed when async call tries to set data)
        this.detailApi?.setGridOption('rowData', rowData);
    }
}
