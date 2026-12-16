import { RefPlaceholder } from 'ag-stack';

import { AgInputTextFieldSelector } from '../../../agWidgets/agInputTextField';
import type { AgColumn } from '../../../entities/agColumn';
import type { IFilter } from '../../../interfaces/iFilter';
import type { ElementParams } from '../../../utils/element';
import { Component } from '../../../widgets/component';
import type { GridInputTextField } from '../../../widgets/gridWidgetTypes';
import type { IProvidedFilterParams } from '../../provided/iProvidedFilter';
import type {
    FloatingFilterDisplayParams,
    IFloatingFilterComp,
    IFloatingFilterParams,
    IFloatingFilterParent,
} from '../floatingFilter';
import {
    _addReadOnlyFilterInputListeners,
    _clearFloatingFilterModel,
    _getFloatingFilterAriaLabel,
} from '../floatingFilterUtils';
import {
    FloatingFilterValueTooltipSource,
    _isFloatingFilterValueTooltipEnabled,
} from './floatingFilterValueTooltipSource';

const ReadOnlyFloatingFilterElement: ElementParams = {
    tag: 'div',
    cls: 'ag-floating-filter-input',
    role: 'presentation',
    children: [
        {
            tag: 'ag-input-text-field',
            ref: 'eFloatingFilterText',
        },
    ],
};

// optional floating filter for user provided filters - instead of providing a floating filter,
// they can provide a getModelAsString() method on the filter instead. this class just displays
// the string returned from getModelAsString()
export class ReadOnlyFloatingFilter extends Component implements IFloatingFilterComp<IFilter & IFloatingFilterParent> {
    private readonly eFloatingFilterText: GridInputTextField = RefPlaceholder;

    private params: IFloatingFilterParams;
    private tooltipSource?: FloatingFilterValueTooltipSource;

    constructor() {
        super(ReadOnlyFloatingFilterElement, [AgInputTextFieldSelector]);
    }

    public init(params: IFloatingFilterParams): void {
        // refresh() re-runs init, so only subscribe the first time.
        if (!this.params) {
            this.addManagedListeners(params.column as AgColumn, { headerNameChanged: () => this.refreshAriaLabel() });
            this.params = params;
            const beans = this.beans;
            if (_isFloatingFilterValueTooltipEnabled(beans)) {
                this.tooltipSource = new FloatingFilterValueTooltipSource(
                    this.eFloatingFilterText,
                    beans,
                    params.column
                );
            }
            this.eFloatingFilterText.setReadOnly(true).onValueClear(() => {
                this.tooltipSource?.refresh();
                _clearFloatingFilterModel(this.beans, this.params);
            });
            _addReadOnlyFilterInputListeners(this, this.getGui(), () => this.params.showParentFilter());
        }
        this.params = params;
        this.eFloatingFilterText.setClearButtonEnabled(!(params.filterParams as IProvidedFilterParams).readOnly);
        this.refreshAriaLabel();
        if (this.gos.get('enableFilterHandlers')) {
            const reactiveParams = params as unknown as FloatingFilterDisplayParams;
            const handler = reactiveParams.getHandler();
            if (handler.getModelAsString) {
                const modelAsString = handler.getModelAsString(reactiveParams.model);
                this.setText(modelAsString);
            }
        }
    }

    private refreshAriaLabel(): void {
        this.eFloatingFilterText.setInputAriaLabel(
            _getFloatingFilterAriaLabel(this.beans, this.params.column as AgColumn, this.getLocaleTextFunc())
        );
    }

    public onParentModelChanged(parentModel: any): void {
        if (parentModel == null) {
            this.setText('');
            return;
        }

        this.params.parentFilterInstance((filterInstance) => {
            // it would be nice to check if getModelAsString was present before creating this component,
            // however that is not possible, as React Hooks and VueJS don't attached the methods to the Filter until
            // AFTER the filter is created, not allowing inspection before this (we create floating filters as columns
            // are drawn, but the parent filters are only created when needed).
            if (filterInstance.getModelAsString) {
                this.setText(filterInstance.getModelAsString(parentModel));
            }
        });
    }

    private setText(text: string): void {
        this.eFloatingFilterText.setValue(text);
        this.tooltipSource?.refresh();
    }

    public refresh(params: IFloatingFilterParams): void {
        this.init(params);
    }
}
