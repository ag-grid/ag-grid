import type { BeanCollection } from '../context/context';
import type { ColDef, ColGroupDef } from '../entities/colDef';
import { _addGridCommonParams } from '../gridOptionsUtils';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import { TextTooltipSource } from './textTooltipSource';
import type { HeaderTooltipCallbackParams, TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip } from './tooltipFeature';
import type { TooltipDefinitionSource } from './tooltipValueUtils';
import { _evaluateTooltipDefinition } from './tooltipValueUtils';

export interface ComponentTooltip {
    value?: any;
    shouldDisplay?: () => boolean;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type HeaderTooltipSourceParams = Omit<WithoutGridCommon<HeaderTooltipCallbackParams>, 'location'>;

export abstract class ColumnHeaderTooltipSource
    extends TextTooltipSource
    implements TooltipDefinitionSource<HeaderTooltipCallbackParams>
{
    /** The last resolution's params, built when first needed, as reading a header's label can run user code. */
    private params: HeaderTooltipSourceParams | undefined = undefined;

    constructor(
        beans: BeanCollection,
        public readonly location: TooltipLocation,
        private readonly componentTooltip: ComponentTooltip | undefined = undefined
    ) {
        super(beans);
    }

    /** Read on each resolve, as the column and its label can change. */
    protected abstract createTooltipParams(): HeaderTooltipSourceParams;

    public getTooltipParams(): HeaderTooltipSourceParams {
        this.params ??= this.createTooltipParams();
        return this.params;
    }

    /** Overridden where reading the colDef must not read the label too. */
    public getTooltipComponentDefinition(): ColDef | ColGroupDef | undefined {
        return this.getTooltipParams().colDef ?? undefined;
    }

    public getTooltip(): ResolvedTooltip {
        this.params = undefined;
        const componentTooltip = this.componentTooltip;
        const colDef = this.getTooltipComponentDefinition();
        const definition = colDef?.headerTooltip;
        const legacyGetter = colDef?.headerTooltipValueGetter;
        const componentValue = componentTooltip?.value;
        let value = componentValue;
        if (componentValue == null) {
            if (legacyGetter && (definition === undefined || typeof definition === 'string')) {
                // The deprecated getter wins over a string, which is its fallback, and loses to every other definition.
                value = legacyGetter(this.getTooltipCallbackParams()) ?? definition;
            } else {
                value = _evaluateTooltipDefinition(definition, this);
            }
        }
        return this.resolveText(value, componentValue == null && definition === undefined && !legacyGetter);
    }

    public override getTooltipDisplayOverride(): (() => boolean) | undefined {
        return this.componentTooltip?.shouldDisplay;
    }

    public override getTooltipSourceValue(): any {
        const params = this.getTooltipParams();
        return params.valueFormatted ?? params.value;
    }

    public getTooltipCallbackParams(): HeaderTooltipCallbackParams {
        return _addGridCommonParams(this.beans.gos, { location: this.location, ...this.getTooltipParams() });
    }
}
