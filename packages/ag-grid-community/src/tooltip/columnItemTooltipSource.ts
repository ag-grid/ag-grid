import type { BeanCollection } from '../context/context';
import type { HeaderTooltipSourceParams } from './columnHeaderTooltipSource';
import { ColumnHeaderTooltipSource } from './columnHeaderTooltipSource';
import type { TooltipLocation } from './tooltipComponent';

/** A tool panel item or drop zone pill standing for a column or a column group. */
export interface ColumnItemTooltipHost {
    /** Read on each resolve, as the column and its label can change. */
    getHeaderTooltipParams(): HeaderTooltipSourceParams;
    /** The plain label whose truncation decides a text preview, if that is what the item shows. */
    getTooltipTextElement(): HTMLElement | undefined;
}

/** The header tooltip of a column's or group's item outside the header. */
export class ColumnItemTooltipSource extends ColumnHeaderTooltipSource {
    constructor(
        beans: BeanCollection,
        location: TooltipLocation,
        private readonly host: ColumnItemTooltipHost,
        private readonly eGui: HTMLElement,
        private readonly eLabel?: HTMLElement
    ) {
        super(beans, location);
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getPositionElement(): HTMLElement | undefined {
        return this.eLabel;
    }

    public getTextElement(): HTMLElement | undefined {
        return this.host.getTooltipTextElement();
    }

    protected createTooltipParams(): HeaderTooltipSourceParams {
        return this.host.getHeaderTooltipParams();
    }
}
