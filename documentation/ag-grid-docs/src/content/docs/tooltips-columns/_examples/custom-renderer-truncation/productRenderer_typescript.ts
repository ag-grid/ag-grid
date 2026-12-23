import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class ProductRenderer implements ICellRendererComp {
    private eGui!: HTMLDivElement;
    private eCode!: HTMLSpanElement;
    private eName!: HTMLSpanElement;

    init(params: ICellRendererParams) {
        this.eGui = document.createElement('div');
        this.eGui.className = 'product';
        this.eCode = document.createElement('span');
        this.eCode.className = 'product-code';
        this.eName = document.createElement('span');
        this.eName.className = 'product-name';
        this.eGui.append(this.eCode, this.eName);

        params.setTooltipTruncationCheck(() => this.eName.scrollWidth > this.eName.clientWidth);
        this.refresh(params);
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICellRendererParams): boolean {
        this.eCode.textContent = params.data.code;
        this.eName.textContent = params.value;
        return true;
    }
}
