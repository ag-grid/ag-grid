import type { TooltipSource } from 'ag-grid-community';

/** The expression's validation message, which the form sets on the feature. */
export class CalculatedColumnValidationTooltipSource implements TooltipSource {
    constructor(private readonly eInput: HTMLElement) {}

    public getGui(): HTMLElement {
        return this.eInput;
    }

    public getLocation(): 'calculatedColumnExpression' {
        return 'calculatedColumnExpression';
    }
}
