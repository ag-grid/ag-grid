import type { BeanCollection } from '../context/context';
import type { RowNode } from '../entities/rowNode';
import { TextTooltipSource } from './textTooltipSource';
import type { TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSourceParams } from './tooltipFeature';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class FullWidthRowTooltipSource extends TextTooltipSource {
    constructor(
        beans: BeanCollection,
        private readonly eGui: HTMLElement,
        protected readonly rowNode: RowNode,
        public readonly rendererValue: string | undefined,
        private readonly rendererShouldDisplay: (() => boolean) | undefined
    ) {
        super(beans);
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getLocation(): TooltipLocation {
        return 'fullWidthRow';
    }

    /** A renderer's text cannot be measured, so a truncation mode treats it as unmeasured. */
    public getTextElement(): HTMLElement | undefined {
        return undefined;
    }

    public getTooltip(): ResolvedTooltip {
        return this.resolveText(this.rendererValue, false);
    }

    public override getTooltipDisplayOverride(): (() => boolean) | undefined {
        return this.rendererShouldDisplay;
    }

    public getTooltipParams(): TooltipSourceParams {
        const rowNode = this.rowNode;
        return {
            colDef: undefined,
            column: undefined,
            rowIndex: rowNode.rowIndex ?? 0,
            node: rowNode,
            data: rowNode.data,
        };
    }
}
