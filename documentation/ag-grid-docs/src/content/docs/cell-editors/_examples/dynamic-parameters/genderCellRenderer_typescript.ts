import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class GenderCellRenderer implements ICellRendererComp {
    eGui!: HTMLSpanElement;
    init(params: ICellRendererParams) {
        this.eGui = document.createElement('span');
        if (params.value) {
            const eIcon = document.createElement('i');
            eIcon.className = `fa ${params.value === 'Male' ? 'fa-male' : 'fa-female'}`;
            this.eGui.append(eIcon, ` ${params.value}`);
        }
    }

    getGui() {
        return this.eGui;
    }
    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}
