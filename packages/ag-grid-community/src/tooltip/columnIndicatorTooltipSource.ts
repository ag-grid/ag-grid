import type { AgColumn } from '../entities/agColumn';
import type { ColumnIndicatorIcon } from '../interfaces/iColumnIndicatorIcon';
import type { TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSource, TooltipSourceParams } from './tooltipFeature';

export class ColumnIndicatorTooltipSource implements TooltipSource, ResolvedTooltip {
    public value: string | null = null;

    constructor(
        private readonly eIcon: HTMLElement,
        private readonly icon: ColumnIndicatorIcon,
        private readonly column: AgColumn
    ) {}

    public getGui(): HTMLElement {
        return this.eIcon;
    }

    public getLocation(): TooltipLocation {
        return this.icon.tooltipLocation;
    }

    public getTooltip(): ResolvedTooltip {
        this.value = this.icon.getTooltip(this.column);
        return this;
    }

    public getTooltipParams(): TooltipSourceParams {
        const column = this.column;
        return { colDef: column.colDef, column };
    }
}
