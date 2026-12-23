import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

import type { StockItem } from './interfaces';

export class ProductRenderer implements ICellRendererComp<StockItem, string> {
    private readonly container = document.createElement('div');
    private readonly code = document.createElement('span');
    private readonly label = document.createElement('span');

    public init(params: ICellRendererParams<StockItem, string>): void {
        this.container.className = 'product';
        this.code.className = 'product-code';
        this.label.className = 'product-name';
        this.container.append(this.code, this.label);
        this.refresh(params);
    }

    public getGui(): HTMLElement {
        return this.container;
    }

    public refresh(params: ICellRendererParams<StockItem, string>): boolean {
        this.code.textContent = params.data?.code ?? '';
        this.label.textContent = params.value ?? '';
        return true;
    }

    public isTextTruncated(): boolean {
        return this.label.scrollWidth > this.label.clientWidth;
    }
}
