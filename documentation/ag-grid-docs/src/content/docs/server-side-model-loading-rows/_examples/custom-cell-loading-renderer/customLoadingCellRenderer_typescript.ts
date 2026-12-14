export class CustomLoadingCellRenderer {
    eGui!: HTMLElement;

    init() {
        this.eGui = document.createElement('span');
        this.eGui.className = 'ag-icon ag-icon-loading';
        this.eGui.setAttribute('role', 'presentation');
        this.eGui.setAttribute('unselectable', 'on');
    }

    getGui() {
        return this.eGui;
    }
}
