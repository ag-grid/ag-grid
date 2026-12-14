import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class DetailCellRenderer implements ICellRendererComp {
    eGui!: HTMLElement;

    init(params: ICellRendererParams) {
        this.eGui = document.createElement('div');
        this.eGui.setAttribute('role', 'gridcell');
        this.eGui.innerHTML =
            '<form>' +
            '  <div>' +
            '  <p>' +
            '    <label>' +
            '      Calls:<br>' +
            '    <input data-ref="eCalls" type="text">' +
            '    </label>' +
            '  </p>' +
            '  <p>' +
            '    <label>' +
            '        Last Updated: <span data-ref="eLastUpdated"></span>' +
            '    </label>' +
            '  </p>' +
            '  </div>' +
            '</form>';
        this.refresh(params);
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICellRendererParams) {
        this.eGui.querySelector<HTMLInputElement>('[data-ref="eCalls"]')!.value = params.data.calls;
        this.eGui.querySelector('[data-ref="eLastUpdated"]')!.textContent = new Date().toLocaleTimeString();
        // tell the grid not to destroy and recreate
        return true;
    }
}
