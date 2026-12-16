import type { BeanCollection, TooltipCallbackParams } from 'ag-grid-community';
import { _getLegacyTooltipFieldValue } from 'ag-grid-community';

import type { GroupTooltipDefinitionSource } from './groupRowTooltipSource';

/** Callback params already built, as a tooltip callback that evaluates another definition holds them. */
export class CallbackParamsDefinitionSource implements GroupTooltipDefinitionSource {
    constructor(
        private readonly beans: BeanCollection,
        private readonly params: TooltipCallbackParams,
        private readonly isGroupCell: boolean
    ) {}

    public getTooltipSourceValue(): any {
        const params = this.params;
        return params.valueFormatted ?? params.value;
    }

    public getTooltipCallbackParams(): TooltipCallbackParams {
        return this.params;
    }

    public getTooltipFieldValue(field: string): any {
        const params = this.params;
        if (this.isGroupCell) {
            return params.value;
        }
        const containsDots = !this.beans.gos.get('suppressFieldDotNotation') && field.includes('.');
        return _getLegacyTooltipFieldValue(params.data, field, containsDots);
    }
}
