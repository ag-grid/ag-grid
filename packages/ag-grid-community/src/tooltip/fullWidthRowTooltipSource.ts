import type { BeanCollection } from '../context/context';
import type { RowNode } from '../entities/rowNode';
import { TextTooltipSource } from './textTooltipSource';
import type { TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSourceParams } from './tooltipFeature';

export class FullWidthRowTooltipSource extends TextTooltipSource {
    constructor(
        beans: BeanCollection,
        private readonly eGui: HTMLElement,
        protected readonly rowNode: RowNode,
        public rendererValue: string | undefined,
        public rendererShouldDisplay: (() => boolean) | undefined,
        private readonly truncationChecks: ReadonlyMap<HTMLElement, () => boolean | undefined>
    ) {
        super(beans);
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getLocation(): TooltipLocation {
        return 'fullWidthRow';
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

    protected override isTextTruncated(): boolean | undefined {
        return this.truncationChecks.get(this.getGui())?.();
    }
}
