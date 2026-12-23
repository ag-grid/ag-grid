import type { ElementRef } from '@angular/core';
import { ChangeDetectionStrategy, Component, ViewChild, signal } from '@angular/core';

import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';

import type { StockItem } from './interfaces';

@Component({
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="product">
            <span class="product-code">{{ code() }}</span>
            <span class="product-name" #label>{{ product() }}</span>
        </div>
    `,
})
export class ProductRenderer implements ICellRendererAngularComp {
    public readonly code = signal('');
    public readonly product = signal('');
    @ViewChild('label') private label!: ElementRef<HTMLSpanElement>;

    public agInit(params: ICellRendererParams<StockItem, string>): void {
        params.setTooltipTruncationCheck(() => {
            const label = this.label.nativeElement;
            return label.scrollWidth > label.clientWidth;
        });
        this.refresh(params);
    }

    public refresh(params: ICellRendererParams<StockItem, string>): boolean {
        this.code.set(params.data?.code ?? '');
        this.product.set(params.value ?? '');
        return true;
    }
}
