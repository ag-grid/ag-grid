import { RefPlaceholder } from 'ag-stack';

import type {
    AgColumn,
    ElementParams,
    FilterHandler,
    FloatingFilterDisplayParams,
    GridInputTextField,
    IFloatingFilter,
    IFloatingFilterParams,
    IProvidedFilterParams,
    SetFilterModel,
} from 'ag-grid-community';
import {
    AgInputTextFieldSelector,
    Component,
    _FloatingFilterValueTooltipSource,
    _addReadOnlyFilterInputListeners,
    _clearFloatingFilterModel,
    _getFloatingFilterAriaLabel,
    _isFloatingFilterValueTooltipEnabled,
} from 'ag-grid-community';

import { SetFilter } from './setFilter';

const SetFloatingFilterElement: ElementParams = {
    tag: 'div',
    cls: 'ag-floating-filter-input ag-set-floating-filter-input',
    role: 'presentation',
    children: [
        {
            tag: 'ag-input-text-field',
            ref: 'eFloatingFilterText',
        },
    ],
};

export class SetFloatingFilterComp<V = string> extends Component implements IFloatingFilter {
    private readonly eFloatingFilterText: GridInputTextField = RefPlaceholder;

    private params: IFloatingFilterParams;
    private tooltipSource?: _FloatingFilterValueTooltipSource;
    private tooltipFilter?: Pick<FilterHandler, 'getModelAsString'>;
    private tooltipModel: SetFilterModel | null = null;

    constructor() {
        super(SetFloatingFilterElement, [AgInputTextFieldSelector]);
    }

    public init(params: IFloatingFilterParams): void {
        this.params = params;

        this.eFloatingFilterText
            .setReadOnly(true)
            .onValueClear(() => _clearFloatingFilterModel(this.beans, this.params));
        _addReadOnlyFilterInputListeners(this, this.getGui(), () => this.params.showParentFilter());

        this.setParams(params);
        this.addManagedListeners(params.column as AgColumn, { headerNameChanged: () => this.refreshAriaLabel() });
        const beans = this.beans;
        if (_isFloatingFilterValueTooltipEnabled(beans)) {
            this.tooltipSource = new _FloatingFilterValueTooltipSource(
                this.eFloatingFilterText,
                beans,
                params.column,
                () => beans.setFilterSvc?.getFloatingFilterTooltip(this.tooltipFilter, this.tooltipModel) ?? ''
            );
        }
    }

    private setParams(params: IFloatingFilterParams): void {
        this.refreshAriaLabel();
        this.eFloatingFilterText.setClearButtonEnabled(!(params.filterParams as IProvidedFilterParams).readOnly);

        if (this.gos.get('enableFilterHandlers')) {
            const reactiveParams = params as unknown as FloatingFilterDisplayParams;
            this.updateFloatingFilterText(reactiveParams.model);
        }
    }

    private refreshAriaLabel(): void {
        this.eFloatingFilterText.setInputAriaLabel(
            _getFloatingFilterAriaLabel(this.beans, this.params.column as AgColumn, this.getLocaleTextFunc())
        );
    }

    public refresh(params: IFloatingFilterParams): void {
        this.params = params;
        this.setParams(params);
    }

    public onParentModelChanged(parentModel: SetFilterModel | null): void {
        this.updateFloatingFilterText(parentModel);
    }

    private parentSetFilterInstance(cb: (instance: SetFilter<V>) => void): void {
        this.params.parentFilterInstance((filter) => {
            if (!(filter instanceof SetFilter)) {
                this.beans.log.error(248);
                return;
            }

            cb(filter);
        });
    }

    private updateFloatingFilterText(parentModel: SetFilterModel | null): void {
        const updateText = (filterOrHandler?: Pick<FilterHandler, 'getModelAsString'>) => {
            this.tooltipFilter = filterOrHandler;
            this.tooltipModel = parentModel;
            this.eFloatingFilterText.setValue(filterOrHandler?.getModelAsString?.(parentModel) ?? '');
            this.tooltipSource?.refresh();
        };
        if (parentModel == null) {
            updateText();
        } else if (this.gos.get('enableFilterHandlers')) {
            updateText((this.params as unknown as FloatingFilterDisplayParams).getHandler());
        } else {
            this.parentSetFilterInstance(updateText);
        }
    }
}
