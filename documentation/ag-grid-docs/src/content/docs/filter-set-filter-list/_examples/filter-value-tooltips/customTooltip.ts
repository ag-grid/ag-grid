import type { ITooltipComp, ITooltipParams } from 'ag-grid-community';

export class CustomTooltip implements ITooltipComp {
    eGui: any;
    init(params: ITooltipParams) {
        const eGui = (this.eGui = document.createElement('div'));

        eGui.classList.add('custom-tooltip');

        if (params.location === 'setFilterValue') {
            const eLabel = document.createElement('strong');
            eLabel.textContent = 'Full value:';
            eGui.append(eLabel, ` ${params.value}`);
        } else {
            eGui.textContent = params.value;
        }
    }

    getGui() {
        return this.eGui;
    }
}
