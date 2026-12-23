import type { GridOptions, ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    TooltipModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, TooltipModule]);

interface StockItem {
    code: string;
    product: string;
    category: string;
    stock: number;
}

class ProductRenderer implements ICellRendererComp<StockItem, string> {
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

const gridOptions: GridOptions<StockItem> = {
    tooltipShowMode: 'whenTruncated',
    tooltipShowDelay: 500,
    columnDefs: [
        { field: 'product', cellRenderer: ProductRenderer, tooltip: true, width: 260 },
        { field: 'category', flex: 1, minWidth: 130 },
        { field: 'stock', flex: 1, minWidth: 100 },
    ],
    rowData: [
        { code: 'F101', product: 'Adjustable Standing Desk with Oak Top', category: 'Furniture', stock: 12 },
        { code: 'L204', product: 'Desk Lamp', category: 'Lighting', stock: 38 },
        { code: 'A305', product: 'Wireless Keyboard and Mouse Set', category: 'Accessories', stock: 20 },
        { code: 'F106', product: 'Office Chair', category: 'Furniture', stock: 16 },
        { code: 'A307', product: 'Dual Monitor Arm with Cable Management', category: 'Accessories', stock: 7 },
    ],
};

document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    createGrid(gridDiv, gridOptions);
});
