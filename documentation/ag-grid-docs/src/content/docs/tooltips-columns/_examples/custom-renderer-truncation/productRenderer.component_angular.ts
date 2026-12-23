import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, signal } from '@angular/core';

import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';

@Component({
    selector: 'app-product-renderer',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="product">
            <span class="product-code">{{ code() }}</span>
            <span class="product-name" #eName>{{ name() }}</span>
        </div>
    `,
})
export class ProductRenderer implements ICellRendererAngularComp {
    code = signal('');
    name = signal('');
    @ViewChild('eName', { static: true }) eName!: ElementRef<HTMLSpanElement>;

    agInit(params: ICellRendererParams): void {
        params.setTooltipTruncationCheck(() => {
            const element = this.eName.nativeElement;
            return element.scrollWidth > element.clientWidth;
        });
        this.refresh(params);
    }

    refresh(params: ICellRendererParams): boolean {
        this.code.set(params.data.code);
        this.name.set(params.value);
        return true;
    }
}
