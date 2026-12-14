import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';

@Component({
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `<div style="white-space: pre-line">{{ value() }}</div>`,
})
export class MultilineCellRenderer implements ICellRendererAngularComp {
    value = signal<string>('');

    agInit(params: ICellRendererParams): void {
        this.value.set(params.value);
    }

    refresh() {
        return false;
    }
}
