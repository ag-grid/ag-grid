import type { BeanCollection, ColDef, ResolvedTooltip, TooltipSourceParams } from 'ag-grid-community';
import { _TextTooltipSource } from 'ag-grid-community';

import type { SetFilterListItem } from './setFilterListItem';

export class SetFilterListItemTooltipSource extends _TextTooltipSource {
    constructor(
        beans: BeanCollection,
        private readonly item: SetFilterListItem<any>,
        private readonly eGui: HTMLElement
    ) {
        super(beans);
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getAriaElement(): HTMLElement {
        return this.item.getFocusableElement();
    }

    public getLocation(): 'setFilterValue' {
        return 'setFilterValue';
    }

    public override getTextElement(): HTMLElement | undefined {
        return this.item.getTooltipTextElement();
    }

    public getTooltip(): ResolvedTooltip {
        const item = this.item;
        const defaultText = item.getDefaultTooltipText();
        if (defaultText === undefined) {
            return this.resolveText(item.rendererTooltipValue, false);
        }
        this.resolveText(defaultText, item.params.showTooltips === undefined);
        // Missing-value information belongs to the tooltip, not its source text.
        this.value = defaultText;
        return this;
    }

    public override getTooltipSourceValue(): any {
        return this.item.getTooltipSourceValue();
    }

    public override getTooltipDisplayOverride(): (() => boolean) | undefined {
        return this.item.rendererTooltipShouldDisplay;
    }

    public getTooltipParams(): TooltipSourceParams {
        return this.item.getTooltipParams();
    }

    public getTooltipComponentDefinition(): ColDef {
        return this.item.params.colDef;
    }
}
